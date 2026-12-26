import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from '../dist/three.module.js';
import {createJet} from '../dist/airframe.js';
import {damageModel} from '../dist/damage.js';
import {Flight} from '../dist/flight.js';
import {recorder} from '../dist/recorder.js';
import {sortie} from '../dist/missions.js';
import {weather} from '../dist/atmosphere.js';

// Exercise the production airfoil and morphs without rasterizing paint.
function aircraft(){
  const previous=globalThis.document;
  const gradient=()=>({addColorStop(){}});
  const canvas=new Proxy({createImageData:(w,h)=>({data:new Uint8ClampedArray(w*h*4)}),
    createLinearGradient:gradient,createRadialGradient:gradient},{get:(o,k)=>o[k]??(()=>{})});
  globalThis.document={createElement:()=>({getContext:()=>canvas})};
  try{return createJet(true)}
  finally{if(previous)globalThis.document=previous;else delete globalThis.document}
}

test('legacy count-only recordings preserve their original wing cuts and follow structural breaks',()=>{
  const jet=aircraft(),scene=new T.Scene();
  const panels=()=>{let n=0;jet.group.traverseVisible(o=>{if(o.name.startsWith('Exposed wing bay'))n++});return n};
  const wings=[3,5,6].map(i=>jet.parts[i].children.find(o=>o.material?.name==='lifting surfaces'));
  const original=wings.map(m=>m.geometry),parked=wings.map(m=>m.clone());
  const triangles=()=>wings.reduce((n,m)=>n+m.geometry.index.count/3,0);
  scene.add(jet.group);
  const damage=damageModel(scene,jet);
  const f={time:0,losses:0,damage:0,panels:0,ground:()=>0,
    forward:new T.Vector3(0,0,-1),right:new T.Vector3(1,0,0),up:new T.Vector3(0,1,0),
    speed:344,pos:new T.Vector3(0,1200,7)};
  function advance(seconds,snap=false){
    f.time+=seconds;f.pos.addScaledVector(f.forward,seconds*f.speed);
    jet.group.position.copy(f.pos);jet.update(seconds,f);damage(f,seconds,snap);
  }
  advance(0);
  const initial=scene.children.length;
  for(const [i,delta] of [20,20,8,10,12,12].entries()){
    const before=triangles();
    f.panels=i+1;advance(.016);
    assert.equal(before-triangles(),delta);
    assert.equal(panels(),i+1);
    const piece=scene.getObjectByName('Separated skin '+i);
    assert.equal(Math.sign(piece.position.x),i%2?1:-1);
    assert.equal(piece.visible,false);
    const origin=piece.position.clone().sub(f.pos);
    assert.ok(origin.z>0&&origin.z<2.4&&origin.y>.05&&origin.y<.2);
    const p=piece.position.clone();advance(.016);
    assert.ok(piece.position.distanceTo(p)>1);
    advance(.025);assert.equal(piece.visible,true);
    assert.ok(piece.position.z-f.pos.z>origin.z);
    assert.equal(f.losses,0);assert.equal(f.damage,0);
    assert.ok(wings.every(m=>m.geometry.morphAttributes.position?.length===2));
    assert.ok(parked.every((m,k)=>m.geometry===original[k]));
  }
  advance(2.2);assert.equal(scene.children.length,initial);
  for(const [losses,exposed] of [[1,6],[2,6],[3,6],[4,5],[5,5],[6,2],[7,0]]){
    f.losses=losses;advance(.016);assert.equal(panels(),exposed);
  }
  // Rewind and jump forward. Restore the holes without a burst of debris.
  f.time=.03;f.panels=3;f.losses=0;advance(0);
  assert.equal(panels(),3);assert.equal(scene.children.length,initial);
  f.panels=6;f.losses=4;advance(1,true);
  assert.equal(panels(),5);assert.equal(scene.children.length,initial);
  f.panels=0;f.losses=0;advance(0,true);
  assert.equal(panels(),0);assert.ok(jet.parts.every(o=>o.visible));
  assert.ok(wings.every((m,k)=>m.geometry===original[k]));
});

