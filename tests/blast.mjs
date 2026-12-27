import test from 'node:test';
import assert from 'node:assert/strict';
import {Scene,PerspectiveCamera,Vector3,Quaternion,Color} from '../dist/three.module.js';
import {pursuit} from '../dist/pursuit.js';
const point=(...v)=>new Vector3(...v);
function range(m){
  const scene=new Scene(),cam=new PerspectiveCamera(),apply=pursuit(scene,new Scene());
  cam.position.set(0,300,1400);
  const weather={ambient:new Color(),sunlight:new Color()};
  const draw=time=>apply({time,ground:()=>m.tower?101:-215},m,1/60,cam,weather);
  const ring=scene.getObjectByName('Blast pressure front');
  const smoke=scene.getObjectByName('Combustion and spray');
  const panels=scene.getObjectByName('Tumbling target panels');
  return {scene,draw,ring,smoke,panels};
}
function cloud(mesh){
  const {attributes:a,instanceCount:n}=mesh.geometry;
  return Array.from({length:n},(_,i)=>({
    pos:point().fromBufferAttribute(a.origin,i),size:a.origin.getW(i),kind:a.style.getW(i)}));
}
for(const water of [true,false])test((water?'ship':'land')+' blast has a moving pressure front and persistent rising cap',()=>{
  const pos=point(25,water?15:125,-85);
  const m={id:water?7:0,sandbox:!water,tower:!water,blast:pos,groundBlast:true};
  const {draw,ring,smoke,panels}=range(m);
  const frame=time=>{m.blastAge=time;draw(time);return cloud(smoke)};
  const early=frame(.5);
  assert.ok(ring.visible&&smoke.visible&&panels.count>=10);
  const rim=point().fromBufferAttribute(ring.geometry.attributes.position,0);
  assert.ok(Math.abs(rim.distanceTo(pos)-170)<.002);
  assert.ok(early.some(p=>p.kind===(water?3:4)));
  const late=frame(5.1);
  assert.ok(!ring.visible&&!panels.visible&&smoke.visible);
  assert.ok(late.filter(p=>p.pos.y>pos.y+165&&p.size>35).length>=10);
  const again=frame(.5);
  assert.deepEqual(again,early);
  frame(6.3);
  assert.ok(!ring.visible&&!smoke.visible&&!panels.visible);
});

test('manual fire supports simultaneous shots, differently sized impacts and empty skies',()=>{
  const m={id:0,manualShots:[{kind:'missile',pos:point(0,88,-17),rot:new Quaternion(),age:.2}],
    impacts:[{pos:point(-450,0,0),time:1,sea:true,scale:.4},{pos:point(450,0,0),time:1,sea:true,scale:1.2}]};
  const {draw,scene,ring,smoke}=range(m);
  draw(1.4);
  assert.ok(scene.getObjectByName('Training rocket').visible);
  const puffs=cloud(smoke);
  const radius=side=>Math.max(...puffs.filter(p=>p.pos.x*side>0).map(p=>p.size));
  assert.ok(radius(1)>radius(-1)*1.8);
  assert.ok(ring.visible);
  m.manualShots.length=m.impacts.length=0;draw(2);
  assert.ok(!ring.visible&&!smoke.visible&&!scene.getObjectByName('Training rocket').visible);
});

test('manual ship hits spray water while air contacts leave no surface wave',()=>{
  for(const kind of ['air','ship']){
    const m={id:0,impacts:[{pos:point(0,kind==='air'?1200:18,0),time:0,sea:false,scale:.7,kind}]};
    const {draw,ring,smoke}=range(m);
    draw(.45);
    assert.equal(ring.visible,kind==='ship');
    const particles=cloud(smoke);
    assert.equal(particles.some(p=>p.kind===3),kind==='ship');
    assert.ok(particles.every(p=>p.pos.length()<1500));
  }
});

test('the new sensor strikes show the correct surface plume in live and replay frames',()=>{
  for(const id of [9,10,11]){
    const water=id===10;
    const m={id,tower:id===9,blast:point(0,water?15:125,0),blastAge:.54,
      groundBlast:true,loadout:{outer:['bombLite','bomb','bombXL'][id-9]}};
    const {draw,ring,smoke}=range(m);
    draw(.54);
    assert.ok(ring.visible&&smoke.visible);
    assert.ok(cloud(smoke).some(p=>p.kind===(water?3:4)));
  }
});

test('a guided missile striking a cliff produces ground debris instead of an air flash',()=>{
  const m={id:5,burst:point(0,101,0),burstTime:0,burstGround:true};
  const {draw,ring,smoke}=range(m);
  draw(.4);
  assert.ok(ring.visible&&smoke.visible);
  assert.ok(cloud(smoke).some(p=>p.kind===4));
  draw(1.8);
  assert.ok(smoke.visible);
  draw(3.4);
  assert.ok(!smoke.visible);
});
