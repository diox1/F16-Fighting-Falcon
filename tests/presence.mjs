import {test} from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {webcrypto} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {createPresenceTracker} from '../server/presence.mjs';
import {createMultiplayerServer} from '../server/index.mjs';

const source=await readFile(new URL('../dist/presence.js',import.meta.url));
const {createPresence}=await import('data:text/javascript;base64,'+source.toString('base64'));
const empty={menu:0,single:0,multi:0,total:0};
const pilot={id:'1'.repeat(32),mode:'single',seq:1};

test('leases tolerate heartbeat jitter but expire without fresh activity',()=>{
  let time=0;
  const tab=createPresenceTracker({now:()=>time,max:2});
  tab.update(pilot);
  const second={...pilot,id:'2'.repeat(32),mode:'menu'};
  tab.update(second);
  assert.throws(()=>tab.update({...pilot,id:'3'.repeat(32)}),{status:429});
  time=15500;
  assert.deepEqual(tab.counts(),{single:1,menu:1,multi:0,total:2});
  tab.update({...pilot,seq:2,mode:'multi'});
  tab.update(second); // Replays must not extend an expiring lease.
  time=16000;
  assert.deepEqual(tab.counts(),{...empty,multi:1,total:1});
  tab.update({...pilot,seq:4,mode:'away'});
  tab.update({...pilot,seq:3});
  assert.deepEqual(tab.counts(),empty);
  tab.update({...pilot,seq:5});
  tab.update({...pilot,seq:4,mode:'away'});
  assert.deepEqual(tab.counts(),{...empty,single:1,total:1});
  time+=16000;
  assert.deepEqual(tab.counts(),empty);
});

function events(){
  const handlers=new Map();
  return {
    addEventListener(name,handler){handlers.set(name,handler)},
    removeEventListener(name,handler){if(handlers.get(name)===handler)handlers.delete(name)},
    fire(type,data={}){handlers.get(type)?.({isTrusted:true,type,...data})}
  };
}
function browser(){
  let time=0,tick;
  const requests=[],reads=[],pads=[];
  const tracker=createPresenceTracker({now:()=>time});
  const document={...events(),hidden:false,hasFocus:()=>true};
  const win={...events(),document,crypto:webcrypto,navigator:{getGamepads:()=>pads},
    setInterval(handler){tick=handler;return 1},
    clearInterval(){tick=()=>{}},
    async fetch(url,options){
      const body=options.body&&JSON.parse(options.body);
      requests.push({url,options,body});
      if(body)tracker.update(body);
      const result=tracker.counts();
      return {ok:true,json:async()=>result};
    }
  };
  const client=createPresence(data=>reads.push(data),{win,now:()=>time});
  return {win,document,requests,reads,pads,client,counts:tracker.counts,
    advance(ms){time+=ms;tick()},
    posts:()=>requests.flatMap(r=>r.body?[r.body.mode]:[])};
}
test('public reads stay anonymous and passive until intentional input',async()=>{
  const {win,client,requests,reads,posts,counts,advance}=browser();
  win.fire('focus');
  win.fire('pointermove',{clientX:2,clientY:3});
  win.fire('pointermove',{clientX:3,clientY:4});
  win.fire('pointerdown',{isTrusted:false});
  advance(7250);
  assert.deepEqual(counts(),empty);
  assert.deepEqual(posts(),[]);
  win.fire('pointermove',{clientX:16,clientY:8});
  win.fire('touchstart');
  advance(7250);
  assert.deepEqual(posts(),['menu']);
  advance(7250);
  assert.deepEqual(posts(),['menu','menu']);
  client.setMode('multi');
  assert.deepEqual(counts(),{...empty,multi:1,total:1});
  await new Promise(resolve=>setImmediate(resolve));
  // Earlier responses arriving after the mode switch must not redraw old data.
  assert.deepEqual(reads,[counts()]);
  advance(14500);
  advance(14500);
  advance(1500);
  assert.equal(posts().at(-1),'away');
  assert.deepEqual(counts(),empty);
  advance(7250);
  assert.equal(requests.at(-1).options.method,'GET');
  for(const {url,options,body} of requests){
    assert.equal(url,'/multiplayer/presence');
    assert.equal(options.credentials,'omit');
    assert.equal(options.redirect,'error');
    assert.equal(options.referrerPolicy,'no-referrer');
    assert.equal(options.cache,'no-store');
    if(body){
      assert.deepEqual(Object.keys(body).sort(),['id','mode','seq']);
      assert.deepEqual(options.headers,{'Content-Type':'application/json'});
      assert.match(body.id,/^[0-9a-f]{32}$/);
      assert.equal(body.id,requests.find(r=>r.body).body.id);
    }
  }
  client.close();
});
test('steady, tilt and gamepad flight count while focused, paused rooms time out',()=>{
  const {win,document,pads,client,advance,posts,requests,counts}=browser();
  client.setMode('single',true);
  for(let i=0;i<5;i++)advance(14500);
  assert.deepEqual(posts(),Array(6).fill('single'));
  win.fire('blur');
  assert.deepEqual(counts(),empty);
  assert.equal(requests.at(-1).options.keepalive,true);
  win.fire('pointerdown');
  const n=requests.length;
  advance(20000);
  assert.equal(requests.length,n);
  win.fire('focus');
  assert.deepEqual(counts(),{...empty,single:1,total:1});
  document.hidden=true;document.fire('visibilitychange');
  assert.deepEqual(counts(),empty);
  document.hidden=false;document.fire('visibilitychange');
  client.setMode('multi',true);
  assert.deepEqual(counts(),{...empty,multi:1,total:1});
  client.setMode('multi',false);
  pads.push({connected:true,mapping:'standard',axes:[.03],buttons:[{pressed:false}]});
  advance(250);
  assert.deepEqual(counts(),empty);
  pads[0].axes[0]=.7;
  advance(250);
  assert.deepEqual(counts(),{...empty,multi:1,total:1});
  for(let i=0;i<180;i++)advance(250);
  assert.deepEqual(counts(),empty);
  pads[0].buttons[0].pressed=true;
  advance(250);
  assert.deepEqual(counts(),{...empty,multi:1,total:1});
  win.fire('pagehide');
  assert.deepEqual(counts(),empty);
  win.fire('pageshow');
  client.close();
  win.fire('keydown');
  advance(250);
  assert.deepEqual(counts(),empty);
});

