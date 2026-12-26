import test from 'node:test';
import assert from 'node:assert/strict';
import {Flight,position} from '../dist/flight.js';
import {launch} from '../dist/operations.js';
import {attach} from '../dist/payload.js';
import {ballistic,freeStore,freeBomb,flyBomb,releaseCue,sail} from '../dist/drops.js';

const silent=()=>{},sea=()=>-100;
const jet=(height=346,speed=176)=>new Flight({pos:[0,height,0],speed,throttle:.55},sea,silent);
const ship=()=>({pos:position(0,0,-1660),hdg:.53,disabled:false});

for(const hz of [24,60,240])test('unpowered release and pipper agree for every bomb at '+hz+' Hz',()=>{
  for(const outer of ['bomb','bombLite','bombHeavy','bombXL','bombGlide'])
  for(const ground of [sea,(x,z)=>z< -830?220:-25]){
    const f=jet();attach(f,{id:0},{outer});
    const out=ballistic(f,ground),b=freeStore(f,1);
    assert.ok(b.velocity.distanceTo(f.forward.clone().multiplyScalar(f.speed))<1e-6);
    f.speed=55;
    for(let frame=0;frame<20*hz&&!b.result;frame++){
      const old=b.velocity.clone();
      freeBomb(f,b,1/hz,ground);
      assert.ok(b.velocity.y<old.y&&Math.abs(b.velocity.z)<Math.abs(old.z));
    }
    assert.equal(b.result,'miss');
    assert.ok(Math.abs(b.age-out.time)<.003&&out.point.distanceTo(b.pos)<.2);
    assert.equal(b.pos.y,ground===sea?0:220);
  }
});
test('each guided bomb reaches a moving ship when launched in its own release window',()=>{
  for(const outer of ['bombLite','bombHeavy','bombXL']){
    const f=jet(),s=ship(),m={id:7,index:0,ships:[s],target:s.pos.clone().setY(18),shots:0};
    attach(f,m,{outer});
    releaseCue(f,m,silent);
    f.pos.z-=m.drop.seconds*f.speed;
    releaseCue(f,m,silent);
    assert.ok(m.ready,outer);
    launch(f,m,false,silent);
    assert.equal(m.bomb.store,outer);
    for(let frame=0;frame<60*20&&!m.bomb.result;frame++){
      f.time+=1/60;
      sail(s,1/60,f.time);m.target.copy(s.pos).setY(18);
      flyBomb(f,m,1/60,sea);
    }
    assert.equal(m.bomb.result,'hit',outer);
  }
});
test('faster and higher passes move the free-drop marker forward',()=>{
  const base=ballistic(jet(),sea),higher=ballistic(jet(500),sea),faster=ballistic(jet(346,250),sea);
  assert.ok(higher.range>base.range&&higher.time>base.time);
  assert.ok(faster.range>base.range&&Math.abs(faster.time-base.time)<.001);
});
test('glide bomb extends the free-drop arc and agrees with its own impact cue',()=>{
  const f=jet(),standard=ballistic(f,sea);
  attach(f,{id:0},{outer:'bombGlide'});
  const cue=ballistic(f,sea),b=freeStore(f,1);
  assert.equal(b.store,'bombGlide');
  assert.ok(cue.range>1.1*standard.range&&cue.time>1.1*standard.time);
  for(let frame=0;frame<60*20&&!b.result;frame++)freeBomb(f,b,1/60,sea);
  assert.ok(Math.abs(b.age-cue.time)<.003&&cue.point.distanceTo(b.pos)<.2);
});
test('a glide bomb can take the earlier release cue against a moving ship',()=>{
  const f=jet(),s=ship(),m={id:7,index:0,ships:[s],target:s.pos.clone().setY(18),shots:0};
  f.pos.z=250;
  releaseCue(f,m,silent);
  assert.ok(!m.ready&&m.drop.seconds>m.drop.window);
  attach(f,m,{outer:'bombGlide'});
  releaseCue(f,m,silent);assert.ok(m.ready);
  launch(f,m,false,silent);
  assert.equal(m.bomb.store,'bombGlide');
  assert.equal(m.loadout.bombs,1);
  for(let frame=0;frame<60*20&&!m.bomb.result;frame++){
    f.time+=1/60;
    sail(s,1/60,f.time);m.target.copy(s.pos).setY(18);
    flyBomb(f,m,1/60,sea);
  }
  assert.equal(m.bomb.result,'hit');
});
test('passing through a release window without firing allows another pass',()=>{
  const f=jet(),s=ship(),m={index:0,ships:[s],target:s.pos.clone().setY(18),shots:0};
  const gate=z=>{f.pos.z=z;releaseCue(f,m,silent);return m.ready};
  assert.ok(!gate(900)&&m.drop.seconds>m.drop.window);
  assert.ok(gate(0)&&m.drop.aligned);
  assert.ok(!gate(-650)&&m.drop.seconds< -m.drop.window);
  assert.ok(gate(0)&&!m.bomb&&!m.shots);
});
test('a released store cannot teleport to a displaced target',()=>{
  const f=jet(),s=ship(),m={index:0,ships:[s],target:s.pos.clone().setY(18),shots:0};
  releaseCue(f,m,silent);
  assert.ok(m.ready);
  launch(f,m,false,silent);
  const b=m.bomb,at=b.pos.clone();
  assert.equal(b.age,0);assert.ok(b.velocity.equals(f.forward.clone().multiplyScalar(f.speed)));
  for(let i=0;i<1000&&!b.result;i++){
    f.time+=1/60;
    if(i===90)m.target.x+=300;
    flyBomb(f,m,1/60,sea);
    assert.ok(at.distanceTo(b.pos)<4);at.copy(b.pos);
  }
  assert.equal(b.result,'miss');
  assert.ok(m.bombMiss&&m.burst.equals(b.pos)&&m.burst.y===0&&!m.blast);
});
test('a hit vessel glides for 5.5 s and comes to rest',()=>{
  const s=ship(),start=s.pos.clone();
  s.disabled=true;s.hitTime=20;
  for(let i=1;i<=330;i++)sail(s,1/60,20+i/60);
  const stop=s.pos.clone();
  assert.ok(Math.abs(stop.distanceTo(start)-16.5)<1e-6);
  sail(s,.1,25.6);
  assert.ok(stop.equals(s.pos));
});
