import test,{before} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {Scene} from '../dist/three.module.js';
import {createTerrain,ground} from '../dist/terrain.js';
import {Flight} from '../dist/flight.js';
import {carrier,serviceAt} from '../dist/airfields.js';
import {attach,capacity,consume,coreFuel,externalFuel,jettison,presets} from '../dist/payload.js';
import {spendWeapon,reloadWeapons} from '../dist/reload.js';
import {locations,sortie,tick} from '../dist/missions.js';
import {serviceFreeFlight} from '../dist/service.js';

before(async()=>{
  const original=globalThis.fetch;
  globalThis.fetch=async url=>new Response(await readFile(url));
  try{await createTerrain(new Scene()).ready}finally{globalThis.fetch=original}
});

const max={tip:'missileHeavy',outer:'bombXL',inner:'tankXL'};
function spawn(index,plan=max){
  const messages=[],sounds=[],play=name=>sounds.push(name),toast=text=>messages.push(text);
  const f=new Flight(locations[index].start,ground,play),m=sortie(0,{});
  attach(f,m,plan);
  const frame=(dt,input={})=>{
    if(dt)f.step(dt,input,false);
    tick(f,m,dt,play,toast,ground);
  };
  frame(0);
  return {f,m,frame,messages,sounds,play,toast,kit:m.loadout};
}

test('the untouched carrier approach lands on a wire with every preset, without terrain alerts',()=>{
  for(const plan of [...Object.values(presets),max]){
    const {f,m,frame,messages}=spawn(10,plan);
    let touchdown;
    for(let i=0;i<120*45&&!f.failure&&f.speed;i++){
      frame(1/120);
      assert.equal(m.warning,'');
      if(f.grounded&&!touchdown)touchdown=f.pos.z-carrier.z;
    }
    assert.ok(!f.failure&&f.grounded&&f.speed===0,f.failure);
    assert.ok(touchdown>100&&touchdown<130);
    assert.equal(serviceAt(f),'carrier');
    for(let i=0;i<600;i++)frame(1/120);
    assert.ok(messages.some(text=>text.startsWith('Refueled')));
  }
});

test('fully serviced runway and carrier starts retain their takeoff cue and can launch',()=>{
  for(const index of [1,7,8,9]){
    const {f,frame,messages}=spawn(index);
    for(let i=0;i<7*120;i++)frame(1/120);
    assert.equal(messages.length,0);
    if(index!==9)continue;
    for(let i=0;i<6*120;i++)frame(1/120,{burner:1});
    assert.ok(!f.failure&&!f.grounded&&f.pos.z<carrier.z-carrier.halfLength);
  }
});

test('five uninterrupted seconds restore the configured stores, tanks and fuel exactly once',()=>{
  for(const index of [1,9])for(const outer of ['bombXL','rocketPod']){
    const {f,m,frame,kit,sounds,messages}=spawn(index,{...max,outer});
    const initial=[kit.missiles,kit.bombs,f.fuel];
    f.grounded=false;
    assert.ok(jettison(f));
    f.time=55;kit.missiles=kit.bombs=0;kit.reloadAt=60;
    f.fuel=0;f.dry=true;m.shots=17;m.hits=12;
    frame(0);f.grounded=true;
    for(let i=0;i<120;i++)frame(1/60);
    f.speed=1.2;frame(1/60);f.speed=0;
    for(let i=0;i<299;i++)frame(1/60);
    assert.equal(f.fuel,0);assert.equal(kit.missiles,0);
    frame(1/60);
    assert.equal(kit,m.loadout);assert.equal(kit,f.loadout);
    assert.deepEqual([kit.missiles,kit.bombs,f.fuel],initial);
    assert.deepEqual([m.shots,m.hits,kit.droppedAt,kit.dropPose,f.dry],[17,12,-1,undefined,false]);
    for(let i=0;i<7*60;i++)frame(1/60);
    assert.equal(sounds.filter(name=>name==='select').length,1);
    assert.equal(messages.filter(text=>text==='Refueled and rearmed').length,1);
  }
});

test('server and mission stocks stay separate, and solo reload still works in the air',()=>{
  for(const mode of [{online:true},{id:4}]){
    const {f,m,kit,play,toast}=spawn(9);
    Object.assign(m,mode);kit.missiles=0;f.fuel=100;f.time=35;m.parking=null;
    serviceFreeFlight(f,m,6,play,toast);
    assert.deepEqual([kit.missiles,f.fuel],[0,100]);
  }
  const {f,m,kit,play,toast}=spawn(10);
  spendWeapon(kit,'missiles',0);
  assert.equal(reloadWeapons(f,m,play,toast),false);
  f.time=5;
  assert.ok(reloadWeapons(f,m,play,toast));assert.equal(kit.missiles,2);
  f.grounded=true;f.pos.fromArray(locations[9].start.pos);
  f.speed=0;f.fuel=0;f.losses=3;kit.missiles=0;
  serviceFreeFlight(f,m,5,play,toast);
  assert.equal(kit.missiles,1);assert.equal(f.fuel,capacity(kit,3));
});

test('only landing replenishes tank fuel, and a damaged rack cannot take a replacement',()=>{
  for(const index of [1,9]){
    const {f,m,frame,kit,play,toast}=spawn(index);
    f.grounded=false;f.time=60;f.throttle=1;f.burner=1;
    consume(f,60);frame(0);
    const start=f.fuel,tanks=externalFuel(f);
    assert.ok(tanks>0&&start<coreFuel);
    spendWeapon(kit,'missiles',50);
    assert.ok(reloadWeapons(f,m,play,toast));
    assert.equal(f.fuel,start);assert.equal(externalFuel(f),tanks);
    f.losses=1;consume(f,0);assert.ok(jettison(f));
    const remaining=f.fuel;
    spendWeapon(kit,'missiles',50);
    assert.ok(reloadWeapons(f,m,play,toast));
    assert.equal(f.fuel,remaining);assert.equal(externalFuel(f),0);
    f.grounded=true;f.speed=0;
    serviceFreeFlight(f,m,5,play,toast);
    assert.equal(f.fuel,coreFuel+880);assert.equal(externalFuel(f),880);
    f.grounded=false;assert.ok(jettison(f));
    assert.equal(f.fuel,coreFuel);
  }
});
