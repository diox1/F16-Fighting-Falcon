import test,{before,after,beforeEach} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {connectAnalytics} from '../dist/analytics.js';
import {beginCombat,combat,combatEvent,finishCombat} from '../dist/ga-combat.js';
import {damageReporter,flushDamage} from '../dist/ga-damage.js';
import {position as p} from '../dist/flight.js';
import {airport} from '../dist/airfields.js';
import {airfieldDamage} from '../dist/airfield-damage.js';
import {breakableSpan} from '../dist/span-damage.js';
import {updateFree} from '../dist/practice.js';
import {sandbox} from '../dist/sandbox.js';
import {berths,strikeVessels} from '../dist/vessels.js';
import {blastSite} from '../dist/pressure.js';
import {Scene} from '../dist/three.module.js';
import {createTerrain,ground,resetTerrain} from '../dist/terrain.js';
import {traceScenery,resetScenery} from '../dist/settlements.js';

const original=globalThis.window,events=[];
before(async()=>{
  globalThis.window={navigator:{},gtag(kind,name,{send_to,...data}){
    if(kind==='event'&&name==='item_destroyed')events.push(data);
  }};
  await connectAnalytics(async()=> 'G-TEST123456');
});
after(()=>{
  if(original===undefined)delete globalThis.window;else globalThis.window=original;
});
beforeEach(()=>{events.length=0});
const noop=()=>{};
function live(t,details={}){
  const f={time:1},m={id:0,...details};
  beginCombat(f,m);
  t.after(()=>finishCombat(m,'exit'));
  return {f,m};
}
function expected(item_type,items_destroyed=1,mission_id=0,game_mode=mission_id?'mission':'free_flight'){
  return {item_type,items_destroyed,mission_id,game_mode};
}

test('one blast batches airfield losses by category, never transmitting raw fixture names or replaying a collapse',t=>{
  const {m}=live(t),field=airfieldDamage();
  t.after(()=>field.dispose());
  const kinds=['car','truck','hangar','parked jet','tractor','fuel tank','unlisted label'];
  kinds.forEach((kind,i)=>field.add(725+i*4,270,kind,[3,3,3]));
  const strike=()=>blastSite(p(airport.x+737,airport.y+1,270),43,1,'bomb',m);
  assert.equal(strike(),7);
  assert.equal(strike(),0);
  field.update(0);field.update(2);
  flushDamage(m);
  assert.deepEqual(events,[expected('vehicle',3),expected('building'),expected('parked_aircraft'),expected('fuel_tank')]);
});

test('a follow-up strike counts only newly broken bridge or wire sections',t=>{
  const {m}=live(t),report=damageReporter(m);
  for(const [kind,type] of [['bridge','bridge_section'],['power lines','power_line_section']]){
    const span=breakableSpan(0,100,10,()=>0);
    span.strike(50,10,2,report,kind);
    span.strike(50,10,3,report,kind);
    span.strike(70,10,4,report,kind);
    span.update(0);span.update(5);
    flushDamage(m);
    assert.deepEqual(events.at(-1),expected(type,span.pieces.filter(p=>p.down).length));
  }
  assert.equal(events.length,2);
});

test('struck ships and disabled radars count once and a live manual jet intercept gets one aircraft',t=>{
  const {f,m}=live(t,{kills:0});
  const [x,z,length]=berths[0];
  const strike=(x,z)=>strikeVessels(m,p(x,80,z),p(x,0,z),0,1,1/60);
  assert.equal(strike(x+length/2,z),'ship');
  assert.equal(strike(x+length/2,z),'');
  m.site={sea:false,hdg:0,pos:p(-18000,0,0)};
  assert.equal(strike(-18000,0),'radar');
  assert.equal(strike(-18000,0),'');
  m.foe={pos:p(0,300,-8)};
  m.manualShots=[{pos:p(0,300,0),dir:p(0,0,-1),speed:500,age:0,kind:'missile',store:'missile'}];
  updateFree(f,m,1/60,noop,noop,()=>0);
  assert.equal(m.kills,1);
  combat(f,m);combat(f,m);
  assert.deepEqual(events,[expected('boat'),expected('radar'),expected('aircraft')]);
});

test('only the live mission owns its damage hook and ending a flight flushes pending results once',t=>{
  const {m}=live(t,{id:5}),report=damageReporter(m);
  assert.equal(damageReporter({...m}),undefined);
  report('drone');
  finishCombat(m,'complete');finishCombat(m,'complete');
  assert.equal(damageReporter(m),undefined);
  const replay=live(t,{id:5,replay:true});
  assert.equal(damageReporter(replay.m),undefined);
  const next=live(t);
  report('drone');
  for(const bad of [NaN,0,-1,Infinity,1.2])damageReporter(next.m)('house',bad);
  flushDamage(next.m);
  assert.deepEqual(events,[expected('drone',1,5)]);
});

test('a guided round arriving after a manual strike does not claim the same target twice',t=>{
  const {f,m}=live(t,{site:{sea:false,hdg:0,pos:p(-18000,0,0)},rockets:[],flares:[],blastAge:0});
  assert.equal(strikeVessels(m,p(-18000,80,0),p(-18000,0,0),0,1,1/60),'radar');
  m.bomb={pos:p(-18000,8,0),result:'hit',age:1,time:1};
  sandbox(f,m,1/60,noop,noop,()=>0);
  combat(f,m);
  assert.deepEqual(events,[expected('radar')]);
});

test('online credit requires a distinct server kill by this player, with no duplicate from score, remote fire or local effects',t=>{
  const {f,m}=live(t,{online:true,playerId:'me'});
  const frame={actors:[{id:'me'},{id:'other'},{id:'bot',npc:true}]};
  const event=(id,from,to,type='kill')=>combatEvent(m,{id,type,from,to},frame);
  assert.equal(damageReporter(m),undefined);
  event(1,'me','other','fire');event(2,'other','bot');event(3,'bot','me');
  m.kills=9;
  combat(f,m);
  assert.equal(events.length,0);
  event(4,'me','other');event(4,'me','other');event(5,'me','bot');
  combat(f,m);
  event(4,'me','other');event(5,'me','bot');
  combat(f,m);
  assert.deepEqual(events,[expected('aircraft',1,0,'multiplayer'),expected('interceptor',1,0,'multiplayer')]);
});

test('a real garden blast totals houses, trees and passing traffic without counting distant tree proxies',async t=>{
  const fetch=globalThis.fetch;
  globalThis.fetch=async url=>new Response(await readFile(url));
  try{await createTerrain(new Scene()).ready}finally{globalThis.fetch=fetch}
  t.after(()=>{resetScenery();resetTerrain()});
  const {m}=live(t),lot=p(1160,ground(1160,930),930);
  const roof=traceScenery(lot.clone().add(p(0,65,0)),lot);
  assert.equal(roof.kind,'house');
  const count=blastSite(roof,43,2,'bomb',m);
  assert.equal(blastSite(roof,43,2,'bomb',m),0);
  assert.equal(new Set(events.map(e=>e.item_type)).size,events.length);
  assert.ok(events.some(e=>e.item_type==='building'));
  assert.ok(events.find(e=>e.item_type==='tree').items_destroyed>1);
  assert.equal(events.reduce((n,e)=>n+e.items_destroyed,0),count);
});
