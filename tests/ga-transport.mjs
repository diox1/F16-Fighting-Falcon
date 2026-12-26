import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';

// Evaluate the real deferred loader against a fresh copy of the module.
// All requests, script loads and timeouts are local fakes.
const source=readFileSync(new URL('../dist/site-tags.js',import.meta.url),'utf8')
  .replace("import('./analytics.js')",'Promise.resolve(analytics)');
const id='G-TEST123456';
let serial=0;
async function fixture(t,options={}){
  const previous=globalThis.window;
  t.after(()=>{if(previous===undefined)delete globalThis.window;else globalThis.window=previous});
  const analytics=await import('../dist/analytics.js?test='+serial++);
  const window=globalThis.window={navigator:{},...options.window};
  const requests=[],scripts=[],frames=[];
  let timeout,ready;
  const appended=new Promise(resolve=>{ready=resolve});
  const document={
    createElement:tag=>({tag,setAttribute(key,value){this[key]=value}}),
    head:{append(script){scripts.push(script);ready(script)}},
    body:{append(frame){frames.push(frame)}},
    referrer:'https://example.invalid/?token=PRIVATE',title:'PRIVATE'
  };
  const location=new URL('https://game.invalid/PRIVATE?queue=PRIVATE#join=FX1234&pin=6789');
  const context={window,navigator:window.navigator,document,location,analytics,AbortSignal,
    setTimeout(fn){timeout=fn},clearTimeout(){timeout=null},
    async fetch(path,init){
      requests.push({path,init});
      if(options.failed)throw new Error('offline');
      return {ok:!options.rejected,json:async()=>options.tags??{measurementId:id}};
    }};
  const run=()=>runInNewContext(source,context);
  const entries=()=>Array.from(window.dataLayer??[],args=>[...args]);
  const events=()=>entries().filter(([cmd])=>cmd==='event');
  return {window,requests,scripts,frames,appended,entries,events,run,timeout:()=>timeout(),...analytics};
}

test('one clean page view and game_open precede a bounded, ordered snapshot of early events',async t=>{
  const f=await fixture(t);
  const params={mission_id:3,from_result:false};
  f.track('mission_select',params);
  params.mission_id=6;
  const loading=f.run(),script=await f.appended;
  await f.run();
  assert.equal(f.requests.length,1);
  const {path,init}=f.requests[0];
  assert.equal(path,'/multiplayer/site-tags');
  assert.equal(init.credentials,'omit');
  assert.equal(init.referrerPolicy,'no-referrer');
  assert.equal(init.redirect,'error');
  assert.equal(script.src,'https://www.googletagmanager.com/gtag/js?id='+id);
  assert.equal(script.referrerPolicy,'no-referrer');
  assert.equal(script.async,true);
  for(let i=1;i<=100;i++)f.track('flight_progress',{flight_seconds:i});
  assert.deepEqual(f.events(),[]);
  script.onload();await loading;
  f.track('page_view');
  f.track('game_open');
  f.track('load_cancel');
  const config=f.entries().filter(([cmd])=>cmd==='config');
  assert.equal(config.length,1);
  assert.equal(config[0][1],id);
  const data=config[0][2];
  assert.equal(data.send_page_view,false);
  assert.equal(data.page_location,'https://game.invalid/');
  assert.equal(data.page_referrer,'');
  assert.equal(data.ignore_referrer,true);
  assert.equal(data.allow_google_signals,false);
  assert.equal(data.allow_ad_personalization_signals,false);
  const log=f.events();
  assert.equal(log.length,27);
  assert.deepEqual(log.map(([,name])=>name).slice(0,3),['page_view','game_open','mission_select']);
  assert.deepEqual(log[2][2],{mission_id:3,from_result:0,send_to:id});
  assert.equal(log[3][2].flight_seconds,1);
  assert.equal(log.at(-2)[2].flight_seconds,23);
  assert.equal(log.at(-1)[1],'load_cancel');
  assert.doesNotMatch(JSON.stringify(f.entries()),/PRIVATE|FX1234|6789|example\.invalid/);
});

test('feedback tracking carries only a submission result, never its contents or ticket number',async t=>{
  const f=await fixture(t),loading=f.run();
  (await f.appended).onload();await loading;
  const payload={title:'PRIVATE',description:'PRIVATE',id:885,username:'PRIVATE',note:'PRIVATE'};
  f.track('feedback_open',payload);
  f.track('github_open',{...payload,url:'PRIVATE'});
  f.track('feedback_submit',{...payload,result:'sent'});
  const sent=f.events().slice(-3);
  assert.deepEqual(sent.map(([,name])=>name),['feedback_open','github_open','feedback_submit']);
  assert.deepEqual(sent[2][2],{result:'sent',send_to:id});
  assert.doesNotMatch(JSON.stringify(sent),/PRIVATE|885/);
});

