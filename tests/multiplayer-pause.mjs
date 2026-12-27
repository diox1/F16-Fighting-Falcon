import test from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {setTimeout as wait} from 'node:timers/promises';
import {createMultiplayerServer} from '../server/index.mjs';
import {createRegistry} from '../server/registry.mjs';
import {unpackFrame} from '../dist/multiplayer-client.js';

// Use separate bearer sessions and real HTTP streams. In particular, the
// second pilot must learn of pauses without making a command or polling.
async function setup(t,options={}){
  const registry=createRegistry(':memory:');
  const server=createMultiplayerServer({ground:()=>0,pressure:()=>({blocked:false}),
    registry,buildId:'dev',patchFile:null,...options});
  server.listen(0,'127.0.0.1');
  await once(server,'listening');
  const root='http://127.0.0.1:'+server.address().port+'/multiplayer/';
  t.after(async()=>{
    server.closeAllConnections();
    await new Promise(resolve=>server.close(resolve));
    registry.close();
  });
  const auth=p=>p?{Authorization:'Bearer '+p.token}:{};
  async function post(action,p,body={},expected=200){
    const res=await fetch(root+action,{method:'POST',
      headers:{'Content-Type':'application/json',...auth(p)},body:JSON.stringify(body)});
    const data=res.status===204?{}:await res.json();
    assert.equal(res.status,expected,action+' returned '+res.status+' '+(data.error??''));
    return data;
  }
  async function listen(p,compact=false){
    const stream=await fetch(root+'stream',{headers:{...auth(p),...(compact&&{'X-Falcon-Frames':'compact-1'})},
      signal:AbortSignal.timeout(12000)});
    assert.equal(stream.status,200);
    const reader=stream.body.pipeThrough(new TextDecoderStream()).getReader();
    let pending='';
    async function next(accept){
      for(;;){
        const index=pending.indexOf('\n');
        if(index<0){
          const chunk=await reader.read();
          assert.equal(chunk.done,false,'Stream closed unexpectedly');
          pending+=chunk.value;
          continue;
        }
        const line=pending.slice(0,index);pending=pending.slice(index+1);
        if(!line)continue;
        const msg=JSON.parse(line);
        if(msg.compact)msg.frame=unpackFrame(msg.compact);
        if(accept(msg))return msg;
      }
    }
    return {next,close:()=>reader.cancel(),
      room:async version=>(await next(m=>m.room?.version===version)).room,
      frame:async (accept=()=>true)=>(await next(m=>m.frame&&accept(m.frame))).frame};
  }
  const list=async()=>(await (await fetch(root+'list')).json()).rooms;
  return {post,listen,list};
}

const match={match:1};
const draft={name:'Host',title:'Pause trial',mode:'teams',scenario:'sea',separation:2000};
const join=(post,host,name='Wing')=>post('join',null,{name,code:host.room.code,pin:host.pin});
const state=({spawn:{pos,hdg,speed}})=>({...match,life:1,seq:1,pos,rot:hdg?[0,-1,0,0]:[0,0,0,1],
  speed,burner:0,gear:0,crashed:false});

