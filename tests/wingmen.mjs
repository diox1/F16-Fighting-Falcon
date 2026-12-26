import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import * as T from '../dist/three.module.js';
import {createJet} from '../dist/airframe.js';
import {parking} from '../dist/parking.js';
import {createTrafficLayer} from '../dist/wingmen.js';
import {drawHud} from '../dist/hud.js';
import {Flight} from '../dist/flight.js';

const actor=(id,x,z,team='blue')=>({id,name:id,team,pos:[x,0,z],rot:[0,0,0,1],gear:0,burner:0,alive:true});

test('remote airframes use local jet scale, server attitude and a reusable pool across respawns',t=>{
  const previous=globalThis.document,gradient=()=>({addColorStop(){}});
  const paint=new Proxy({createImageData:(w,h)=>({data:new Uint8ClampedArray(w*h*4)}),
    createLinearGradient:gradient,createRadialGradient:gradient},{get:(o,k)=>o[k]??(()=>{})});
  globalThis.document={createElement:()=>({getContext:()=>paint})};
  t.after(()=>{if(previous)globalThis.document=previous;else delete globalThis.document});
  const scene=new T.Scene(),camera=new T.PerspectiveCamera(60,16/9,1.2,72000);
  const jet=createJet(true);
  parking(scene,jet);
  const original=scene.children.length,update=createTrafficLayer(scene,jet);
  const me=actor('self',0,-20),friend=actor('ally',40,-80),enemy=actor('bandit',11,-2150,'red');
  const actors=[me,friend,enemy],mission={playerId:'self',networkFrame:{actors}};
  const show=m=>update({time:1,pos:new T.Vector3()},m,.016,camera);
  show({});show(null);
  friend.alive=enemy.alive=false;
  show(mission);
  assert.equal(scene.children.length,original);
  show({...mission,networkFrame:{actors:[me,actor('behind',0,100),actor('distant',0,-20001)]}});
  assert.equal(scene.children.length,original);
  // Changes to our own jet must not end up baked into a remote model.
  jet.group.position.set(4200,835,1929);jet.group.rotation.set(.5,.7,.3);jet.group.visible=false;
  friend.alive=enemy.alive=true;
  friend.rot=[0,1,0,0];friend.burner=1;
  show(mission);
  const pool=scene.children.slice(original),body=scene.getObjectByName('Remote aircraft');
  const far=scene.getObjectByName('Distant aircraft'),gear=scene.getObjectByName('Remote aircraft · gear down');
  const heat=scene.getObjectByName('Remote afterburners');
  assert.ok(pool.every(o=>o.isInstancedMesh));
  assert.deepEqual([body.count,far.count,gear.count,heat.count],[1,1,0,1]);
  body.geometry.computeBoundingBox();gear.geometry.computeBoundingBox();
  const bounds=body.geometry.boundingBox,size=bounds.getSize(new T.Vector3());
  assert.ok(size.x>9&&size.x<11&&size.z>15&&size.z<16);
  assert.ok(gear.geometry.boundingBox.min.y<bounds.min.y-.4);
  const pose=new T.Matrix4(),nozzle=new T.Vector3(0,-.055,6.365);
  body.getMatrixAt(0,pose);
  assert.deepEqual(new T.Vector3(0,0,-1).applyMatrix4(pose).toArray(),[40,0,-79]);
  nozzle.applyMatrix4(pose);
  heat.getMatrixAt(0,pose);
  assert.ok(new T.Vector3().setFromMatrixPosition(pose).distanceTo(nozzle)<.001);
  enemy.alive=false;friend.gear=1;friend.burner=0;
  show(mission);
  assert.deepEqual([body.count,far.count,gear.count,heat.count],[0,0,1,0]);
  show(null);
  assert.ok(pool.every(o=>!o.visible&&o.count===0));
  friend.alive=false;enemy.alive=true;enemy.pos=[10,6,-91];
  show(mission);
  body.getMatrixAt(0,pose);
  assert.deepEqual(new T.Vector3().setFromMatrixPosition(pose).toArray(),enemy.pos);
  assert.equal(scene.children.length,original+pool.length);
  // Ten humans including the viewer and 25 interceptors can all occupy
  // one batch. Check the final matrix and colour were actually written.
  const others=Array.from({length:34},(_,i)=>({...actor('jet'+i,10*(i-17),-360,i<9?'blue':'red'),burner:1}));
  const full={...mission,networkFrame:{actors:[me,...others]}};
  show(full);
  assert.deepEqual([body.count,far.count,gear.count,heat.count],[34,0,0,34]);
  body.getMatrixAt(33,pose);
  assert.deepEqual(new T.Vector3().setFromMatrixPosition(pose).toArray(),others[33].pos);
  const paintColor=new T.Color();
  body.getColorAt(33,paintColor);
  assert.ok(paintColor.r>paintColor.b);
  heat.getMatrixAt(33,pose);
  assert.ok(Math.abs(pose.elements[14]+353.635)<.001);
  for(const a of others)a.gear=1;
  show(full);
  assert.deepEqual([body.count,far.count,gear.count,heat.count],[0,0,34,34]);
  for(const a of others)a.pos[2]=-5000;
  show(full);
  assert.deepEqual([body.count,far.count,gear.count,heat.count],[0,34,0,0]);
  camera.rotation.y=Math.PI;
  camera.updateMatrixWorld();
  show(full);
  assert.ok(pool.every(o=>!o.visible&&o.count===0));
  full.sensor=new T.Vector3(0,0,-5000);
  show(full);
  assert.ok(far.count>1&&far.count<34);
  assert.equal(scene.children.length,original+pool.length);
  show({});
  assert.ok(pool.every(o=>!o.visible&&o.count===0));
});

