import test from 'node:test';
import assert from 'node:assert/strict';
import {setImmediate as settle} from 'node:timers/promises';
import {createLobby} from '../dist/lobby.js';
import {createMultiplayer,unpackFrame} from '../dist/multiplayer-client.js';

const token='q_'+'a'.repeat(32);
const queued=(position=2,remainingMs=0)=>Response.json({queue:{
  token,position,total:3,ready:position===0,remainingMs,reason:'capacity',retryMs:2500
}},{status:202});
const admitted=(room={})=>Response.json({token:'b'.repeat(32),id:'host',room:{
  code:'ABC123',title:'Patrol',mode:'coop',phase:'lobby',players:[{id:'host',name:'Pilot',team:'blue'}],
  version:1,admin:'host',scenario:'low',separation:4000,...room
}});
function protocol(t,reply,loadList=()=>Response.json({rooms:[]})){
  const calls=[];
  t.mock.method(globalThis,'fetch',async(url,options)=>{
    const path=url.split('/').at(-1);
    calls.push({path,...options});
    if(path==='stream')return new Response(new ReadableStream({start(controller){
      options.signal.addEventListener('abort',()=>controller.close());
    }}));
    if(path==='leave'||path==='cancel')return new Response(null,{status:204});
    if(path==='list')return loadList();
    return reply(path);
  });
  return calls;
}

// The real lobby owns all transitions. Supply just its form fields and
// controls, with a deterministic clock for polling and the claim deadline.
async function lobby(t,reply,loadList){
  t.mock.timers.enable({apis:['setTimeout','setInterval','Date'],now:1000});
  const calls=protocol(t,reply,loadList);
  const ui={calls,sounds:0},saved=[];
  let fields={};
  const el=id=>fields[id];
  const win=new EventTarget(),globals={document:{getElementById:el},localStorage:{getItem:()=>'',setItem:(k,v)=>saved.push([k,v])},
    addEventListener:win.addEventListener.bind(win),removeEventListener:win.removeEventListener.bind(win)};
  const descriptors=Object.getOwnPropertyDescriptors(globalThis);
  for(const [key,value] of Object.entries(globals))Object.defineProperty(globalThis,key,{value,configurable:true});
  function modal(title,html,back){
    Object.assign(ui,{title,html,back});
    fields={shade:{}};
    for(const [,id] of html.matchAll(/ id="([^"]+)"/g)){
      fields[id]={setAttribute(k,v){this[k]=v},removeAttribute(k){delete this[k]},
        focus(){ui.focus=id;document.activeElement=this},textContent:'',value:''};
    }
    if(el('rooms')){
      let rows=[];
      Object.defineProperty(el('rooms'),'innerHTML',{set(html){
        ui.roomsHtml=html;
        rows=Array.from(html.matchAll(/data-room="([^"]+)" (disabled)?/g),([,room,disabled])=>({
          dataset:{room},disabled:!!disabled,focus(){document.activeElement=this}
        }));
      }});
      el('rooms').querySelectorAll=()=>rows;
    }
    ui.controls={};
    for(const [,option,attrs,choices] of html.matchAll(/<select data-option="([^"]+)"([^>]*)>(.*?)<\/select>/g)){
      ui.controls[option]={dataset:{option},disabled:attrs.includes('disabled'),
        value:choices.match(/value="([^"]+)" selected/)[1],
        choices:Array.from(choices.matchAll(/value="([^"]+)"/g),m=>m[1]),
        focus(){document.activeElement=this}};
    }
    el('roomPanel').querySelectorAll=key=>key==='select'?Object.values(ui.controls):[];
  }
  const controller=createLobby({modal,hide(){ui.title=''},notify(){ui.sounds++}});
  t.after(async()=>{
    await controller.leave();
    for(const key of Object.keys(globals)){
      if(descriptors[key])Object.defineProperty(globalThis,key,descriptors[key]);else delete globalThis[key];
    }
  });
  const click=async mp=>{el('roomPanel').onclick({target:{closest:()=>({dataset:{mp}})}});await settle()};
  const change=async(key,value)=>{
    const target=ui.controls[key];
    target.value=String(value);
    el('roomPanel').onchange({target});
    await settle();
  };
  controller.open();await settle();
  el('callSign').value='Pilot';
  if(!loadList){
    await click('create');
    await change('scenario','sea');
    el('callSign').value='Pilot';el('roomName').value='Blue patrol';el('roomPrivate').checked=true;
    el('roomPanel').onsubmit({preventDefault(){}});await settle();
  }
  return Object.assign(ui,{el,click,change,net:controller.net,saved,win,advance:async ms=>{t.mock.timers.tick(ms);await settle()}});
}

