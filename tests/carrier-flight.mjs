import test,{before} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {Scene} from '../dist/three.module.js';
import {createTerrain,ground} from '../dist/terrain.js';
import {Flight,gearY,RAD} from '../dist/flight.js';
import {carrier,airport,onCarrier,onDeck,serviceAt,serviceField} from '../dist/airfields.js';
import {attach,presets,jettison} from '../dist/payload.js';

before(async()=>{
  const original=globalThis.fetch;
  globalThis.fetch=async url=>new Response(await readFile(url));
  try{await createTerrain(new Scene()).ready}finally{globalThis.fetch=original}
});

const deckY=carrier.y+gearY;
const heavy={tip:'missileHeavy',outer:'bombHeavy',inner:'tankXL'};
const deck=(x,y,z)=>[carrier.x+x,deckY+y,carrier.z+z];
const pilot=(pos,options={})=>new Flight({pos,speed:84,gear:1,throttle:.272,hdg:0,...options},ground,()=>{});
function approach(z,x=0,options={}){
  const f=pilot(deck(x,430*Math.tan(3*RAD),z+430),{pitch:-3,...options});
  attach(f,{id:0},{...heavy,outer:'bombXL'});
  return f;
}

test('the offshore base occupies deep water with a low flight corridor back to North Coast',()=>{
  const dx=airport.x-carrier.x,dz=airport.z-carrier.z;
  // Remain in the same chart view as the airfield, far beyond the inlet.
  assert.ok(Math.hypot(dx,dz)>30000&&Math.hypot(dx,dz)<42000);
  assert.ok(ground(carrier.x,carrier.z)<-150);
  assert.equal(serviceField(0,6000),null,'the former anchorage must not service aircraft');
  assert.equal(onDeck(0,6000),false);
  for(let i=0;i<1024;i++){
    const h=ground(carrier.x+dx*i/1024,carrier.z+dz*i/1024);
    assert.ok(h<100,'a ridge cuts through the sea approach');
  }
});

test('the full carrier and both approaches have clear water, with a tapered deck outside the lane',()=>{
  for(let z=-6000;z<=6000;z+=25)for(let x=-250;x<=250;x+=25){
    assert.ok(ground(carrier.x+x,carrier.z+z)<-30);
  }
  for(const [z,left,right] of carrier.rim){
    for(const edge of [-left,right]){
      assert.ok(onDeck(carrier.x+edge,carrier.z+z));
      assert.ok(!onDeck(carrier.x+edge*1.01,carrier.z+z));
    }
    assert.ok(onCarrier(carrier.x+25,carrier.z+z)&&!onCarrier(carrier.x+26,carrier.z+z));
  }
  assert.ok(Math.abs(pilot(deck(0,8,0)).agl-8)<1e-8);
  assert.ok(Math.abs(pilot(deck(0,8,161)).agl-28)<1e-8);
});

test('service requires stopped, intact aircraft at wheel height on airport pavement or the landing lane',()=>{
  const parked={pos:deck(0,0,0),gear:1,speed:0};
  assert.equal(serviceAt(parked),'carrier');
  for(const patch of [{speed:1.01},{gear:.8},{pos:deck(0,1,0)},{pos:deck(0,-20,0)},
    {crashed:true},{alive:false},{grounded:false},{settling:true},{pos:deck(26,0,0)},{pos:deck(0,0,161)}]){
    assert.equal(serviceAt({...parked,...patch}),null);
  }
  for(const [x,z] of [[2000,100],[2116,600],[2940,-618],[1760,810]]){
    const pos=[x,airport.y+gearY,z];
    assert.equal(serviceAt({...parked,pos}),'airport');
    assert.equal(serviceAt(pilot(pos,{grounded:true,speed:0})),'airport');
  }
  assert.equal(serviceField(2060,310),null);
  assert.equal(serviceAt({...parked,pos:[2000,deckY,0]}),null);
});