test('host pause freezes a live missile, blocks gameplay, preserves chat and resumes both streams',async t=>{
  const {post,listen,list}=await setup(t);
  const host=await post('create',null,draft),wing=await join(post,host);
  for(const action of ['pause','resume']){
    await post(action,host,{match:0},409);
    await post(action,null,match,401);
  }
  const owner=await listen(host,true),guest=await listen(wing);
  const {room}=await post('start',host,{match:0});
  assert.equal(room.paused,false);
  await post('pause',host,{match:0},409);
  await post('pause',wing,{...match,admin:host.id},403);
  const [a,b]=room.players.map(state);
  await post('state',host,a,204);await post('state',wing,b,204);
  await owner.frame(f=>f.actors[0].lock===1);
  await post('fire',host,{...match,life:1,target:wing.id},204);
  const paused=(await post('pause',host,match)).room;
  assert.equal(paused.phase,'playing');assert.equal(paused.paused,true);
  assert.deepEqual(await owner.room(paused.version),paused);
  assert.deepEqual(await guest.room(paused.version),paused);
  const frozen=await owner.frame();
  assert.ok(frozen.shots.length===1&&frozen.actors[0].cooldown>0);
  assert.deepEqual(await guest.frame(),frozen);
  assert.deepEqual((await post('pause',host,match)).room,paused);
  const [listed]=await list();
  assert.equal(listed.paused,true);assert.equal(listed.phase,'playing');
  assert.equal(listed.admin,undefined);
  await post('resume',wing,match,403);
  await post('resume',host,{match:0},409);
  await post('state',host,{...a,seq:2,crashed:true},409);
  await post('state',wing,{...b,seq:2,speed:300},409);
  await post('fire',wing,{...match,life:1,target:host.id},409);
  await post('fire',wing,{...match,life:1,target:'base:bomb',pose:{...b,seq:3}},409);
  await post('configure',host,{...match,separation:8000},409);
  await post('chat',wing,{text:'Ready when you are',channel:'global'});
  const chat=await owner.next(m=>m.type==='chat');
  assert.equal(chat.message.text,'Ready when you are');
  // Leave the match paused for longer than the missile's remaining life.
  await wait(1450);
  const rejoined=await listen(wing);
  assert.deepEqual(await rejoined.room(paused.version),paused);
  assert.deepEqual(await rejoined.frame(),frozen);
  const resumed=(await post('resume',host,match)).room;
  assert.equal(resumed.paused,false);
  assert.deepEqual(await owner.room(resumed.version),resumed);
  assert.deepEqual(await rejoined.room(resumed.version),resumed);
  const first=await owner.frame();
  assert.ok(first.time>frozen.time&&first.time-frozen.time<=.201);
  assert.equal(first.shots.length,1);
  assert.deepEqual(await rejoined.frame(),first);
  await post('state',wing,{...b,seq:2,speed:300},204);
  await owner.frame(f=>f.actors[1].speed===300);
});

test('paused rooms retain live seats and pass host controls to the next pilot after disconnect',async t=>{
  const {post,listen}=await setup(t,{graceMs:500});
  const host=await post('create',null,{...draft,mode:'coop',private:true});
  const first=await listen(host);
  const wing=await join(post,host),guest=await listen(wing);
  await post('start',host,{match:0});
  const {room}=await post('pause',host,match);
  await guest.room(room.version);
  const frozen=await guest.frame();
  await wait(1100);
  await post('resume',wing,match,403);
  await first.close();
  const transfer=await guest.next(m=>m.room?.admin===wing.id);
  assert.equal(transfer.room.paused,true);assert.equal(transfer.pin,host.pin);
  const updated=await guest.frame();
  assert.equal(updated.time,frozen.time);
  assert.ok(!updated.actors.some(a=>a.id===host.id));
  await post('resume',host,match,401);
  assert.equal((await post('resume',wing,match)).room.paused,false);
  await guest.frame(f=>f.time>frozen.time);
  await post('pause',wing,match);
  const lobby=(await post('lobby',wing,match)).room;
  assert.equal(lobby.phase,'lobby');assert.equal(lobby.paused,false);
  await post('resume',wing,match,409);
  await post('configure',wing,{...match,difficulty:2});
  const fresh=(await post('start',wing,match)).room;
  assert.equal(fresh.match,2);assert.equal(fresh.paused,false);assert.equal(fresh.difficulty,2);
  await post('pause',wing,match,409);
  await guest.frame(f=>f.match===2&&f.time>0);
});

test('emptying a paused team or vacating a paused room clears the freeze for takeover',async t=>{
  const {post,list}=await setup(t);
  const host=await post('create',null,draft),wing=await join(post,host);
  await post('start',host,{match:0});await post('pause',host,match);
  await post('leave',wing,{},204);
  let [listed]=await list();
  assert.equal(listed.phase,'lobby');assert.equal(listed.paused,false);
  await post('configure',host,{...match,mode:'coop'});
  await post('start',host,match);await post('pause',host,{match:2});
  await post('leave',host,{},204);
  [listed]=await list();
  assert.equal(listed.count,0);assert.equal(listed.paused,false);
  const newHost=await join(post,host,'Pilot');
  assert.equal((await post('start',newHost,{match:2})).room.paused,false);
});
