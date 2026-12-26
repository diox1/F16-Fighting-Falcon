import {DatabaseSync} from 'node:sqlite';
import {randomBytes,scrypt,timingSafeEqual} from 'node:crypto';
import {promisify} from 'node:util';
import {openSync,closeSync,fchmodSync,statSync,constants} from 'node:fs';

const derive=promisify(scrypt);
// Limit simultaneous 128 MiB derivations to protect the flight simulation.
const cost={N:131072,r:8,p:1,maxmem:160*1024*1024};
const sessionMs=30*60_000,inviteMs=24*60*60_000;
const cookieName='__Secure-falcon-admin';
const cookie=(key,age)=>cookieName+'='+key+'; Path=/admin; Secure; HttpOnly; SameSite=Strict; Max-Age='+age;
const nonce=()=>randomBytes(32).toString('base64url');
function fail(status,message){throw Object.assign(new Error(message),{status})}
const validUser=s=>typeof s==='string'&&/^[a-f0-9]{64}$/i.test(s);
const validLogin=s=>typeof s==='string'&&/^[A-Za-z0-9._-]{3,32}$/.test(s);
function validPassword(s){
  if(typeof s!=='string'||s.length>256||!s.isWellFormed())return false;
  const n=Array.from(s).length;
  return n>=14&&n<=128;
}
function validate(username,password){
  if(!validLogin(username))fail(400,'Use 3–32 letters, numbers, dots, underscores or hyphens.');
  if(!validPassword(password))fail(400,'Use a password of 14–128 characters.');
}
function sessionKey(req){
  const header=req.headers?.cookie;
  if(typeof header!=='string')return null;
  let key=null;
  for(const pair of header.split(';')){
    const field=pair.trim();
    if(!field.startsWith(cookieName+'='))continue;
    if(key!==null)return null;
    key=field.slice(cookieName.length+1);
  }
  return key;
}
function account(row){
  return {id:row.id,user:row.user,name:row.name,username:row.username,
    owner:!!row.owner,pending:row.username===null,expiresAt:row.expiresAt};
}

