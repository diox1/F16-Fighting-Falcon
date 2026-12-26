import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from '../dist/three.module.js';
import {makeCarrier} from '../dist/carrier.js';
import {carrier} from '../dist/airfields.js';

const ship=makeCarrier();
ship.updateMatrixWorld();
const ray=new T.Raycaster(new T.Vector3(),new T.Vector3(0,-1,0));
const below=(x,z,mesh=ship)=>{
  ray.ray.origin.set(x,60,z);
  return ray.intersectObject(mesh,true)[0]?.point.y;
};

test('carrier uses three static batches, no lights or external textures',()=>{
  assert.ok(ship.isGroup);
  assert.deepEqual(ship.position.toArray(),[0,0,0]);
  assert.equal(ship.children.length,3);
  let triangles=0;
  for(const child of ship.children) {
    assert.ok(child.isMesh && !child.material.map);
    const g=child.geometry;
    assert.ok(g.index && g.attributes.color.count===g.attributes.position.count);
    for(const a of Object.values(g.attributes)) assert.ok(a.array.every(Number.isFinite));
    triangles+=g.index.count/3;
    assert.ok(g.boundingSphere.radius>0);
  }
  assert.ok(triangles<10000);
  const bounds=new T.Box3().setFromObject(ship);
  assert.ok(bounds.min.y < -carrier.y);
  assert.equal(bounds.max.y,46);
});

test('unobstructed 320 × 50 m landing strip is flat at deck level',()=>{
  for(const child of ship.children) {
    const a=child.geometry.attributes.position;
    for(let i=0;i<a.count;i++) if(a.getY(i)>0)
      assert.ok(Math.abs(a.getX(i))>carrier.halfWidth,'raised vertex in the landing strip');
  }
  for(const z of [-160,-159.9,-150,-145,-90,-52,-20,0,24,53,...carrier.wires,117,145,159.9,160])
    for(const x of [-25,-24.99,-12.5,-3,0,8,16,24.99,25])
      assert.ok(Math.abs(below(x,z))<1e-5,'deck at '+[x,z]);
  assert.ok(below(35,-12)>40);
  assert.ok(below(-28.8,120)>3);
});

test('arresting stripes cover the simulated wires and deck follows the service rim',()=>{
  const paint=ship.getObjectByName('Flight deck markings');
  for(const z of carrier.wires) for(const x of [-16,0,16])
    assert.ok(Math.abs(below(x,z,paint))<1e-5);
  const hull=ship.getObjectByName('Hull and island');
  for(const [z,left,right] of carrier.rim) for(const x of [-left+.05,right-.05])
    assert.ok(below(x,z,hull)>=-1e-5,'deck reaches edge at '+[x,z]);
});
