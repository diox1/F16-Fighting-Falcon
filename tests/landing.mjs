import test from 'node:test';
import assert from 'node:assert/strict';
import {Flight,gearY,DEG} from '../dist/flight.js';

function descent(rate,hz=120){
  const sounds=[];
  const f=new Flight({pos:[2000,35+gearY+.001,710],speed:80,throttle:.25,gear:1,pitch:-DEG*Math.asin(rate/80)},()=>35,name=>sounds.push(name));
  let travel=0,peak=0,off=false;
  for(let i=0;i<3*hz&&!f.failure;i++){
    f.step(1/hz,{brake:1,throttle:-1},false);
    travel=Math.max(travel,f.strut);
    peak=Math.max(peak,f.heave);
    if(f.rebound&&!f.grounded)off=true;
  }
  return {f,sounds,travel,peak,off};
}
test('a soft landing loads the struts without bouncing clear',()=>{
  const {f,sounds,travel,off}=descent(1.2);
  assert.ok(f.grounded&&!f.settling&&!f.failure&&!off);
  assert.ok(travel>.02&&travel<.07);
  assert.equal(sounds.filter(x=>x==='touchdown').length,1);
  assert.equal(f.pos.y,35+gearY);
});
test('a firm landing rebounds, touches down again, and settles at different refresh rates',()=>{
  for(const hz of [60,120,240]){
    const {f,sounds,travel,peak,off}=descent(5.8,hz);
    assert.ok(f.grounded&&!f.settling&&!f.failure&&off);
    assert.ok(travel>.12&&travel<.27);
    assert.ok(peak>.14&&peak<.36);
    assert.ok(sounds.filter(x=>x==='touchdown').length>=2);
    assert.equal(f.pos.y,35+gearY);
  }
});
test('a burst tire leaves the jet listing and steerable while a harder impact collapses the struts',()=>{
  const tire=descent(8),collapse=descent(12);
  assert.ok(tire.f.grounded&&!tire.f.failure&&tire.sounds.includes('blowout'));
  assert.equal(tire.f.gearFailure,'tire');
  assert.ok(Math.abs(tire.f.bank)>.04);
  assert.ok(collapse.f.crashed&&collapse.sounds.includes('collapse'));
  assert.equal(collapse.f.gearFailure,'strut');
});
