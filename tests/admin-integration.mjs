// Exercise the real HTTP handlers against disposable local accounts and a
// temporary registry. Test credentials are never written to disk.
import test from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {randomBytes} from 'node:crypto';
import {createAdminAuth} from '../server/admin-auth.mjs';
import {createRegistry} from '../server/registry.mjs';
import {createMultiplayerServer} from '../server/index.mjs';

const credentials=username=>({username,password:'Test7!'+randomBytes(16).toString('hex')});
const endpoint='/admin/api/',rooms='/multiplayer/';
const draft={title:'North Coast',mode:'teams',name:'Falcon'};
const agent='Test Pilot/1.0';

async function fixture(t){
  const owner=credentials('FlightOwner');
  const admin=createAdminAuth(),registry=createRegistry(':memory:');
  await admin.bootstrap(owner.username,owner.password);
  const server=createMultiplayerServer({admin,registry,region:()=> 'GB',trustProxy:true,
    pressure:()=>({blocked:false}),admission:{spacingMs:0},ground:()=>0});
  server.listen(0,'127.0.0.1');
  await once(server,'listening');
  const base='http://127.0.0.1:'+server.address().port;
  t.after(async()=>{
    server.closeAllConnections?.();
    await new Promise(resolve=>server.close(resolve));
    registry.close?.();
    admin.close?.();
  });
  // fetch in Node has no cookie jar. Send just the cookie being exercised
  // so a pilot cannot accidentally inherit moderator credentials.
  async function request(path,{body,token,cookie,csrf,ip='192.0.2.1',origin}={}){
    const headers={'X-Real-IP':ip,'User-Agent':agent};
    if(origin)headers.Origin=origin;
    if(token)headers.Authorization='Bearer '+token;
    if(cookie)headers.Cookie=cookie;
    if(csrf)headers['X-Flight-CSRF']=csrf;
    if(body)headers['Content-Type']='application/json';
    const res=await fetch(base+path,{method:body?'POST':'GET',headers,
      body:body&&JSON.stringify(body),signal:AbortSignal.timeout(6500)});
    const text=await res.text();
    const set=res.headers.getSetCookie().find(header=>!header.includes('Max-Age=0'))||'';
    return {status:res.status,ok:res.ok,data:text?JSON.parse(text):null,set,cookie:set.split(';')[0]};
  }
  async function ok(path,options){
    const res=await request(path,options);
    assert.ok(res.ok,path+' returned '+res.status+' '+(res.data?.error||''));
    return res;
  }
  async function login(body=owner,options={}){
    const {data,set,cookie}=await ok(endpoint+'login',{body,...options});
    assert.ok(data.csrf&&cookie);
    assert.equal(data.username,body.username);
    return {cookie,csrf:data.csrf,owner:data.owner,set};
  }
  async function moderator(){
    const {cookie,csrf}=await login();
    const dashboard=async()=>(await ok(endpoint+'dashboard',{cookie})).data;
    const action=body=>ok(endpoint+'action',{body,cookie,csrf});
    const add=(type,value)=>action({action:'add',type,value,reason:'Integration test'});
    const remove=async type=>{
      const rule=(await dashboard()).rules.find(r=>r.type===type);
      assert.ok(rule,'missing rule for '+type);
      await action({action:'remove',id:rule.id});
    };
    return {dashboard,action,add,remove,cookie,csrf};
  }
  async function stream(pilot){
    const res=await fetch(base+rooms+'stream',{signal:AbortSignal.timeout(7000),
      headers:{Authorization:'Bearer '+pilot.token,'X-Real-IP':pilot.ip,'User-Agent':agent}});
    assert.equal(res.status,200);
    const reader=res.body.getReader(),decoder=new TextDecoder();
    const received=[];
    let pending='';
    async function through(predicate){
      while(true){
        const i=pending.indexOf('\n');
        if(i<0){
          const {done,value}=await reader.read();
          assert.ok(!done,'stream ended before expected message');
          pending+=decoder.decode(value,{stream:true});
          continue;
        }
        const line=pending.slice(0,i);pending=pending.slice(i+1);
        if(!line)continue;
        const event=JSON.parse(line);
        received.push(event);
        if(predicate(event))return event;
      }
    }
    await through(m=>m.room);
    return {received,through,chat:text=>through(e=>e.type==='chat'&&e.message.text===text)};
  }
  async function join(code,name,ip,cookie){
    const res=await ok(rooms+'join',{ip,cookie,body:{code,name}});
    return {...res.data,ip,cookie:res.cookie||cookie};
  }
  const chat=(p,text,channel='global')=>request(rooms+'chat',{token:p.token,ip:p.ip,body:{text,channel}});
  return {request,ok,login,moderator,stream,join,chat,owner};
}

