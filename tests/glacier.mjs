import test from 'node:test';
import assert from 'node:assert/strict';
import {Scene,PerspectiveCamera} from '../dist/three.module.js';
import {Flight,position} from '../dist/flight.js';
import {missions,sortie,tick} from '../dist/missions.js';
import {attach} from '../dist/payload.js';
import {reloadWeapons} from '../dist/reload.js';
import {along,direction,length} from '../dist/pass.js';
import {pursuit} from '../dist/pursuit.js';
import {weather} from '../dist/atmosphere.js';
import {recorder} from '../dist/recorder.js';

function chase(start,ground=()=>0){
  const calls=[],play=name=>calls.push(name);
  const f=new Flight(missions[5].start,ground,play),m=sortie(5);
  attach(f,m,{tip:'missileLite',outer:'missile'});
  const d=direction(start);
  m.pilot.heading=Math.atan2(d.x,-d.z);
  along(start,m.target);m.advance=start;
  function step(dt,gap=530){
    f.time+=dt;
    if(m.target){
      along(m.advance-gap,f.pos);f.alt=f.pos.y;
      f.forward.subVectors(m.target,f.pos).normalize();
    }
    tick(f,m,dt,play,()=>{},ground);
  }
  return {f,m,calls,step};
}

test('weapons are live at entry and the first partial lock provokes a break',()=>{
  const {f,m,step,calls}=chase(790);
  let partial=false;
  for(let i=0;i<120&&!m.ready;i++){
    step(1/30);
    if(m.breakAge<.5&&!m.ready&&m.aim>0&&m.aim<1)partial=true;
  }
  assert.ok(!f.failure&&partial&&m.ready&&m.station<1000&&f.time<2);
  assert.deepEqual(calls.filter(k=>k==='locked'),['locked']);
  m.action=true;step(1/30);
  assert.equal(m.shots,1);
  assert.ok(m.rockets[0].trace<.05&&m.tracking<2);
});

test('the same spread of sight errors gives a narrow early opportunity and a forgiving exit',()=>{
  // Sample the same 15 nose directions on each leg. The missile must
  // actually cross the drone, with no scripted hit or time gate.
  const forward=position(0,0,-1);
  function hits(start){
    let count=0;
    const d=direction(start);
    for(const x of [-.1,-.05,0,.05,.1])for(const y of [-1/15,0,1/15]){
      const ground=()=>0;
      const f=new Flight(missions[5].start,ground,ground),m=sortie(5);
      attach(f,m);
      along(start,m.target);m.advance=start;m.pilot.heading=Math.atan2(d.x,-d.z);
      for(let i=0;i<180&&!m.burst&&!m.blast;i++){
        f.time+=1/30;
        along(m.advance-730,f.pos);
        f.forward.subVectors(m.target,f.pos).normalize();
        if(m.ready){
          m.action=true;
          f.forward.x-=d.z*x;f.forward.z+=d.x*x;f.forward.y+=y;
        }
        f.rot.setFromUnitVectors(forward,f.forward.normalize());f.sync();
        tick(f,m,1/30,ground,ground,ground);
      }
      assert.equal(m.shots,1);
      if(m.droneKill)count++;
    }
    return count;
  }
  const opening=hits(790),middle=hits(21000),exit=hits(33700);
  assert.ok(opening>0&&opening<4&&opening<middle&&middle<exit&&exit>=12,
    'hits across three identical aim sweeps: '+[opening,middle,exit].join(', '));
});

test('a high-speed dive wakes the reserve, which decays as the player falls back',()=>{
  const {f,m,step}=chase(790);
  const dt=1/60;
  let station=0,peak=0,minimum=Infinity;
  for(let i=0;i<15/dt;i++){
    f.speed=i<2/dt?790:190;
    step(dt,m.advance-station);
    station+=f.speed*dt;
    minimum=Math.min(minimum,m.advance-station);
    peak=Math.max(peak,m.speed);
  }
  assert.ok(!f.failure&&!m.blast);
  assert.ok(peak>1700&&minimum>300,'reserve needs to outrun a dive without a pass');
  assert.ok(m.speed<210&&m.advance-station<2500,'the drone must give a slower pursuer a chance to recover');
});

