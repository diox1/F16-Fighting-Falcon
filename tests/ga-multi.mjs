import test from 'node:test';
import assert from 'node:assert/strict';
import {setImmediate as settle} from 'node:timers/promises';
import {connectAnalytics} from '../dist/analytics.js';
import {createLobby} from '../dist/lobby.js';
import {roomEvents} from '../dist/room-events.js';

const id='secret-pilot',match=1234567;
const room={code:'PRIVXX',title:'Secret patrol',version:1,match:0,admin:id,phase:'lobby',
  private:true,mode:'coop',scenario:'low',separation:8000,aiCount:4,aiRespawn:0,
  players:[{id,name:'Secret pilot',team:'blue'}]};

test('real lobby and compact stream count accepted admissions and one outcome per round without personal data',async t=>{
  const tab=new EventTarget(),events=[];
  let fields,stream,denied=true;
  const browser={window:{navigator:{},gtag(type,name,{send_to,...params}){
    events.push({name,...params});
  }},document:{getElementById:key=>fields?.[key]},history:{replaceState(){}},location:{pathname:'/',search:''},
    localStorage:{getItem:()=>'',setItem(){}},
    addEventListener:tab.addEventListener.bind(tab),removeEventListener:tab.removeEventListener.bind(tab)};
  for(const [key,value] of Object.entries(browser)){
    const previous=Object.getOwnPropertyDescriptor(globalThis,key);
    Object.defineProperty(globalThis,key,{configurable:true,value});
    t.after(()=>{if(previous)Object.defineProperty(globalThis,key,previous);else delete globalThis[key]});
  }
  await connectAnalytics(async()=> 'G-ABCDEFG123');
  assert.equal(events.shift()?.name,'game_open');
  const admission={token:'secret-token',pin:'5791',room,id};
  const playing={...room,match,phase:'playing',version:2};
  t.mock.method(globalThis,'fetch',async(url,options)=>{
    switch(url.split('/').at(-1)){
      case 'stream':return new Response(new ReadableStream({start(controller){
        stream=controller;options.signal.addEventListener('abort',()=>controller.close());
      }}));
      case 'create':return Response.json(admission);
      case 'join':
        if(denied)return Response.json({error:'Secret error 5791 https://example.org/'},{status:403});
        return Response.json({...admission,room:{...room,admin:'secret-host',mode:'teams'}});
      case 'start':return Response.json({room:playing});
      case 'leave':return new Response(null,{status:204});
      default:throw new Error('Unexpected request');
    }
  });
  const lobby=createLobby({hide(){},launch(){},returnToMenu(){},modal(title,html){
    fields={shade:{}};
    for(const [,key] of html.matchAll(/ id="([^"]+)"/g)){
      fields[key]={value:'',focus(){},setAttribute(){},removeAttribute(){},querySelectorAll:()=>[]};
    }
  }});
  const send=message=>stream.enqueue(new TextEncoder().encode(JSON.stringify(message)+'\n'));
  await lobby.net.create('Secret pilot',room);
  await lobby.net.start();
  send({room:playing});
  send({room:{...playing,version:3}});
  send({type:'chat',message:{id:1,name:'Secret pilot',code:room.code,text:'Secret chat',channel:'global'}});
  for(const won of [false,true,true])send({compact:[match,18.4,4,0,[],[],[],won]});
  send({room:{...room,version:4,match}});
  await settle();
  await lobby.net.leave();
  assert.deepEqual(events.map(e=>e.name),['room_create','room_start','room_round_end','room_exit']);
  assert.deepEqual(events[0],{name:'room_create',room_access:'private',room_mode:'coop',room_scenario:'low',
    room_role:'host',room_source:'direct',player_count:1,separation_km:8,ai_count:4,ai_respawn_s:0});
  assert.equal(events[2].room_result,'victory');
  assert.equal(events[2].round_seconds,20);
  assert.equal(events[3].room_result,'leave');

  lobby.open('#join=PRIVXX&pin=5791');
  fields.callSign.value='Secret pilot';fields.roomPin.value='5791';
  const submit=async()=>{fields.roomPanel.onsubmit({preventDefault(){}});await settle()};
  await submit();
  assert.deepEqual(events.slice(4),[{name:'multiplayer_menu',room_action:'open_invite'},
    {name:'room_error',room_action:'join',room_error_type:'denied'}]);
  denied=false;await submit();
  tab.dispatchEvent(new Event('pagehide'));await settle();
  assert.deepEqual(events.slice(6).map(e=>e.name),['room_join','room_exit']);
  assert.equal(events[6].room_source,'invite');
  assert.equal(events[6].room_role,'pilot');
  assert.ok(!('ai_count' in events[6]));
  assert.equal(events[7].room_result,'page_exit');
  assert.doesNotMatch(JSON.stringify(events),/PRIVXX|secret|5791|1234567|https/i);
});

test('the same end frame gives each pilot the correct result without sending teams or names',()=>{
  const log=[],tracker=roomEvents((name,values)=>log.push({name,...values}));
  const playing={...room,match,mode:'teams',phase:'playing'};
  const frame={match,time:190,won:true,battle:{winner:'red'}};
  tracker.room(playing,id);
  tracker.frame(frame);tracker.frame(frame);
  tracker.room({...playing,match:match+1,players:[{id,team:'red'}]},id);
  tracker.frame({...frame,match:match+1});
  assert.deepEqual(log.filter(e=>e.name==='room_round_end').map(e=>e.room_result),['defeat','victory']);
  assert.doesNotMatch(JSON.stringify(log),/secret|1234567|red|blue/i);
});

test('queue polling and interrupted streams emit only changes and coarse timing',t=>{
  t.mock.timers.enable({apis:['Date'],now:5000});
  const events=[],tracker=roomEvents((name,values)=>events.push({name,...values}));
  tracker.waiting({reason:'capacity'});
  tracker.error('wait',503);tracker.error('wait',503);
  t.mock.timers.tick(12200);
  tracker.waiting({ready:true});tracker.waiting({ready:true});
  tracker.room(room,id,'claim');
  tracker.exit('leave');
  tracker.waiting({reason:'secret'});tracker.exit('leave');
  assert.deepEqual(events.map(e=>e.queue_stage??e.name),
    ['entered','room_error','ready','claimed','room_create','room_exit','entered','cancelled']);
  assert.equal(events[3].queue_seconds,10);
  assert.equal(events[4].room_source,'queue');
  assert.equal(events.at(-1).queue_reason,'line');
  events.length=0;
  tracker.room(room,id,'join');
  tracker.room({...room,phase:'playing',match},id);
  tracker.frame({match,time:60});
  tracker.room({...room,phase:'playing',match:match+1},id);
  tracker.frame({match,time:90,won:true});
  tracker.exit('disconnected',401);tracker.exit('leave');
  assert.equal(events[0].room_source,'takeover');
  assert.deepEqual(events.filter(e=>e.name==='room_round_end').map(e=>[e.room_result,e.round_seconds]),
    [['restarted',60],['disconnected',0]]);
  assert.equal(events.at(-3).room_error_type,'denied');
  assert.equal(events.at(-1).room_result,'disconnected');
});
