import test from 'node:test';
import assert from 'node:assert/strict';
import {PerspectiveCamera,Scene} from '../dist/three.module.js';
import {cloudLayers,createAtmosphere,weather,observerWeather,blendWeather,sampleCloud,volume} from '../dist/atmosphere.js';

const tex=volume(),cruise=40000*.3048;
let seed=76543;
const random=()=>((seed=Math.imul(1664525,seed)+1013904223>>>0)/4294967296);
const grid=Array.from({length:4096},()=>[(random()-.5)*180000,(random()-.5)*180000]);
const mean=a=>a.reduce((s,x)=>s+x,0)/a.length;
function correlation(a,b){
  const u=mean(a),v=mean(b);
  let ab=0,aa=0,bb=0;
  for(let i=0;i<a.length;i++){
    const x=a[i]-u,y=b[i]-v;
    ab+=x*y;aa+=x*x;bb+=y*y;
  }
  return ab/Math.sqrt(aa*bb);
}

test('four decks leave distinct breaks in fair weather and avoid the old 15.9 km tile repeat',()=>{
  const fair=weather(0),storm=weather(2);
  assert.equal(cloudLayers.length,3);
  const tile=1/.000063;
  for(const h of [3300,...cloudLayers.map(layer=>layer.height)]){
    const sample=(w,dx=0,dz=0)=>grid.map(([x,z])=>sampleCloud(tex,x+dx,h,z+dz,55,w));
    const values=sample(fair);
    const cover=mean(values.map(v=>Number(v>.01)));
    assert.ok(cover>.035&&cover<.35,'clear and cloudy sectors at '+h);
    assert.ok(mean(sample(storm))>mean(values),'thicker storm deck at '+h);
    for(const shifted of [sample(fair,tile),sample(fair,0,tile)])
      assert.ok(Math.abs(correlation(values,shifted))<.2,'spatial repeat at '+h);
  }
});

test('upper banks follow their own wind, fade out at their edges and leave the canopy dry',()=>{
  let end=0,reach=0;
  for(const {height:y,radius,windX,windZ,reach:distance} of cloudLayers){
    assert.ok(y-radius>end&&distance>reach);
    end=y+radius;reach=distance;
    const w=weather(2);
    const point=grid.find(([x,z])=>sampleCloud(tex,x,y,z,0,w)>.07);
    assert.ok(point,'visible bank at '+y);
    const [x,z]=point,value=sampleCloud(tex,x,y,z,0,w);
    assert.ok(Math.abs(value-sampleCloud(tex,x-18*windX,y,z-18*windZ,18,w))<1e-6);
    for(const sign of [-1,1]){
      assert.ok(sampleCloud(tex,x,y+sign*(radius-.01),z,0,w)<1e-6);
      assert.equal(sampleCloud(tex,x,y+sign*radius,z,0,w),0);
    }
    blendWeather(w,2,2,{pos:{x,y,z},time:0},tex);
    assert.ok(w.mist>.06&&w.wet===0&&w.rain===0);
    assert.ok(observerWeather(w,y).storm<.01);
    blendWeather(w,2,3,{pos:{x,y:cruise,z},time:3},tex);
    assert.equal(w.condition,'Above clouds');
    assert.ok(w.mist<1e-6&&w.wet===0);
  }
  assert.ok(end<cruise);
});

test('cuts, abrupt lighting changes and seeks drop cloud history, gradual changes keep it',async()=>{
  const sky=createAtmosphere({render(){},clear(){},setRenderTarget(){},setClearAlpha(){}});
  await sky.ready;
  const cam=new PerspectiveCamera(53,16/9,10,72000),scene=new Scene(),f={boomAge:10};
  let w=weather(0),time=0;
  const frame=(dt=1/60)=>sky.render(scene,cam,time+=dt,w,0,f,false);
  for(const quality of [0,1,2]){
    sky.resize(1920,1080,quality);
    const full=frame(),sparse=Math.ceil(full/2);
    assert.equal(frame(),sparse);
    for(const y of [cruise,3300,6630,8010,10800,cruise]){
      cam.position.set(810,y,18190);
      cam.lookAt(520,y-400,17200);
      if(y===cruise)cam.rotateY(.61*time);
      assert.equal(frame(),full);
      cam.position.z-=7;
      assert.equal(frame(),sparse);
      cam.rotateY(.85);
      assert.equal(frame(),full);
      assert.equal(frame(),sparse);
    }
    w.ambient.g+=.01;
    assert.equal(frame(),sparse);
    w.ambient.g+=.25;
    assert.equal(frame(),full);
    assert.equal(frame(),sparse);
    w=weather(quality===1?0:1);
    assert.equal(frame(),full);
    assert.equal(frame(),sparse);
    assert.equal(frame(-.01),full);
    assert.equal(frame(.4),full);
  }
});

test('the same variable field reaches both ray paths and resets on a change of preset',async()=>{
  const calls=[];
  const sky=createAtmosphere({
    render(o){
      const m=o.material;
      if(m?.fragmentShader.includes('void showers(')){
        const u=m.uniforms;
        calls.push([u.variable.value,u.clock.value,u.historyWeight.value>0]);
      }
    },clear(){},setRenderTarget(){},setClearAlpha(){}
  });
  await sky.ready;
  const cam=new PerspectiveCamera(53,16/9,1,72000),scene=new Scene(),f={boomAge:10};
  const w=weather(3);
  cam.position.set(-7500,700,28000);
  sky.resize(960,540,1);
  const frame=t=>sky.render(scene,cam,t,w,0,f,false);
  const full=frame(7);
  assert.equal(frame(7.01),Math.ceil(full/2));
  // No change in lighting or observer. The altered front field alone
  // must invalidate history, even when loading older replay data.
  delete w.variable;
  assert.equal(frame(7.02),full);
  assert.equal(frame(7.03),Math.ceil(full/2));
  assert.deepEqual(calls,[[1,7,false],[1,7.01,true],[0,7.02,false],[0,7.03,true]]);
});