test('HTTP endpoint shares aggregate counts across tabs behind one IP without room access',async t=>{
  const server=createMultiplayerServer({ground:()=>0,pressure:()=>({blocked:false})});
  server.listen(0,'127.0.0.1');
  await once(server,'listening');
  t.after(()=>{server.closeAllConnections();return new Promise(resolve=>server.close(resolve))});
  const base='http://127.0.0.1:'+server.address().port+'/multiplayer/';
  const get=()=>fetch(base+'presence');
  const post=(body,headers={})=>fetch(base+'presence',{method:'POST',
    headers:{'Content-Type':'application/json',...headers},body:JSON.stringify(body)});
  const first=await get();
  assert.equal(first.headers.get('cache-control'),'no-store');
  assert.equal(first.headers.get('set-cookie'),null);
  assert.deepEqual(await first.json(),empty);
  assert.equal((await post(pilot,{Origin:'https://other.example'})).status,403);
  assert.equal((await post(pilot,{'Content-Type':'text/plain'})).status,415);
  for(const invalid of [{id:'bad'}, {mode:'lobby'}, {mode:'__proto__'}, {seq:0}, {seq:1.5}, {pin:'1234'}])
    assert.equal((await post({...pilot,...invalid})).status,400);
  assert.equal((await post({...pilot,id:'0'.repeat(220)})).status,413);
  assert.deepEqual(await (await get()).json(),empty);
  const one=await post(pilot);
  assert.deepEqual(await one.json(),{...empty,single:1,total:1});
  assert.equal(one.headers.get('set-cookie'),null);
  const second={...pilot,id:'2'.repeat(32),mode:'multi'};
  await post(second);
  await post({...pilot,seq:2,mode:'menu'});
  await post(pilot);
  assert.deepEqual(await (await get()).json(),{menu:1,single:0,multi:1,total:2});
  assert.equal((await fetch(base+'stream',{headers:{Authorization:'Bearer '+pilot.id}})).status,401);
  assert.deepEqual(await (await fetch(base+'list')).json(),{rooms:[]});
});
