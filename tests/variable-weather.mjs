import test from 'node:test';
import assert from 'node:assert/strict';
import {Scene,Vector3} from '../dist/three.module.js';
import {weather,volume,blendWeather,observerWeather,sampleCloud} from '../dist/atmosphere.js';
import {frontStrength} from '../dist/weather-field.js';
import {locations} from '../dist/missions.js';
import {precipitation} from '../dist/rain.js';

const tex=volume();
function column(x,z,time,y=310){
  const w=weather(3);
  blendWeather(w,3,60,{pos:{x,y,z},time},tex);
  return w;
}

test('a wet parcel grows in place and disperses on two smooth 10–15 second shoulders',()=>{
  // Hold the moisture supply constant to isolate the lifetime from drift.
  const values=Array.from({length:1041},(_,i)=>frontStrength(()=>.5,0,0,i/10));
  const lo=Math.min(...values),hi=Math.max(...values);
  assert.ok(hi-lo>.6);
  const rising=values.findIndex(v=>v>=hi-.0001)-values.findIndex(v=>v>lo+.0001);
  const fading=values.findLastIndex(v=>v>lo+.0001)-values.findLastIndex(v=>v>=hi-.0001);
  for(const duration of [rising,fading])assert.ok(duration>=100&&duration<=150);
  for(let i=1;i<values.length;i++)assert.ok(Math.abs(values[i]-values[i-1])<.012);
});

test('clear air, showers, storm cores and rain-free holes coexist and move independently',()=>{
  const first=[],later=[];
  for(const [time,frame] of [[0,first],[30,later]]){
    let dry=0,wet=0,gap=0;
    for(let x=-39000;x<40000;x+=2000)for(let z=-38000;z<40000;z+=2000){
      const w=column(x,z,time);
      assert.equal(w.base,2260);
      const drift=.007*(w.base-310);
      const cover=Math.max(...[530,1180].map(h=>sampleCloud(tex,x+14*drift,w.base+h,z+4*drift,time,w)));
      if(cover<.025){
        assert.ok(w.rain<.001);
        if(w.storm>.8)gap++;
      }
      if(w.storm<.1&&w.rain<.01)dry++;
      if(w.rain>.7)wet++;
      frame.push(w.rain);
    }
    assert.ok(dry>frame.length*.3&&wet>frame.length*.08&&gap>0);
  }
  const changes=first.map((v,i)=>later[i]-v);
  assert.ok(changes.filter(v=>v>.5).length>150);
  assert.ok(changes.filter(v=>v<-.5).length>150);
});

test('changing observer position or climbing never pulls a distant cell down with the camera',()=>{
  const wet=column(0,0,30),dry=column(20000,0,30),high=column(0,0,30,11000);
  assert.ok(wet.rain>.9&&dry.rain===0&&high.rain===0);
  const top=observerWeather(high,11000);
  assert.equal(top.variable,1);
  assert.ok(top.storm<.001&&top.sunlight.r>1.4);
  assert.ok(top.sun.distanceTo(dry.sun)<1e-6);
  for(const y of [1900,2450,2790,3570,4560,6600,8100,10800]){
    for(const x of [-4000,0,6000,12000]){
      const density=w=>sampleCloud(tex,x,y,0,30,w);
      assert.ok(Math.abs(density(dry)-density(wet))<1e-9);
      assert.ok(Math.abs(density(top)-density(wet))<1e-9);
    }
  }
});

test('North Coast crosses one shower smoothly at 30 and 240 Hz with no altitude sweep',()=>{
  const {pos:[x,y,z],speed}=locations[0].start;
  function fly(hz){
    const w=weather(3),sun=w.sun.clone();
    let entry,exit,peak=0;
    for(let frame=0;frame<=hz*80;frame++){
      const time=frame/hz,last=w.rain||0;
      blendWeather(w,3,frame?1/hz:15,{pos:{x,y,z:z-time*speed},time},tex);
      assert.equal(w.base,2260);
      assert.ok(w.sun.distanceTo(sun)<1e-6);
      assert.ok(Math.abs(w.rain-last)*hz<.8);
      if(w.rain>.1)entry??=time;
      if(entry&&w.rain<.1)exit??=time;
      peak=Math.max(peak,w.rain);
    }
    assert.ok(peak>.7&&w.rain<.01&&w.wet<.01&&entry>5&&exit>entry+5);
    return {entry,exit};
  }
  const slow=fly(30),fast=fly(240);
  for(const key of ['entry','exit'])assert.ok(Math.abs(slow[key]-fast[key])<.08);
});

test('exterior rain keeps falling at the pilot’s speed after ejection',()=>{
  const scene=new Scene(),draw=precipitation(scene),mesh=scene.children[0];
  const f={time:5,crashTime:8,speed:295,forward:new Vector3(0,0,-1)};
  const rescue={vel:new Vector3(2,-5,-12)},u=mesh.material.uniforms;
  draw(f,{rain:1},1080,720,false);assert.equal(mesh.visible,false);
  draw(f,{rain:1},1080,720,true);assert.ok(u.velocity.value.distanceTo(new Vector3(0,0,-295))<.001);
  draw(f,{rain:.8},1080,720,true,rescue);
  assert.ok(mesh.visible&&u.velocity.value.equals(rescue.vel));
  assert.equal(u.clock.value,13);
  draw(f,{rain:0},1080,720,true,rescue);assert.equal(mesh.visible,false);
});