test('only fixed event names, enumerated labels and permitted numeric metrics reach the tag',async t=>{
  const f=await fixture(t),loading=f.run();
  (await f.appended).onload();await loading;
  const unsafe={room_code:'FX1234',session_id:4312,pin:6789,token:'PRIVATE',
    user_id:'PRIVATE',message:'PRIVATE',error:'PRIVATE',page_location:'?token=PRIVATE',
    query_id:14,client_id:'PRIVATE',send_to:'G-PRIVATE'};
  f.track('not_an_event',unsafe);
  f.track('room_join',{...unsafe,room_access:'private',room_mode:'teams',room_source:'invite',
    room_role:'PRIVATE',player_count:3,ai_count:'6789',round_seconds:3599});
  f.track('load_error',{stage:'aircraft',error_kind:'PRIVATE',error:'PRIVATE'});
  f.track('weapon_impact',{weapon_type:'bomb_xl',target_type:'power_line',aim_mode:'manual',...unsafe});
  f.track('item_destroyed',{items_destroyed:3,game_mode:'mission',mission_id:5,item_type:'tree',...unsafe});
  f.track('flight_progress',{mission_id:6789,distance_miles:2.5,flight_seconds:NaN,airborne_seconds:Infinity,altitude_ft:91});
  const log=f.events().slice(2);
  assert.equal(log.length,5);
  assert.deepEqual(log[0][2],{room_access:'private',room_mode:'teams',room_source:'invite',player_count:3,send_to:id});
  assert.deepEqual(log[1][2],{stage:'aircraft',send_to:id});
  assert.equal(log[2][2].target_type,'power_line');
  assert.equal(log[3][2].items_destroyed,3);
  assert.deepEqual(log[4][2],{distance_miles:2.5,send_to:id});
  assert.doesNotMatch(JSON.stringify(log),/PRIVATE|FX1234|4312|6789|3599/);
  for(const [,name,fields] of log){
    assert.match(name,/^[a-z][a-z0-9_]{0,39}$/);
    assert.ok(Object.keys(fields).length<=25);
    for(const [key,value] of Object.entries(fields)){
      assert.match(key,/^[a-z][a-z0-9_]{0,39}$/);
      assert.ok(String(value).length<=100);
    }
  }
});

test('DNT and GPC skip even the settings request and custom scripts',async t=>{
  for(const flags of [{navigator:{globalPrivacyControl:true}},{navigator:{doNotTrack:'1'}},
    {navigator:{msDoNotTrack:'1'}},{doNotTrack:'1'}]){
    const f=await fixture(t,{window:flags,tags:{measurementId:id,header:'<script></script>'}});
    f.track('load_cancel');await f.run();
    assert.equal(f.requests.length+f.scripts.length+f.frames.length,0);
    assert.equal(f.window.dataLayer,undefined);
  }
});

test('disabled, unavailable or invalid settings never start a tag or collect events',async t=>{
  for(const options of [{failed:true},{rejected:true},{tags:{}},{tags:{measurementId:''}},
    {tags:{measurementId:'G-BAD&pin=1234'}},{window:{['ga-disable-'+id]:true}}]){
    const f=await fixture(t,options);
    f.track('load_cancel');await f.run();f.track('load_cancel');
    assert.equal(f.scripts.length,0);
    assert.equal(f.window.dataLayer,undefined);
    let reconnected=false;
    await f.connectAnalytics(()=>{reconnected=true});
    assert.equal(reconnected,false);
  }
});

test('optional scripts remain sandboxed when the owner turns off GA',async t=>{
  const f=await fixture(t,{tags:{measurementId:'',header:'<script>first()</script>',footer:'<script>last()</script>'}});
  await f.run();
  assert.equal(f.frames.length,1);
  assert.equal(f.frames[0].sandbox,'allow-scripts');
  assert.equal(f.frames[0].referrerPolicy,'no-referrer');
  assert.match(f.frames[0].srcdoc,/first\(\).*last\(\)/);
  assert.equal(f.window.gtag,undefined);
});

test('blocked, timed out or opted-out scripts discard queued and subsequent events',async t=>{
  for(const result of ['error','timeout','optOut']){
    const f=await fixture(t),loading=f.run(),script=await f.appended;
    f.track('load_cancel');
    if(result==='error')script.onerror();
    if(result==='timeout')f.timeout();
    if(result==='optOut'){f.window.navigator.globalPrivacyControl=true;script.onload()}
    await loading;
    for(let i=0;i<100;i++)f.track('load_cancel');
    assert.equal(f.entries().length,1);
    assert.equal(f.entries()[0][0],'js');
    assert.equal(script.onload,null);
  }
});

test('stale preloads, malformed arguments, broken tags and later privacy changes never interrupt play',async t=>{
  const f=await fixture(t),now=Date.now();
  f.track('load_cancel');
  t.mock.method(Date,'now',()=>now+11000);
  const loading=f.run();
  (await f.appended).onload();await loading;
  assert.deepEqual(f.events().map(args=>args[1]),['page_view','game_open']);
  const gtag=f.window.gtag;
  f.track('menu_open',{get menu(){throw new Error('bad field')}});
  f.window.gtag=()=>{throw new Error('blocked')};
  assert.doesNotThrow(()=>f.track('flight_start'));
  f.window.gtag=gtag;
  f.window.navigator.doNotTrack='1';
  f.track('load_cancel');
  assert.equal(f.window['ga-disable-'+id],true);
  assert.equal(f.events().length,2);
});
