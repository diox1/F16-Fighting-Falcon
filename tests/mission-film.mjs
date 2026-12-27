import test from 'node:test';
import assert from 'node:assert/strict';
import {Flight,FT,RAD,clamp} from '../dist/flight.js';
import {missions,sortie,tick} from '../dist/missions.js';
import {weather} from '../dist/atmosphere.js';
import {attach,configure} from '../dist/payload.js';
import {recorder} from '../dist/recorder.js';
import {highlights,missionFilm} from '../dist/mission-film.js';
import {PerspectiveCamera} from '../dist/three.module.js';

const ground=()=>35,quiet=()=>{};
function run(id){
  const f=new Flight(missions[id].start,ground,quiet),m=sortie(id);
  const sky=weather(0),tape=recorder(),reel=highlights(tape);
  attach(f,m,configure());
  const save=()=>{tape.record(f,m,sky,0);reel.collect(f,m)};
  save();
  return {f,m,tape,reel,save};
}
function inFrame(camera,jet){
  camera.updateProjectionMatrix();camera.updateMatrixWorld();
  const p=jet.pos.clone().project(camera);
  assert.ok(Math.abs(p.x)<1&&Math.abs(p.y)<1&&Math.abs(p.z)<1);
  assert.ok(camera.position.distanceTo(jet.pos)>10);
  assert.ok(camera.position.y>ground());
}
test('Sound Barrier films the crossing the pilot actually flew, including pressure and flyby audio after the full hold',()=>{
  const {f,m,tape,reel,save}=run(1);
  for(let i=0;i<7200&&!m.done&&!f.failure;i++){
    if(!f.grounded&&f.gearTarget)f.toggleGear();
    const command=f.grounded?{burner:1,pitch:f.ias>=145?1:0}:
      f.alt*FT<10000?{burner:1,pitch:clamp((15*RAD-f.elevation)*3.8,-1,1)}:{burner:1,level:1};
    f.step(1/120,command,true);f.step(1/120,command,true);
    tick(f,m,1/60,quiet,quiet,ground);
    save();
  }
  assert.ok(m.done&&m.hold>=8&&!f.failure);
  const original=f.pos.clone(),time=f.time,event=time-f.boomAge;
  const clip=reel.take();
  assert.notEqual(tape,clip);
  const shot=missionFilm(clip,f,m,ground);
  assert.deepEqual(shot.cues.map(e=>e.name),['boom','flyby']);
  const cam=new PerspectiveCamera(45,16/9,.55,90000);
  const crack=shot.cues[0].at;
  assert.ok(shot.at(crack-.15,cam).jet.sonicBuild>.55);
  assert.ok(Math.abs(shot.at(crack,cam).jet.time-event)<.02);
  assert.ok(shot.at(crack,cam).jet.boomAge<.02);
  assert.equal(shot.at(crack-.1,cam).jet.boomAge,Infinity);
  for(const aspect of [16/9,.5]){
    cam.aspect=aspect;
    let last=-Infinity;
    for(let i=0;i/60<shot.duration+.47;i++){
      const {jet}=shot.at(i/60,cam);
      inFrame(cam,jet);
      assert.ok(jet.time>last);
      last=jet.time;
    }
  }
  assert.ok(f.pos.equals(original));
  assert.equal(f.time,time);assert.ok(time-tape.end<.05);
  // Normal review can discard the event while the mission still retains it.
  f.time+=60;f.boomAge+=60;save();
  assert.ok(tape.start>event&&clip.start<event);
  assert.equal(shot.at(crack,cam).jet.time,clip.events().find(e=>e.name==='Mach 1').t);
  reel.reset();assert.equal(reel.take(),tape);
});

test('Final Approach selects the real wheel contact, even after a long taxi',()=>{
  const {f,m,reel,save}=run(4);
  f.landRate=2;
  for(let i=-60;i<1300;i++){
    f.time=10+i*.05;
    f.pos.set(2000,36.92+Math.max(0,-i*.1),900-Math.min(i,75)*3);
    f.grounded=i>=0;
    save();
  }
  m.done=true;
  const film=missionFilm(reel.take(),f,m,ground),camera=new PerspectiveCamera(45,16/9);
  assert.equal(film.cues[0].name,'touchdown');
  const hit=film.cues[0].at;
  assert.equal(film.at(hit-.1,camera).jet.grounded,false);
  assert.equal(film.at(hit,camera).jet.grounded,true);
  inFrame(camera,film.at(film.duration,camera).jet);
});

test('Free flight, multiplayer, failed and incomplete sorties bypass the cinematic',()=>{
  const {f,m,tape,save}=run(2);
  f.time=9;save();
  const check=(op,air={})=>assert.equal(missionFilm(tape,{...f,...air},{...m,...op},ground),null);
  check({});
  m.done=true;
  check({id:0});check({online:true});check({rescue:{}});
  check({},{crashed:true});check({},{failure:'Timed out'});
  const camera=new PerspectiveCamera(45,16/9);
  for(const id of [2,3,6,8]){
    const reel=missionFilm(tape,f,{...m,id},ground);
    inFrame(camera,reel.at(1,camera).jet);
  }
});
