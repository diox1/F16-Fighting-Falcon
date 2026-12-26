import test,{before} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {Euler} from '../dist/three.module.js';
import {Flight,DEG,RAD} from '../dist/flight.js';
import {weaponAssist} from '../dist/weapon-assist.js';
import {attach} from '../dist/payload.js';
import {elevationMap,ground} from '../dist/terrain.js';
import {along,direction} from '../dist/pass.js';
import {crossingSpecs,crossingLayout,crossingImpact} from '../dist/crossings.js';

before(async()=>{
  const fetch=globalThis.fetch;
  globalThis.fetch=async url=>new Response(await readFile(url));
  try{await elevationMap()}finally{globalThis.fetch=fetch}
});

const stick=Object.freeze({roll:1,pitch:-1,yaw:-1,brake:true,level:true,throttle:-1});
function aircraft(start,floor=ground){
  const f=new Flight({speed:216,throttle:.58,skinSeed:3,...start},floor,()=>{});
  attach(f,{id:0},{tip:'missile',outer:'bomb',inner:'tank'});
  return f;
}
function fly(f,seconds,assist=true,storm=0){
  let clearance=f.agl;
  for(let i=0;i<seconds*120;i++){
    const u=weaponAssist(f,stick,assist);
    assert.ok(!u.level&&!u.brake&&Math.abs(u.pitch)<=1&&Math.abs(u.roll)<=1&&Math.abs(u.yaw)<=1);
    f.step(1/120,u,assist,storm);
    assert.ok(!f.failure,f.failure);
    assert.equal(crossingImpact(f,1/120),null);
    clearance=Math.min(clearance,f.agl);
  }
  return clearance;
}

for(const assist of [false,true])test('recovery uses the flight controls and returns level, assist '+assist,()=>{
  const f=aircraft({pos:[0,720,0],pitch:-16},()=>0);
  f.rot.setFromEuler(new Euler(f.elevation,0,-82*RAD,'YXZ'));f.sync();
  const state=JSON.stringify(f);
  assert.notEqual(weaponAssist(f,stick,assist),stick);
  assert.equal(JSON.stringify(f),state,'command changed the aircraft before the physics step');
  fly(f,6,assist);
  assert.ok(Math.abs(f.elevation)<.005&&Math.abs(f.bank)<.005);
  assert.ok(f.alt<700&&f.alt>550,'recovery follows a physical pullout');
  f.step(1/60,{roll:-1},assist);
  assert.ok(f.roll<0,'manual control resumes immediately');
});

test('a narrow ridge missed by a single four-second lookahead is cleared before levelling',()=>{
  const f=aircraft({pos:[0,130,0],speed:220},(x,z)=>Math.abs(z+670)<18?150:0);
  assert.ok(weaponAssist(f,stick).pitch>0);
  assert.ok(fly(f,8)>55);
  assert.ok(Math.abs(f.elevation)<.01);
});

for(const spec of crossingSpecs)test('early climb and late level passage at the '+spec.kind,()=>{
  const s=crossingLayout(spec);
  for(const late of [false,true]){
    const d=late?285:730,pos=s.origin.clone().addScaledVector(s.forward,-d);
    pos.y+=s.height-(late?50:0);
    const f=aircraft({pos:pos.toArray(),speed:184,hdg:-DEG*s.yaw});
    fly(f,d/184+.2);
    assert.ok(f.pos.clone().sub(s.origin).dot(s.forward)>10);
    const height=f.alt-s.origin.y-s.height;
    assert.ok(late?height< -35:height>32);
  }
});

test('a loaded jet clears the Skala Bridge suspension towers',()=>{
  const h=Math.atan2(1100,1500);
  const f=aircraft({pos:[1850-1250*Math.sin(h),70,-7000+1250*Math.cos(h)],hdg:h*DEG});
  fly(f,6.5);
  assert.ok(f.alt>332);
});

test('an obstructed turn in the pass recovers without a windshield view',()=>{
  const s=22386,v=direction(s);
  const f=aircraft({pos:along(s).toArray(),speed:325,hdg:DEG*Math.atan2(v.x,-v.z)});
  assert.ok(fly(f,8,false,.7)>15);
  assert.equal(f.damage,0);
});