test('a fully loaded jet catches each wire, stops, then launches clear of the bow at 30–240 Hz',()=>{
  for(const hz of [30,60,120,240])for(const wire of carrier.wires){
    const f=approach(wire,wire===100?-9:7);
    let caught=0,lift;
    for(let i=0;i<10*hz&&!f.failure&&f.speed;i++){
      f.step(1/hz,{},false);
      if(f.arrest&&!caught)caught=f.pos.z-carrier.z+5.4;
    }
    assert.ok(!f.failure,f.failure);
    assert.ok(Math.abs(caught-wire)<3.1,`hook at ${caught} vs wire ${wire}`);
    assert.equal(f.surface,'carrier');assert.equal(f.landingRunway,0);
    assert.equal(f.speed,0);assert.equal(f.pos.y,deckY);
    assert.equal(serviceAt(f),'carrier');
    for(let i=0;i<5*hz;i++)f.step(1/hz,{brake:1,throttle:-1},false);
    assert.equal(f.speed,0);assert.equal(serviceAt(f),'carrier');
    for(let i=0;i<5*hz;i++){
      f.step(1/hz,{burner:1},false);
      if(!f.grounded&&!lift)lift=f.pos.z-carrier.z;
    }
    assert.ok(!f.failure&&f.surface==='air'&&lift> -carrier.halfLength+10,f.failure);
    assert.ok(f.pos.y>deckY+20&&f.pos.z<carrier.z-carrier.halfLength);
    assert.equal(serviceAt(f),null);
  }
});

test('holding reheat through the stop cannot trigger an uncommanded launch',()=>{
  const f=approach(123);
  for(let i=0;i<12*120;i++)f.step(1/120,{burner:f.grounded},false);
  assert.equal(f.speed,0);assert.equal(f.catapult,0);assert.equal(serviceAt(f),'carrier');
  f.step(1/120,{},false);f.step(1/120,{burner:true},false);
  assert.ok(f.catapult>0);
});

test('a late touchdown or lateral miss needs a go-around, with no invisible wire',()=>{
  for(const f of [approach(31),approach(110,-19)]){
    for(let i=0;i<10*120&&!f.failure;i++){
      f.step(1/120,f.grounded?{pitch:1,burner:1}:{},false);
      assert.ok(!f.arrest&&!f.catapult);
    }
    assert.ok(!f.failure&&f.landSpeed>70&&!f.grounded&&f.pos.y>deckY,f.failure);
  }
});

test('the stern, bridge and wingtip hazards are solid, and wheel-up contact fails',()=>{
  for(const [f,re] of [[pilot(deck(0,-9,172)),/flight deck/],[pilot(deck(35,12,42)),/island/],
    [pilot(deck(24,0,32),{grounded:true}),/island/],[pilot(deck(-23,0,133),{grounded:true}),/lights/],
    [pilot(deck(0,1,110),{gear:0,pitch:-3}),/gear was up/],
    [pilot(deck(0,.1,110),{pitch:-10}),/collapsed/]]){
    for(let i=0;i<120&&!f.failure;i++)f.step(1/120,{},false);
    assert.match(f.failure||'',re);assert.ok(f.crashed&&!serviceAt(f));
  }
});

test('store mass changes roll, pitch and turn response while jettison unloads smoothly',()=>{
  const normal={inner:'tank',outer:'empty',tip:'missile'};
  function fly(kit,input){
    const f=pilot([0,3000,0],{speed:269,throttle:.42,gear:0});
    attach(f,{id:0},kit);
    for(let i=0;i<150;i++)f.step(1/120,{},false);
    for(let i=0;i<90;i++)f.step(1/120,input,false);
    return f;
  }
  for(const [input,key] of [[{roll:.45},'bank'],[{pitch:.6},'elevation'],[{yaw:.7},'heading']]){
    const [clean,trim,full,maximum]=[presets.Ultralight,normal,heavy,{...heavy,outer:'bombXL'}].map(k=>fly(k,input));
    const ratio=full[key]/trim[key];
    assert.ok(maximum[key]<full[key]&&ratio>.75&&ratio<.82,`${key} ${ratio}`);
    assert.ok(clean[key]>trim[key]&&clean[key]<trim[key]*1.16);
    assert.ok(jettison(full));
    const before=full.response;
    full.step(1/120,{},false);
    assert.ok(full.response>before&&full.response<before+.02);
    for(let i=0;i<120;i++)full.step(1/120,{},false);
    assert.ok(full.response>.99);
  }
});
