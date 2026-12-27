import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {Scene} from '../dist/three.module.js';
import {Flight} from '../dist/flight.js';
import {beginRescue,stepRescue,loseRescue,rescueSurface,descentTime} from '../dist/rescue.js';
import {carrier} from '../dist/airfields.js';
import {along} from '../dist/pass.js';
import {createTerrain,ground,riverWater} from '../dist/terrain.js';
import {damageScenery,resetScenery} from '../dist/settlements.js';

const dry=()=>35,sea=()=>-80;
function pilot(height=450,land=dry,x=400,z=2200){
  const f=new Flight({pos:[x,height+Math.max(0,land(x,z)),z],speed:205,throttle:.55},land,()=>{});
  f.losses=6;
  return {f,m:{},land};
}
function fly({f,m,land},input={},hz=60,end=49){
  const r=beginRescue(f,m,land);
  assert.ok(r);
  for(let i=0;i<hz*end&&r.status==='descending';i++)
    stepRescue(f,m,typeof input==='function'?input(r):input,1/hz,land);
  return r;
}

test('only airborne failures trigger ejection, once per life, keeping flight and debrief data',()=>{
  const {f,m}=pilot();
  for(const losses of [0,1,2,3,4]){
    f.losses=losses;
    assert.equal(beginRescue(f,m,dry),null);
  }
  f.losses=5;f.bank=1;
  const r=beginRescue(f,m,dry);
  assert.ok(f.crashed&&f.failure);
  assert.equal(r.status,'descending');
  assert.equal(beginRescue(f,m,dry),r);
  const frozen=f.pos.clone();
  stepRescue(f,m,{},1,dry);
  assert.deepEqual(f.pos,frozen);
  assert.ok(r.deploy>0&&r.deploy<1&&r.pos.y>f.pos.y);
  for(const surface of ['rock','water','grass','runway','carrier','air']){
    const {f,m}=pilot();
    f.crashed=true;f.failure='You struck the bridge.';f.surface=surface;
    assert.equal(beginRescue(f,m,dry),null);
  }
  for(const blocked of [{grounded:true},{settling:true},{failure:'Time expired.'}]){
    assert.equal(beginRescue(Object.assign(pilot().f,blocked),{},dry),null);
  }
  assert.equal(beginRescue(pilot().f,{done:true},dry),null);
  const hit=pilot();
  Object.assign(hit.f,{losses:0,failure:'Shot down',crashed:true});
  assert.equal(fly(hit).status,'safe');
  assert.equal(hit.f.failure,'Shot down');
});

test('steering changes the landing zone and an open, level touchdown sends a beacon',()=>{
  const shore=x=>x>470?5:-5;
  const straight=fly(pilot(150,shore));
  assert.equal(straight.reason,'Water landing');
  const p=pilot(150,shore);
  const r=fly(p,({time,agl})=>({slewX:time>3&&time<4.6?1:0,slewY:agl<8?1:0}));
  assert.ok(r.pos.x>500&&r.beacon);
  assert.equal(r.status,'safe');assert.equal(r.pos.y,5);
  assert.equal(r.vel.length(),0);
  assert.equal(loseRescue(p.m,'late hit').status,'safe');
  const landed=r.pos.clone();
  stepRescue(p.f,p.m,{slewX:1},2,shore);
  assert.deepEqual(r.pos,landed);
  assert.equal(r.elapsed,2);
  const left=fly(pilot(),{slewX:-1},60,3);
  const right=fly(pilot(),{slewX:1},60,3);
  assert.ok(left.heading<0&&right.heading>0&&Math.abs(left.heading+right.heading)<1e-5);
});

