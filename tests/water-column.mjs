import test from 'node:test';
import assert from 'node:assert/strict';
import {Scene,PerspectiveCamera,Vector3} from '../dist/three.module.js';
import {weather} from '../dist/atmosphere.js';
import {separateParticles,restoreParticles} from '../dist/airborne.js';
import {splash} from '../dist/impact-surface.js';
import {pursuit} from '../dist/pursuit.js';

function range(m){
  const scene=new Scene(),cam=new PerspectiveCamera(),w=weather(0);
  cam.position.set(40,350,1500);
  const render=pursuit(scene,new Scene());
  const draw=time=>render({time,ground:()=>-60},m,1/60,cam,w);
  const find=name=>scene.getObjectByName(name);
  return {scene,draw,column:find('Impact • water column'),mist:find('Combustion and spray'),
    flash:find('Motor glare and incandescent debris'),panels:find('Tumbling target panels'),
    wave:find('Blast pressure front')};
}

test('a salvo shares a draw, with successively taller, longer-lived columns for larger yields',()=>{
  const m={id:0};
  const stores=['rocketPod','missile','bombLite','bomb','bombHeavy','bombXL'];
  stores.forEach((store,i)=>splash(m,new Vector3(i*400,0,0),0,store,i));
  const {scene,draw,column,mist,flash,panels,wave}=range(m);
  draw(.61);
  assert.ok(column.visible&&wave.visible&&mist.visible);
  assert.ok(!flash.visible&&!panels.visible);
  const {attributes:{center,pulse},instanceCount}=column.geometry;
  assert.equal(instanceCount,stores.length);
  for(let i=1;i<instanceCount;i++){
    assert.ok(center.getW(i)>center.getW(i-1));
    assert.ok(pulse.getY(i)>pulse.getY(i-1));
  }
  assert.ok(center.getW(5)>160&&center.getW(5)>3.5*center.getW(1));
  for(let i=0;i<mist.geometry.instanceCount;i++)assert.equal(mist.geometry.attributes.style.getW(i),3);
  const particles=separateParticles(scene);
  assert.ok(!column.visible);
  scene.updateMatrixWorld();
  restoreParticles(particles);
  const copy=particles.group.getObjectByName(column.name);
  assert.ok(column.visible&&copy.visible);
  assert.equal(copy.geometry,column.geometry);
  assert.equal(copy.material.uniforms.solidDepth,particles.solidDepth);
  draw(5.5);
  assert.equal(column.geometry.instanceCount,1);
  assert.equal(center.getX(0),2000);
  draw(6.2);
  assert.ok(!column.visible&&!mist.visible&&!wave.visible&&!separateParticles(scene));
});

test('a guided miss over an elevated river has one plume, no secondary fireball, and deterministic replay',()=>{
  const point=new Vector3(-3100,138.5,5060);
  for(const id of [5,7,10]){
    const m={id,burst:point,burstTime:12,burstWater:true,bombMiss:id!==5,burstGround:id===5};
    splash(m,point,12,id===5?'missile':'bombHeavy',1);
    const {draw,column,panels,flash,mist,wave}=range(m);
    const sample=()=>{
      draw(12.375);
      assert.ok(column.visible&&mist.visible&&wave.visible);
      assert.ok(!flash.visible&&!panels.visible);
      assert.equal(column.geometry.instanceCount,1);
      const {center,pulse}=column.geometry.attributes;
      assert.deepEqual(new Vector3().fromBufferAttribute(center,0),point);
      assert.equal(pulse.getX(0),.375);
      const {origin,tip}=mist.geometry.attributes;
      for(let i=0;i<mist.geometry.instanceCount;i++){
        assert.ok(origin.getY(i)>point.y);
        assert.equal(tip.getY(i),point.y);
      }
      return [pulse.getZ(0),...origin.array.slice(0,mist.geometry.instanceCount*4)];
    };
    const first=sample();
    draw(14);draw(11.99);
    assert.ok(!column.visible&&!mist.visible);
    assert.deepEqual(sample(),first);
    m.impacts=[];
    draw(12.5);
    assert.ok(!column.visible&&!panels.visible&&!mist.visible&&!flash.visible);
  }
});

test('old water contacts work, direct hits on a ship retain their own fire and debris',()=>{
  const m={id:0,impacts:[{pos:new Vector3(),time:0,sea:true,scale:.44}]};
  const {draw,column,panels,flash,mist}=range(m);
  draw(.25);
  assert.ok(column.visible&&!panels.visible&&!flash.visible);
  m.impacts.length=0;
  draw(.3);
  assert.ok(!column.visible&&!mist.visible);
  m.impacts.push({pos:new Vector3(0,12,0),time:.5,kind:'ship',sea:true,scale:.77});
  draw(.78);
  assert.ok(!column.visible&&panels.visible&&flash.visible&&mist.visible);
});
