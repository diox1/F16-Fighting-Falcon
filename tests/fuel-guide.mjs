import test from 'node:test';
import assert from 'node:assert/strict';
import {airport,carrier} from '../dist/airfields.js';
import {position} from '../dist/flight.js';
import {setWaypoint,waypoint} from '../dist/navigation.js';
import {attach,consume,presets,refuel,jettison} from '../dist/payload.js';
import {endurance,sampleFuel,serviceDestination,toggleFuelRoute} from '../dist/fuel-guide.js';

function setup(plan=presets.Dogfight){
  const f={pos:position(airport.x,900,2000),rot:position(),speed:250,engine:1,
    time:0,throttle:1,burner:1,g:1,losses:0,queue:[]};
  const m={id:0},messages=[],toast=msg=>messages.push(msg);
  attach(f,m,plan);
  return {f,m,messages,route:()=>toggleFuelRoute(f,m,toast),read:()=>sampleFuel(f,m,false,toast)};
}

test('the fuel estimate follows the active power setting and immediate tank losses',()=>{
  const {f,read}=setup(presets['Long range']);
  const first=read();
  assert.equal(first.tanks,1760);
  assert.equal(first.label,'FUEL  4960 KG  ·  2:35');
  consume(f,50);f.time+=50;
  const lost=read().tanks;
  assert.ok(lost>1000&&lost<1760);
  assert.ok(jettison(f));
  assert.equal(read().tanks,0);
  assert.equal(Math.round(3360-f.fuel),lost);
  f.throttle=.6;f.burner=0;f.time+=10;
  assert.match(read().label,/6:/);
  assert.equal(endurance(0,0),'0:00');
  assert.equal(endurance(100,0),'–:––');
});

test('routes respect the player team and do not divert the weapons computer',()=>{
  const {f,m,route}=setup();
  m.target=position(2,200,1500);
  assert.equal(serviceDestination(f,m).field,airport);
  assert.equal(serviceDestination(f,m).course,'000');
  m.battle={};m.team='red';
  assert.equal(serviceDestination(f,m).field,carrier);
  route();
  assert.equal(waypoint(f).z,carrier.z);
  assert.equal(m.target.z,1500);
  f.pos.z=carrier.z;m.team='blue';
  assert.equal(serviceDestination(f,m).field,airport);
  m.battle=null;
  assert.equal(serviceDestination(f,m).field,carrier);
});

test('a manual mark survives diversion and service, and a new mark always wins',()=>{
  const {f,route,read}=setup();
  f.fuel=710;read();
  setWaypoint(f,77,99,3);route();route();
  assert.equal(waypoint(f).x,77);
  route();refuel(f);read();
  assert.equal(waypoint(f).x,77);
  f.fuel=720;read();route();setWaypoint(f,88,30,2);refuel(f);read();
  assert.equal(waypoint(f).x,88);
});

test('the reserve alert fires once per threshold, anticipates long returns and resets on service',()=>{
  const {f,m,read,messages}=setup();
  f.fuel=1300;read();
  assert.equal(messages.length,0);
  f.pos.z=-90000;f.time++;
  assert.equal(read().level,1);
  assert.match(messages[0],/Low fuel.*Airport/);
  f.fuel=899;read();f.time++;read();
  assert.equal(messages.length,1);
  f.fuel=400;read();
  assert.match(messages[1],/critical/);
  f.grounded=true;refuel(f);read();f.grounded=false;
  f.fuel=850;read();
  assert.equal(messages.length,3);
  m.id=1;f.fuel=350;
  assert.equal(read().level,0);
  assert.equal(messages.length,3);
});
