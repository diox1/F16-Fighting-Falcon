import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from '../dist/three.module.js';
import {sail} from '../dist/rescue-canopy.js';
import {createRescueRig} from '../dist/rescue-rig.js';

function pilot(extra={}){
  return {pos:new T.Vector3(3000,1500,0),time:5,deploy:1,heading:0,agl:1400,
    bank:0,steer:0,brake:0,flare:0,elapsed:0,status:'descending',...extra};
}

test('the seven inlets stay open and the two skins meet all along the trailing edge',()=>{
  const canopy=sail(new T.Group());
  const {uv,position,normal}=canopy.mesh.geometry.attributes;
  for(const state of [{deploy:.38},{},{steer:-1,bank:-.64},{brake:1},{status:'cut',elapsed:.42}]){
    canopy.deform(pilot(state),0,5);
    const aft=new Map(),front=new Map();
    for(let i=0;i<position.count;i++){
      const v=uv.getY(i),u=uv.getX(i);
      if(v!==0&&v!==1)continue;
      const p=new T.Vector3().fromBufferAttribute(position,i);
      if(v===1){
        if(aft.has(u))assert.ok(p.distanceTo(aft.get(u))<1e-5,'split hem at '+u);
        aft.set(u,p);
      }else if(u%1===.5){
        if(front.has(u))assert.ok(p.distanceTo(front.get(u))>.15,'inlet sealed at '+u);
        front.set(u,p);
      }
    }
    assert.equal(front.size,7);
    assert.ok(aft.size>100);
    assert.ok(normal.array.every(Number.isFinite));
  }
});

test('flare pulls both trailing edges, steering pulls one and airflow animates the rest',()=>{
  const canopy=sail(new T.Group());
  const probe=(state,t=5)=>{
    canopy.deform(pilot(state),0,t);
    return canopy.stitches.map(row=>canopy.pts[row[4]*3+1]);
  };
  const trim=probe({}),braked=probe({brake:1}),left=probe({steer:-1}),right=probe({steer:1});
  for(let i=0;i<trim.length;i++){
    assert.ok(braked[i]<trim[i]-.41);
    assert.ok(i<4?left[i]<trim[i]&&right[i]===trim[i]:right[i]<trim[i]&&left[i]===trim[i]);
  }
  assert.notDeepEqual(probe({},5.1),trim);
  assert.deepEqual(probe({}),trim);
});

test('the rig separates when cut and resets cleanly for the next ejection',()=>{
  const scene=new T.Scene(),camera=new T.PerspectiveCamera(49,16/9,1.2,72000);
  const update=createRescueRig(scene);
  const draw=extra=>update(pilot(extra),camera,1/60);
  draw({});
  const canopy=scene.getObjectByName('Recovery canopy'),lines=scene.getObjectByName('Suspension lines');
  const bounds=()=>new T.Box3().setFromBufferAttribute(canopy.geometry.attributes.position);
  const initial=bounds(),matrix=new T.Matrix4();
  draw({status:'cut',elapsed:.75});
  assert.ok(canopy.visible&&bounds().min.y>initial.max.y);
  assert.ok(lines.count>60&&lines.count<=lines.instanceMatrix.count);
  for(let i=0;i<lines.count;i++){
    lines.getMatrixAt(i,matrix);
    assert.ok(matrix.elements[13]>3,'a line stayed on the pilot after release');
  }
  draw({status:'cut',elapsed:1.3});
  assert.ok(!canopy.visible&&!lines.visible);
  draw({});
  assert.ok(canopy.visible&&lines.visible&&initial.equals(bounds()));
});

