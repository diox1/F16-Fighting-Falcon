import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {once} from 'node:events';
import {frameLine} from '../server/frames.mjs';
import {createMultiplayerServer} from '../server/index.mjs';
import {Match} from '../server/simulation.mjs';
import {Flight} from '../dist/flight.js';
import {ejectHoldSeconds,holdEject,stepRescue} from '../dist/rescue.js';
import {seatSeconds,cutHoldSeconds} from '../dist/rescue-limits.js';

const source=await readFile(new URL('../dist/multiplayer-client.js',import.meta.url));
const {createMultiplayer,unpackFrame}=await import('data:text/javascript;base64,'+source.toString('base64'));

function compare(frame){
  const original=frameLine(frame,false),compact=frameLine(frame,true);
  const restored=unpackFrame(JSON.parse(compact).compact);
  // Compare with the original wire format, including JSON's treatment
  // of negative zero, rather than untransmitted simulation internals.
  assert.deepEqual(restored,JSON.parse(original).frame);
  assert.equal(frameLine(restored,false),original);
  return Buffer.byteLength(compact)/Buffer.byteLength(original);
}

test('a full squadron preserves all poses, missiles, events and scores without previous snapshots',()=>{
  const players=new Map(Array.from({length:10},(_,i)=>{
    const id='Pilot-0000'+i;
    return [id,{id,name:i===0?'Ørn 海':'Lead '+i,team:'blue'}];
  }));
  const game=new Match({players,mode:'coop',scenario:'low',separation:2000,match:7},()=>0);
  assert.ok(compare(game.frame())<.5);
  const [lead,wing,third]=game.actors.values();
  const bot=game.actors.get('npc0');
  for(let i=1;i<=21;i++){
    game.state(lead.id,{seq:i,life:1,pos:lead.pos,rot:lead.rot,speed:210.75,
      gear:.33,burner:.82,crashed:false,target:bot.id});
    game.step(.05);
  }
  assert.ok(game.fire(lead.id,bot.id,lead.life));
  game.event('miss',third.id,wing.id,third.pos);
  game.down(wing);
  game.down(third,bot);
  game.step(.05);
  const busy=game.frame();
  assert.equal(busy.shots.length,1);
  assert.equal(busy.shots[0].from,lead.id); // Slot zero is a valid reference.
  assert.equal(busy.scores.red,1);
  assert.ok(compare(busy)<.5);
  // After a departure, dictionary positions shift. The new snapshot must
  // still identify the original pilot in events retained for five seconds.
  game.remove(third.id);
  game.step(.05);
  const changed=game.frame();
  assert.ok(changed.events.some(e=>e.from===third.id));
  compare(changed);
  for(let i=0;i<110;i++)game.step(.05);
  const later=game.frame();
  assert.ok(later.events.some(e=>e.type==='respawn'));
  compare(later);
});

async function setup(t){
  const server=createMultiplayerServer({ground:()=>0,pressure:()=>({blocked:false})});
  server.listen(0,'127.0.0.1');await once(server,'listening');
  const base='http://127.0.0.1:'+server.address().port+'/multiplayer/';
  const abort=new AbortController();
  t.after(async()=>{
    abort.abort();server.closeAllConnections?.();
    await new Promise(resolve=>server.close(resolve));
  });
  async function post(action,body,key){
    const res=await fetch(base+action,{method:'POST',headers:{'Content-Type':'application/json',
      ...(key?{Authorization:'Bearer '+key}:{})},body:JSON.stringify(body)});
    assert.equal(res.status,200);
    return res.json();
  }
  async function listen(key,format){
    const res=await fetch(base+'stream',{signal:abort.signal,headers:{Authorization:'Bearer '+key,
      ...(format?{'X-Falcon-Frames':format}:{})}});
    assert.equal(res.status,200);
    const reader=res.body.getReader(),decoder=new TextDecoder();
    let pending='';
    return async function next(){
      for(;;){
        const n=pending.indexOf('\n');
        if(n>=0){
          const line=pending.slice(0,n);pending=pending.slice(n+1);
          if(line)return JSON.parse(line);
          continue;
        }
        const chunk=await reader.read();
        assert.equal(chunk.done,false);
        pending+=decoder.decode(chunk.value,{stream:true});
      }
    };
  }
  return {server,base,post,listen};
}

