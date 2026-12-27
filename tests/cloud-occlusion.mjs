import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from '../dist/three.module.js';
import {createAtmosphere,weather} from '../dist/atmosphere.js';
import {pursuit} from '../dist/pursuit.js';
import {airborne,separateParticles,restoreParticles} from '../dist/airborne.js';

test('blast and smoke share the retired history without contaminating the next weather frame',async()=>{
  const scene=new T.Scene(),cam=new T.PerspectiveCamera(54,1,1,72000);
  const update=pursuit(scene,new T.Scene()),w=weather(0);
  const smoke=scene.getObjectByName('Combustion and spray');
  const panels=scene.getObjectByName('Tumbling target panels');
  const f={time:.16,ground:()=>0,boomAge:10},hit={id:0,impacts:[{
    pos:new T.Vector3(0,2000,-450),time:0,kind:'air'
  }]};
  const calls=[];
  let target;
  const sky=createAtmosphere({
    setRenderTarget(t){target=t},setClearAlpha(){},clear(){},
    render(object){
      object.updateMatrixWorld();
      calls.push({object,target,smoke:smoke.visible,debris:panels.visible});
    }
  });
  await sky.ready;
  const frame=()=>{
    calls.length=0;
    update(f,hit,1/60,cam,w);
    sky.render(scene,cam,f.time,w,0,f,false,false,null,.71,true,.84);
    f.time+=1/60;
  };
  for(const tier of [0,1,2]){
    sky.resize(1280,720,tier);
    frame();
    const [land,skyPass,fx,compose]=calls;
    assert.equal(calls.length,4);
    assert.ok(!land.smoke&&land.debris,'solid fragments stay in the depth pass');
    assert.ok(smoke.visible,'pod camera keeps its original scene');
    const cloud=fx.object.getObjectByName(smoke.name);
    assert.ok(cloud.visible);
    assert.equal(cloud.geometry,smoke.geometry);
    assert.equal(cloud.material.uniforms.solidDepth.value,land.target.depthTexture);
    assert.equal(skyPass.object.material.uniforms.historyMap.value,fx.target.texture);
    const u=compose.object.material.uniforms;
    assert.ok(u.hasParticles.value);
    assert.equal(u.particles.value,fx.target.texture);
    assert.equal(u.particleDepth.value,fx.target.textures[1]);
    assert.equal(u.skyRange.value,skyPass.target.textures[1]);
    frame();
    assert.equal(calls.length,5,'adaptive trace and resolve');
    assert.equal(calls[1].object.material.uniforms.historyMap.value,skyPass.target.texture);
    assert.equal(calls[2].target,fx.target);
    assert.equal(calls[3].target,skyPass.target);
  }
  hit.impacts.length=0;
  frame();
  assert.equal(calls.length,4,'empty skies add no draw');
  assert.equal(calls.at(-1).object.material.uniforms.hasParticles.value,false);
});

test('hidden districts, replay and removed smoke sources cannot leave stale particles',()=>{
  const scene=new T.Scene(),group=new T.Group();
  const mesh=new T.Mesh(new T.PlaneGeometry(),new T.ShaderMaterial());
  scene.add(group);group.add(mesh);airborne(mesh);
  group.visible=false;
  assert.ok(!separateParticles(scene));
  group.visible=true;group.position.set(55,90,-800);
  const batch=separateParticles(scene);
  scene.updateMatrixWorld();restoreParticles(batch);
  const [copy]=batch.group.children;
  assert.ok(copy.matrix.equals(mesh.matrixWorld));
  group.remove(mesh);
  assert.equal(batch.group.children.length,0);
  assert.ok(!separateParticles(scene));
});