const listing=(count=1)=>Response.json({rooms:[{title:'Patrol',code:'ABC123',mode:'coop',scenario:'sea',separation:4000,count}]});

test('co-op creation offers every AI setting and keeps an explicit zero through queue cancellation',async t=>{
  const ui=await lobby(t,()=>queued(),()=>listing());
  await ui.click('create');
  assert.deepEqual(ui.controls.aiCount.choices.map(Number),Array.from({length:26},(_,i)=>i));
  assert.deepEqual(ui.controls.aiRespawn.choices.map(Number),[0,3,5,10,15,30,60,120]);
  assert.deepEqual(ui.controls.difficulty.choices,['0','1','2','3']);
  assert.deepEqual([...ui.html.matchAll(/<option [^>]*>(Easy|Medium|Hard|Certain Death)<\/option>/g)].map(m=>m[1]),
    ['Easy','Medium','Hard','Certain Death']);
  assert.equal(ui.controls.difficulty.value,'1');
  assert.equal(ui.controls.aiCount.value,'0');assert.equal(ui.controls.aiRespawn.value,'5');
  assert.match(ui.html,/One AI opponent per pilot/);
  await ui.change('aiCount',25);await ui.change('aiRespawn',0);
  assert.match(ui.el('coopHint').textContent,/25 AI opponents\. Defeat all AI opponents to win/);
  await ui.change('difficulty',0);
  assert.match(ui.el('coopHint').textContent,/react slowly/);
  await ui.change('mode','teams');assert.ok(ui.el('coopOptions').hidden);
  assert.equal(ui.el('battleRules').hidden,false);
  assert.match(ui.html,/40 points/);assert.match(ui.html,/15<\/b> Bombs destroy a base/);
  await ui.change('mode','coop');assert.equal(ui.el('coopOptions').hidden,false);
  assert.equal(ui.el('battleRules').hidden,true);
  ui.el('callSign').value='Pilot';ui.el('roomName').value='Coast patrol';ui.el('roomPrivate').checked=true;
  ui.el('roomPanel').onsubmit({preventDefault(){}});await settle();
  const request=JSON.parse(ui.calls.find(c=>c.path==='create').body);
  assert.equal(request.aiCount,25);assert.equal(request.aiRespawn,0);assert.equal(request.private,true);
  assert.equal(request.difficulty,0);
  assert.match(ui.html,/Co-op vs AI · Easy/);
  await ui.click('cancel');
  assert.equal(ui.controls.difficulty.value,'0');
  assert.equal(ui.controls.aiCount.value,'25');assert.equal(ui.controls.aiRespawn.value,'0');
  assert.match(ui.html,/Defeat all AI opponents to win/);
  assert.match(ui.html,/id="roomPrivate" type="checkbox" checked/);
});

