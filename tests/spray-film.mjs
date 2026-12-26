import test from 'node:test';
import assert from 'node:assert/strict';
import {sprayFilm} from '../dist/windscreen.js';

test('spray drains in flight time and never follows a cut, rewind or restart',()=>{
  const update=sprayFilm(),f={time:10,speed:227};
  for(const view of [0,1]){
    assert.equal(update(f,view,1).film,1);
    assert.equal(update(f,view,0).film,1);
    f.time+=.2;
    const linger=update(f,view,0);
    assert.ok(linger.film>.5&&linger.film<.9);
    assert.equal(linger.hit,0);
    assert.equal(update(f,2,0).film,0);
    update(f,view,1);f.time-=.15;
    assert.equal(update(f,view,0).film,0);
    update(f,view,1);
    assert.equal(update(f,view,0,true).film,0);
    update(f,view,1);
    assert.equal(update({...f},view,0).film,0);
  }
});
test('exterior clears faster than cockpit at 30, 60 and 240 Hz',()=>{
  function run(hz,view){
    const update=sprayFilm(),f={time:0,speed:230};
    update(f,view,1);
    for(let i=1;i<=hz;i++){f.time=i/hz;update(f,view,0)}
    const left=update(f,view,0).film;
    for(let i=hz+1;i<=hz*4;i++){f.time=i/hz;update(f,view,0)}
    assert.equal(update(f,view,0).film,0);
    return left;
  }
  for(const hz of [30,60,240]){
    assert.ok(run(hz,1)>run(hz,0));
    assert.ok(Math.abs(run(hz,1)-run(60,1))<1e-6);
  }
});