test('each extra tear cuts the intended grid, follows its hinge and restores the shared mesh on seek',()=>{
  const jet=aircraft(),scene=new T.Scene(),damage=damageModel(scene,jet);
  scene.add(jet.group);
  const f={time:0,losses:0,damage:0,panels:0,skinMask:0,brakeMask:0,ground:()=>0,
    forward:new T.Vector3(0,0,-1),right:new T.Vector3(1,0,0),up:new T.Vector3(0,1,0),
    speed:366,pos:new T.Vector3(14500,1100,21033),brake:.87,pitch:.56};
  jet.group.position.copy(f.pos);jet.update(0,f);damage(f,0,true);
  for(let i=6;i<22;i++){
    const {owner,name,material,width,height}=jet.surfaces[i];
    const mesh=owner.children.find(o=>o.material===material),original=mesh.geometry;
    f.skinMask=i>=18?0:1<<i;f.brakeMask=i>=18?1<<(i-18):0;f.time+=.4;
    damage(f,.4);
    const hole=owner.getObjectByName('Exposed '+name+' bay '+i);
    assert.ok(hole.visible);
    assert.equal(original.index.count-mesh.geometry.index.count,6*width*height,name+' '+i);
    assert.ok(mesh.geometry.attributes.position===original.attributes.position);
    const piece=scene.getObjectByName('Separated skin '+i);
    assert.ok(piece.position.distanceTo(f.pos)<8);
    assert.equal(Math.sign(piece.position.x-f.pos.x),i%2?1:-1);
    const local=hole.worldToLocal(piece.position.clone());
    assert.ok(new T.Box3().setFromBufferAttribute(hole.geometry.attributes.position).expandByScalar(.012).containsPoint(local));
    const origin=piece.position.clone();
    jet.update(0,{brake:0,pitch:-1});f.time+=.01;damage(f,.01);
    assert.ok(hole.localToWorld(local).distanceTo(piece.position)<1e-7);
    if(name==='airbrake'||name==='stabilator')assert.ok(origin.distanceTo(piece.position)>.01);
    hole.traverse(o=>{
      for(const attr of Object.values(o.geometry.attributes))assert.ok(attr.array.every(Number.isFinite));
    });
    f.skinMask=0;f.brakeMask=0;damage(f,0,true);
    assert.equal(mesh.geometry,original);
    assert.ok(!hole.visible&&!scene.getObjectByName('Separated skin '+i));
    jet.update(0,f);
  }
});

test('seeded tears span the aircraft in different orders and replay scrubs restore exactly those sites',()=>{
  function run(seed,hz){
    const events=[],tape=recorder(),m=sortie(0),w=weather(0),samples=[];
    const f=new Flight({skinSeed:seed,pos:[0,4200,0],speed:570,throttle:1},()=>0,
      (event,n,side)=>{if(event==='panel')events.push(side)});
    for(let i=0;i<5*hz;i++){
      const prior=f.skinMask;
      f.step(1/hz,{burner:1},false);
      tape.record(f,m,w,0);
      if(f.skinMask!==prior){
        const site=Math.log2(prior^f.skinMask);
        assert.ok(Number.isInteger(site));
        assert.equal(events.at(-1),site%2?1:-1);
        samples.push([f.time,f.skinMask]);
        if(f.panels===6)break;
      }
    }
    assert.equal(samples.length,6);
    for(const bits of [63,15<<6,15<<10,15<<14])assert.ok(f.skinMask&bits);
    for(const [t,mask] of samples.reverse()){
      const j=tape.sample(t).jet;
      assert.equal(j.skinMask,mask);assert.equal(j.skinSeed,seed);
    }
    return samples.map(s=>s[1]);
  }
  const fixed=run(5139164,120);
  assert.deepEqual(fixed,run(5139164,60));
  assert.notDeepEqual(fixed,run(123456,120));
});

test('brake leaf skins tear at high dynamic pressure before structural loss and survive replay',()=>{
  for(const speed of [191,380]){
    const events=[],tape=recorder(),m=sortie(0),w=weather(0);
    const f=new Flight({skinSeed:5010,pos:[-2000,1100,0],speed,throttle:1},()=>0,
      (name,index,side)=>{if(name==='brakeTear')events.push([index,side])});
    const frames=[];
    for(let i=0;i<240;i++){
      const old=f.brakeMask;
      f.step(1/120,{brake:1},false);
      tape.record(f,m,w,0);
      if(old!==f.brakeMask)frames.push([f.time,f.brakeMask]);
    }
    assert.equal(events.length,speed>300?4:0);
    assert.equal(f.brakeMask,speed>300?15:0);
    assert.equal(f.skinMask,0);assert.equal(f.losses,0);
    for(const [t,mask] of frames.reverse())assert.equal(tape.sample(t).jet.brakeMask,mask);
  }
});