test('mixed clients share identical ticks and negotiate each reconnect independently',{timeout:5000},async t=>{
  const {post,listen}=await setup(t);
  const owner=await post('create',{name:'Pilot',title:'Mixed versions',private:true});
  const join=name=>post('join',{name,code:owner.room.code,pin:owner.pin});
  const a=await join('Old'),b=await join('Other');
  const compact=await listen(owner.token,'compact-1');
  const plain=await listen(a.token);
  const unknown=await listen(b.token,'future');
  const admin=await compact(),guest=await plain();
  assert.equal(admin.pin,owner.pin);assert.equal(guest.pin,undefined);
  assert.deepEqual(admin.room,guest.room);assert.deepEqual(guest,await unknown());
  const started=await post('start',{match:0},owner.token);
  assert.deepEqual(await compact(),started);
  assert.deepEqual(await plain(),{room:started.room});
  assert.deepEqual(await unknown(),{room:started.room});
  for(let i=0;i<2;i++){
    const first=await compact(),second=await plain(),third=await unknown();
    assert.deepEqual(Object.keys(first),['compact']);
    assert.deepEqual(Object.keys(second),['frame']);
    assert.deepEqual(unpackFrame(first.compact),second.frame);
    assert.deepEqual(second,third);
  }
  const reconnected=await listen(a.token,'compact-1');
  assert.deepEqual(await reconnected(),{room:started.room});
  assert.equal(unpackFrame((await reconnected()).compact).match,started.room.match);
  const legacy=await listen(owner.token);
  assert.deepEqual(await legacy(),started);
  assert.equal((await legacy()).frame.match,started.room.match);
});

test('a manual high ejection, spread and freefall skip agree on both client streams',
    {timeout:12000},async t=>{
  const {base,post,listen}=await setup(t);
  const accepted=Promise.withResolvers(),ground=()=>0,m={online:true};
  let f,last,first,held=false;
  const lead=createMultiplayer({base,onError:accepted.reject,onFrame(frame){
    if(!f)return;
    const me=frame.actors.find(a=>a.id===lead.id);
    if(me.rescue?.status==='cut'){accepted.resolve(frame);return}
    first??=frame.time;
    const dt=frame.time-(last??first);
    if(!m.rescue)holdEject(f,m,{ejectHeld:true},dt,ground);
    else stepRescue(f,m,{chuteBrake:true,cutChute:true},dt,ground);
    last=frame.time;
    if(me.rescue?.brake>.9&&me.rescue.flare>.9&&me.rescue.status==='descending')held=true;
    lead.send(f,null,m.rescue);
  }});
  try{
    const room=await lead.create('Lead',{title:'Ejection',mode:'teams',scenario:'high'});
    const wing=await post('join',{name:'Wing',code:room.code});
    const next=await listen(wing.token);
    await next();
    await lead.start();
    assert.equal((await next()).room.phase,'playing');
    f=new Flight(lead.spawn(),ground,()=>{});
    assert.ok(!f.crashed&&!f.failure&&!f.losses);
    const final=await accepted.promise;
    let plain;
    do{plain=(await next()).frame}while(plain.time<final.time);
    assert.deepEqual(plain,final);
    const me=plain.actors.find(a=>a.id===lead.id);
    assert.equal(me.rescue.deploy,0);
    assert.equal(me.rescue.openAt,null);
    assert.ok(me.rescue.freefall&&held);
    assert.ok(final.time-first>=ejectHoldSeconds+seatSeconds+cutHoldSeconds);
    assert.equal(m.rescue.status,'cut');
    assert.equal(me.rescue.status,'cut');
    assert.ok(me.respawn>4&&me.respawn<=5);
    assert.equal(me.deaths,1);
    assert.equal(me.kills,0);
    assert.equal(plain.events.filter(e=>e.type==='crash'&&e.to===lead.id).length,1);
    assert.ok(!plain.events.some(e=>e.type==='kill'));
    assert.deepEqual(plain.scores,{blue:0,red:0});
  }finally{await lead.leave()}
});

