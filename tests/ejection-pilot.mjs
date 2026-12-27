import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from '../dist/three.module.js';
import {createRescuePilot} from '../dist/rescue-pilot.js';

function setup(){
  const root=new T.Group();
  const pose=createRescuePilot(root);
  const suit=root.getObjectByName('Flight suit'),seat=root.getObjectByName('Ejection seat');
  function draw(state={},fall=0){
    const r={time:4,agl:100,elapsed:0,status:'descending',...state};
    const anchors=pose(r,r.time+r.elapsed,fall);
    root.updateMatrixWorld(true);
    suit.skeleton.update();
    assert.ok(suit.skeleton.boneMatrices.every(Number.isFinite));
    return anchors;
  }
  return {suit,seat,draw};
}

test('pilot separates from the seat, retaining one shared skinned surface',()=>{
  const {suit,seat,draw}=setup();
  const geo=suit.geometry;
  assert.ok(suit.isSkinnedMesh&&!Array.isArray(suit.material));
  assert.ok(geo.index.count/3<24000);
  for(const attr of Object.values(geo.attributes))assert.ok(attr.array.every(Number.isFinite));
  const weights=geo.attributes.skinWeight;
  for(let i=0;i<weights.count;i++)assert.ok(Math.abs(weights.getX(i)+weights.getY(i)-1)<1e-6);
  draw({time:.12});
  const motors=seat.getObjectByName('Twin seat motors');
  assert.ok(seat.visible&&!motors.visible);
  draw({time:.34});
  assert.ok(motors.visible&&motors.material.uniforms.power.value===1);
  draw({time:.68});
  assert.ok(motors.visible&&motors.material.uniforms.power.value<.3);
  draw({time:.8});
  assert.ok(seat.visible&&!motors.visible);
  draw({time:1.7});
  assert.ok(seat.visible&&seat.position.y<0&&seat.position.z>1);
  draw();
  assert.ok(!seat.visible);
  draw({time:0});
  assert.ok(seat.visible&&seat.position.length()<1e-6);
  assert.equal(suit.geometry,geo);
});

test('toggle anchors follow both gloves from handle to flare, without stretching the arms',()=>{
  const {suit,draw}=setup();
  const point=name=>suit.getObjectByName(name).getWorldPosition(new T.Vector3());
  for(const state of [{time:.1},{time:1},{},{steer:1},{brake:1},{flare:1},{status:'cut',elapsed:1}]){
    const {grips}=draw(state);
    for(const [i,side] of ['Left ','Right '].entries()){
      const glove=point(side+'glove'),wrist=point(side+'cuff'),upper=point(side+'sleeve');
      assert.ok(glove.distanceTo(grips[i])<1e-6);
      assert.ok(Math.abs(upper.distanceTo(wrist)-.313)<1e-6);
      assert.ok(Math.abs(wrist.distanceTo(glove)-.326)<1e-6);
    }
  }
  const neutral=draw().grips.map(v=>v.y);
  const turn=draw({steer:1}).grips;
  assert.ok(turn[1].y<neutral[1]-.32&&turn[0].y>neutral[0]-.14);
  const brake=draw({brake:1}).grips;
  assert.ok(brake.every((v,i)=>v.y<neutral[i]-.52));
  assert.ok(point('Left boot').y>.18);
  draw({status:'safe',agl:0,elapsed:2},1);
  for(const foot of ['Left boot','Right boot'])assert.ok(Math.abs(point(foot).y-.096)<.002);
});

test('touchdown takes the weight on the knees, keeping the boot soles planted',()=>{
  const {suit,draw}=setup();
  const height=name=>suit.getObjectByName(name).getWorldPosition(new T.Vector3()).y;
  draw({status:'safe',agl:0,elapsed:0});
  const standing=height('Left thigh');
  draw({status:'safe',agl:0,elapsed:.16},.028);
  assert.ok(height('Left thigh')<standing-.14);
  assert.ok(Math.abs(height('Left boot')-.096)<.002);
  assert.ok(Math.abs(height('Right boot')-.096)<.002);
  draw({status:'safe',agl:0,elapsed:2},1);
  assert.ok(Math.abs(height('Left thigh')-standing)<.002);
});

test('skydiver arches face down, reaches to brake and tucks limbs into a dive',()=>{
  const {suit,draw}=setup();
  const p=key=>suit.getObjectByName(key).getWorldPosition(new T.Vector3());
  const span=joint=>p('Left '+joint).distanceTo(p('Right '+joint));
  const sky={openAt:null,deploy:0,freefall:true};
  draw(sky);
  const gloves=span('glove'),boots=span('boot');
  assert.ok(gloves>1.1&&boots>.45);
  assert.ok(p('Left boot').y>p('Left shin').y);
  assert.ok(p('Right boot').z>p('Right thigh').z+.4);
  assert.ok(p('Left sleeve').z<p('Left thigh').z-.41);
  assert.ok(suit.getObjectByName('Right brake toggle').scale.x<.01);
  assert.ok(suit.getObjectByName('Left fingers').rotation.x>1.8);
  draw({...sky,dive:1});
  assert.ok(span('glove')<gloves-.44&&span('boot')<boots-.2);
  assert.ok(p('Left sleeve').y<p('Left thigh').y);
  draw({...sky,brake:1,flare:1});
  assert.ok(span('glove')>gloves+.2&&span('boot')>boots+.15);
  draw({...sky,steer:1});
  assert.ok(p('Right sleeve').y<p('Left sleeve').y-.08);
  draw({...sky,steer:-1});
  assert.ok(p('Left sleeve').y<p('Right sleeve').y-.08);
  draw({...sky,status:'cut',elapsed:1});
  assert.ok(p('Left sleeve').z<p('Left thigh').z-.41);
});

test('high exits swing onto the risers without a pop, early exits never flip face down',()=>{
  const {suit,draw}=setup();
  const p=key=>suit.getObjectByName(key).getWorldPosition(new T.Vector3());
  const inside=()=>p('Left sleeve').z-p('Left thigh').z;
  let previous;
  for(let i=0;i<=84;i++){
    const t=i/84,deploy=t*t*(3-2*t);
    const {grips}=draw({time:9+t*1.4,openAt:9,deploy});
    if(previous)assert.ok(previous.distanceTo(grips[0])<.102);
    previous=grips[0].clone();
    assert.ok(Math.abs(p('Left sleeve').distanceTo(p('Left cuff'))-.313)<1e-6);
    assert.ok(Math.abs(p('Left cuff').distanceTo(grips[0])-.326)<1e-6);
  }
  assert.ok(inside()>-.05);
  assert.equal(suit.getObjectByName('Left fingers').rotation.x,0);
  assert.ok(suit.getObjectByName('Left brake toggle').scale.x>.95);
  for(const t of [.78,.9,1.1,1.4,1.6]){
    draw({time:t,openAt:.78,deploy:(t-.78)/1.4});
    assert.ok(inside()>-.05);
  }
});