test('the lobby shows the automatic count, sends numeric admin edits and hides AI controls for teams',async t=>{
  const roster=[{id:'host',name:'Lead',team:'blue'},{id:'two',name:'Two',team:'blue'}];
  let version=0;
  const ui=await lobby(t,()=>{
    version++;
    return admitted({players:roster,version,aiCount:version===1?0:12,aiRespawn:version<3?5:0,
      difficulty:version<4?1:3,mode:version===5?'teams':'coop'});
  });
  assert.match(ui.html,/AI interceptors · 2/);
  assert.equal(ui.controls.aiCount.disabled,false);
  ui.controls.aiCount.focus();
  await ui.change('aiCount',12);assert.equal(document.activeElement,ui.controls.aiCount);
  assert.match(ui.html,/AI interceptors · 12/);
  await ui.change('aiRespawn',0);
  assert.match(ui.html,/Defeat all AI opponents to win/);
  ui.controls.difficulty.focus();
  await ui.change('difficulty',3);
  assert.equal(document.activeElement,ui.controls.difficulty);
  assert.equal(ui.controls.difficulty.value,'3');
  assert.match(ui.html,/evade aggressively/);
  await ui.change('mode','teams');
  assert.equal(ui.controls.difficulty,undefined);
  assert.equal(ui.controls.aiRespawn,undefined);assert.equal(ui.controls.aiCount,undefined);
  assert.deepEqual(ui.calls.filter(c=>c.path==='configure').map(c=>JSON.parse(c.body)),
    [{aiCount:12},{aiRespawn:0},{difficulty:3},{mode:'teams'}]);
});

test('a rejected difficulty change leaves the host on the last accepted tier',async t=>{
  const ui=await lobby(t,path=>path==='configure'
    ?Response.json({error:'Flight already started'},{status:409}):admitted({difficulty:0}));
  await ui.change('difficulty',3);
  assert.equal(ui.controls.difficulty.value,'0');
  assert.equal(ui.el('roomMessage').textContent,'Flight already started');
});

test('guests see read-only AI settings and teams omit them from creation requests',async t=>{
  const ui=await lobby(t,()=>admitted({admin:'another',aiCount:4,aiRespawn:120,difficulty:2}));
  assert.equal(ui.controls.difficulty.value,'2');
  assert.ok(ui.controls.difficulty.disabled);
  assert.ok(ui.controls.aiCount.disabled&&ui.controls.aiRespawn.disabled);
  await ui.change('aiRespawn',0);
  await ui.change('difficulty',0);
  assert.ok(!ui.calls.some(c=>c.path==='configure'));
  await ui.net.leave();
  await ui.net.create('Lead',{title:'Patrol',mode:'teams',aiCount:5,aiRespawn:0,difficulty:3});
  const body=JSON.parse(ui.calls.filter(c=>c.path==='create').at(-1).body);
  assert.equal('aiCount' in body,false);assert.equal('aiRespawn' in body,false);
  assert.equal('difficulty' in body,false);
});

test('pilots can check difficulty before joining and older rooms default to Medium',async t=>{
  const room={title:'Patrol',code:'ABC123',mode:'coop',scenario:'sea',separation:4000,count:1};
  const ui=await lobby(t,null,()=>Response.json({rooms:[room]}));
  assert.match(ui.roomsHtml,/Co-op vs AI · Medium/);
  room.difficulty=3;
  await ui.advance(10000);
  assert.match(ui.roomsHtml,/Co-op vs AI · Certain Death/);
  const row=ui.el('rooms').querySelectorAll()[0];
  ui.el('roomPanel').onclick({target:{closest:()=>row}});
  assert.match(ui.html,/Co-op vs AI · Certain Death/);
});

test('only the optional compact victory flag sets won, including a final frame with the same time',async t=>{
  const compact=[1,8,3,0,[],[],[]];
  assert.equal('won' in unpackFrame(compact),false);
  assert.equal(unpackFrame([...compact,true]).won,true);
  const frames=[];
  const net=createMultiplayer({onFrame:frame=>frames.push(frame)});
  t.mock.method(globalThis,'fetch',async(url,options)=>{
    if(url.endsWith('/create'))return admitted({phase:'playing',match:1});
    if(url.endsWith('/leave'))return new Response(null,{status:204});
    return new Response(new ReadableStream({start(stream){
      options.signal.addEventListener('abort',()=>stream.close());
      for(const row of [compact,[...compact,true],[...compact,true]]){
        stream.enqueue(new TextEncoder().encode(JSON.stringify({compact:row})+'\n'));
      }
    }}));
  });
  try{
    await net.create('Lead',{title:'Test'});await settle();
    assert.equal(net.frame.won,true);assert.equal(net.sample().won,true);assert.equal(frames.length,2);
  }finally{await net.leave()}
});

