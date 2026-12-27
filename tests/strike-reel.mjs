import {test} from 'node:test';
import assert from 'node:assert/strict';
import {Flight,position} from '../dist/flight.js';
import {missions,sortie} from '../dist/missions.js';
import {recorder} from '../dist/recorder.js';
import {weather} from '../dist/atmosphere.js';
import {PerspectiveCamera,Quaternion} from '../dist/three.module.js';
import {strikeReel} from '../dist/strike-reel.js';

// Hold the impact while the pilot flies away until even a full ring of
// recorder samples would have expired. Simulate the insertion of the
// Deep Freeze delayed-action bomb before the impact cue.
function capture(id){
  const m=sortie(id),w=weather(0),tape=recorder();
  const point=position(0,id===5?142:id===11?2376:21,0);
  const ground=(x,z)=>id===5&&x>14?460:id===11?2366:0;
  const f=new Flight(missions[id].start,ground,()=>{});
  m.loadout={outer:m.strike?.plan.store||'bomb'};
  for(let i=-42;i<=65;i++){
    const t=i/25;
    f.time=100+t;f.pos.set(0,700,550-t*197);
    if(t<0){
      if(id===5)m.target=point.clone().setZ(-t*300);
      else{
        const fall=Math.max(0,-t-(id===11?.95:0));
        m.bomb={pos:point.clone().add(position(0,fall*(id===11?337:155),fall*135)),rot:new Quaternion(),age:t+15};
      }
    }else{
      m.bomb=m.target=null;
      m.blast=point;m.blastAge=t;m.groundBlast=id!==5;
      if(m.ships)Object.assign(m.ships.at(-1),{disabled:true,hitTime:100});
    }
    tape.record(f,m,w,0,true);
  }
  const excerpt=tape.excerpt(98.4,102.6);
  f.time=172;m.done=true;m.blastAge=72;
  tape.record(f,m,w,0,true);
  return {f,m,excerpt,tape,ground};
}

for(const id of [5,7,9,10,11])test(missions[id].name+' seals the recorded impact and clears the site on the pullback',()=>{
  const {f,m,excerpt,tape,ground}=capture(id);
  const reel=strikeReel(excerpt,f,m,ground);
  assert.ok(reel);
  assert.equal(strikeReel(tape,f,m,ground),null);
  assert.equal(reel.cues.length,1);
  const [{at,name}]=reel.cues;
  assert.equal(name,'cameraImpact');
  assert.ok(reel.duration>at+2);
  const eye=new PerspectiveCamera(40,16/9,.55,90000);
  for(const aspect of [16/9,.51]){
    eye.aspect=aspect;
    let duration=-Infinity;
    const visible=v=>{
      eye.updateProjectionMatrix();eye.updateMatrixWorld();
      const p=v.clone().project(eye);
      assert.ok(Math.abs(p.x)<1&&Math.abs(p.y)<1&&Math.abs(p.z)<1,
        'Projected subject outside frame '+p.toArray());
    };
    for(let i=0;i/60<reel.duration+.45;i++){
      const elapsed=i/60;
      const {jet,op}=reel.at(elapsed,eye);
      assert.ok(jet.time>duration);
      duration=jet.time;
      assert.ok(eye.position.y>ground(eye.position.x,eye.position.z));
      if(elapsed<at-.01){
        assert.equal(op.blast,null);
        visible(id===5?op.target:op.bomb.pos);
      }else if(elapsed>=at){
        assert.ok(op.blast);
        visible(op.blast);
      }
      if(id===5)assert.ok(eye.position.x<0,'Camera must stay on clear side of canyon');
    }
    assert.ok(reel.at(at,eye).op.blastAge<.001);
    const impactRange=eye.position.distanceTo(m.blast);
    reel.at(reel.duration,eye);
    assert.ok(eye.position.distanceTo(m.blast)>impactRange*1.4);
  }
  assert.equal(f.time,172);assert.equal(m.blastAge,72);
  assert.equal(excerpt.sample(99).op.blast,null);
  assert.equal(strikeReel(excerpt,{failure:'Crash'},m,ground),null);
});
