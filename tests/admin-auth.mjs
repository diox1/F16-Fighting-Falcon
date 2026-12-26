import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {mkdtempSync,readFileSync,rmSync,statSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createAdminAuth} from '../server/admin-auth.mjs';

const user='a'.repeat(64),other='7'.repeat(64),pw='sample password for a unit test',ip='127.0.0.1';
const request=({cookie})=>({headers:{cookie:cookie.split(';')[0]}});
const noAccess={pending:false,admin:false};
function setup(t){
  const auth=createAdminAuth();
  t.after(()=>auth.close());
  return auth;
}

test('only one owner can be bootstrapped and it cannot be revoked',async t=>{
  const a=setup(t);
  for(const [name,password] of [['ab',pw],['a'.repeat(33),pw],['no spaces',pw],['abc','x'.repeat(13)],['abc','🎮'.repeat(129)],['abc',null]])
    await assert.rejects(a.bootstrap(name,password),{status:400});
  assert.throws(()=>a.promote(user,'Pilot'),{status:409});
  const attempts=await Promise.allSettled([a.bootstrap('Owner._-1',pw),a.bootstrap('Owner2',pw)]);
  assert.equal(attempts.filter(x=>x.status==='fulfilled').length,1);
  assert.equal(attempts.find(x=>x.status==='rejected').reason.status,409);
  const owner=attempts.find(x=>x.status==='fulfilled').value;
  assert.deepEqual(a.accounts(),[owner]);
  assert.equal(owner.owner,true);
  assert.throws(()=>a.revoke(owner.id),{status:403});
  await assert.rejects(a.bootstrap('Owner3',pw),{status:409});
});

test('password and username boundaries accept the full input without truncation',async t=>{
  const a=setup(t),name='A'.repeat(32),password='🎮'.repeat(128);
  await a.bootstrap('ABC','x'.repeat(14));
  a.promote(user,'Pilot');
  await a.enroll(user,name,password);
  await assert.rejects(a.login(ip,name,password.slice(0,-2)+'🚀'),{status:401});
  assert.equal((await a.login(ip,name,password)).username,name);
});

test('sign-in, generic failures, cookie scope, expiry and logout',async t=>{
  const a=setup(t);
  await a.bootstrap('Admin',pw);
  const bad={status:401,message:'Incorrect username or password.'};
  const unknown=a.login(ip,'Unknown',pw),wrong=a.login(ip,'Admin',pw+'!');
  await assert.rejects(a.login(ip,'Admin',pw),{status:503});
  await Promise.all([assert.rejects(unknown,bad),assert.rejects(wrong,bad)]);
  let now=100;
  t.mock.method(performance,'now',()=>now);
  const first=await a.login(ip,'admin',pw),second=await a.login(ip,'ADMIN',pw);
  assert.match(first.cookie,/^__Secure-falcon-admin=[\w-]{43}; Path=\/admin; Secure; HttpOnly; SameSite=Strict; Max-Age=1800$/);
  assert.notEqual(first.cookie,second.cookie);
  assert.notEqual(first.csrf,second.csrf);
  const req=request(first);
  assert.deepEqual(a.session(req),{csrf:first.csrf,username:'Admin',owner:true});
  assert.equal(a.session({headers:{cookie:req.headers.cookie+'; '+req.headers.cookie}}),null);
  assert.match(a.logout(req),/Max-Age=0$/);
  assert.equal(a.session(req),null);
  assert.ok(a.session(request(second)));
  now+=30*60_000;
  assert.equal(a.session(request(second)),null);
});

test('an invitation belongs to one browser and a unique username, without automatic login',async t=>{
  const a=setup(t);
  await a.bootstrap('Owner',pw);
  assert.throws(()=>a.promote('invalid','Pilot'),{status:400});
  const invite=a.promote(user,'Pilot');
  assert.equal(invite.pending,true);
  assert.equal(invite.username,null);
  assert.deepEqual(a.access(user),{pending:true,admin:false});
  assert.deepEqual(a.access(other),noAccess);
  assert.throws(()=>a.promote(user,'Pilot'),{status:409});
  await assert.rejects(a.enroll(other,'Pilot',pw),{status:403});
  await assert.rejects(a.enroll(user,'Pilot','short'),{status:400});
  await assert.rejects(a.enroll(user,'OWNER',pw),{status:409});
  const tries=await Promise.allSettled([a.enroll(user,'Test',pw),a.enroll(user,'Pilot',pw)]);
  const active=tries.find(x=>x.status==='fulfilled').value;
  assert.equal(tries.find(x=>x.status==='rejected').reason.status,403);
  assert.deepEqual(active,{id:invite.id,user,name:'Pilot',username:active.username,owner:false,pending:false,expiresAt:null});
  assert.deepEqual(a.accounts()[1],active);
  assert.deepEqual(a.access(user),{pending:false,admin:true});
  assert.equal(a.session({headers:{}}),null);
  const login=await a.login(ip,active.username,pw);
  assert.equal(a.session(request(login)).owner,false);
  const late=a.login(ip,active.username,pw);
  assert.equal(a.revoke(active.id),true);
  assert.equal(a.session(request(login)),null);
  assert.deepEqual(a.access(user),noAccess);
  await assert.rejects(late,{status:401});
  assert.throws(()=>a.revoke(active.id),{status:404});
});

test('in-flight enrollment cannot use revoked, replaced or expired invitations',async t=>{
  const a=setup(t);
  await a.bootstrap('Owner',pw);
  let now=Date.now();
  t.mock.method(Date,'now',()=>now);
  const first=a.promote(user,'Pilot');
  const stale=a.enroll(user,'First',pw);
  a.revoke(first.id);
  const second=a.promote(user,'Pilot');
  assert.notEqual(second.id,first.id);
  assert.equal(second.expiresAt,now+24*60*60_000);
  await assert.rejects(stale,{status:403});
  const late=a.enroll(user,'Second',pw);
  now=second.expiresAt;
  await assert.rejects(late,{status:403});
  assert.deepEqual(a.access(user),noAccess);
  assert.equal(a.accounts().length,1);
});

test('a private database persists only salted credentials and accounts across restarts',async t=>{
  const dir=mkdtempSync(join(tmpdir(),'admin-test-')),path=join(dir,'accounts.sqlite');
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  const a=createAdminAuth({path});
  let login;
  try{
    await a.bootstrap('Owner',pw);
    a.promote(user,'Pilot');
    await a.enroll(user,'Second',pw);
    login=await a.login(ip,'Owner',pw);
    for(const row of a.accounts())
      assert.deepEqual(Object.keys(row).sort(),['expiresAt','id','name','owner','pending','user','username']);
  }finally{a.close()}
  assert.equal(statSync(path).mode&0o777,0o600);
  assert.equal(readFileSync(path).includes(pw),false);
  const db=new DatabaseSync(path,{readOnly:true});
  try{
    const [owner,pilot]=db.prepare('SELECT salt,digest FROM admin_accounts').all();
    assert.notDeepEqual(owner.salt,pilot.salt);
    assert.notDeepEqual(owner.digest,pilot.digest);
  }finally{db.close()}
  const b=createAdminAuth({path});
  try{
    assert.equal(b.session(request(login)),null);
    await assert.rejects(b.bootstrap('Other',pw),{status:409});
    assert.equal((await b.login(ip,'Second',pw)).owner,false);
  }finally{b.close()}
});