test('launch starts a faster evasive pull and repeated presses cannot skip cooldown',()=>{
  const {f,m,step}=chase(3400),control=chase(3400);
  const dt=1/60;
  for(let i=0;i<180&&!m.ready;i++){step(dt);control.step(dt)}
  assert.ok(m.ready&&control.m.ready);
  // Keep the launcher's attitude off axis so the shot misses. The two
  // targets start from exactly the same pose and partial-lock manoeuvre.
  m.action=true;step(dt);control.step(dt);
  assert.equal(m.shots,1);assert.equal(m.evadeAge,0);
  assert.equal(m.rockets[0].store,'missileLite');
  const fired=f.time;
  let pull=0;
  for(let i=0;i<360&&m.shots<2;i++){
    m.action=true;step(dt);control.step(dt);
    if(f.time-fired<1.25)pull=Math.max(pull,Math.abs(m.target.y-control.m.target.y));
    if(f.time-fired<3.99)assert.ok(!m.ready&&m.shots===1);
  }
  assert.ok(pull>30&&m.burst&&!m.blast);
  assert.ok(m.shots===2&&m.loadout.missiles===2&&f.time-fired>=4);
});

test('missing with the last missile leaves time to reload and acquire a new lock',()=>{
  const {f,m,step}=chase(22000),reload=()=>reloadWeapons(f,m,()=>{},()=>{});
  m.tracking=80;m.loadout.missiles=1;m.shots=3;
  const dt=1/60;
  for(let i=0;i<180&&!m.ready;i++)step(dt);
  assert.ok(m.ready);m.action=true;step(dt);
  assert.equal(m.shots,4);
  m.rockets[0].result='miss';step(dt);step(dt);
  assert.ok(!f.failure&&!m.ready&&!m.button&&!reload());
  for(let i=0;i<300;i++){m.action=true;step(dt)}
  assert.ok(!f.failure&&!m.ready&&!m.aim&&!m.button);
  assert.ok(reload());assert.equal(m.loadout.missiles,4);
  m.action=true;step(dt);assert.equal(m.shots,4);
  for(let i=0;i<200&&!m.ready;i++)step(dt);
  assert.ok(m.ready);m.action=true;step(dt);
  assert.equal(m.shots,5);assert.equal(m.rockets[0].store,'missileLite');
});

for(const traced of [false,true])test('wing strike between frames beats escape and produces one land blast '+(traced?'after':'before')+' tracing',()=>{
  const start=length-15,origin=along(start),d=direction(start).setY(0).normalize();
  // This short ridge clips only the enlarged right wing. Both ends of
  // the 75 ms frame are clear and the drone would have passed the exit.
  const ground=(x,z)=>{
    const across=-(x-origin.x)*d.z+(z-origin.z)*d.x;
    const forward=(x-origin.x)*d.x+(z-origin.z)*d.z;
    return across>11&&Math.abs(forward-2)<2?origin.y+3:0;
  };
  const {f,m,step,calls}=chase(start,ground);
  m.phase=Number(traced);m.tracking=traced?80:0;m.speed=290;
  const w=weather(0),tape=recorder(),scene=new Scene(),camera=new PerspectiveCamera();
  const draw=pursuit(scene,new Scene()),model=scene.getObjectByName('Kestrel range drone');
  step(0,1600);
  tape.record(f,m,w,0,true);camera.position.copy(f.pos);draw(f,m,0,camera,w);
  assert.ok(model.visible&&model.scale.x>1.8);
  step(.075,1600);
  assert.ok(!f.failure&&m.groundBlast&&m.blast&&!m.hit&&!m.target&&!m.ready);
  assert.equal(m.blast.y,ground(m.blast.x,m.blast.z)+1);
  tape.record(f,m,w,0,true);
  for(let i=0;i<10;i++)step(.05);
  tape.record(f,m,w,0,true);
  assert.deepEqual(tape.events().map(e=>e.name),['Drone impact']);
  const {jet,op,sky}=tape.sample(f.time);
  draw(jet,op,.05,camera,sky);
  const plume=scene.getObjectByName('Combustion and spray');
  const kinds=Array.from({length:plume.geometry.instanceCount},(_,i)=>plume.geometry.attributes.style.getW(i));
  assert.ok(!model.visible&&plume.visible&&kinds.includes(4)&&!kinds.includes(3));
  for(let i=0;i<75;i++)step(.05);
  assert.equal(calls.filter(k=>k==='splashDrone').length,1);
  assert.equal(m.done,traced);
  if(!traced)assert.match(f.failure,/trace/);
});
