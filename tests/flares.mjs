import test from 'node:test';
import assert from 'node:assert/strict';
import {Scene,Vector3,PerspectiveCamera,Color} from '../dist/three.module.js';
import {defensiveFlares} from '../dist/flares.js';

const vector=(...a)=>Object.freeze(new Vector3(...a));
const release=Object.freeze({
  time:10,pos:vector(100,500,260),vel:vector(0,0,-205),
  right:vector(1,0,0),up:vector(0,1,0),forward:vector(0,0,-1)
});
function fixture(){
  const scene=new Scene(),plane=new Scene(),camera=new PerspectiveCamera(46,16/9,1.2,72000);
  camera.position.set(100,507,280);
  const render=defensiveFlares(scene,plane,null);
  const w={ambient:new Color(.4,.48,.54),sunlight:new Color(1.4,1.3,1.2),storm:0,fog:.000024};
  const fire=plane.getObjectByName('Defensive flares'),smoke=plane.getObjectByName('Flare smoke');
  const f={ground:()=>0};
  function draw(age,cockpit=false,flares=[release]){
    f.time=release.time+age;
    render(f,{flares},camera,w,cockpit);
    const {instanceCount,attributes:{head,kind}}=fire.geometry,centers=[];
    if(fire.visible)for(let i=0;i<instanceCount;i++){
      if(!kind.getX(i))centers.push(new Vector3().fromBufferAttribute(head,i));
    }
    return centers;
  }
  return {scene,plane,fire,smoke,camera,f,draw};
}

test('both flare heads fan out below the airframe and lose forward speed',()=>{
  const {draw}=fixture();
  const a=draw(.1),b=draw(.4),c=draw(.7);
  assert.equal(a.length,2);
  for(let i=0;i<2;i++){
    const side=i*2-1;
    assert.ok((a[i].x-release.pos.x)*side>2&&(b[i].x-a[i].x)*side>3);
    assert.ok(b[i].y<a[i].y&&a[i].y<release.pos.y);
    assert.ok(b[i].z>release.pos.z+release.vel.z*.4);
    assert.ok(a[i].z-b[i].z>b[i].z-c[i].z&&b[i].z>c[i].z);
  }
});

test('a backward seek restores identical streaks and smoke in the same pooled buffers',()=>{
  const {fire,smoke,draw}=fixture();
  draw(.52);
  const buffers=[fire.geometry.attributes.head,fire.geometry.attributes.tail,
    smoke.geometry.attributes.position,smoke.geometry.attributes.state,smoke.geometry.index];
  const arrays=buffers.map(a=>a.array);
  function snapshot(){
    const count=smoke.geometry.drawRange.count;
    return buffers.map((a,i)=>a.array.slice(0,a.itemSize*(i<2?fire.geometry.instanceCount:i===4?count:count/3+4)));
  }
  const original=snapshot();
  assert.ok(original[4].length>100&&original.every(a=>a.every(Number.isFinite)));
  assert.ok(original[4].every(i=>i<original[2].length/3));
  draw(1.93);draw(.12);draw(.52);
  assert.deepEqual(snapshot(),original);
  buffers.forEach((a,i)=>assert.equal(a.array,arrays[i]));
});

test('the cockpit suppresses near glare and only lingering smoke outlives the burn',()=>{
  const {plane,scene,draw,fire,smoke,f}=fixture();
  draw(.64,true);
  assert.ok(plane.children.every(o=>!o.visible));
  assert.ok(scene.children.every(o=>o.visible));
  draw(2.77);
  assert.ok(!fire.visible&&smoke.visible);
  for(const age of [-.1,4.99]){
    draw(age);
    assert.ok([...plane.children,...scene.children].every(o=>!o.visible));
  }
  draw(.2);draw(.2,false,[]);
  assert.ok([...plane.children,...scene.children].every(o=>!o.visible));
  f.ground=()=>498;
  assert.equal(draw(.5).length,0,'burn must end at the terrain');
});

test('a full burst stays in budget and an overtaken wake skips ground queries',()=>{
  const {fire,smoke,camera,draw,f}=fixture();
  const releases=Array.from({length:6},(_,i)=>({...release,time:release.time+.1*i}));
  assert.equal(draw(1,false,releases).length,12);
  assert.ok(fire.geometry.instanceCount<=fire.geometry.attributes.head.count);
  assert.ok(smoke.geometry.drawRange.count<=smoke.geometry.index.count);
  camera.position.z=-300;
  f.ground=()=>assert.fail('sampled an invisible wake');
  assert.equal(draw(1,false,releases).length,0);
  assert.ok(!smoke.visible);
});
