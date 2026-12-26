import test,{before,afterEach} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {Scene,PerspectiveCamera,Vector3} from '../dist/three.module.js';
import {createTerrain,ground} from '../dist/terrain.js';
import {fronts} from '../dist/atmosphere.js';
import {traceScenery,damageScenery,resetScenery,settlementHit} from '../dist/settlements.js';
import {farms} from '../dist/landmarks.js';
import {tracks,roadCurve} from '../dist/roads.js';

const scene=new Scene(),camera=new PerspectiveCamera(60,1,1.5,50000);
const p=(x,y,z)=>new Vector3(x,y,z);
const drop=(x,z)=>traceScenery(p(x,550,z),p(x,-1,z));
let terrain,town;
before(async()=>{
  const original=globalThis.fetch;
  globalThis.fetch=async url=>new Response(await readFile(url));
  try{terrain=createTerrain(scene);await terrain.ready}finally{globalThis.fetch=original}
  town=scene.getObjectByName('Coastal settlements');
});
afterEach(resetScenery);

test('every farm track reaches an open apron between the cottage and barn',()=>{
  const profiles=new Set();
  for(const [i,[x,z,r]] of farms.entries()){
    const c=Math.cos(r),s=Math.sin(r);
    const barn=drop(x,z),house=drop(x-28*c+21*s,z-28*s-21*c);
    assert.equal(barn?.kind,'barn');
    assert.equal(house?.kind,'house');
    profiles.add((barn.y-ground(x,z)).toFixed(1));
    const curve=roadCurve(tracks[i]),length=curve.getLength();
    const end=curve.getPointAt(1);
    assert.ok(Math.hypot(end.x-x,end.z-z)<22);
    for(let m=0;m<=Math.min(length,82);m+=2){
      const u=1-m/length,at=curve.getPointAt(u),dir=curve.getTangentAt(u);
      for(const side of [-2.6,0,2.6]){
        const hit=drop(at.x-side*dir.z,at.z+side*dir.x);
        assert.equal(hit,null,`farm ${i} track intersects ${hit?.kind} at ${m} m from the apron`);
      }
    }
  }
  assert.ok(profiles.size>=4);
});

test('a glasshouse and its roof framing clear together without removing the main barn',()=>{
  const [x,z,r]=farms[2],c=Math.cos(r),s=Math.sin(r);
  const roof=drop(x+17*c-23*s,z+17*s+23*c);
  assert.equal(roof?.kind,'barn');
  const layers=['houses','yards'].map(name=>town.getObjectByName('South crofts · '+name).geometry);
  const originals=layers.map(g=>g.index.array.slice());
  assert.equal(damageScenery(roof,1,2),1);
  assert.equal(drop(roof.x,roof.z),null);
  assert.equal(drop(x,z)?.kind,'barn');
  for(const [i,g] of layers.entries()){
    assert.ok(Number.isFinite(g.boundingSphere.radius));
    assert.ok(g.index.array.some((v,k)=>v===0&&originals[i][k]!==0));
  }
  resetScenery();
  for(const [i,g] of layers.entries())assert.deepEqual(g.index.array,originals[i]);
});

test('a swept round meets the first wall and follows the slope of a pitched roof',()=>{
  const a=p(1815,79,-4140),b=p(1925,79,-4140);
  const hit=traceScenery(a,b);
  assert.equal(hit.kind,'barn');
  assert.ok(Math.abs(hit.x-(1875-17/Math.cos(.13)))<.001);
  const ridge=drop(1875,-4140),flank=drop(1875-6*Math.sin(.13),-4140+6*Math.cos(.13));
  assert.ok(Math.abs(ridge.y-flank.y-4.7*.8)<.001);
  assert.equal(traceScenery(a.setY(102),b.setY(105)),null);
  assert.equal(traceScenery(hit,hit)?.kind,'barn');
  assert.equal(damageScenery(hit,1,3),1);
  assert.equal(drop(1875,-4140),null);
  assert.equal(traceScenery(a.setY(79),b.setY(79))?.kind,'silo');
});

test('one blast removes nearby property, collision and roof shadows, then replay restores the lot',()=>{
  const house=drop(1160,930);
  assert.equal(house.kind,'house');
  const plane={pos:p(1160,ground(1160,930)+2,930),agl:2,forward:p(0,0,-1),right:p(1,0,0)};
  const zone=town.getObjectByName('Port road · houses').geometry.index;
  const original=zone.array.slice(),count=town.children.length;
  const image=scene.getObjectByName('Haldor Range').material.uniforms.street.value.image;
  const pixel=2*(Math.floor((1160+4100)/5)+Math.floor((930+11800)/5)*image.width)+1;
  const roof=image.data[pixel];
  assert.ok(settlementHit(plane)&&roof>0);
  assert.equal(damageScenery(house.clone().setY(house.y+100),43,4),0);
  assert.ok(damageScenery(house,43,5)>1);
  assert.equal(damageScenery(house,43,5),0);
  assert.equal(drop(1160,930),null);
  assert.equal(settlementHit(plane),false);
  assert.equal(image.data[pixel],0);
  assert.ok(zone.array.some((v,i)=>v===0&&original[i]!==0));
  assert.equal(town.children.length,count+2);
  const rubble=town.getObjectByName('Scorched lots'),smoke=town.getObjectByName('Rising smoke');
  camera.position.set(1090,120,1040);camera.lookAt(plane.pos);camera.updateMatrixWorld();
  const seek=t=>terrain.update(camera,t,fronts[0],1);
  seek(8);
  assert.ok(rubble.visible&&smoke.visible&&smoke.material.uniforms.age.value===3);
  seek(1);
  assert.ok(!rubble.visible&&!smoke.visible&&settlementHit(plane));
  assert.deepEqual(zone.array,original);
  assert.equal(image.data[pixel],roof);
  seek(80);
  assert.ok(rubble.visible&&!smoke.visible&&!drop(1160,930));
  resetScenery();
  assert.equal(town.children.length,count);
  assert.deepEqual(zone.array,original);
  assert.ok(settlementHit(plane));
});

test('isolated impacts distinguish parked vehicles, multi-level towers and boatsheds',()=>{
  for(const [kind,x,z] of [['car',1167,935],['tower',2290,4152],['boathouse',-2042,6784]]){
    const hit=drop(x,z);
    assert.equal(hit.kind,kind);
    assert.equal(damageScenery(hit,1,2),1);
    assert.equal(drop(x,z),null);
    assert.ok(drop(1160,930));
  }
});
