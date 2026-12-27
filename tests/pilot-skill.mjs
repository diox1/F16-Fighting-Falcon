import test from 'node:test';
import assert from 'node:assert/strict';
import {difficultyNames,difficultyTier,duelSkill,pilotSkill} from '../dist/difficulty.js';
import {configureSandbox,missions,sortie,tick} from '../dist/missions.js';
import {Flight} from '../dist/flight.js';
import {attach} from '../dist/payload.js';
import {along} from '../dist/pass.js';

const levels=[0,1,2,3],sea=()=>-180,quiet=()=>{},dt=1/60;
function earlier(times){
  assert.ok(times.every((time,i)=>Number.isFinite(time)&&(!i||time<times[i-1])),times.join(', '));
}
function flight(id,difficulty){
  const f=new Flight(missions[id].start,sea,quiet);
  const m=sortie(id,{enemies:true,difficulty});
  attach(f,m);
  const update=()=>tick(f,m,dt,quiet,quiet,sea);
  tick(f,m,0,quiet,quiet,sea);
  return {f,m,update};
}

test('numeric tiers round trip from the menu, legacy and invalid choices keep Medium',()=>{
  assert.deepEqual(difficultyNames,['Easy','Medium','Hard','Certain Death']);
  for(const tier of levels){
    assert.equal(difficultyTier(String(tier)),tier);
    assert.equal(pilotSkill(String(tier)),pilotSkill(tier));
    assert.equal(sortie(5,{difficulty:tier}).difficulty,tier);
  }
  for(const value of [undefined,null,false,true,'',-1,4,2.5,NaN,Infinity,[],{},' 0','02','3x']){
    assert.equal(difficultyTier(value),1);
    assert.equal(pilotSkill(value),pilotSkill(1));
    assert.equal(duelSkill(value),duelSkill(1));
  }
  assert.deepEqual(pilotSkill(),{reaction:1,turn:1,aim:1,fireDelay:1,evade:1});
  const {m}=flight(0,0),foe=m.foe;
  configureSandbox(m,{enemies:true,difficulty:'3'});
  assert.equal(m.difficulty,3);
  assert.equal(m.foe,foe,'changing skill alone must not replace an active opponent');
});

test('better practice pilots acquire and shoot sooner, with the same opening grace period',()=>{
  const passes=levels.map(tier=>{
    const {f,m,update}=flight(0,tier);
    let tracking,confirmed;
    for(let i=0;i<30/dt&&!m.incoming;i++){
      f.step(dt/2,{},true,0);f.step(dt/2,{},true,0);update();
      if(m.threat&&!tracking)tracking=f.time;
      if(m.threat===1)confirmed??=f.time;
    }
    assert.ok(tracking>=10&&m.incoming);
    assert.ok(Math.abs(f.time-confirmed-.55)<=dt+.001,'full lock must be audible before launch');
    assert.equal(m.threat,0);
    return {fire:f.time,acquire:f.time-tracking,recover:m.foe.cool};
  });
  for(const key of ['fire','acquire','recover'])earlier(passes.map(p=>p[key]));
});

for(const id of [0,5])test(missions[id].name+' pilots break earlier, with player lock assistance limited to Free Flight',()=>{
  const timings=levels.map(tier=>{
    const {f,m,update}=flight(id,tier);
    const pilot=id===5?m:m.foe;
    if(id===0){
      pilot.pos.copy(f.pos).addScaledVector(f.forward,1750);
      pilot.hdg=f.heading;
    }
    let reaction,lock;
    for(let i=0;i<3/dt;i++){
      f.time+=dt;
      if(id===5){along(m.advance-530,f.pos);f.alt=f.pos.y}
      f.forward.subVectors(id===5?m.target:pilot.pos,f.pos).normalize();
      update();
      if(pilot.breakAge>=0&&pilot.breakAge<1)reaction??=f.time;
      if(m.ready)lock??=f.time;
    }
    assert.ok(lock);
    return {reaction,lock};
  });
  earlier(timings.map(t=>t.reaction));
  if(id===0){
    earlier(timings.map(t=>t.lock).reverse());
    for(const tier of levels)assert.ok(Math.abs(timings[tier].lock-duelSkill(tier).playerLock)<=dt+.001);
  }else assert.equal(new Set(timings.map(t=>t.lock)).size,1);
});

test('the unarmed identification contact manoeuvres faster at each level',()=>{
  const distance=levels.map(tier=>{
    const {f,m,update}=flight(3,tier);
    const start=m.target.clone();
    f.time=1;update();
    return m.target.distanceTo(start);
  });
  earlier(distance.reverse());
});
