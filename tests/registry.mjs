import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,readdirSync,readFileSync,rmSync,statSync} from 'node:fs';
import {join,dirname} from 'node:path';
import {tmpdir} from 'node:os';
import {createRegistry} from '../server/registry.mjs';
import {restrictedWords} from '../server/restricted-words.mjs';

const room=()=>({code:'JET123',title:'North Coast',mode:'teams'});
const pilot={name:'Raven',id:'p1'},other={name:'Kite',id:'p2'};
const visitor={user:'person-01',ip:'192.0.2.6',agent:'Test navigator',region:'GB'};
const bad=e=>e.status===400;

function registry(t,onDisk=false){
  const dir=onDisk?mkdtempSync(join(tmpdir(),'falcon-registry-')):null;
  const path=dir?join(dir,'data','registry.db'):':memory:';
  let current=createRegistry(path);
  t.after(()=>{
    current.close();
    if(dir)rmSync(dir,{recursive:true,force:true});
  });
  return {path,db:current,reopen(){current.close();current=createRegistry(path);return current}};
}

test('the game list imports once, keeps custom rules and honors removals after a restart',t=>{
  const {db,path}=registry(t,true);
  const existing=db.addRule('word','Free Nitro','Owner rule');
  db.addRule('word','FOG.BOUND');
  db.close();
  const first=createRegistry(path,restrictedWords);
  const rules=first.dashboard().rules;
  assert.equal(rules.length,restrictedWords.length+1);
  assert.deepEqual(rules.find(r=>r.id===existing.id),existing);
  assert.ok(first.blocked('low fog.bound ahead'));
  assert.ok(!first.blocked('low fogXbound ahead'));
  assert.ok(first.blocked('D1sc0rd.gg/test'));
  const invite=rules.find(r=>r.value==='discord.gg');
  assert.ok(first.removeRule(invite.id));
  assert.ok(!first.blocked('discord.gg/test'));
  first.close();
  const second=createRegistry(path,restrictedWords);
  t.after(()=>second.close());
  assert.equal(second.dashboard().rules.length,rules.length-1);
  assert.equal(second.blocked('discord.gg/test'),false);
  assert.ok(second.blocked('Free Nitro'));
  assert.ok(second.blocked('Claim your prize'));
  assert.ok(!second.blocked('Cockpit glass clear. Glacier Pass at 500 knots.'));
});

test('a restart closes orphaned rooms and seats, preserving historical records without bearer data',t=>{
  const {db,reopen,path}=registry(t,true);
  const r={...room(),pin:'7385',password:'private-room-password'};
  const host={...pilot,key:'membership-secret',token:'private-access-key'};
  const identity={...visitor,cookie:'browser-secret',password:'admin-password'};
  db.openRoom(r);db.join(r,host,identity);
  const msg=db.chat(r,host,'Ready',false);
  const secrets=[r.pin,r.password,host.key,host.token,identity.cookie,identity.password];
  for(const entry of readdirSync(dirname(path))){
    const bytes=readFileSync(join(dirname(path),entry));
    for(const value of secrets)assert.ok(!bytes.includes(value));
  }
  if(process.platform!=='win32')assert.equal(statSync(path).mode&0o077,0);
  const restarted=reopen();
  const view=restarted.dashboard();
  assert.deepEqual(view.summary.servers,{total:1,today:1,active:0,banned:0});
  assert.equal(view.servers[0].private,true);
  assert.equal(view.servers[0].reason,'restart');
  assert.equal(view.players[0].reason,'restart');
  assert.equal(view.players[0].leftAt,view.servers[0].closedAt);
  assert.deepEqual(view.chat,[msg]);
  assert.deepEqual(restarted.history(r.code),[]);
  const fresh=room();
  restarted.openRoom(fresh);restarted.join(fresh,pilot,visitor);
  assert.deepEqual(restarted.history(fresh.code),[]);
  assert.equal(restarted.dashboard().summary.servers.total,2);
});

test('identity lookup returns only the latest name for an exact persistent ID, including offline pilots',t=>{
  const {db,reopen}=registry(t,true),r=room();
  db.openRoom(r);db.join(r,pilot,visitor);
  assert.deepEqual(db.findUser(visitor.user),{user:visitor.user,name:pilot.name});
  db.leave(r,pilot);db.join(r,other,visitor);db.leave(r,other);
  db.join(r,pilot,{...visitor,user:'another'});
  for(const value of [null,'',visitor.user.toUpperCase(),pilot.id,other.name])assert.equal(db.findUser(value),null);
  assert.deepEqual(reopen().findUser(visitor.user),{user:visitor.user,name:other.name});
});