test('password login issues an owner session and both moderation and logout require its CSRF token',async t=>{
  const {request,ok,login,owner:credentials}=await fixture(t);
  assert.equal((await request(endpoint+'dashboard')).status,401);
  assert.equal((await request(endpoint+'login',{body:credentials,origin:'https://example.invalid'})).status,403);
  const {cookie,csrf,set,owner}=await login();
  assert.equal(owner,true);
  for(const flag of [/HttpOnly/i,/SameSite=Strict/i,/; Secure/i,/Path=\/admin/i])assert.match(set,flag);
  assert.equal((await ok(endpoint+'session',{cookie})).data.csrf,csrf);
  const rule={action:'add',type:'word',value:'fogbound',reason:'Test'};
  for(const tag of [null,'invalid']){
    assert.equal((await request(endpoint+'action',{cookie,csrf:tag,body:rule})).status,403);
    assert.equal((await request(endpoint+'logout',{cookie,csrf:tag,body:{}})).status,403);
  }
  assert.equal((await request(endpoint+'action',{cookie,csrf,body:rule,origin:'https://example.invalid'})).status,403);
  assert.deepEqual((await ok(endpoint+'dashboard',{cookie})).data.rules,[]);
  await ok(endpoint+'logout',{cookie,csrf,body:{}});
  assert.equal((await request(endpoint+'dashboard',{cookie})).status,401);
});

test('login limits repeated rejected submissions to eight per source address',async t=>{
  const {request,owner}=await fixture(t);
  const body={username:owner.username,password:'Deliberately-invalid-test-input'};
  for(let i=0;i<8;i++){
    const denied=await request(endpoint+'login',{body});
    assert.equal(denied.status,401);
    assert.equal(denied.cookie,'');
  }
  const limited=await request(endpoint+'login',{body:owner});
  assert.equal(limited.status,429);
  assert.equal(limited.cookie,'');
});

test('only the invited player can enroll and only the owner can grant or revoke moderator access',async t=>{
  const {moderator,request,ok,login,join}=await fixture(t);
  const {dashboard,action,cookie:ownerCookie,csrf:ownerToken}=await moderator();
  const guest=credentials('HarborWatch');
  const pilot=await ok(rooms+'create',{body:draft});
  // The same browser must be able to send this cookie on /admin/api/.
  assert.match(pilot.set,/falcon-id=[^;]+;[^,]*Path=\/(?:;|$)/i);
  const other=await join(pilot.data.room.code,'Kite','192.0.2.5');
  const access=async cookie=>(await ok(endpoint+'access',{cookie})).data;
  const before=await dashboard(),players=before.live[0].players;
  const user=players.find(p=>p.id===pilot.data.id).user;
  assert.match(user,/^[0-9a-f]{64}$/);
  assert.deepEqual(await access(pilot.cookie),{pending:false,admin:false});
  const unknown=await request(endpoint+'action',{cookie:ownerCookie,csrf:ownerToken,
    body:{action:'promote',value:'f'.repeat(64)}});
  assert.ok([400,404].includes(unknown.status));
  await action({action:'promote',value:user});
  const invite=(await dashboard()).accounts.find(a=>a.user===user);
  assert.ok(invite.pending&&!invite.owner);
  assert.equal(invite.name,draft.name);
  assert.ok(invite.expiresAt>0);
  assert.equal((await access(pilot.cookie)).pending,true);
  assert.deepEqual(await access(other.cookie),{pending:false,admin:false});
  const enroll=(cookie,origin)=>request(endpoint+'enroll',{body:guest,cookie,origin});
  assert.equal((await enroll(other.cookie)).status,403);
  assert.equal((await enroll(pilot.cookie,'https://example.invalid')).status,403);
  assert.deepEqual((await enroll(pilot.cookie)).data,{ok:true});
  assert.deepEqual(await access(pilot.cookie),{pending:false,admin:true});
  assert.equal((await enroll(pilot.cookie)).status,403);

  const {cookie,csrf,owner}=await login(guest,{cookie:pilot.cookie});
  assert.equal(owner,false);
  assert.equal((await access(cookie+'; '+pilot.cookie)).admin,true);
  await ok(endpoint+'dashboard',{cookie});
  const accounts=(await dashboard()).accounts;
  const member=accounts.find(a=>a.user===user);
  assert.equal(member.username,guest.username);
  assert.ok(!member.owner&&!member.pending);
  const founder=accounts.find(a=>a.owner&&a.username==='FlightOwner');
  assert.ok(founder);
  assert.ok(!JSON.stringify(accounts).includes(guest.password));
  assert.ok(accounts.every(a=>!('digest' in a)&&!('salt' in a)));
  assert.equal((await request(endpoint+'action',{cookie:ownerCookie,csrf:ownerToken,
    body:{action:'revoke',id:founder.id}})).status,403);
  const next=players.find(p=>p.id===other.id);
  for(const body of [{action:'promote',value:next.user},{action:'revoke',id:member.id}])
    assert.equal((await request(endpoint+'action',{cookie,csrf,body})).status,403);
  assert.equal((await access(other.cookie)).pending,false);
  await action({action:'revoke',id:member.id});
  assert.equal((await request(endpoint+'dashboard',{cookie})).status,401);
  assert.equal((await request(endpoint+'login',{body:guest,cookie:pilot.cookie})).status,401);
  assert.deepEqual(await access(pilot.cookie),{pending:false,admin:false});
});

