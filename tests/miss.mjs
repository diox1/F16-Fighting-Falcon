import test from 'node:test';
import assert from 'node:assert/strict';
import {Flight,position} from '../dist/flight.js';
import {launch,flyMissile} from '../dist/operations.js';
import {sortie} from '../dist/missions.js';
import {weather} from '../dist/atmosphere.js';
import {recorder} from '../dist/recorder.js';

for(const id of [0,5])test((id?'Glacier':'Free Flight')+' rewards a hard break while steady and gentle turns stay vulnerable',()=>{
  const ground=()=>0;
  for(const hz of [24,60,120,240])for(const side of [-1,1])for(const rate of [0,.06,.38]){
    const f=new Flight({pos:[0,1100,0],speed:220,throttle:.8},ground,()=>{});
    const m=sortie(id);
    m.target=position(0,1100,id?-780:-1400);
    launch(f,m,true,()=>{});
    let result;
    for(let i=0;i<hz*5&&!result;i++){
      f.time+=1/hz;
      const turn=side*rate*Math.max(0,f.time-.25);
      m.target.x+=220*Math.sin(turn)/hz;
      m.target.z-=220*Math.cos(turn)/hz;
      result=flyMissile(f,m,1/hz,ground);
    }
    assert.equal(result,rate===.38?'miss':'hit');
  }
});

for(const hz of [24,60,120,240])for(const crossing of [true,false]){
  test((crossing?'an overshoot bursts once without circling':'a centered crossing scores a single hit')+' at '+hz+' Hz',()=>{
    const ground=()=>0,f=new Flight({pos:[0,300,0],speed:192,throttle:.8},ground,()=>{});
    const m=sortie(5),w=weather(0),tape=recorder();
    m.target=position(0,300,-680);
    launch(f,m,true,()=>{});
    const shot=m.rockets[0];
    f.speed=500;
    let result;
    for(let i=0;i<hz*5&&!result;i++){
      f.time+=1/hz;
      if(crossing&&f.time>.63)m.target.x+=300/hz;
      const dir=shot.dir.clone(),start=shot.pos.clone();
      result=flyMissile(f,m,1/hz,ground);
      assert.ok(shot.dir.angleTo(dir)*hz<=.7901);
      assert.ok(shot.pos.distanceTo(start)*hz<=777.001);
      assert.ok(shot.dir.z<0);
      if(result)m.rockets.length=0;
      tape.record(f,m,w,0,true);
    }
    assert.equal(result,crossing?'miss':'hit');
    if(crossing){
      assert.ok(m.burst&&m.burst.equals(shot.pos)&&!m.blast&&!m.hit);
      assert.ok(m.burstTime<1.5);
      assert.ok(tape.events().some(e=>e.name==='Miss'));
      assert.ok(tape.sample(f.time).op.burst.equals(m.burst));
      assert.ok(!tape.sample(.2).op.burst);
      m.rockets=[shot];m.target=shot.pos.clone();
      assert.equal(flyMissile(f,m,1/hz,ground),'miss');
    }
  });
}
