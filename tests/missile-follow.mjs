import test from 'node:test';
import assert from 'node:assert/strict';
import {Scene,PerspectiveCamera,Color,Quaternion,Vector3} from '../dist/three.module.js';
import {createWeaponCamera} from '../dist/weapon-camera.js';
import {pursuit} from '../dist/pursuit.js';

const sea=()=>-20,weather={ambient:new Color(),sunlight:new Color()};
const vec=(...v)=>new Vector3(...v);

test('nearby missile corrects smoothly with a matching exhaust, independent of replay sample order',()=>{
  const near=new Scene(),far=new Scene(),draw=pursuit(far,near),camera=new PerspectiveCamera();
  const shot={kind:'missile',store:'missile',serial:3,pos:vec(0,120,-240),rot:new Quaternion()};
  const op={id:0,manualShots:[shot]};
  const pos=shot.pos.clone(),rot=shot.rot.clone();
  camera.position.copy(pos).add(vec(4,2,8));
  const sample=t=>{
    shot.age=t;
    draw({time:t,ground:sea},op,1/60,camera,weather);
    const model=near.getObjectByName('Training rocket');
    const flare=near.getObjectByName('Motor glare and incandescent debris');
    const root=vec().fromBufferAttribute(flare.geometry.attributes.origin,0);
    const nozzle=vec(0,0,1.64).applyQuaternion(model.quaternion).add(model.position);
    assert.ok(nozzle.distanceTo(root)<.0001);
    assert.deepEqual(shot.pos,pos);
    assert.deepEqual(shot.rot,rot);
    return model.position.clone().sub(pos);
  };
  let last=sample(0),peak=0;
  assert.equal(last.length(),0,'drift on the rail');
  for(let i=1;i<=180;i++){
    const offset=sample(i/60);
    peak=Math.max(peak,offset.length());
    assert.ok(last.distanceTo(offset)<.095,'abrupt correction');
    last=offset;
  }
  assert.ok(peak>.24&&peak<.54);
  const prior=sample(.71);
  sample(1.8);
  assert.deepEqual(sample(.71),prior);
  shot.serial++;
  assert.ok(sample(.71).distanceTo(prior)>.1,'each launch has its own corrections');
});

// Move the round several hundred metres per second. A world-space camera
// spring would leave the subject far behind, even on this straight path.
function follow(hz,{online=false,kind='missile',shake=true,turn=0}={}){
  const cam=new PerspectiveCamera(55,16/9,.5,50000),watch=createWeaponCamera(sea,{shake});
  const f={forward:vec(0,0,-1)},m={shots:0};
  const shot={serial:17,side:1,pos:vec(0,300,0),rot:new Quaternion(),kind};
  const state={id:17,from:'local',to:'other'};
  const input={fireHeld:true};
  if(online)Object.assign(m,{playerId:'local',networkFrame:{time:3,shots:[],events:[]}});
  const poses=[];
  function step(dt,angle){
    watch.before(f,m,input,dt);
    shot.rot.setFromAxisAngle(vec(0,1,0),angle);
    shot.pos.addScaledVector(vec(0,0,-1).applyQuaternion(shot.rot),783*dt);
    if(online){
      state.pos=shot.pos.toArray();state.rot=shot.rot.toArray();
      m.networkFrame.shots=[state];
    }else{m.shots=17;m.manualShots=[shot]}
    watch.after(f,m,dt);
    assert.equal(watch.phase,'flight');
    watch.apply(cam);
    const target=shot.pos.clone().project(cam);
    assert.ok(Math.abs(target.x)<.5&&Math.abs(target.y)<.5&&Math.abs(target.z)<1);
    const p=cam.position.clone().sub(shot.pos).applyQuaternion(shot.rot.clone().invert());
    assert.ok(p.length()<15);
    // The initial hold-to-follow push-in deliberately covers 3.4 m.
    if(poses.length>hz/2){
      assert.ok(poses.at(-1).distanceTo(p)<6.6*dt,'camera stepped relative to missile');
    }
    poses.push(p);
  }
  // Give each cadence the same hold recognition time.
  step(.16,0);
  for(let n=1;n<=3*hz;n++)step(1/hz,turn*Math.max(0,Math.min(1,n/hz-1)));
  return poses;
}

test('the chase camera settles into a moving frame at 30 through 240 Hz and follows online rounds identically',()=>{
  const base=follow(30);
  const xs=base.slice(30).map(p=>p.x);
  assert.ok(Math.max(...xs)-Math.min(...xs)>.75);
  for(const hz of [60,120,240]){
    const poses=follow(hz,{online:hz===120});
    for(let i=0;i<base.length;i++)assert.ok(base[i].distanceTo(poses[i*hz/30])<1e-5);
  }
  const bank=follow(60,{turn:.5});
  assert.ok(bank[120].distanceTo(base[60])>.2,'no turn inertia');
  assert.ok(bank[180].distanceTo(base[90])<.01,'camera did not settle after turn');
});

test('bombs, disabled camera vibration and OS reduced motion keep their steady tracking rails',t=>{
  const still=follow(60,{shake:false});
  assert.deepEqual(follow(60,{shake:false,kind:'bomb'}),follow(60,{kind:'bomb'}));
  const old=Object.getOwnPropertyDescriptor(globalThis,'matchMedia');
  t.after(()=>{if(old)Object.defineProperty(globalThis,'matchMedia',old);else delete globalThis.matchMedia});
  globalThis.matchMedia=()=>({matches:true});
  assert.deepEqual(follow(60),still);
});
