import test,{before} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {Scene,PerspectiveCamera,Data3DTexture} from '../dist/three.module.js';
import {createTerrain,ground,riverWater} from '../dist/terrain.js';
import {Flight} from '../dist/flight.js';
import {sortie,locations,tick,configureSandbox} from '../dist/missions.js';
import {attach} from '../dist/payload.js';
import {airport,carrier,onDeck} from '../dist/airfields.js';
import {hangars} from '../dist/field.js';
import {recorder} from '../dist/recorder.js';
import {weather} from '../dist/atmosphere.js';
import {createBaseDamage} from '../dist/base-damage.js';

const quiet=()=>{};
before(async()=>{
  const original=globalThis.fetch;
  globalThis.fetch=async url=>new Response(await readFile(url));
  try{await createTerrain(new Scene()).ready}
  finally{globalThis.fetch=original}
});
function run(targetType,start=locations[0].start,kit={outer:'bomb'}){
  const m=sortie(0,{targets:true,targetType}),f=new Flight(start,ground,quiet);
  attach(f,m,kit);
  if(f.grounded){
    tick(f,m,0,quiet,quiet,ground);
    assert.equal(m.target,null);
    f.grounded=false;f.pos.y+=550;f.sync();
  }
  const step=(dt=0)=>{f.time+=dt;tick(f,m,dt,quiet,quiet,ground)};
  step();
  return {f,m,step};
}

test('all eleven starts find the requested type, including a shore radar from far offshore',()=>{
  for(const {name,start} of locations){
    for(const type of ['land','sea','bases','mixed']){
      const {f,m,step}=run(type,start);
      const site=m.site,description=name+' / '+type;
      assert.ok(site,description);
      assert.equal(m.target,site.aim,description);
      if(type==='land'||type==='mixed'&&!site.sea){
        assert.ok(m.tower===site&&!m.ships&&!site.base,description);
        assert.equal(m.surfaceLabel,'RADAR');
        assert.equal(site.pos.y,ground(site.pos.x,site.pos.z));
        assert.ok(site.pos.y>=16);
      }else if(type==='sea'||type==='mixed'){
        assert.ok(m.ships[0]===site&&!m.tower&&site.sea,description);
        assert.equal(m.surfaceLabel,'SHIP');
        const {x,z}=site.pos;
        assert.ok(ground(x,z)<=-6&&!riverWater(x,z,ground(x,z)));
        assert.ok(!onDeck(x,z));
        const first=site.pos.clone();
        step(.5);
        assert.ok(site.pos.distanceTo(first)>2,description);
      }else{
        assert.ok(!m.ships&&!m.tower,description);
        if(site.base==='red'){
          assert.ok(onDeck(site.aim.x,site.aim.z));
          assert.equal(site.aim.y,carrier.y);
          assert.equal(m.surfaceLabel,'CARRIER');
        }else{
          assert.equal(site.aim.x,airport.x+400);
          assert.ok(hangars.includes(site.pos.z));
          assert.equal(m.surfaceLabel,'HANGAR');
        }
      }
      f.time+=4;step();
      assert.equal(m.site,site,'A distant objective must not jump on approach '+description);
    }
  }
});

test('mixed rotates ship, land and base without leaving a stale model after changing types',()=>{
  const {m,f,step}=run('mixed');
  const order=[];
  for(let k=0;k<4;k++){
    order.push(m.surfaceLabel);
    m.site.disabled=true;m.site.hitTime=f.time;step(6.1);
  }
  assert.deepEqual(order,['SHIP','RADAR','HANGAR','SHIP']);
  for(const targetType of ['sea','bases','land']){
    configureSandbox(m,{targets:true,targetType});step();
    assert.equal(m.surfaceLabel,{sea:'SHIP',bases:'HANGAR',land:'RADAR'}[targetType]);
    assert.equal(m.target,m.site.aim);
    assert.equal(!!m.tower,targetType==='land');
    assert.equal(!!m.ships,targetType==='sea');
  }
  configureSandbox(m,{targets:false,targetType:'bases'});step();
  assert.ok(!m.site&&!m.target&&!m.tower&&!m.ships&&!m.sandbox);
});

test('a confirmed no-bomb start can find the mark and use a manual missile without a false lock',()=>{
  const {m,step}=run('bases',undefined,{tip:'missile',outer:'empty',inner:'empty'});
  assert.equal(m.text,'No bombs');
  assert.equal(m.ready,false);
  m.chooseWeapon=true;step();
  assert.ok(m.freeAim&&m.air&&m.prediction&&!m.target);
  assert.equal(m.lead,m.site.aim);
  m.action=true;step();
  assert.equal(m.manualShots.length,1);
  assert.equal(m.manualShots[0].kind,'missile');
  m.switchTarget=true;step();
  assert.equal(m.target,m.site.aim);
  assert.equal(m.ready,false);
});

for(const [label,pos,team] of [['HANGAR',[2400,1020,5600],'blue'],['CARRIER',[-1600,1020,38600],'red']])
test('guided '+label+' release reaches the real structure, scores once and leaves a replayable fire',()=>{
  for(const dt of [1/30,1/120]){
    const {f,m,step}=run('bases',{pos,speed:225,throttle:.66});
    const site=m.site,sky=weather(0),tape=recorder();
    assert.equal(m.surfaceLabel,label);
    tape.record(f,m,sky,0);
    for(let i=0;i<40/dt&&!m.hits;i++){
      if(m.ready&&m.drop.seconds<=0&&!m.bomb)m.action=true;
      f.pos.z-=f.speed*dt;f.sync();step(dt);
    }
    assert.equal(m.shots,1);
    assert.equal(m.hits,1);
    assert.ok(site.disabled&&m.blast.distanceTo(site.aim)<.1);
    tape.record(f,m,sky,0);
    assert.equal(tape.sample(0).op.practiceFires,undefined);
    const replay=tape.sample(f.time).op;
    assert.equal(replay.surfaceLabel,label);
    assert.equal(replay.practiceFires[team].length,1);
    const scene=new Scene(),cam=new PerspectiveCamera();
    cam.position.copy(f.pos);
    const draw=createBaseDamage(scene,new Data3DTexture());
    draw(replay,f,cam);
    const mesh=scene.children[0],attr=mesh.geometry.attributes.site;
    assert.ok(mesh.visible);
    assert.ok(Math.abs(mesh.position.x+attr.getX(0)-site.aim.x)<.1);
    assert.ok(Math.abs(mesh.position.z+attr.getY(0)-site.aim.z)<.1);
    draw(tape.sample(0).op,f,cam);
    assert.equal(mesh.visible,false);
    draw({battle:{maxHp:60,hp:{blue:59,red:59}}},f,cam);
    assert.ok(mesh.visible&&Math.abs(mesh.position.x+attr.getX(0)-site.aim.x)>1);
    step(6.1);
    assert.equal(m.hits,1);
    assert.ok(m.site&&!m.site.disabled);
    if(team==='blue')assert.notEqual(m.site.pos.z,site.pos.z);
  }
});