test('online HUD identifies pilots ahead and shows remaining missiles with personal kills and deaths',()=>{
  const f=new Flight({pos:[0,0,0],hdg:0,speed:220,throttle:.8},()=>0,()=>{});
  const camera=new T.PerspectiveCamera(60,16/9,.1,72000);
  camera.updateMatrixWorld();
  const actors=[actor('self',0,-90),actor('ally',-300,-1000),actor('bandit',300,-1000,'red'),
    actor('rear',0,300),{...actor('down',0,-145),alive:false}];
  const m={sandbox:true,online:true,playerId:'self',team:'blue',networkFrame:{actors},
    scores:{blue:4,red:2},kills:2,deaths:1,cooldown:1.4,air:true,loadout:{missiles:3}};
  function labels(view,hide=false){
    const calls=new Map();
    const c=new Proxy({fillText(s){calls.set(s,this.fillStyle)}},{get:(o,k)=>o[k]??(()=>{})});
    drawHud(c,1280,720,f,m,camera,{},view,0,{},hide,0,true);
    return calls;
  }
  for(const view of [0,1]){
    const seen=labels(view);
    assert.ok(seen.has('ally')&&seen.has('bandit')&&seen.get('ally')!==seen.get('bandit'));
    for(const name of ['self','rear','down'])assert.ok(!seen.has(name));
    assert.equal(labels(view,true).size,0);
  }
  for(const count of [3,0,4]){
    m.loadout.missiles=count;
    const text=[...labels(0).keys()].join('\n');
    assert.ok(text.includes('AAM × '+count));
    assert.match(text,/\bK 2\s+D 1\b/);
    assert.doesNotMatch(text,/\b(?:RELOAD|ARMED|BLUE|RED)\b/);
    m.cooldown=0;
  }
});

test('the flight overlay owns the separate online team scoreboard',async()=>{
  const [html,css,game]=await Promise.all(['index.html','lobby.css','game.js'].map(file=>
    readFile(new URL('../dist/'+file,import.meta.url),'utf8')));
  const board=html.match(/<div id="duel"[^>]*>(.*?)<\/div>/s)?.[1];
  assert.ok(board);
  for(const team of ['red','blue']){
    assert.ok(board.includes('id="'+team+'Kills"'));
    assert.ok(board.includes(team.toUpperCase()));
  }
  assert.match(css,/#flight\.online #duel\s*\{[^}]*display:flex/);
  assert.match(game,/\$\(team\+'Kills'\).*m\.scores\[team\]/);
  assert.match(game,/\$\('duel'\)\.dataset\.team=m\.team/);
});