test('the canopy shadow tracks daylight only on short final',()=>{
  const scene=new T.Scene(),camera=new T.PerspectiveCamera(49,16/9,1.2,72000);
  const update=createRescueRig(scene);
  const draw=(agl,x,y)=>update(pilot({agl}),camera,1/60,null,null,{sun:new T.Vector3(x,y,0)});
  draw(20,1,1);
  const shadow=scene.getObjectByName('Canopy shadow');
  assert.ok(shadow.visible);
  const p=shadow.geometry.attributes.position,offset=p.getX(0);
  draw(20,-1,1);
  assert.ok(p.getX(0)>offset+40);
  draw(20,0,-1);
  assert.ok(!shadow.visible);
  draw(50,1,1);
  assert.ok(!shadow.visible);
});

test('cut remotes release their canopies without affecting other players',()=>{
  const scene=new T.Scene(),camera=new T.PerspectiveCamera(49,16/9,1.2,72000);
  const update=createRescueRig(scene);
  const rescue={pos:[1,2,3],status:'descending',bank:.4,brake:1,deploy:1,heading:1};
  update(null,camera,1/60,{actors:[{id:'1',rescue},{id:'2',rescue:{...rescue,status:'cut'}}]});
  const wings=scene.getObjectByName('Remote recovery canopies');
  assert.equal(wings.count,1);
  assert.ok(wings.instanceMatrix.array.every(Number.isFinite));
  assert.equal(scene.getObjectByName('Remote pilots').count,1);
  assert.equal(scene.getObjectByName('Remote risers').count,4);
});

test('a long freefall sheds the chair but keeps fabric packed until deployment',()=>{
  const scene=new T.Scene(),close=new T.Scene(),camera=new T.PerspectiveCamera(49,16/9,1.2,72000);
  const update=createRescueRig(scene,close);
  const draw=(time,deploy,openAt=null)=>update(pilot({time,deploy,openAt,freefall:openAt==null&&time>.78}),camera,1/60);
  draw(.7,0);
  const seat=close.getObjectByName('Ejection seat');
  const canopy=close.getObjectByName('Recovery canopy');
  const lines=close.getObjectByName('Suspension lines');
  const bounds=()=>new T.Box3().setFromBufferAttribute(canopy.geometry.attributes.position);
  assert.ok(seat.visible&&!canopy.visible&&!lines.visible);
  draw(1.19,0);
  seat.updateMatrix();
  const seatCenter=new T.Vector3(0,1.24,.18).applyMatrix4(seat.matrix);
  assert.ok(seat.visible&&seatCenter.z>1.5&&!canopy.visible);
  draw(17,0);
  assert.ok(!seat.visible&&!canopy.visible&&!lines.visible);
  assert.equal(scene.getObjectByName('Recovery canopy'),canopy);
  update(pilot({time:17,deploy:0,openAt:null,status:'cut',elapsed:.27}),camera,1/60);
  assert.ok(!canopy.visible&&!lines.visible);
  draw(17.14,.029,17);
  assert.ok(canopy.visible&&lines.visible);
  const first=bounds();
  draw(17.7,.5,17);
  const stretch=bounds();
  assert.ok(first.max.y<2.1&&stretch.max.y>7.8);
  draw(18.4,1,17);
  assert.ok(stretch.max.x<bounds().max.x*.65);
});

test('remote skydivers pitch into freefall before swinging under a visible chute',()=>{
  const scene=new T.Scene(),camera=new T.PerspectiveCamera(49,16/9,1.2,72000);
  const update=createRescueRig(scene),pose=new T.Matrix4();
  function draw(time,deploy){
    const rescue={time,deploy,freefall:time>.78&&!deploy,status:'descending',pos:[0,850,0],bank:0,heading:0};
    update(null,camera,1/60,{time,actors:[{id:'other',rescue}]});
    scene.getObjectByName('Remote pilots').getMatrixAt(0,pose);
    return pose.elements[5];
  }
  assert.ok(draw(.2,0)>.99);
  assert.ok(draw(12,0)<.28);
  assert.equal(scene.getObjectByName('Remote risers').count,0);
  assert.ok(draw(14,1)>.99);
  assert.equal(scene.getObjectByName('Remote risers').count,4);
});
