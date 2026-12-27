import test from 'node:test';
import assert from 'node:assert/strict';
import {Group,PerspectiveCamera,Quaternion,Vector3} from '../dist/three.module.js';
import {createRescueCamera} from '../dist/rescue-camera.js';
import {placeHarness} from '../dist/seat-release.js';
import {beginRescue,stepRescue} from '../dist/rescue.js';
import {ignitionSeconds,seatSeconds} from '../dist/rescue-limits.js';
import {Flight} from '../dist/flight.js';

const ground=()=>35;
const up=new Vector3(0,1,0);
function shot(alt,pitch=0,bank=0,aspect=16/9){
  const f=new Flight({pos:[400,alt,2200],pitch,speed:210,throttle:.65,hdg:152},ground,()=>{});
  f.rot.multiply(new Quaternion().setFromAxisAngle(new Vector3(0,0,1),bank));
  f.sync();
  const m={},r=beginRescue(f,m,ground,true);
  const camera=new PerspectiveCamera(60,aspect),path=createRescueCamera(ground),rig=new Group();
  function draw(dt=0,input={}){
    if(dt)stepRescue(f,m,input,dt,ground);
    placeHarness(rig,r,f);
    path(camera,r,rig,f);
    const right=new Vector3(1,0,0).applyQuaternion(camera.quaternion);
    assert.ok(Math.abs(right.dot(up))<1e-8,'tilted horizon');
    return camera.position.clone().sub(rig.position);
  }
  return {draw,r,camera,rig};
}

test('seat shot looks up into the launch, closes on separation and keeps a level horizon even inverted',()=>{
  for(const aspect of [16/9,1,9/16])for(const [pitch,bank] of [[0,0],[-65,-1.2],[45,1.5],[0,Math.PI]]){
    const {draw,camera,rig}=shot(2500,pitch,bank,aspect);
    const initial=draw().length();
    const previous=camera.quaternion.clone();
    for(let i=1;i<=60;i++){
      const offset=draw(1/60);
      assert.ok(previous.angleTo(camera.quaternion)<.06,'launch cut at '+i);
      previous.copy(camera.quaternion);
      for(const y of [.12,1.85]){
        const p=new Vector3(0,y,0).applyQuaternion(rig.quaternion).add(rig.position).project(camera);
        assert.ok(Math.abs(p.x)<.96&&Math.abs(p.y)<.96&&Math.abs(p.z)<1,'seat out of frame at '+i);
      }
      if(!pitch&&!bank&&i===30)assert.ok(offset.y<0);
      if(i===Math.round(60*seatSeconds))assert.ok(offset.length()<initial*.6);
    }
  }
});

test('freefall tracks turns and looks downrange before pulling back on the actual opening clock',()=>{
  for(const aspect of [16/9,9/16]){
    const {draw,r,camera}=shot(1470,0,0,aspect);
    draw();
    const previous=camera.quaternion.clone();
    let trim,dive,opening,glide;
    for(let i=1;i<=35*30;i++){
      const offset=draw(1/30,{slewY:i>95?-1:0,slewX:.74});
      assert.ok(previous.angleTo(camera.quaternion)<.12,'orbit discontinuity at '+r.time);
      previous.copy(camera.quaternion);
      const down=-camera.getWorldDirection(new Vector3()).y;
      const view={range:offset.length(),lens:camera.fov,down};
      if(i===90)trim=view;
      if(i===145)dive=view;
      if(r.openAt!=null)opening??=view;
      if(r.deploy===1){glide=view;break}
    }
    assert.ok(r.openAt>5);
    assert.ok(trim.down>.66&&dive.down>trim.down&&dive.lens>trim.lens);
    assert.ok(opening.range<glide.range*.6);
    assert.ok(Math.abs(glide.lens-49)<.5);
  }
});

test('early loss and replay seeks preserve clearance above a hillside without crossing the pilot',()=>{
  const floor=(x,z)=>Math.max(0,1.8*x-.27*z);
  const camera=new PerspectiveCamera(60,16/9),path=createRescueCamera(floor),rig=new Group();
  const r={status:'lost',time:ignitionSeconds+.39,heading:0};
  let replay;
  for(let i=0;i<=120;i++){
    r.elapsed=i/60;
    path(camera,r,rig);
    assert.ok(camera.position.length()>3);
    assert.ok(camera.position.y>floor(camera.position.x,camera.position.z)+.7);
    if(i===33)replay=camera.matrixWorld.clone();
  }
  r.elapsed=33/60;
  path(camera,r,rig);
  assert.ok(camera.matrixWorld.equals(replay));
});