test('moderation events survive restart, newest first, without serializing authentication data',t=>{
  const {db,reopen,path}=registry(t,true);
  assert.deepEqual(db.dashboard().audit,[]);
  for(let n=0;n<200;n++)db.audit('Moderator','room limit',String(n));
  db.audit('Moderator','access change',{token:'object-credential'});
  db.audit('Moderator','access change','password=secret-credential');
  db.audit('Moderator','access change','Bearer bearer-credential');
  db.audit('Moderator','promote',visitor.user);
  const log=reopen().dashboard().audit;
  assert.equal(log.length,200);
  assert.ok(Number.isSafeInteger(log[0].at));
  assert.deepEqual(log[0],{at:log[0].at,actor:'Moderator',action:'promote',detail:visitor.user});
  assert.deepEqual(log.slice(1,5).map(x=>x.detail),['[redacted]','[redacted]','','199']);
  for(const entry of readdirSync(dirname(path))){
    assert.ok(!readFileSync(join(dirname(path),entry)).includes('-credential'));
  }
});

test('a repeated room code never exposes old chat or lets old disconnects close the new room',t=>{
  const {db}=registry(t),a=room(),b=room();
  db.openRoom(a);db.join(a,pilot,visitor);db.chat(a,pilot,'Old room');
  assert.equal(db.closeRoom(a,'closed by owner'),true);
  assert.equal(db.closeRoom(a),false);
  db.openRoom(b);db.join(b,pilot,visitor);
  const notice=db.chat(b,{name:'Moderator',id:'moderator'},'Welcome');
  assert.equal(db.leave(a,pilot),false);assert.equal(db.closeRoom(a),false);
  assert.throws(()=>db.chat(a,pilot,'Stale room'),bad);
  assert.deepEqual(db.history(b.code),[notice]);
  assert.equal(db.dashboard().servers[0].active,1);
  assert.equal(db.leave(b,pilot,'exited'),true);
  assert.equal(db.leave(b,pilot,'again'),false);
  assert.equal(db.dashboard().players[0].reason,'exited');
});

test('history filters team and blocked messages before applying the chronological window',t=>{
  const {db}=registry(t),r=room();
  db.openRoom(r);db.join(r,pilot,visitor);db.join(r,other,{user:'person-02'});
  const global=db.chat(r,pilot,'All pilots',false,'global','blue');
  const b=db.chat(r,pilot,'Blue only',false,'team','blue');
  const a=db.chat(r,other,'Red only',false,'team','red');
  const hidden=db.chat(r,other,'Abuse',true);
  const notice=db.chat(r,{name:'Moderator',id:'moderator'},'Stand by');
  assert.equal(global.team,'');assert.equal(global.channel,'global');
  assert.deepEqual(db.history(r.code,2,'blue'),[b,notice]);
  assert.deepEqual(db.history(r.code,3,'red'),[global,a,notice]);
  assert.deepEqual(db.history(r.code,5),[global,notice]);
  assert.deepEqual(db.history(r.code,10,'bogus'),[global,notice]);
  assert.deepEqual(db.history(r.code,0),[]);
  assert.deepEqual(db.history('OTHER'),[]);
  assert.throws(()=>db.chat(r,pilot,'Missing team',false,'team'),bad);
  assert.throws(()=>db.chat(r,pilot,'Invalid channel',false,'private','blue'),bad);
  const {chat,summary}=db.dashboard();
  assert.deepEqual(chat,[notice,hidden,a,b,global]);
  assert.deepEqual(summary.chat,{total:5,today:5,blocked:1,blockedToday:1});
  for(const msg of chat)for(const k of ['ip','agent','user','region'])assert.ok(!(k in msg));
});

