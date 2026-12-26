import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {once} from 'node:events';
import {setTimeout as sleep} from 'node:timers/promises';
import {createMultiplayerServer} from '../server/index.mjs';

const source=await readFile(new URL('../dist/multiplayer-client.js',import.meta.url));
const {createMultiplayer}=await import('data:text/javascript;base64,'+source.toString('base64'));
const status=n=>error=>error.status===n;
const draft={name:'Lead',title:'North Coast',mode:'teams',private:true,separation:8000,scenario:'sea'};
async function setup(t,{maxRooms=32,maxQueue=128,blocked=true}={}){
  // Virtual time only controls admission. TCP, authentication, room state
  // replication and disconnect handling run on the actual server.
  let now=0;
  const server=createMultiplayerServer({maxRooms,emptyMs:0,ground:()=>0,pressure:()=>({blocked}),
    admission:{maxQueue,clock:()=>now}});
  server.listen(0,'127.0.0.1');
  await once(server,'listening');
  const base='http://127.0.0.1:'+server.address().port+'/multiplayer/';
  const clients=[];
  const client=()=>{const c=createMultiplayer({base});clients.push(c);return c};
  const post=async(action,key,b={})=>{
    const response=await fetch(base+action,{method:'POST',headers:{
      'Content-Type':'application/json',...(key?{Authorization:'Bearer '+key}:{})},body:JSON.stringify(b)});
    return {status:response.status,data:response.status===204?null:await response.json()};
  };
  t.after(async()=>{
    await Promise.all(clients.map(c=>c.leave()));
    server.closeAllConnections?.();
    await new Promise(resolve=>server.close(resolve));
  });
  return {base,client,post,advance:ms=>{now+=ms},busy:value=>{blocked=value}};
}

test('queued creators retain order, have no credentials and cannot be overtaken on recovery',async t=>{
  const {client,busy,advance}=await setup(t);
  const first=client(),second=client(),late=client();
  assert.equal(await first.create('One',draft),null);
  assert.deepEqual(first.queue,{position:1,total:1,reason:'capacity',ready:false,retryMs:2500,remainingMs:0});
  assert.equal(first.room,null);assert.equal(first.id,null);assert.equal(first.pin,null);
  await second.create('Two',{title:'Other'});
  assert.equal(second.queue.position,2);
  assert.deepEqual(await late.list(),[]);
  await assert.rejects(first.claim(),status(409));
  busy(false);
  // Even a newcomer who arrives before the first poll must join at the back.
  await late.create('Late',{title:'Last'});
  assert.equal(late.queue.position,3);
  assert.equal((await second.wait()).ready,false);
  await assert.rejects(second.claim(),status(409));
  assert.deepEqual(await first.wait(),{position:0,total:3,reason:'line',ready:true,retryMs:2500,remainingMs:30000});
  advance(9000);
  assert.equal((await first.wait()).remainingMs,21000);
  busy(true);
  await assert.rejects(first.claim(),status(409));
  assert.equal((await first.wait()).position,1);
  busy(false);
  assert.ok((await first.wait()).ready);
  const room=await first.claim();
  assert.equal(first.queue,null);
  assert.equal(room.players[0].name,'One');
  assert.equal(room.title,draft.title);assert.equal(room.mode,draft.mode);
  assert.equal(room.separation,draft.separation);assert.equal(room.scenario,draft.scenario);
  assert.match(first.pin,/^\d{4}$/);
  assert.equal((await second.wait()).ready,false);
  advance(2000);
  assert.ok((await second.wait()).ready);
  await second.leave();
  assert.equal(second.queue,null);
  assert.ok((await late.wait()).ready);
  await late.claim();
  assert.deepEqual((await late.list()).map(r=>r.title),['North Coast','Last']);
});

test('pressure and room caps allow existing joins, controls, state updates and departures',async t=>{
  const {client,busy}=await setup(t,{maxRooms:1,blocked:false});
  const host=client(),guest=client(),waiting=client();
  await host.create('Lead',draft);
  await waiting.create('Other',{title:'Queued'});
  assert.equal(waiting.queue.reason,'rooms');
  busy(true);
  await guest.join('Guest',host.room.code,host.pin);
  await host.start();
  const end=Date.now()+3000;
  while(!guest.frame&&Date.now()<end)await sleep(25);
  assert.equal(guest.frame.actors.length,2);
  const [x,y,z]=guest.spawn().pos;
  guest.send({pos:{x:x+21,y,z},rot:{x:0,y:-1,z:0,w:0},speed:221});
  const actor=()=>host.frame?.actors.find(a=>a.id===guest.id);
  while(actor()?.pos[0]!==x+21&&Date.now()<end)await sleep(25);
  assert.equal(actor().pos[0],x+21);
  await guest.leave();
  assert.equal((await waiting.wait()).ready,false);
  await host.leave();
  assert.equal((await waiting.wait()).reason,'capacity');
  busy(false);assert.ok((await waiting.wait()).ready);
  await waiting.claim();
  assert.equal(waiting.room.title,'Queued');
});