test('team chat stays private live and on reconnect, blocked messages stay out of the public stream',async t=>{
  const {moderator,ok,request,join,stream,chat}=await fixture(t);
  const {dashboard,action,add,remove}=await moderator();
  const lead=(await ok(rooms+'create',{body:draft})).data,code=lead.room.code;
  const red=await join(code,'Raven','192.0.2.2'),blue=await join(code,'Kite','192.0.2.3');
  assert.equal(blue.room.players.find(p=>p.id===red.id).team,'red');
  assert.equal(blue.room.players.find(p=>p.id===blue.id).team,'blue');
  const a=await stream(blue),b=await stream(red);
  assert.equal((await request(rooms+'chat',{body:{text:'No pilot',channel:'global'}})).status,401);
  assert.deepEqual((await chat(lead,'Blue flight plan','team')).data,{ok:true});
  await add('word','fogbound');
  assert.equal((await chat(blue,'Field fogbound')).status,400);
  assert.deepEqual((await chat(red,'Tower ready')).data,{ok:true});
  // A global message is a barrier on both ordered streams. No sleeps or
  // timing assumptions are needed to check the preceding private message.
  await Promise.all([a.chat('Tower ready'),b.chat('Tower ready')]);
  const sent=s=>s.received.filter(e=>e.type==='chat').map(e=>e.message.text);
  assert.ok(sent(a).includes('Blue flight plan'));
  assert.ok(!sent(b).includes('Blue flight plan'));
  for(const s of [a,b])assert.ok(!sent(s).includes('Field fogbound'));
  const again=await stream(red);
  const history=(await again.through(e=>e.type==='history')).messages.map(m=>m.text);
  assert.ok(history.includes('Tower ready')&&!history.includes('Blue flight plan')&&!history.includes('Field fogbound'));
  await action({action:'message',code,text:'Moderator check'});
  const notice=await again.chat('Moderator check');
  assert.equal(notice.message.pilot,'moderator');
  assert.equal(notice.message.name,'Moderator');
  assert.ok((await dashboard()).chat.some(m=>m.text==='Field fogbound'&&m.blocked));
  await remove('word');
  assert.equal((await chat(lead,'Field fogbound')).status,200);
});

