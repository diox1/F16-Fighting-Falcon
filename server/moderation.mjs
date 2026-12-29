import {createHash,randomBytes} from 'node:crypto';
import {readFileSync} from 'node:fs';

function fail(status,message){throw Object.assign(new Error(message),{status})}
function cleanText(value){
  if(typeof value!=='string')fail(400,'Enter a message.');
  const text=value.normalize('NFC').replace(/\s+/gu,' ').trim();
  if(text.length>240||!/[\p{L}\p{N}\p{P}\p{S}]/u.test(text)||/[\p{Cc}\u202a-\u202e\u2066-\u2069]/u.test(text))fail(400,'Enter a message of up to 240 characters.');
  return text;
}

// Share one rolling window between Team and Global. Keep only delivered
// lines, so rejected retries cannot prolong a pilot's wait. A seat lasts
// across stream reconnects and drops out of this map when the pilot leaves.
const recent=new WeakMap();
function spam(player,text){
  const now=Date.now();
  const normalized=text.normalize('NFKC').toLowerCase();
  const key=normalized.replace(/[^\p{L}\p{N}]/gu,'')||normalized.replace(/[\p{Cf}\s]/gu,'');
  const lines=(recent.get(player)||[]).filter(line=>now-line.at<6000);
  // Two identical tactical calls are useful. Ignore punctuation variants
  // and cap bursts of different lines at four every two seconds.
  if(lines.filter(line=>line.key===key).length>=2||
    lines.filter(line=>now-line.at<2000).length>=4)return true;
  lines.push({key,at:now});
  recent.set(player,lines);
  return false;
}

// A browser identifier is distinct from a pilot's bearer credential. Neither
// secret is returned on the moderator dashboard or stored in SQLite.
const fingerprint=id=>createHash('sha256').update(id).digest('hex');
const browserId=req=>req.headers.cookie?.match(/(?:^|;\s*)falcon-id=([\w-]{32})(?:;|$)/)?.[1];
export function visitor(req,res,ip,region){
  const id=browserId(req)||randomBytes(24).toString('base64url');
  // Migrate returning pilots' old path-scoped cookie on the next admission.
  res.setHeader('Set-Cookie',[
    'falcon-id='+id+'; Path=/; Max-Age=31536000; HttpOnly; Secure; SameSite=Strict',
    'falcon-id=; Path=/multiplayer/; Max-Age=0; HttpOnly; Secure; SameSite=Strict'
  ]);
  return {ip,region:region(ip),agent:(req.headers['user-agent']||'').slice(0,512),user:fingerprint(id)};
}

const assets=new Map([
  ['/admin',['index.html','text/html']],['/admin/',['index.html','text/html']],
  ['/admin/admin.css',['admin.css','text/css']],['/admin/admin.js',['admin.js','text/javascript']]
]);