test('new servers default to 8 km and expose all six starting distances',async t=>{
  const ui=await lobby(t,()=>admitted(),()=>listing());
  await ui.click('create');
  assert.deepEqual([...ui.html.matchAll(/value="(\d+)"\s*(?:selected)?>\d+ km/g)].map(m=>+m[1]),
    [2000,4000,8000,12000,16000,24000]);
  assert.match(ui.html,/value="8000" selected>8 km/);
  await ui.net.create('Lead',{title:'Patrol'});
  assert.equal(JSON.parse(ui.calls.find(c=>c.path==='create').body).separation,8000);
  assert.equal(JSON.parse(ui.calls.find(c=>c.path==='create').body).difficulty,1);
  // An existing room's explicit distance takes precedence over the default.
  assert.match(ui.html,/value="4000" selected>4 km/);
  await ui.net.leave();
  await ui.net.create('Lead',{title:'Patrol',separation:24000});
  assert.equal(JSON.parse(ui.calls.filter(c=>c.path==='create').at(-1).body).separation,24000);
});

for(const locked of [false,true])test('empty '+(locked?'private':'public')+' lobbies offer takeover through normal admission',async t=>{
  const room={title:'Patrol',code:'ABC123',mode:'teams',scenario:'sea',separation:16000,count:1,private:locked,phase:'lobby'};
  const ui=await lobby(t,()=>admitted(),()=>Response.json({rooms:[room]}));
  assert.match(ui.roomsHtml,/Join →/);
  room.count=0;room.phase='playing';await ui.advance(10000);
  assert.match(ui.roomsHtml,/In flight/);assert.doesNotMatch(ui.roomsHtml,/Take over/);
  room.phase='lobby';await ui.advance(10000);
  assert.match(ui.roomsHtml,/Take over/);
  const row=ui.el('rooms').querySelectorAll()[0];
  assert.equal(row.disabled,false);
  ui.el('roomPanel').onclick({target:{closest:()=>row}});
  assert.equal(ui.title,'Take over server');
  assert.match(ui.html,/first pilot to join/);assert.match(ui.html,/16 km/);
  assert.equal(!!ui.el('roomPin'),locked);
  if(locked){
    assert.match(ui.html,/id="roomPin"[^>]+required[^>]+type="password"/);
    ui.el('roomPin').value='0042';
  }
  ui.el('callSign').value='Lead';
  ui.el('roomPanel').onsubmit({preventDefault(){}});
  await settle();
  assert.deepEqual(JSON.parse(ui.calls.find(c=>c.path==='join').body),{name:'Lead',code:room.code,pin:locked?'0042':''});
  assert.equal(ui.title,'Server lobby');assert.equal(ui.net.room.admin,ui.net.id);
});

test('server discovery refreshes every 10 seconds and keeps pilot input and selected room focus',async t=>{
  let count=1;
  const ui=await lobby(t,null,()=>listing(count));
  const name=ui.el('callSign'),rows=()=>ui.el('rooms').querySelectorAll('[data-room]');
  assert.equal(document.activeElement,name);
  await ui.advance(9999);assert.equal(ui.calls.length,1);
  count=2;
  await ui.advance(1);assert.equal(ui.calls.length,2);
  assert.equal(document.activeElement,name);assert.equal(name.value,'Pilot');
  const original=rows()[0];original.focus();
  await ui.advance(10000);assert.equal(rows()[0],original);
  count=3;await ui.advance(10000);
  assert.notEqual(rows()[0],original);assert.equal(document.activeElement,rows()[0]);
  count=10;await ui.advance(10000);
  assert.equal(document.activeElement,ui.el('refreshServers'));
  ui.back();await ui.advance(20000);assert.equal(ui.calls.length,5);
});