test('unique pilots, connections and UTC activity have independent counts',t=>{
  let clock=Date.UTC(2026,9,23,23,59,59);
  t.mock.method(Date,'now',()=>clock);
  const {db}=registry(t),r=room();
  db.openRoom(r);db.join(r,pilot,visitor);
  db.chat(r,pilot,'Yesterday',true);
  clock+=2000;
  db.leave(r,pilot,'reconnecting');db.join(r,other,visitor);
  db.chat(r,other,'Today');
  const {summary,connections,servers,players}=db.dashboard();
  assert.deepEqual(summary.servers,{total:1,today:0,active:1,banned:0});
  assert.deepEqual(summary.players,{total:1,today:1,active:1});
  assert.deepEqual(summary.connections,{total:2,today:1,active:1});
  assert.deepEqual(summary.chat,{total:2,today:1,blocked:1,blockedToday:0});
  assert.equal(servers[0].players,2);assert.equal(servers[0].active,1);
  assert.equal(connections[0].leftAt,null);assert.equal(connections[1].leftAt,clock);
  assert.equal(connections[0].agent,visitor.agent);assert.equal(connections[0].region,'GB');
  assert.equal(connections[0].ip,visitor.ip);assert.equal(connections[0].user,visitor.user);
  for(const p of players)assert.ok(!('ip' in p||'region' in p||'agent' in p));
});

test('persistent rules normalize network and region values, match exact server titles and literal words',t=>{
  const {db,reopen}=registry(t,true);
  const server=db.addRule('server','North Coast','Retired');
  db.addRule('user','CaseSensitive','Suspended');
  const region=db.addRule('region','gb','Unavailable');
  db.addRule('ip','2001:0db8:0:0:0:0:0:1','Address');
  db.addRule('ip','192.0.2.6','Other address');
  db.addRule('word','FOG.BOUND');
  const updated=db.addRule('server',' north coast ','Do not reuse');
  assert.equal(updated.id,server.id);
  const s=reopen();
  assert.equal(s.check({user:'CaseSensitive'}),'Suspended');
  assert.equal(s.check({user:'casesensitive'}),'');
  assert.equal(s.check({ip:'2001:db8::1'}),'Address');
  assert.equal(s.check({ip:'::ffff:192.0.2.6'}),'Other address');
  assert.equal(s.check({region:'GB'}),'Unavailable');
  assert.equal(s.check({title:'NORTH COAST'}),'Do not reuse');
  assert.equal(s.check({server:'North Coast'}),'Do not reuse');
  assert.equal(s.check({title:'North Coast training'}),'');
  assert.equal(s.dashboard().summary.servers.banned,1);
  assert.equal(s.blocked('low fog.\u200bbound ahead'),true);
  assert.equal(s.blocked('low fogXbound ahead'),false);
  assert.ok(s.removeRule(region.id));assert.ok(!s.removeRule(region.id));
  assert.equal(s.check({region:'GB'}),'');
  s.addRule('server','JET123');assert.ok(s.check({code:'jet123'}));
  for(const [type,value] of [['user',' '],['ip','localhost'],['word','\u200b'],['server','A'.repeat(33)],
      ['unknown','abc'],['__proto__','test'],['user',{}]])assert.throws(()=>s.addRule(type,value),bad);
  assert.throws(()=>s.addRule('word','x','a'.repeat(161)),bad);
  assert.throws(()=>s.removeRule('1 OR 1=1'),bad);
  const again=reopen();
  assert.equal(again.check({region:'GB'}),'');
  assert.equal(again.dashboard().rules.length,6);
});

test('the persisted room limit distinguishes an unset limit from a deliberate zero',t=>{
  const {db,reopen}=registry(t,true);
  assert.equal(db.getLimit(),null);
  assert.equal(db.setLimit(0),0);
  const again=reopen();
  assert.equal(again.getLimit(),0);assert.equal(again.setLimit(128),128);
  for(const n of [null,undefined,-1,129,12.5,NaN,'32'])assert.throws(()=>again.setLimit(n),bad);
  assert.equal(reopen().getLimit(),128);
});

test('recent history stays bounded without hiding older active pilots',t=>{
  const {db}=registry(t),r=room();
  db.openRoom(r);db.join(r,pilot,visitor);
  for(let i=0;i<205;i++){
    db.join(r,other,{user:'repeat'});db.chat(r,other,'Turn '+i);db.leave(r,other);
  }
  const data=db.dashboard();
  assert.equal(data.connections.length,201);assert.equal(data.players.length,201);
  assert.equal(data.players.at(-1).name,pilot.name);
  assert.equal(data.chat.length,200);assert.equal(data.chat[0].text,'Turn 204');
  assert.equal(data.summary.chat.total,205);assert.equal(data.summary.players.total,2);
  assert.equal(db.history(r.code,1000).length,200);
});
