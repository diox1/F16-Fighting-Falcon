// Exercise hold-to-follow in the same order as game.frame, with mission
// guidance and terrain active while the pilot is looking away.
import test,{before} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {PerspectiveCamera,Scene} from '../dist/three.module.js';
import {createTerrain,ground} from '../dist/terrain.js';
import {Flight,clamp} from '../dist/flight.js';
import {attach} from '../dist/payload.js';
import {missions,sortie,tick} from '../dist/missions.js';
import {createWeaponCamera} from '../dist/weapon-camera.js';
import {weaponAssist} from '../dist/weapon-assist.js';
import {passPilot} from './pass-pilot.js';

before(async()=>{
  const original=globalThis.fetch;
  globalThis.fetch=async url=>new Response(await readFile(url));
  try{await createTerrain(new Scene()).ready}finally{globalThis.fetch=original}
});

function offshore(f,m){
  const p=m.target,height=m.phase?(m.index===1?600:335):90;
  const delta=p?Math.atan2(p.x-f.pos.x,f.pos.z-p.z)-f.heading:0;
  const turn=Math.atan2(Math.sin(delta),Math.cos(delta));
  const climb=clamp((height-f.alt)*.0016,-.18,.18);
  return {roll:clamp(turn*1.6,-1,1),yaw:clamp(turn*.84,-1,1),pitch:clamp((climb-f.elevation)*3.8,-1,1)};
}
const noop=()=>{},dt=1/60;
for(const id of [5,7])for(const storm of [0,1]){
  test(missions[id].name+' with held releases and camera recovery in '+(storm?'turbulence':'calm air'),()=>{
    const f=new Flight(missions[id].start,ground,noop),m=sortie(id);
    const camera=new PerspectiveCamera(50,16/9,.55,72000),watch=createWeaponCamera(ground);
    attach(f,m);
    tick(f,m,0,noop,noop,ground);
    let u={},held=false,previous='idle',departures=0,returns=0,observed=0;
    for(let frame=0;frame<(id===7?225:180)*60&&(!m.done||watch.active)&&!f.failure;frame++){
      if(frame%6===0&&watch.phase==='idle'){
        u=id===5?passPilot(f,m):offshore(f,m);
        // Follow an early shot through its evasive break, then conserve
        // the remaining missiles for the final straight through the pass.
        const engage=id!==5||!m.shots||m.station>.79*m.total;
        if(engage&&m.ready&&m.button&&!held){held=true;m.action=true}
        else held=false;
      }
      if(watch.phase==='idle'&&!m.action)held=false;
      u.fireHeld=held;
      watch.before(f,m,u,dt);
      for(let i=0;i<2;i++)f.step(dt/2,watch.active?weaponAssist(f,u,true,m):u,true,storm);
      if(m.done&&watch.active&&m.blast)m.blastAge+=dt;
      tick(f,m,dt,noop,noop,ground);
      watch.after(f,m,dt);
      if(watch.active){
        assert.ok(f.agl>10);
        camera.position.copy(f.pos);camera.quaternion.copy(f.rot);camera.fov=60;
        watch.apply(camera);
        assert.ok(camera.position.y>Math.max(0,ground(camera.position.x,camera.position.z)));
      }
      if(previous!==watch.phase){
        if(watch.phase==='flight')departures++;
        if(watch.phase==='return')returns++;
        previous=watch.phase;
      }
      if(watch.phase==='impact'&&m.blast)observed+=dt;
    }
    assert.ok(!f.failure,f.failure);
    assert.ok(m.done&&!watch.active);
    assert.ok(m.shots>0&&departures===m.shots&&returns===m.shots);
    assert.ok(observed>=(id===5?4.95:9.95));
  });
}