import {siteTags} from './tags.mjs';
export function moderation({registry,auth,rooms,remove,closeRoom,write,read,json,limit,pressure}){
  const operator={name:'Moderator',id:'moderator'};
  function chat(room,player,value,channel='global'){
    const text=cleanText(value);
    if(channel!=='global'&&channel!=='team')fail(400,'Choose Global or Team.');
    const team=channel==='team'?player.team:'';
    const blocked=player!==operator&&registry.blocked(text);
    const flooding=player!==operator&&!blocked&&spam(player,text);
    const message=registry.chat(room,player,text,blocked||flooding,channel,team);
    if(blocked)fail(400,'Blocked by room moderation.');
    if(flooding)fail(429,'Please slow down and avoid repeating messages.');
    const line=JSON.stringify({type:'chat',message})+'\n';
    for(const p of room.players.values())if(!team||p.team===team)write(p,line);
  }

  function action(body,session){
    const {action,type,value,id,code,pilot,reason=''}=body;
    if(action==='promote'||action==='revoke'){
      if(!session.owner)fail(403,'Only the owner can manage administrators.');
      if(action==='promote'){
        const target=typeof value==='string'&&registry.findUser(value);
        if(!target)fail(404,'Choose a pilot from the player list.');
        auth.promote(target.user,target.name);
      }else auth.revoke(id);
    }else if(action==='limit'){
      if(!Number.isInteger(value)||value<0||value>128)fail(400,'Choose a room limit from 0 to 128.');
      registry.setLimit(value);
    }else if(action==='remove'){
      if(!Number.isSafeInteger(id)||!registry.removeRule(id))fail(404,'Rule not found.');
    }else if(action==='add'){
      if(typeof value!=='string'||typeof reason!=='string'||reason.length>160)fail(400,'Check the rule and its reason.');
      registry.addRule(type,value,reason);
      if(type==='word')return;
      for(const room of rooms.values()){
        const closed=registry.check({title:room.title,code:room.code});
        if(closed&&!room.players.size)closeRoom(room,'Server blocked by a moderator.');
        for(const p of room.players.values()){
          if(closed)remove(p,'Server blocked by a moderator.');
          else if(registry.check(p.identity))remove(p,'Access restricted by a moderator.');
        }
      }
    }else{
      const room=rooms.get(code);
      if(!room)fail(404,'Room is no longer active.');
      if(action==='message')chat(room,operator,body.text);
      else if(action==='close'){
        if(!room.players.size)closeRoom(room,'Server closed by a moderator.');
        for(const p of room.players.values())remove(p,'Server closed by a moderator.');
      }else if(action==='kick'){
        const p=room.players.get(pilot);
        if(!p)fail(404,'Pilot has left the room.');
        remove(p,'Removed by a moderator.');
      }else fail(400,'Unknown moderation action.');
    }
  }

  async function portal(req,res,path,ip){
    if(!auth||!registry)fail(404,'Not found');
    res.setHeader('Referrer-Policy','no-referrer');
    res.setHeader('X-Frame-Options','DENY');
    res.setHeader('Permissions-Policy','camera=(), microphone=(), geolocation=()');
    res.setHeader('Cross-Origin-Resource-Policy','same-origin');
    res.setHeader('Cross-Origin-Opener-Policy','same-origin');
    res.setHeader('Content-Security-Policy',"default-src 'none'; script-src 'self'; style-src 'self'; font-src 'self'; img-src 'self' data:; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'");
    const file=assets.get(path),get=req.method==='GET',post=req.method==='POST';
    if(file&&(get||req.method==='HEAD')){
      const page=readFileSync(new URL('./portal/'+file[0],import.meta.url));
      res.writeHead(200,{'Content-Type':file[1]+'; charset=utf-8','Content-Length':page.length});
      return res.end(page);
    }
    if(get&&path==='/admin/api/access'){
      limit('access:'+ip,360);
      const key=browserId(req);
      const access=key?auth.access(fingerprint(key)):{pending:false,admin:false};
      return json(res,200,{pending:access.pending,admin:access.admin||!!auth.session(req)});
    }
    if(post&&path==='/admin/api/enroll'){
      limit('enroll:'+ip,6);
      const b=await read(req),key=browserId(req);
      if(!key)fail(403,'Use the invited browser.');
      const account=await auth.enroll(fingerprint(key),b.username,b.password);
      registry.audit(account.username,'enroll','Administrator invitation accepted');
      return json(res,200,{ok:true});
    }
    if(post&&path==='/admin/api/login'){
      limit('login:'+ip,8);
      const b=await read(req);
      if(typeof b.username==='string'&&b.username.length<=32)
        limit('account:'+fingerprint(b.username.trim().toLowerCase()),16);
      const {cookie,csrf,owner,username}=await auth.login(ip,b.username,b.password);
      registry.audit(username,'login','Admin session opened');
      res.setHeader('Set-Cookie',cookie);
      return json(res,200,{csrf,owner,username});
    }
    const session=auth.session(req);
    if(!session)fail(401,'Sign in required.');
    if(path==='/admin/api/tags'){
      if(!session.owner)fail(403,'Owner access required.');
      if(get)return json(res,200,registry.getTags());
      if(post){
        if(req.headers['x-flight-csrf']!==session.csrf)fail(403,'Session check failed.');
        limit('tags:'+ip,15);
        const tags=siteTags(await read(req,100000));
        if(!auth.session(req)?.owner)fail(401,'Sign in required.');
        registry.setTags(tags);
        registry.audit(session.username,'site tags','Updated analytics and custom scripts');
        return json(res,200,{ok:true});
      }
    }
    if(get&&path==='/admin/api/session')return json(res,200,session);
    if(get&&path==='/admin/api/feedback'){
      limit('feedback-list:'+ip,120);
      const query=new URLSearchParams(req.url.slice(path.length));
      return json(res,200,registry.listFeedback(Object.fromEntries(query)));
    }
    if(get&&path==='/admin/api/dashboard'){
      limit('dashboard:'+ip,180);
      const live=Array.from(rooms.values(),r=>({
        code:r.code,title:r.title,mode:r.mode,phase:r.phase,private:!!r.pin,
        players:Array.from(r.players.values(),p=>({id:p.id,name:p.name,...p.identity,team:p.team,admin:r.admin===p.id}))
      }));
      const data=registry.dashboard();
      if(session.owner)data.accounts=auth.accounts();
      else delete data.audit;
      return json(res,200,{...data,live,...pressure()});
    }
    if(post){
      if(req.headers['x-flight-csrf']!==session.csrf)fail(403,'Session check failed.');
      if(path==='/admin/api/logout'){
        res.setHeader('Set-Cookie',auth.logout(req));
        return json(res,200,{ok:true});
      }
      if(path==='/admin/api/feedback'){
        limit('feedback-review:'+ip,60);
        const body=await read(req,8192);
        if(!auth.session(req))fail(401,'Sign in required.');
        return json(res,200,{item:registry.updateFeedback(body,session.username)});
      }
      if(path==='/admin/api/action'){
        limit('admin:'+ip,90);
        const body=await read(req);
        if(!auth.session(req))fail(401,'Sign in required.');
        action(body,session);
        const detail=({message:body.code,close:body.code,kick:body.pilot,remove:body.id,
          add:body.type+' '+body.value,limit:body.value,promote:body.value,revoke:body.id})[body.action];
        registry.audit(session.username,body.action,String(detail??'').slice(0,128));
        return json(res,200,{ok:true});
      }
    }
    fail(404,'Not found');
  }
  return {portal,chat};
}
