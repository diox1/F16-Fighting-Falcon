import test from 'node:test';
import assert from 'node:assert/strict';
import {Vector3} from '../dist/three.module.js';
import {routes,channel,ferryPose,berths,containerTiers,coastalContact,strikeVessels,
  lighthouseSites,windSites,rotorAngle} from '../dist/vessels.js';

const point=(x,y,z)=>new Vector3(x,y,z);
const dt=1/120;
function jet(x,y,z,dx=0,dz=-1,time=0){
  return {pos:point(x,y,z),speed:240,forward:point(dx,0,dz),right:point(-dz,0,dx),
    time,gear:0,sounds:[],play(cue){this.sounds.push(cue)}};
}

test('all three ferries follow the same time and heading as a low-level crossing',()=>{
  for(const [i,route] of routes.entries()){
    const clock=84,offset=20,t=clock-offset;
    const {x,z,dx,dz,speed}=ferryPose(route,clock);
    const ahead=ferryPose(route,clock+dt);
    assert.ok(Math.abs(speed-Math.hypot(ahead.x-x,ahead.z-z)/dt)<.002);
    const pass=(alt,side=0)=>jet(x-side*dz,alt,z+side*dx,dx,dz,t);
    const m={},f=pass(11,14);
    assert.equal(coastalContact(pass(32),m,dt,offset),false);
    assert.equal(coastalContact(pass(9,22),m,dt,offset),false);
    assert.equal(coastalContact(f,m,dt,offset),true,'the wing clips the passenger deck');
    assert.ok(f.crashed&&f.failure.includes('ferry'));
    assert.deepEqual(f.sounds,['impact']);
    assert.equal(m.wrecks[i],t);
    assert.equal(coastalContact(pass(5),m,dt,offset),false);
  }
});

test('the stem tapers, a low pass clears the bow, and a high pass can clip the mast',()=>{
  const t=53,{x,z,dx,dz}=ferryPose(routes[1],t);
  const at=(along,y,side=0)=>point(x+along*dx-side*dz,y,z+along*dz+side*dx);
  const m={};
  assert.equal(strikeVessels(m,at(66,33,8),at(66,0,8),0,t,dt),'');
  const pass=(along,alt)=>{const p=at(along,alt);return jet(p.x,p.y,p.z,-dz,dx,t)};
  assert.equal(coastalContact(pass(56,13),m,dt),false);
  assert.equal(coastalContact(pass(33,30),m,dt),true);
});

test('container stacks and the raised harbour tug bridge have independent collision heights',()=>{
  const [x,z,,,height]=berths[0];
  for(let i=0;i<5;i++)for(let j=0;j<5;j++){
    const a=x+27+i*12.6,b=z+(j-2)*2.73;
    const shot=point(a,0,b);
    assert.equal(strikeVessels({},point(a,100,b),shot,0,1,dt),'ship');
    assert.ok(Math.abs(shot.y-(height+2.6*containerTiers(i,j,7)))<1e-5);
  }
  for(const [x,z,length] of berths.slice(1)){
    assert.equal(coastalContact(jet(x+.39*length,17,z),{},dt),false);
    assert.equal(coastalContact(jet(x+.39*length,9,z),{},dt),true);
  }
});

test('working port leaves space under the jib, but the jib, piers and channel aids are solid',()=>{
  const m={};
  assert.equal(coastalContact(jet(984,21,1260),m,dt),false);
  const crane=jet(984,32,1260);
  assert.ok(coastalContact(crane,m,dt)&&crane.failure.includes('crane'));
  const pier=jet(873,3,1100);
  assert.ok(coastalContact(pier,m,dt)&&pier.failure.includes('pier'));
  for(const [x,z] of channel){
    assert.equal(coastalContact(jet(x,8,z),m,dt),false);
    const low=jet(x,4,z);
    assert.ok(coastalContact(low,m,dt)&&low.failure.includes('buoy'));
  }
  assert.equal(m.wrecks,undefined);
});

test('signal ship crossings respect the bridge, disabled hulls and the carrier approach',()=>{
  const ship={pos:point(-21300,0,17003),hdg:0,speed:0};
  const m={ships:[ship]};
  const pass=()=>jet(-21300,23,16985,1,0);
  assert.ok(coastalContact(pass(),m,dt));
  assert.equal(ship.disabled,undefined);
  ship.disabled=true;
  assert.equal(coastalContact(pass(),m,dt),false);
  assert.equal(coastalContact(jet(0,22,6012),m,dt),false);
});

test('offshore towers have rotating blades and flyable gaps, with no solid rotor disc',()=>{
  for(const [i,[x,z]] of windSites.entries()){
    const t=3.15,a=rotorAngle(t,i);
    const pass=theta=>jet(x+2*Math.cos(theta)-51*Math.sin(theta),135+51*Math.cos(theta)+2*Math.sin(theta),z-14,0,-1,t);
    const hit=pass(a);
    assert.ok(coastalContact(hit,{},dt)&&hit.failure.includes('blade'));
    assert.equal(hit.surface,'air');
    assert.equal(coastalContact(pass(a+Math.PI/3),{},dt),false);
    assert.ok(coastalContact(jet(x,50,z),{},dt));
  }
});

test('lighthouse height follows its own land sample, independent of the aircraft terrain',()=>{
  for(const [x,z] of lighthouseSites){
    const f=jet(x,88,z);
    f.ground=(a,b)=>a===x&&b===z?56:0;
    assert.ok(coastalContact(f,{},dt)&&f.failure.includes('lighthouse'));
  }
});