export function createAdminAuth({path=':memory:'}={}){
  if(path!==':memory:'){
    const fd=openSync(path,constants.O_CREAT|constants.O_RDWR|constants.O_NOFOLLOW,0o600);
    try{if((statSync(path).mode&0o777)!==0o600)fchmodSync(fd,0o600)}finally{closeSync(fd)}
  }
  const db=new DatabaseSync(path);
  db.exec(`PRAGMA secure_delete=ON;
    PRAGMA busy_timeout=2000;
    CREATE TABLE IF NOT EXISTS admin_accounts (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user TEXT UNIQUE,
      name TEXT NOT NULL,
      username TEXT COLLATE NOCASE UNIQUE,
      owner INTEGER NOT NULL DEFAULT 0,
      expiresAt INTEGER,
      salt BLOB, digest BLOB,
      CHECK ((owner=1 AND user IS NULL AND username IS NOT NULL) OR (owner=0 AND user IS NOT NULL)),
      CHECK ((username IS NULL AND expiresAt IS NOT NULL AND salt IS NULL AND digest IS NULL)
          OR (username IS NOT NULL AND expiresAt IS NULL AND salt IS NOT NULL AND digest IS NOT NULL))
    ) STRICT;
    CREATE UNIQUE INDEX IF NOT EXISTS single_owner ON admin_accounts(owner) WHERE owner=1;`);
  const fields='id,user,name,username,owner,expiresAt';
  const byId=db.prepare('SELECT '+fields+' FROM admin_accounts WHERE id=?');
  const byUser=db.prepare('SELECT id,username FROM admin_accounts WHERE user=?');
  const credentials=db.prepare('SELECT id,salt,digest FROM admin_accounts WHERE username=?');
  const expire=db.prepare('DELETE FROM admin_accounts WHERE expiresAt<=?');
  const sessions=new Map(),dummy={salt:randomBytes(32),digest:randomBytes(32)};
  let active=0,closed=false;
  async function hash(password,salt){
    if(closed||active>=2)fail(503,'Admin sign-in is busy. Try again shortly.');
    active++;
    try{
      const digest=await derive(password,salt,32,cost);
      if(closed)fail(503,'Admin sign-in is unavailable.');
      return digest;
    }finally{active--}
  }
  async function bootstrap(username,password){
    if(db.prepare('SELECT 1 FROM admin_accounts LIMIT 1').get())fail(409,'An owner already exists.');
    validate(username,password);
    const salt=randomBytes(32),digest=await hash(password,salt);
    // Recheck emptiness in the write itself, after yielding to scrypt.
    const row=db.prepare(`INSERT INTO admin_accounts(name,username,owner,salt,digest)
      SELECT ?,?,1,?,? WHERE NOT EXISTS (SELECT 1 FROM admin_accounts)
      RETURNING `+fields).get(username,username,salt,digest);
    if(!row)fail(409,'An owner already exists.');
    return account(row);
  }
  function promote(user,name){
    if(!validUser(user)||typeof name!=='string'||!name.trim()||name.length>64||/[\x00-\x1f\x7f]/.test(name))
      fail(400,'Invalid pilot identity.');
    const now=Date.now();expire.run(now);
    const row=db.prepare(`INSERT OR IGNORE INTO admin_accounts(user,name,expiresAt)
      SELECT ?,?,? WHERE EXISTS (SELECT 1 FROM admin_accounts WHERE owner=1)
      RETURNING `+fields).get(user.toLowerCase(),name.trim(),now+inviteMs);
    if(!row)fail(409,'Cannot invite this pilot.');
    return account(row);
  }
  function access(user){
    expire.run(Date.now());
    const row=validUser(user)&&byUser.get(user.toLowerCase());
    return {pending:!!row&&row.username===null,admin:!!row&&row.username!==null};
  }
  async function enroll(user,username,password){
    const missing=()=>fail(403,'This invitation is missing or has expired.');
    if(!validUser(user))missing();
    user=user.toLowerCase();
    expire.run(Date.now());
    const invite=byUser.get(user);
    if(!invite||invite.username!==null)missing();
    validate(username,password);
    const salt=randomBytes(32),digest=await hash(password,salt);
    // A revoked invitation may have been reissued to this browser while
    // the password was hashing. Only the original row can be claimed.
    const now=Date.now();
    const row=db.prepare(`UPDATE OR IGNORE admin_accounts SET username=?,salt=?,digest=?,expiresAt=NULL
      WHERE id=? AND user=? AND expiresAt>? RETURNING `+fields).get(username,salt,digest,invite.id,user,now);
    if(!row){
      if(!(byId.get(invite.id)?.expiresAt>now))missing();
      fail(409,'Choose a different username.');
    }
    return account(row);
  }
  function accounts(){
    expire.run(Date.now());
    return db.prepare('SELECT '+fields+' FROM admin_accounts ORDER BY id').all().map(account);
  }
  function revoke(id){
    if(!Number.isSafeInteger(id)||id<1)fail(400,'Invalid account.');
    if(!db.prepare('DELETE FROM admin_accounts WHERE id=? AND owner=0').run(id).changes){
      if(byId.get(id)?.owner)fail(403,'The owner cannot be removed.');
      fail(404,'Account not found.');
    }
    for(const [key,item] of sessions)if(item.id===id)sessions.delete(key);
    return true;
  }
  async function login(ip,username,password){
    // Request throttling is by IP at the router. Unknown names still
    // perform the same derivation and fixed-size comparison.
    const row=credentials.get(validLogin(username)?username:'')||dummy;
    const valid=validPassword(password);
    const digest=await hash(valid?password:'',row.salt);
    const match=timingSafeEqual(digest,row.digest);
    const current=byId.get(row.id||0);
    if(!valid||!match||!current)fail(401,'Incorrect username or password.');
    const now=performance.now(),key=nonce(),csrf=nonce();
    for(const [k,item] of sessions){
      if(item.until>now&&sessions.size<64)break;
      sessions.delete(k);
    }
    sessions.set(key,{id:row.id,csrf,until:now+sessionMs});
    return {cookie:cookie(key,sessionMs/1000),csrf,owner:!!current.owner,username:current.username};
  }
  function session(req){
    const key=sessionKey(req),item=sessions.get(key);
    if(!item)return null;
    const row=byId.get(item.id);
    if(!row||performance.now()>=item.until){sessions.delete(key);return null}
    return {csrf:item.csrf,owner:!!row.owner,username:row.username};
  }
  function logout(req){
    sessions.delete(sessionKey(req));
    return cookie('',0);
  }
  function close(){
    if(closed)return;
    closed=true;sessions.clear();db.close();
  }
  return {bootstrap,promote,access,enroll,accounts,revoke,login,session,logout,close};
}
