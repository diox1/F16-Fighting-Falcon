import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from '../dist/three.module.js';
import {createRescuePilot} from '../dist/rescue-pilot.js';
import {seatSeconds,burnoutSeconds} from '../dist/rescue-limits.js';

function setup(){
  const root=new T.Group(),pose=createRescuePilot(root);
  const seat=root.getObjectByName('Ejection seat'),suit=root.getObjectByName('Flight suit');
  function sample(time){
    pose({time,status:'descending',openAt:null,elapsed:0,agl:2000},time,0);
    root.updateMatrixWorld(true);
  }
  return {suit,seat,sample};
}

test('seat retains one indexed surface, a pair of open bells and distinct paint, metal and fabric',()=>{
  const {seat}=setup(),geo=seat.geometry;
  assert.ok(seat.isMesh&&!Array.isArray(seat.material));
  assert.equal(geo.groups.length,0);
  assert.ok(geo.index.count/3<26000);
  const {position:p,finish}=geo.attributes;
  for(const attr of Object.values(geo.attributes))assert.ok(attr.array.every(Number.isFinite));
  assert.equal(p.count,finish.count);
  for(const s of [-1,1]){
    const ring=[];
    for(let i=0;i<p.count;i++){
      if(Math.abs(p.getY(i)-.576)>1e-5||s*p.getX(i)<0)continue;
      ring.push(Math.hypot(p.getZ(i)+.074,p.getX(i)-s*.135));
    }
    assert.ok(ring.filter(r=>Math.abs(r-.044)<1e-5).length>=16);
    assert.ok(ring.filter(r=>Math.abs(r-.058)<1e-5).length>=16);
  }
  assert.ok(finish.array.some((v,i)=>i%2&&v>.6));
  assert.ok(finish.array.some((v,i)=>!(i%2)&&v>.8));
  assert.ok(finish.array.some((v,i)=>i%2&&v>.2&&v<.3));
});

test('seat and lower suit share the launch flash, then separate with no residual glow on replay',()=>{
  const {seat,suit,sample}=setup(),geo=seat.geometry;
  sample(.07);
  assert.equal(suit.material.userData.burn.value,0);
  sample(.38);
  const flash=seat.material.userData.burn.value;
  assert.ok(flash>.8&&suit.material.userData.burn.value===flash);
  sample(burnoutSeconds);
  assert.equal(seat.material.userData.burn.value,0);
  sample(seatSeconds+.28);
  const center=new T.Vector3(0,1.24,.18).applyMatrix4(seat.matrixWorld);
  assert.ok(center.z>1.18&&center.y<1.24);
  sample(8);
  assert.ok(!seat.visible);
  sample(.38);
  assert.equal(seat.geometry,geo);
  assert.equal(seat.material.userData.burn.value,flash);
  assert.ok(seat.visible&&seat.position.length()<1e-6);
});
