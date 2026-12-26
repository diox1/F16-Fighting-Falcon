import {test} from 'node:test';
import assert from 'node:assert/strict';
import {recorder} from '../dist/recorder.js';
import {Flight} from '../dist/flight.js';
import {sortie,missions} from '../dist/missions.js';
import {weather} from '../dist/atmosphere.js';
import {attach} from '../dist/payload.js';
import {spendWeapon,reloadWeapons} from '../dist/reload.js';
function setup(id=0){
  const tape=recorder(),f=new Flight(missions[id].start,()=>0,()=>{}),m=sortie(id),w=weather(1);
  tape.record(f,m,w,0);
  return {tape,f,m,w};
}
test('Flight recorder interpolates position, quaternion, lighting and chamber pressure without mutating live flight',()=>{
  const {tape,f,m,w}=setup();
  const pos=f.pos.clone(),level=w.ambient.r;
  f.time=.05;f.pos.x+=80;f.rot.setFromAxisAngle(f.forward,Math.PI/2);w.ambient.r+=.2;f.sync();
  tape.record(f,m,w,.9);
  const {jet,sky,flash}=tape.sample(.025);
  assert.equal(jet.pos.x,pos.x+40);
  assert.ok(Math.abs(jet.right.y+Math.SQRT1_2)<1e-6);
  assert.ok(Math.abs(sky.ambient.r-level-.1)<1e-6);
  assert.equal(flash,.45);assert.equal(jet.boomAge,Infinity);
  jet.pos.set(0,0,0);sky.ambient.r=2;
  assert.equal(f.pos.x,pos.x+80);
  assert.equal(w.ambient.r,level+.2);
  assert.ok(tape.sample(0).jet.pos.equals(pos));
  assert.equal(tape.sample(0).sky.ambient.r,level);
});
test('the first skin chip creates a mark and a scrub restores the exact number of missing panels',()=>{
  const {tape,f,m,w}=setup();
  for(let i=1;i<=6;i++){
    f.time=i*.4;f.panels=i;f.skinWear=i/6;tape.record(f,m,w,0);
    f.time+=.03;tape.record(f,m,w,0,true);
  }
  f.time=3;f.damage=.12;f.losses=1;tape.record(f,m,w,0);
  assert.deepEqual(tape.events().map(e=>e.name),['Wing skin','Damage']);
  for(const t of [2.7,.01,.39,.43,1.22,1.15,2.5]){
    const {jet}=tape.sample(t);
    assert.equal(jet.panels,Math.min(6,Math.floor(t/.4)));
    assert.equal(jet.losses,0);
  }
});

test('Recorder retains at most the latest 45 seconds and clears fully on restart',()=>{
  const {tape,f,m,w}=setup();
  for(let i=1;i<=12000;i++){f.time=i/120;tape.record(f,m,w,0)}
  tape.record(f,m,w,0,true);
  assert.ok(tape.start>=55&&tape.start<55.09);assert.equal(tape.end,100);
  assert.ok(Math.abs(tape.sample(91.07).jet.time-91.07)<1e-8);
  assert.equal(tape.sample(-1).jet.time,tape.start);
  tape.clear();assert.equal(tape.sample(0),null);assert.deepEqual(tape.events(),[]);
});
test('A boom is not interpolated into existence before Mach 1, crash time continues after impact',()=>{
  const {tape,f,m,w}=setup();
  f.time=.1;f.boomAge=0;tape.record(f,m,w,0);
  f.time=.2;f.boomAge=.1;f.crashed=true;tape.record(f,m,w,0);
  f.crashTime=3.6;tape.record(f,m,w,0);
  assert.deepEqual(tape.events().map(e=>e.name),['Mach 1','Impact']);
  assert.equal(tape.sample(.09).jet.boomAge,Infinity);
  assert.ok(Math.abs(tape.sample(.15).jet.boomAge-.05)<1e-6);
  assert.equal(tape.sample(1.2).jet.crashTime,1);
  assert.ok(!tape.sample(.1).jet.crashed);
});
test('reload is recorded on its exact frame, independently of the cumulative shot count',()=>{
  const {tape,f,m,w}=setup(5);attach(f,m);
  f.time=1;spendWeapon(m.loadout,'missiles',f.time);m.shots++;tape.record(f,m,w,0);
  f.time=5.99;tape.record(f,m,w,0);
  f.time=6;assert.ok(reloadWeapons(f,m,()=>{},()=>{}));tape.record(f,m,w,0);
  assert.deepEqual(tape.events().map(e=>e.name),['Launch','Reload']);
  assert.equal(tape.sample(6).op.loadout.missiles,4);
  assert.equal(tape.sample(5.99).op.loadout.missiles,3);
  assert.equal(tape.sample(6).op.shots,1);
});
test('Replay can scrub backwards through guided flight, impact and a change of target',()=>{
  const {tape,f,m,w}=setup(7);
  f.time=1;m.bomb={pos:f.pos.clone(),rot:f.rot.clone(),age:.3};m.shots=1;tape.record(f,m,w,0);
  f.time=2;m.bomb=null;m.blast=m.target.clone();m.blastAge=0;m.ships[0].disabled=true;m.target=m.path[1];tape.record(f,m,w,0);
  assert.deepEqual(tape.events().map(e=>e.name),['Release','Hit']);
  assert.equal(tape.sample(2).op.ships[0].disabled,true);assert.equal(tape.sample(2).op.bomb,null);
  const state=tape.sample(1.5).op;
  assert.ok(state.bomb.pos.equals(f.pos));assert.equal(state.ships[0].disabled,false);
  assert.equal(state.blast,null);assert.ok(state.target.equals(m.path[0]));
  assert.equal(tape.sample(0).op.bomb,null);
});
