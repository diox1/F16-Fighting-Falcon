import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {PerspectiveCamera} from '../dist/three.module.js';
import {Flight,position} from '../dist/flight.js';
import {attach,damageScale} from '../dist/payload.js';
import {sortie,tick} from '../dist/missions.js';
import {flyMissile,launch} from '../dist/operations.js';
import {flyBomb} from '../dist/drops.js';
import {registerImpact} from '../dist/practice.js';
import {pressure} from '../dist/pressure.js';
import {createWeaponCamera} from '../dist/weapon-camera.js';
import {recorder} from '../dist/recorder.js';
import {weather} from '../dist/atmosphere.js';
import {along} from '../dist/pass.js';
import {elevationMap,ground} from '../dist/terrain.js';

const sea=()=>-80,quiet=()=>{},dt=1/60;
const jet=()=>new Flight({pos:[0,200,0],speed:180,pitch:-10,throttle:.6},sea,quiet);

test('free fire scales a single surface impact from a pod rocket through the largest bomb',()=>{
  let previous=0;
  for(const outer of ['rocketPod','missileLite','missile','missileHeavy','bombLite','bomb','bombHeavy','bombXL']){
    const f=jet(),m=sortie(0);
    attach(f,m,{tip:'empty',outer});
    m.chooseWeapon=m.action=true;
    for(let i=0;i<600&&!m.impacts?.length;i++){
      f.time+=dt;
      tick(f,m,dt,quiet,quiet,sea);
    }
    assert.equal(m.impacts.length,1);
    const hit=m.impacts[0];
    assert.deepEqual([hit.kind,hit.store,hit.serial,hit.pos.y],['water',outer,1,0]);
    assert.equal(hit.scale,(outer.startsWith('bomb')?.92:.49)*damageScale(outer));
    assert.ok(hit.scale>previous,outer);
    previous=hit.scale;
    assert.equal(m.fronts.length,1);
    assert.equal(m.fronts[0].scale,hit.scale);
    f.time+=6.3;
    tick(f,m,dt,quiet,quiet,sea);
    assert.equal(m.impacts.length,0);
  }
});

test('a guided bomb misses the ship, the camera frames the plume and replay preserves its arrival',()=>{
  const f=jet(),m=sortie(7),tape=recorder(),w=weather(0);
  const watch=createWeaponCamera(sea),lens=new PerspectiveCamera(60,16/9,.55,70000);
  attach(f,m,{outer:'bombXL'});
  m.ships=[{hdg:0,pos:position(400,0,-2000)}];m.index=0;m.target=m.ships[0].pos.clone().setY(18);
  tape.record(f,m,w,0,true);
  for(let frame=0;frame<600&&!m.burst;frame++){
    watch.before(f,m,{fireHeld:true},dt);
    f.time+=dt;
    if(!frame)launch(f,m,false,quiet);
    if(flyBomb(f,m,dt,sea)==='miss')m.bomb=null;
    pressure(f,m,quiet);
    watch.after(f,m,dt);watch.apply(lens);
  }
  assert.ok(m.burstWater&&m.bombMiss&&!m.blast);
  assert.equal(m.impacts.length,1);
  assert.equal(m.fronts.length,1);
  const hit=m.impacts[0];
  assert.equal(hit.scale,.92*damageScale('bombXL'));
  assert.equal(watch.impactScale,hit.scale);
  assert.equal(watch.phase,'impact');
  tape.record(f,m,w,0,true);
  assert.equal(tape.sample(0).op.impacts,undefined);
  assert.ok(tape.sample(f.time).op.burstWater);
  assert.equal(tape.sample(f.time).op.impacts[0].time,hit.time);
  for(let i=0;i<60;i++){
    watch.before(f,m,{fireHeld:true},dt);watch.after(f,m,dt);watch.apply(lens);
  }
  for(const height of [0,170]){
    const screen=hit.pos.clone().setY(height).project(lens);
    assert.ok(Math.abs(screen.x)<1&&Math.abs(screen.y)<1&&Math.abs(screen.z)<1);
  }
});

test('a guided missile hitting water during pursuit creates a single splash, unlike a ridge strike',()=>{
  for(const surface of [sea,()=>40]){
    const f=jet(),m=sortie(5);
    m.target=position(0,30,-1600);
    launch(f,m,true,quiet);
    const shot=m.rockets[0];
    shot.dir.set(0,-1,0);shot.pos.y=Math.max(0,surface())+.5;
    assert.equal(flyMissile(f,m,dt,surface),'miss');
    assert.equal(flyMissile(f,m,dt,surface),'miss');
    assert.equal(m.burstWater,surface===sea);
    assert.equal(m.impacts?.length??0,surface===sea?1:0);
    if(surface===sea)assert.equal(m.impacts[0].pos.y,0);
  }
});

test('the surveyed river takes a splash without a crater, but a boat on the same surface takes a normal hit',async()=>{
  const original=globalThis.fetch;
  globalThis.fetch=async url=>new Response(await readFile(url));
  try{await elevationMap()}finally{globalThis.fetch=original}
  const pos=along(11000);
  pos.y=ground(pos.x,pos.z);
  assert.ok(pos.y>0);
  const shot={pos,kind:'bomb',store:'bombHeavy'};
  const hit=registerImpact({time:1},{},shot,ground,quiet);
  assert.equal(hit.kind,'water');
  assert.equal(hit.pos.y,pos.y);
  assert.equal(ground(pos.x,pos.z),pos.y);
  const ship=registerImpact({time:2},{},{...shot,object:'ship'},ground,quiet);
  assert.equal(ship.kind,'ship');
});