test('cancel, missed claim deadlines, abandoned tickets and a full line release capacity safely',async t=>{
  const {client,busy,advance}=await setup(t,{maxQueue:2});
  const a=client(),b=client(),c=client();
  await assert.rejects(a.create('One',{title:'   '}),status(400));
  await a.create('One',draft);await b.create('Two',draft);
  await assert.rejects(c.create('Three',draft),e=>e.status===503&&/queue is full/i.test(e.message));
  await b.leave();await c.create('Three',draft);
  busy(false);assert.ok((await a.wait()).ready);
  advance(29999);
  assert.equal((await a.wait()).remainingMs,1);
  advance(1);
  await assert.rejects(a.claim(),status(410));
  assert.equal(a.queue,null);
  assert.ok((await c.wait()).ready);
  busy(true);
  await c.wait();advance(45000);
  await assert.rejects(c.wait(),status(410));
  assert.deepEqual(await b.list(),[]);
  busy(false);await b.create('New',draft);
  assert.equal(b.room.players[0].name,'New');
});

test('ticket is single use, independent of room membership and cannot change the held settings',async t=>{
  const {post,busy,base}=await setup(t);
  const {data,status}=await post('create',null,draft);
  assert.equal(status,202);assert.deepEqual(Object.keys(data),['queue']);
  const ticket=data.queue.token;
  assert.match(ticket,/^q_[A-Za-z0-9_-]{32}$/);
  assert.equal((await post('start',ticket,{match:0})).status,401);
  assert.equal((await fetch(base+'stream',{headers:{Authorization:'Bearer '+ticket}})).status,401);
  assert.equal((await post('claim')).status,401);
  assert.equal((await post('wait','q_'+'Z'.repeat(32))).status,410);
  busy(false);
  const claims=await Promise.all(Array.from({length:5},()=>post('claim',ticket,{name:'Hijack',private:false})));
  assert.deepEqual(claims.map(c=>c.status).sort(),[200,410,410,410,410]);
  const owner=claims.find(c=>c.status===200).data;
  assert.equal(owner.room.players[0].name,'Lead');assert.equal(owner.room.private,true);
  assert.notEqual(owner.token,ticket);
  assert.equal((await post('wait',owner.token)).status,401);
  assert.equal((await post('cancel',ticket)).status,204);
  assert.equal((await post('cancel',ticket)).status,204);
  assert.equal((await post('leave',owner.token)).status,204);
  assert.equal((await post('claim',ticket)).status,410);
});

test('a waiting pilot advances past an abandoned offer without its owner polling again',async t=>{
  const {client,advance,busy}=await setup(t);
  const first=client(),second=client(),third=client();
  await first.create('One',draft);await second.create('Two',draft);await third.create('Three',draft);
  advance(40000);
  await second.wait();
  busy(false);
  assert.equal((await second.wait()).position,2);
  advance(15000);
  const current=await second.wait();
  assert.equal(current.total,2); // Third is idle. First still has a reservation.
  assert.equal(current.ready,false);
  advance(15000);
  assert.equal((await second.wait()).ready,true);
  assert.equal(second.queue.total,1);
  await second.claim();
  await assert.rejects(first.claim(),status(410));
  await assert.rejects(third.wait(),status(410));
  assert.equal((await second.list()).length,1);
});

test('a concurrent creation burst is paced while the sampler catches up',async t=>{
  const {post,advance}=await setup(t,{blocked:false});
  const results=await Promise.all(Array.from({length:10},()=>post('create',null,draft)));
  assert.equal(results.filter(r=>r.status===200).length,2);
  const tickets=results.filter(r=>r.status===202).map(r=>r.data.queue).sort((a,b)=>a.position-b.position);
  assert.deepEqual(tickets.map(t=>t.position),[1,2,3,4,5,6,7,8]);
  assert.equal(new Set(tickets.map(t=>t.token)).size,8);
  assert.ok(tickets.every(t=>t.reason==='line'));
  advance(1999);
  assert.equal((await post('wait',tickets[0].token)).data.queue.ready,false);
  advance(1);
  const polls=await Promise.all(tickets.map(t=>post('wait',t.token)));
  assert.deepEqual(polls.map(r=>r.data.queue.ready),[true,false,false,false,false,false,false,false]);
  assert.equal((await post('claim',tickets[0].token)).status,200);
  assert.equal((await post('claim',tickets[1].token)).status,409);
});
