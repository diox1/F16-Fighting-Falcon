import test from 'node:test';
import assert from 'node:assert/strict';
import {Group,PerspectiveCamera,Scene} from '../dist/three.module.js';
import {Flight} from '../dist/flight.js';
import {weather} from '../dist/atmosphere.js';
import {sonic} from '../dist/shock.js';

function rig(){
  const scene=new Scene(),jet=new Group(),camera=new PerspectiveCamera(),sky=weather(0);
  const draw=sonic(scene,null),veil=scene.children[0],u=veil.material.uniforms;
  function frame(f){
    jet.position.copy(f.pos);
    jet.quaternion.copy(f.rot);
    camera.position.copy(f.pos);
    camera.position.z+=16;
    draw(jet,f,sky,camera);
    assert.equal(scene.children.length,1);
    if(!veil.visible)return null;
    assert.ok(veil.geometry.instanceCount>0&&veil.geometry.instanceCount<=33);
    return {span:u.span.value,length:u.lengthZ.value,power:u.power.value,
      opening:u.opening.value,formation:u.formation.value,breakup:u.breakup.value,
      layers:veil.geometry.instanceCount,lag:veil.position.z-f.pos.z};
  }
  return frame;
}

test('exterior condensation gathers in stages during a sustained run and peels away after the crack',()=>{
  const frame=rig(),sounds=[];
  const f=new Flight({pos:[0,3540,0],speed:239,throttle:1},()=>0,n=>sounds.push(n));
  let first,wing,collar,peak,wave;
  for(let i=0;i<1800;i++){
    f.step(1/120,{burner:1},false,0);
    const shot=frame(f);
    if(f.boomAge>16&&shot){
      if(!first&&shot.power>.16)first=f.time;
      if(!wing&&f.sonicBuild>.26)wing=shot;
      collar=shot;
    }
    if(f.boomAge===0)assert.ok(f.time-first>2,'appreciable condensation should precede the crossing');
    if(f.boomAge>=.16&&f.boomAge<.18)peak=shot;
    if(f.boomAge>=.75&&f.boomAge<.77)wave=shot;
    if(f.boomAge>1.2&&f.boomAge<2){assert.equal(shot,null);break}
  }
  assert.equal(sounds.filter(n=>n==='boom').length,1);
  assert.ok(wing.formation<.3&&collar.formation>.95);
  assert.ok(wing.power<collar.power&&collar.power<peak.power&&wave.power<peak.power);
  assert.ok(wing.span<collar.span&&collar.span<peak.span&&wave.span>collar.span*1.9);
  assert.ok(wave.breakup>.5&&wave.lag>2);
  assert.ok(wing.layers<peak.layers&&wave.layers<peak.layers);
});

test('the approach matches the release frame and the cone clears on an abort, crash or touchdown',()=>{
  const frame=rig();
  const f=new Flight({pos:[0,3540,0],speed:300,throttle:1},()=>0,()=>{});
  assert.equal(frame(f),null);
  f.sonicBuild=.52;
  assert.ok(frame(f));
  f.sonicBuild=0;
  assert.equal(frame(f),null);
  f.sonicBuild=1;
  const ready=frame(f);
  f.sonicBuild=0;f.boomAge=0;
  assert.deepEqual(frame(f),ready);
  f.grounded=true;
  assert.equal(frame(f),null);
  f.grounded=false;f.crashed=true;
  assert.equal(frame(f),null);
});
