import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from '../dist/three.module.js';
import {createRescueRig} from '../dist/rescue-rig.js';

function setup(){
  const scene=new T.Scene(),camera=new T.PerspectiveCamera(49,16/9,1.2,72000);
  const update=createRescueRig(scene);
  function draw(r,frame){
    update(r,camera,1/60,frame,'self');
    scene.updateMatrixWorld(true);
  }
  return {scene,camera,draw};
}
function pilot(time,extra={}){
  const d=Math.max(0,Math.min(1,(time-.78)/1.4));
  return {pos:new T.Vector3(3000,1500,0),time,deploy:d*d*(3-2*d),heading:0,agl:1400,
    bank:0,steer:0,flare:0,elapsed:0,status:'descending',...extra};
}

test('empty recovery costs no draw calls, deployed rig uses four shared batches and resets on respawn',()=>{
  const {scene,draw}=setup();
  draw();assert.equal(scene.children.length,0);
  draw(pilot(0));
  const wing=scene.getObjectByName('Recovery canopy'),seat=scene.getObjectByName('Seat and webbing');
  const seated=seat.count;
  assert.ok(!wing.visible);
  draw(pilot(4));
  assert.ok(wing.visible&&seat.count<seated);
  let draws=0;
  scene.traverseVisible(o=>{
    if(!o.isMesh)return;
    draws++;
    if(o.isInstancedMesh){
      assert.ok(o.count<=o.instanceMatrix.count);
      assert.ok(o.instanceMatrix.array.every(Number.isFinite));
    }
  });
  assert.equal(draws,4);
  draw();
  assert.ok(!wing.parent.visible);
  draw(pilot(0));
  assert.equal(scene.getObjectByName('Recovery canopy'),wing);
  assert.ok(!wing.visible);
});

test('steering warps the ram-air wing and both riser bundles, without moving the emitter off the pilot',()=>{
  const {scene,draw}=setup();
  draw(pilot(4));
  const wing=scene.getObjectByName('Recovery canopy').geometry.attributes.position;
  const rig=scene.getObjectByName('Suspension lines');
  const before=wing.array.slice(),lines=rig.instanceMatrix.array.slice();
  draw(pilot(4,{steer:1,bank:.55}));
  assert.ok(wing.array.every(Number.isFinite));
  assert.notDeepEqual(wing.array,before);
  assert.notDeepEqual(rig.instanceMatrix.array,lines);
  assert.deepEqual(rig.parent.position.toArray(),[3000,1500,0]);
  const bounds=new T.Box3().setFromBufferAttribute(wing);
  assert.ok(bounds.max.x-bounds.min.x>8&&bounds.min.y>3);
});

test('the chase camera frames the pilot and unfolding canopy in both screen orientations',()=>{
  const {scene,draw,camera}=setup();
  for(const aspect of [16/9,1,9/16])for(const bank of [0,.64,-.64]){
    camera.aspect=aspect;
    for(const t of [0,.63,.85,1,1.16,1.33,1.49,1.61,1.89,2.18,2.45,3.8]){
      const r=pilot(t,{heading:t*bank,bank:t>=2.18?bank:0});
      draw(r);
      const p=r.pos.clone().project(camera);
      assert.ok(Math.abs(p.x)<.9&&Math.abs(p.y)<.9&&p.z<1);
      const wing=scene.getObjectByName('Recovery canopy');
      if(!wing.visible)continue;
      const pt=wing.geometry.attributes.position;
      for(let i=0;i<pt.count;i+=4){
        p.fromBufferAttribute(pt,i).applyMatrix4(wing.matrixWorld).project(camera);
        if(Math.abs(p.y)>1||Math.abs(p.x)>1||p.z>=1)assert.fail('clipped at '+[aspect,bank,t,p.x,p.y]);
      }
    }
  }
});

test('the fabric comes down after landing and the locator only flashes when safe',()=>{
  const {scene,draw}=setup();
  draw(pilot(20,{status:'safe',agl:0,elapsed:2}));
  const lamp=scene.getObjectByName('Beacon flash');
  assert.ok(lamp.visible);
  assert.ok(scene.getObjectByName('Pilot contact').visible);
  assert.ok(!scene.getObjectByName('Recovery canopy').visible);
  draw(pilot(20,{status:'lost',agl:0,elapsed:2}));
  assert.ok(!lamp.visible);
  assert.ok(!scene.getObjectByName('Pilot contact').visible);
});

test('a remote ejection does not commandeer the local camera and the pilot mesh is never doubled',()=>{
  const {scene,draw,camera}=setup();
  const initial=camera.clone();
  const rescue={status:'descending',pos:[-300,20,-60],bank:.25,heading:.57,deploy:1};
  draw(null,{actors:[{id:'self',rescue},{id:'out',rescue:{...rescue,status:'lost'}},{id:'other',rescue}]});
  assert.ok(initial.projectionMatrix.equals(camera.projectionMatrix));
  assert.ok(initial.matrixWorld.equals(camera.matrixWorld));
  const wing=scene.getObjectByName('Remote recovery canopies');
  assert.equal(wing.count,1);
  assert.ok(wing.instanceMatrix.array.every(Number.isFinite));
  draw();
  assert.ok(!wing.visible);
});