test('dashboard exposes connection details only to the operator, and a user ban follows the pilot cookie',async t=>{
  const {moderator,ok,request,join}=await fixture(t);
  const {dashboard,action,add,remove}=await moderator();
  const host=(await ok(rooms+'create',{body:draft})).data,code=host.room.code;
  const guest=await join(code,'Raven','192.0.2.12');
  assert.ok(guest.cookie);
  const data=await dashboard();
  for(const k of ['players','connections','servers','rules','chat'])assert.ok(Array.isArray(data[k]),k);
  assert.ok(data.summary);
  const pilot=data.live.find(r=>r.code===code).players.find(p=>p.id===guest.id);
  assert.equal(pilot.name,'Raven');assert.equal(pilot.region,'GB');
  assert.equal(pilot.agent,agent);assert.equal(pilot.ip,guest.ip);assert.ok(pilot.user);
  const listing=(await ok(rooms+'list')).data;
  for(const secret of [guest.ip,pilot.user,agent,guest.token])
    assert.ok(!JSON.stringify([listing,guest.room]).includes(secret));
  assert.equal((await request(endpoint+'dashboard',{token:host.token})).status,401);
  await action({action:'kick',code,pilot:guest.id,reason:'Seat removed'});
  assert.equal((await request(rooms+'chat',{body:{text:'Still here',channel:'global'},token:guest.token})).status,401);
  await add('user',pilot.user);
  const replay={body:{code,name:'New name'},ip:'192.0.2.13',cookie:guest.cookie};
  assert.equal((await request(rooms+'join',replay)).status,403);
  await remove('user');
  const back=await join(code,replay.body.name,replay.ip,guest.cookie);
  const restored=(await dashboard()).live.find(r=>r.code===code).players.find(p=>p.id===back.id);
  assert.equal(restored.user,pilot.user);
  await action({action:'close',code,reason:'End session'});
  assert.deepEqual((await ok(rooms+'list')).data.rooms,[]);
  assert.equal((await request(rooms+'leave',{body:{},token:back.token})).status,401);
});

test('IP, region and server-title rules gate new rooms and can be lifted',async t=>{
  const {moderator,request,ok}=await fixture(t);
  const {add,remove}=await moderator();
  const ip='192.0.2.51',create=()=>request(rooms+'create',{body:draft,ip});
  for(const [type,value] of [['ip',ip],['region','GB'],['server',draft.title]]){
    await add(type,value);
    assert.equal((await create()).status,403,type);
    assert.deepEqual((await ok(rooms+'list')).data.rooms,[]);
    await remove(type);
  }
  assert.equal((await create()).status,200);
});

test('a zero room limit protects active flights and queues creators until capacity is raised',async t=>{
  const {moderator,request,ok,join,chat}=await fixture(t);
  const {dashboard,action}=await moderator();
  const host=(await ok(rooms+'create',{body:draft})).data;
  const guest=await join(host.room.code,'Wing','192.0.2.9');
  await ok(rooms+'start',{token:host.token,body:{match:host.room.match}});
  await action({action:'limit',value:0});
  const paused=await dashboard();
  assert.equal(paused.capacity.maxRooms,0);
  assert.equal(paused.capacity.queued,0);
  assert.equal(paused.live[0].phase,'playing');
  assert.equal(paused.live[0].players.length,2);
  assert.equal((await chat(guest,'Still flying')).status,200);
  const pending=await request(rooms+'create',{body:{name:'New lead',title:'East Coast'}});
  assert.equal(pending.status,202);assert.equal(pending.data.queue.reason,'rooms');
  const claim={token:pending.data.queue.token,body:{}};
  assert.equal((await dashboard()).capacity.queued,1);
  await action({action:'limit',value:1});
  assert.equal((await request(rooms+'claim',claim)).status,409);
  await action({action:'limit',value:2});
  assert.ok((await ok(rooms+'wait',claim)).data.queue.ready);
  assert.equal((await ok(rooms+'claim',claim)).data.room.title,'East Coast');
  const active=await dashboard();
  assert.equal(active.capacity.maxRooms,2);
  assert.equal(active.capacity.queued,0);
  assert.equal(active.live.length,2);
  assert.equal(active.live.find(r=>r.code===host.room.code).phase,'playing');
});

test('site tags are opt-in and saved only by the operator with CSRF',async t=>{
  const {request,ok,login}=await fixture(t);
  const url=endpoint+'tags',published=rooms+'site-tags';
  const empty={measurementId:'',header:'',footer:''};
  assert.deepEqual((await ok(published)).data,empty);
  assert.equal((await request(url)).status,401);
  const {cookie,csrf}=await login();
  const body={measurementId:'G-AB01234567',header:'<script async src="https://example.org/tag.js"></script>',footer:'<script>window.loaded=true</script>'};
  assert.equal((await request(url,{cookie,body})).status,403);
  await ok(url,{cookie,csrf,body});
  assert.deepEqual((await ok(url,{cookie})).data,body);
  for(const header of ['<div></div>','<script src="http://example.org/1.js"></script>','<script onload="f()"></script>','🔥'.repeat(2200)]){
    assert.equal((await request(url,{cookie,csrf,body:{...body,header}})).status,400);
  }
  assert.deepEqual((await ok(published)).data,body);
  await ok(url,{cookie,csrf,body:empty});
  assert.deepEqual((await ok(published)).data,empty);
});