test('the last co-op kill reaches both wire formats, survives reconnect and returns everyone to the lobby',
    {timeout:20000},async t=>{
  const {base,post,listen}=await setup(t);
  let locked,won,returned,winCount=0;
  const lock=new Promise(resolve=>{locked=resolve});
  const victory=new Promise(resolve=>{won=resolve});
  const lobby=new Promise(resolve=>{returned=resolve});
  const lead=createMultiplayer({base,
    onRoom(room){if(room.match===1&&room.phase==='lobby')returned(room)},
    onFrame(frame){
      const pilot=frame.actors.find(a=>a.id===lead.id);
      if(pilot.lock===1)locked(pilot.target);
      if(frame.won){winCount++;won(frame)}
    }
  });
  let timer;
  try{
    const room=await lead.create('Lead',{title:'Final wave',mode:'coop',scenario:'sea',
      separation:2000,aiCount:1,aiRespawn:0});
    const wing=await post('join',{name:'Wing',code:room.code});
    const next=await listen(wing.token);
    assert.equal((await next()).room.aiRespawn,0);
    await lead.start();
    assert.equal((await next()).room.phase,'playing');
    const {pos:[x,y,z],speed}=lead.spawn();
    const pose={pos:{x,y,z},rot:{x:0,y:0,z:0,w:1},speed,gear:0,burner:0};
    timer=setInterval(()=>lead.send(pose),90);
    const target=await lock;
    assert.equal(lead.frame.actors.find(a=>a.npc).id,target);
    assert.ok(!('won' in lead.frame));
    await lead.fire(target);
    const final=await victory;
    clearInterval(timer);
    let plain;
    do{plain=(await next()).frame}while(!plain.won);
    assert.deepEqual(final,plain);
    assert.equal(lead.sample().won,true);
    assert.deepEqual(final.scores,{blue:1,red:0});
    assert.deepEqual(final.shots,[]);
    assert.ok(final.events.some(e=>e.type==='kill'&&e.from===lead.id&&e.to===target));
    const down=final.actors.find(a=>a.id===target);
    assert.ok(!down.alive&&down.life===1&&down.respawn===0);
    await assert.rejects(lead.fire(target),{status:409});
    // A reconnect during the victory hold must receive a self-contained
    // result, even after the original stream's last snapshot was dropped.
    const reconnect=await listen(wing.token,'compact-1');
    assert.equal((await reconnect()).room.phase,'playing');
    assert.deepEqual(unpackFrame((await reconnect()).compact),final);
    const back=await lobby;
    assert.equal(winCount,1);
    assert.equal(lead.frame,null);
    assert.equal(back.aiCount,1);assert.equal(back.aiRespawn,0);
    assert.equal(back.players.length,2);
    let message;
    do{
      message=await reconnect();
      if(message.compact)assert.deepEqual(unpackFrame(message.compact),final);
    }while(!message.room);
    assert.deepEqual(message.room,back);
    await lead.start();
    assert.equal((await reconnect()).room.match,2);
    const fresh=unpackFrame((await reconnect()).compact);
    assert.equal(fresh.match,2);assert.ok(!('won' in fresh));
    assert.deepEqual(fresh.scores,{blue:0,red:0});
    assert.ok(fresh.actors.every(a=>a.alive&&a.life===1));
  }finally{
    clearInterval(timer);
    await lead.leave();
  }
});

test('a browser asking for compact frames can use a server that ignores negotiation',{timeout:5000},async t=>{
  const {server,base}=await setup(t);
  let header;
  server.prependListener('request',req=>{
    if(req.url==='/multiplayer/stream'){
      header=req.headers['x-falcon-frames'];
      delete req.headers['x-falcon-frames'];
    }
  });
  let receive;
  const frame=new Promise(resolve=>{receive=resolve});
  const client=createMultiplayer({base,onFrame:receive});
  try{
    await client.create('Pilot',{title:'Legacy'});
    await client.start();
    const result=await frame;
    assert.equal(header,'compact-1');
    assert.equal(result.actors[0].id,client.id);
    assert.equal(result.actors[1].npc,true);
  }finally{await client.leave()}
});
