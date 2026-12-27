import test from 'node:test';
import assert from 'node:assert/strict';
import {setImmediate as settle} from 'node:timers/promises';
import {createMultiplayer} from '../dist/multiplayer-client.js';
import {controls} from '../dist/inputs.js';

test('chat keeps room and team boundaries, handles moderation and forgets a removed seat',async t=>{
  const events=[],errors=[],requests=[];
  const room={code:'ABC234',admin:'a',version:1,phase:'lobby',players:[{id:'a',team:'blue'}]};
  let send;
  t.mock.method(globalThis,'fetch',async(url,options)=>{
    requests.push(options);
    if(url.endsWith('/create'))return Response.json({room,id:'a',token:'x'.repeat(32),pin:'0010'});
    if(url.endsWith('/stream'))return new Response(new ReadableStream({start(c){
      send=m=>c.enqueue(new TextEncoder().encode(JSON.stringify(m)+'\n'));
      options.signal.addEventListener('abort',()=>c.close());
    }}));
    if(url.endsWith('/chat')){
      if(JSON.parse(options.body).text==='blocked')return Response.json({error:'Blocked by room moderation.'},{status:400});
      return Response.json({ok:true});
    }
    throw new Error('Unexpected action');
  });
  const net=createMultiplayer({onChat:(messages,newest)=>events.push(newest?.id),onError:e=>errors.push(e.message)});
  await net.create('Lead',{title:'Test'});
  await settle();
  const msg={id:1,at:1,code:room.code,name:'Wing',text:'<b>plain text</b>',channel:'global',team:'',pilot:'b'};
  send({type:'history',messages:[msg,{...msg,id:2,channel:'team',team:'red'},
    {...msg,id:3,code:'OTHER'},{...msg,id:4,blocked:true}]});
  send({type:'chat',message:msg});
  send({type:'chat',message:{...msg,id:5,channel:'team',team:'blue'}});
  send({type:'chat',message:{...msg,id:6,name:'Moderator',pilot:'moderator'}});
  await settle();
  assert.deepEqual(net.messages.map(m=>m.id),[1,5,6]);
  assert.deepEqual(events,[undefined,5,6]);
  assert.equal(net.messages[0].text,msg.text);
  await net.chat('   Ready\nnow ','team');
  assert.deepEqual(JSON.parse(requests.at(-1).body),{text:'Ready now',channel:'team'});
  assert.ok(requests.every(r=>r.credentials==='same-origin'&&r.redirect==='error'));
  await assert.rejects(net.chat(' '));
  await assert.rejects(net.chat('A'.repeat(241)));
  await assert.rejects(net.chat('https://game/#join=ABC234&pin=0010'));
  await assert.rejects(net.chat('blocked'),/Blocked by room moderation/);
  send({room:{...room,version:2,players:[{id:'a',team:'red'}]}});
  await settle();
  assert.deepEqual(net.messages.map(m=>m.id),[1,6]);
  send({type:'removed',message:'Removed by a moderator.'});
  await settle();
  assert.deepEqual(errors,['Removed by a moderator.']);
  assert.ok(!net.pin&&!net.id&&!net.room&&!net.messages.length);
  await assert.rejects(net.chat('After leaving'));
});

test('online target switching uses Y, offline uses T, and typing suppresses all flight axes',t=>{
  const elements={},noop=()=>{};
  const node=id=>elements[id]??=Object.assign(new EventTarget(),{
    firstElementChild:{style:{}},classList:{add:noop,remove:noop},setPointerCapture:noop
  });
  const pad={connected:false,mapping:'standard',axes:[1,1],buttons:[]};
  const doc={getElementById:node,querySelector:node,querySelectorAll:()=>[]};
  for(const [key,value] of Object.entries({document:doc,window:new EventTarget(),navigator:{getGamepads:()=>[pad]}})){
    const old=Object.getOwnPropertyDescriptor(globalThis,key);
    Object.defineProperty(globalThis,key,{configurable:true,value});
    t.after(()=>{if(old)Object.defineProperty(globalThis,key,old);else delete globalThis[key]});
  }
  let online=true,targets=0,fire=0;
  node('flight').classList.contains=()=>online;
  const input=controls({switchTarget:()=>targets++,action:()=>fire++},{});
  input.set(true);
  const key=code=>window.dispatchEvent(Object.assign(new Event('keydown'),{code}));
  key('KeyT');assert.equal(targets,0);
  key('KeyY');assert.equal(targets,1);
  key('KeyW');key('KeyE');assert.equal(input.poll().throttle,1);assert.ok(input.poll().ejectHeld);
  doc.activeElement={closest:()=>true};
  window.closest=()=>true;
  window.dispatchEvent(new Event('focusin'));
  pad.connected=true;pad.buttons[8]={pressed:true};
  key('Space');key('KeyY');key('KeyS');key('ArrowDown');key('KeyE');key('KeyD');
  const neutral=input.poll();
  assert.equal(targets,1);assert.equal(fire,0);
  assert.equal(neutral.pitch,0);assert.equal(neutral.roll,0);assert.equal(neutral.throttle,0);
  assert.equal(neutral.fireHeld,false);assert.equal(neutral.ejectHeld,false);assert.equal(neutral.yaw,0);
  doc.activeElement=null;pad.connected=false;
  assert.equal(input.poll().throttle,0);assert.equal(input.poll().ejectHeld,false);
  online=false;key('KeyY');assert.equal(targets,1);
  key('KeyT');assert.equal(targets,2);
});
