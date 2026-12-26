import test from 'node:test';
import assert from 'node:assert/strict';
import {Flight,FT} from '../dist/flight.js';
import {sortie,passHazard,tick} from '../dist/missions.js';
import {along,navigate,passFloor} from '../dist/pass.js';

const sea=()=>0,silent=()=>{};
test('pursuit radar follows the river at 1,000 ft while gate training retains its own ceiling',()=>{
  for(const id of [5,8]){
    const m=sortie(id),f=new Flight({pos:along(7000).toArray(),speed:187,throttle:.62},sea,silent);
    const ceiling=id===5?1000:650;
    f.pos.y=passFloor(7000)+(ceiling-1)/FT;f.sync();
    navigate(f,m,5,silent);
    assert.equal(m.exposure,0);assert.equal(m.offCourse,'');
    f.pos.y+=2/FT;f.sync();
    navigate(f,m,1,silent);
    assert.equal(m.exposure,.25);
    assert.match(m.offCourse,id===5?/1,000 ft/:/650 ft/);
    navigate(f,m,3,silent);
    assert.match(f.failure,id===5?/1,000 ft/:/650 ft/);
  }
});
test('level river skimming is quiet, falling into the water or heading at a nearby cliff triggers the call',()=>{
  const p=along(6100),water=()=>p.y-22;
  const start={pos:p.toArray(),speed:201,throttle:.7};
  const f=new Flight(start,water,silent),m=sortie(0),events=[];
  tick(f,m,0,k=>events.push(k),silent,water);
  assert.equal(m.warning,'');assert.deepEqual(events,[]);
  assert.equal(passHazard(new Flight({...start,pitch:-7},water,silent),water),true);
  const cliff=(x,z)=>z<p.z-165?p.y+32:water();
  tick(f,m,.02,k=>events.push(k),silent,cliff);
  assert.equal(m.warning,'PULL UP');assert.deepEqual(events,['terrain']);
  tick(f,m,.02,k=>events.push(k),silent,cliff);
  assert.deepEqual(events,['terrain']);
});
test('a bank away from the wall clears a straight-ahead false warning',()=>{
  const f=new Flight({pos:[0,110,0],speed:170,throttle:.7},sea,silent);
  const cliff=(x,z)=>z< -155&&x<14?140:0;
  assert.ok(passHazard(f,cliff));
  f.g=6;f.up.set(.986,.167,0);
  assert.equal(passHazard(f,cliff),false);
});