test('manual refresh shows the two-second cooldown, retains focus and resets automatic polling',async t=>{
  const ui=await lobby(t,null,()=>listing());
  const button=ui.el('refreshServers');button.focus();
  await ui.advance(9500);
  await ui.click('refresh');await ui.click('refresh');
  assert.equal(ui.calls.length,2);assert.equal(button.textContent,'Refresh (2s)');
  assert.equal(button['aria-disabled'],'true');assert.equal(document.activeElement,button);
  await ui.advance(1000);assert.equal(button.textContent,'Refresh (1s)');
  await ui.advance(999);await ui.click('refresh');assert.equal(ui.calls.length,2);
  await ui.advance(1);assert.equal(button['aria-disabled'],'false');assert.equal(button.textContent,'Refresh');
  await ui.click('refresh');assert.equal(ui.calls.length,3);
  await ui.advance(9999);assert.equal(ui.calls.length,3);
  await ui.advance(1);assert.equal(ui.calls.length,4);
});

test('slow requests cannot overlap or update an unrelated screen and a failed refresh keeps usable rows',async t=>{
  let finish,n=0;
  const ui=await lobby(t,null,()=>{
    if(++n===1)return listing();
    if(n===3)throw new TypeError('offline');
    return new Promise(resolve=>{finish=resolve});
  });
  const row=ui.el('rooms').querySelectorAll()[0];row.focus();
  await ui.click('refresh');await ui.advance(3500);await ui.click('refresh');
  assert.equal(n,2);assert.equal(ui.el('refreshServers').textContent,'Refreshing…');
  finish(listing());await settle();
  assert.equal(ui.el('refreshServers').textContent,'Refresh');
  await ui.advance(6500);assert.equal(n,3);
  assert.match(ui.el('roomMessage').textContent,/failed/);assert.equal(document.activeElement,row);
  await ui.click('refresh');await ui.click('create');finish(listing(3));await settle();
  await ui.advance(15000);assert.equal(ui.title,'Create server');assert.equal(n,4);
});

test('queue position updates silently, then one alert and a manual claim open the room stream',async t=>{
  const results=[queued(1),queued(0,30000),queued(0,27500)];
  const ui=await lobby(t,path=>path==='create'?queued():path==='claim'?admitted():results.shift());
  assert.equal(ui.title,'Server queue');
  assert.match(ui.el('queueTitle').textContent,/at capacity/);
  assert.equal(ui.el('queueValue').textContent,'2 of 3');
  assert.ok(ui.el('claimServer').hidden&&!ui.net.room);
  assert.ok(!JSON.stringify([ui.net,ui.html,ui.saved]).includes(token));
  await ui.advance(2500);assert.equal(ui.el('queueValue').textContent,'1 of 3');assert.equal(ui.sounds,0);
  await ui.advance(2500);assert.equal(ui.el('queueValue').textContent,'0:30');
  assert.equal(ui.focus,'claimServer');assert.equal(ui.sounds,1);
  await ui.advance(2500);assert.equal(ui.el('queueValue').textContent,'0:28');assert.equal(ui.sounds,1);
  assert.ok(!ui.net.room&&!ui.calls.some(c=>c.path==='stream'));
  await ui.click('claim');
  assert.equal(ui.title,'Server lobby');assert.equal(ui.net.room.code,'ABC123');assert.equal(ui.net.queue,null);
  assert.deepEqual(ui.calls.slice(-2).map(c=>c.path),['claim','stream']);
  assert.equal(ui.calls.at(-2).headers.Authorization,'Bearer '+token);
  ui.back();await settle();assert.equal(ui.title,'Multiplayer');assert.ok(!ui.net.room);
  ui.back();assert.equal(ui.title,'');
});