test('braking trades range for a softer landing, diving or turning into the ground fails',()=>{
  const flare=fly(pilot(400),{slewY:1});
  const normal=fly(pilot(400));
  const dive=fly(pilot(400),{slewY:-1});
  assert.ok(flare.beacon&&normal.beacon&&flare.time>normal.time&&flare.pos.z>normal.pos.z);
  assert.ok(!dive.beacon&&dive.status==='lost'&&dive.time<normal.time);
  assert.match(dive.reason,/too fast/);
  assert.match(fly(pilot(85),{slewX:1}).reason,/bank/);
  assert.match(fly(pilot(120,x=>65+.9*(x-400))).reason,/steep/);
  const collision=pilot(12);
  collision.f.forward.set(0,-1,0);
  assert.match(fly(collision).reason,/open in time/);
  const interrupted=pilot();
  const r=fly(interrupted,{},60,4);
  const last=r.pos.clone();
  loseRescue(interrupted.m,'Hit under canopy');
  stepRescue(interrupted.f,interrupted.m,{},4,dry);
  assert.equal(r.status,'lost');assert.ok(!r.beacon);
  assert.deepEqual(r.pos,last);
});

test('carrier deck is dry, its island is unsafe and missing the deck means water',()=>{
  assert.deepEqual(rescueSurface(carrier.x,carrier.z,sea),{y:carrier.y,hazard:''});
  assert.equal(rescueSurface(carrier.x+36,carrier.z,sea).hazard,'structure');
  assert.equal(rescueSurface(carrier.x-90,carrier.z,sea).hazard,'water');
  const deck=fly(pilot(45,sea,carrier.x,carrier.z+220));
  assert.equal(deck.status,'safe');
  assert.equal(deck.pos.y,carrier.y);
  const p=pilot(60,sea,carrier.x,carrier.z+200);
  const r=beginRescue(p.f,p.m,sea);
  r.pos.set(carrier.x,12,carrier.z+carrier.halfLength+.06);
  r.vel.set(0,-5,-13);r.time=8;r.deploy=1;r.agl=12;
  stepRescue(p.f,p.m,{},.1,sea);
  assert.match(r.reason,/hull/);assert.equal(r.status,'lost');
  assert.ok(r.pos.y<carrier.y);
});

test('compressed stratospheric descent returns to controlled final and works at 30–240 Hz',()=>{
  const slow=fly(pilot(19000),{slewY:1},30);
  const fast=fly(pilot(19000),{slewY:1},240);
  assert.ok(slow.beacon&&fast.beacon&&slow.time<45&&slow.time>25);
  assert.ok(slow.pos.distanceTo(fast.pos)<1);
  assert.ok(Math.abs(slow.time-fast.time)<.1);
  assert.equal(slow.compression,1);
  assert.equal(descentTime(52),10);
  assert.ok(descentTime(15000)>20&&descentTime(15000)<40);
});

test('the live survey recognizes elevated river water and forest crowns, including cleared trees',async()=>{
  const original=globalThis.fetch;
  globalThis.fetch=async url=>new Response(await readFile(url));
  try{await createTerrain(new Scene()).ready}finally{globalThis.fetch=original}
  for(const station of [5000,14000,24000]){
    const {x,z}=along(station);
    assert.ok(ground(x,z)>0&&riverWater(x,z,ground(x,z)));
    assert.equal(rescueSurface(x,z,ground).hazard,'water');
  }
  let found;
  for(let x=3140;x<3200&&!found;x+=2)for(let z=840;z<890;z+=2){
    const site=rescueSurface(x,z,ground);
    // Approach a solid part of the crown instead of grazing its edge
    // while the canopy picks up forward speed.
    if(site.hazard==='tree'&&site.y-ground(x,z)>9&&
      rescueSurface(x,z-.15,ground).y>=site.y){found={x,z,...site};break}
  }
  assert.ok(found);
  const {x,z,y}=found;
  const p=pilot(60,ground,x,z);
  const r=beginRescue(p.f,p.m,ground);
  r.pos.set(x,y+.025,z);r.vel.set(0,-5,0);r.agl=r.pos.y-ground(x,z);
  r.time=6;r.deploy=1;
  stepRescue(p.f,p.m,{},.1,ground);
  assert.match(r.reason,/trees/);assert.equal(r.status,'lost');
  assert.ok(r.agl>4.5&&!r.beacon);
  damageScenery(r.pos,35,1);
  assert.notEqual(rescueSurface(x,z,ground).hazard,'tree');
  resetScenery();
});
