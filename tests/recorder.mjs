import {test} from 'node:test';
import assert from 'node:assert/strict';
import {recorder} from '../dist/recorder.js';
import {flightReview} from '../dist/review.js';
import {beginRescue,stepRescue} from '../dist/rescue.js';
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
test('pre-shock condensation follows the pressure build instead of popping on at Mach 1',()=>{
  const {tape,f,m,w}=setup();
  f.sonicBuild=.7;f.time=.1;tape.record(f,m,w,0);
  f.sonicBuild=0;f.time=.2;f.boomAge=0;tape.record(f,m,w,0);
  assert.ok(Math.abs(tape.sample(.05).jet.sonicBuild-.35)<1e-6);
  assert.ok(Math.abs(tape.sample(.15).jet.sonicBuild-.85)<1e-6);
  assert.equal(tape.sample(.2).jet.sonicBuild,0);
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

test('the pilot and moving risers interpolate independently from a stationary wreck',()=>{
  const {tape,f,m,w}=setup();
  f.time=1;f.losses=6;
  const r=beginRescue(f,m,()=>100);
  r.heading=Math.PI-.1;
  tape.record(f,m,w,0);
  const start=r.pos.clone(),velocity=r.vel.clone();
  f.crashTime=r.time=.1;
  r.pos.x+=8;r.pos.y-=3;r.agl-=3;r.vel.y-=1;
  r.bank=.46;r.flare=.8;r.steer=-.6;r.deploy=.4;r.heading=-Math.PI+.1;
  tape.record(f,m,w,0);
  const {jet,op}=tape.sample(1.05);
  assert.ok(jet.pos.equals(f.pos));
  assert.ok(Math.abs(op.rescue.pos.x-start.x-4)<1e-6);
  assert.ok(Math.abs(op.rescue.pos.y-start.y+1.5)<1e-6);
  assert.ok(Math.abs(op.rescue.heading-Math.PI)<1e-6,'interpolate across the wrap');
  for(const name of ['bank','flare','steer','deploy','time'])assert.ok(Math.abs(op.rescue[name]-.5*r[name])<1e-6);
  op.rescue.pos.set(0,0,0);op.rescue.vel.set(0,0,0);
  assert.ok(r.pos.x>0&&r.vel.length()>0);
  assert.ok(tape.sample(1).op.rescue.pos.equals(start));
  assert.ok(tape.sample(1).op.rescue.vel.equals(velocity));
  assert.equal(tape.sample(.999).op.rescue,null);

  // The canopy opens and the pilot is lost between two normal samples.
  f.crashTime=r.time=.105;r.deploy=.46;tape.record(f,m,w,0);
  f.crashTime=r.time=.11;r.status='lost';r.reason='Water landing';tape.record(f,m,w,0);
  assert.deepEqual(tape.events().map(e=>e.name),['Ejection','Canopy','Pilot lost']);
  assert.equal(tape.sample(1.109).op.rescue.status,'descending');
  assert.equal(tape.sample(1.11).op.rescue.reason,'Water landing');
  assert.equal(tape.sample(1.109).op.rescue.reason,'');
});

test('a replay opens before ejection and follows the actual pilot through landing and beacon',t=>{
  const {tape,f,m,w}=setup();
  const floor=()=>123;
  f.time=2;tape.record(f,m,w,0);
  f.time=3;f.losses=6;
  const r=beginRescue(f,m,floor);
  for(let i=0;i<40*120&&r.elapsed<3.2;i++){
    stepRescue(f,m,{slewX:i<1100?.3:0},1/120,floor);
    f.crashTime+=1/120;
    tape.record(f,m,w,0);
  }
  assert.equal(r.status,'safe');
  const events=tape.events();
  assert.deepEqual(events.map(e=>e.name),['Ejection','Canopy','Safe landing']);
  assert.ok(events[2].t>events[0].t+12);
  assert.equal(tape.sample(events[2].t-.001).op.rescue.beacon,false);
  assert.equal(tape.sample(events[2].t).op.rescue.beacon,true);
  assert.ok(tape.sample(tape.end).op.rescue.elapsed>3);

  const elements={},sounds=[],drawn=[];
  const make=()=>({classList:{remove(){}},setAttribute(){},focus(){},replaceChildren(){},appendChild(){}});
  let callback;
  const globals={
    window:new EventTarget(),document:{createElement:make,getElementById:id=>elements[id]??=make()},
    requestAnimationFrame:fn=>{callback=fn;return 1},cancelAnimationFrame:()=>{callback=null}
  };
  for(const [name,value] of Object.entries(globals)){
    const old=Object.getOwnPropertyDescriptor(globalThis,name);
    t.after(()=>{if(old)Object.defineProperty(globalThis,name,old);else delete globalThis[name]});
    globalThis[name]=value;
  }
  const graphics={camera:{userData:{}},draw(f,m){drawn.push(m.rescue?.pos.y)}};
  const sound={start(){},play(name){sounds.push(name)},update(){}};
  flightReview(tape,graphics,sound)(()=>{});
  assert.equal(drawn[0],undefined);
  let frame=performance.now();
  for(let i=0;i<600&&callback;i++)callback(frame+=100);
  assert.ok(drawn.some(y=>y>800)&&drawn.some(y=>y<500));
  assert.equal(drawn.at(-1),123);
  assert.equal(elements.angleName.textContent,'Recovery');
  assert.match(elements.readout.textContent,/Beacon/);
  for(const cue of ['seatRelease','canopyOpen','pilotLanding'])assert.equal(sounds.filter(e=>e===cue).length,1);
  assert.ok(sounds.includes('rescueBeacon'));
  elements.playhead.value=1;elements.playhead.oninput();
  assert.equal(elements.angleName.textContent,'Orbit');
  assert.equal(drawn.at(-1),undefined);
  assert.equal(elements.tapeCamera.disabled,false);
  elements.closeTape.onclick();
});