for(const action of ['cancel','back','expire'])test(action+' restores the server draft and stops polling',async t=>{
  const ui=await lobby(t,()=>queued(0,2000));
  if(action==='back')ui.back();
  else if(action==='expire')await ui.advance(2100);
  else await ui.click('cancel');
  assert.equal(ui.title,'Create server');assert.equal(ui.net.queue,null);
  if(action==='expire')assert.match(ui.el('roomMessage').textContent,/expired/);
  assert.match(ui.html,/value="Blue patrol"/);assert.match(ui.html,/value="Pilot"/);
  assert.match(ui.html,/value="sea" selected/);assert.match(ui.html,/value="8000" selected/);
  assert.match(ui.html,/id="roomPrivate" type="checkbox" checked/);
  await ui.advance(10000);
  assert.deepEqual(ui.calls.map(c=>c.path),['list','create','cancel']);
  assert.ok(ui.calls.at(-1).keepalive);
});

test('a transient disconnect retries the same place, and server expiration permits resubmission',async t=>{
  let poll=0;
  const ui=await lobby(t,path=>{
    if(path==='create')return queued();
    if(++poll===1)throw new TypeError('offline');
    if(poll===2)return queued(1);
    return Response.json({error:'Expired'},{status:410});
  });
  await ui.advance(2500);assert.match(ui.el('roomMessage').textContent,/interrupted/);
  await ui.advance(2500);assert.equal(ui.el('queueValue').textContent,'1 of 3');
  await ui.advance(2500);assert.equal(ui.title,'Create server');
  assert.match(ui.el('roomMessage').textContent,/expired/);assert.ok(!ui.net.queue);
});

test('leaving the page cancels admission and restoring a cached page does not resurrect it',async t=>{
  const ui=await lobby(t,()=>queued());
  ui.win.dispatchEvent(new Event('pagehide'));
  assert.equal(ui.net.queue,null);assert.equal(ui.calls.at(-1).path,'cancel');
  ui.win.dispatchEvent(Object.assign(new Event('pageshow'),{persisted:true}));
  assert.equal(ui.title,'Create server');assert.match(ui.el('roomMessage').textContent,/rejoin/);
  await ui.advance(5000);assert.equal(ui.calls.at(-1).path,'cancel');
});

test('a claim during polling waits for confirmation and remains cancelable',async t=>{
  let finish;
  const ui=await lobby(t,path=>path==='create'?queued(0,30000):new Promise(resolve=>{finish=resolve}));
  await ui.advance(2500);await ui.click('claim');
  assert.equal(ui.calls.at(-1).path,'wait');
  await ui.click('cancel');finish(queued(0,26000));await settle();
  assert.equal(ui.title,'Create server');assert.equal(ui.calls.at(-1).path,'cancel');
  assert.ok(!ui.calls.some(c=>c.path==='claim'));
});

test('capacity returning during a claim retains first place without creating a duplicate ticket',async t=>{
  const ui=await lobby(t,path=>path==='create'?queued(0,30000):path==='claim'?
    Response.json({error:'Not ready'},{status:409}):queued(1));
  await ui.click('claim');await ui.advance(1);
  assert.ok(ui.el('claimServer').hidden&&!ui.net.room);
  assert.equal(ui.el('queueValue').textContent,'1 of 3');
  assert.deepEqual(ui.calls.map(c=>c.path),['list','create','claim','wait']);
});

for(const action of ['create','claim'])test('late '+action+' after cancellation releases the returned slot',async t=>{
  let finish;
  const calls=protocol(t,path=>path===action?new Promise(resolve=>{finish=resolve}):queued(0,30000));
  const net=createMultiplayer();
  let pending=net.create('Pilot',{title:'Patrol'});
  if(action==='claim'){await pending;pending=net.claim()}
  await net.leave();
  finish(action==='claim'?admitted():queued());
  assert.equal(await pending,null);assert.ok(!net.queue&&!net.room&&!net.id);
  assert.equal(calls.at(-1).path,action==='claim'?'leave':'cancel');
  assert.ok(!calls.some(c=>c.path==='stream'));
});
