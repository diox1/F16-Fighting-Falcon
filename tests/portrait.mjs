import test from 'node:test';
import assert from 'node:assert/strict';
import {configure,presets} from '../dist/payload.js';
import {portrait,titleShot,drawTitleFrame} from '../dist/portrait.js';

test('the title uses the original 3D pose, with a stationary aircraft center and a moving camera',()=>{
  const shot=titleShot(),base=portrait(),dt=1/30;
  const start=shot.sample(0,16/9,false,{});
  assert.equal(shot.f.title,true);
  assert.ok(base.f.rot.equals(shot.f.rot));
  assert.ok(start.transform.equals(base.transform));
  assert.equal(start.orbitX,0);
  for(let i=0;i<45;i++)shot.sample(dt,16/9,false,{});
  assert.ok(start.orbitX>.04&&start.orbitY>.01);
  assert.ok(shot.f.rot.angleTo(base.f.rot)>.02);
  assert.ok(shot.f.pos.equals(base.f.pos));
  assert.ok(shot.f.time>1.49);
  assert.equal(base.f.time,0);
});

test('the daylight title preserves the lake, crosswind and clear tail opening',()=>{
  const {f,w}=titleShot();
  assert.deepEqual(f.pos.toArray(),[-5400,3540,18800]);
  assert.equal(w.gold,0);
  assert.ok(w.sun.y>.8&&w.sunlight.b>1.2);
  assert.equal(w.startTime,650);
  assert.equal(w.cloud,.176);
  assert.equal(w.base,1720);
});

test('drag orbit reaches the back of the aircraft and recenters without jumping after release',()=>{
  for(const aspect of [390/844,16/9,844/390]){
    const shot=titleShot(),step=1/60,orbit={held:true,x:Math.PI,y:.34,reduced:true};
    for(let i=0;i<60;i++)shot.sample(step,aspect,false,orbit);
    const back=shot.sample(step,aspect,false,orbit);
    assert.ok(Math.cos(back.orbitX)<-.99&&back.orbitY>.33);
    const distance=back.range;
    orbit.held=false;
    let last=back.orbitX;
    for(let i=0;i<360;i++){
      const frame=shot.sample(step,aspect,false,orbit);
      assert.ok(Math.abs(frame.orbitX-last)<.03);
      last=frame.orbitX;
    }
    assert.ok(Math.cos(last)>.999);
    assert.ok(back.range<distance-.6);
    assert.ok(Math.abs(back.orbitY)<.001);
    assert.equal(shot.f.time,0);
    assert.ok(shot.f.rot.equals(portrait().f.rot));
  }
});

test('cover and live menu use the same zero-time shot and refit the selected stores',()=>{
  const frames=[];
  const graphics={camera:{aspect:16/9},draw(f,m,input,dt,view,w){
    frames.push({time:f.time,pos:f.pos.toArray(),q:f.rot.toArray(),start:w.startTime,
      loadout:f.loadout,rail:m.loadout,range:input.range,menu:input.menu,view,dt});
  }};
  const live=titleShot();
  drawTitleFrame(graphics,titleShot(),configure());
  drawTitleFrame(graphics,live,configure(),0,false,{reduced:false});
  assert.deepEqual(frames[0],frames[1]);
  assert.equal(frames[0].menu,true);
  assert.equal(frames[0].rail,frames[0].loadout);
  drawTitleFrame(graphics,live,presets.Dogfight,1/60);
  assert.equal(frames[2].loadout.missiles,4);
  assert.equal(frames[2].loadout.bombs,0);
  assert.ok(frames[2].time>0);
  assert.deepEqual(frames[0].pos,frames[2].pos);
});

test('the menu previews local weather over the lake and restores its Fair loading pose',async()=>{
  const {volume,fronts}=await import('../dist/atmosphere.js');
  const graphics={camera:{aspect:16/9},noise:volume(),draw(f,m,input,dt,view,w,flash){
    assert.equal(m.weather,scene.preset);
    assert.equal(f.time,0);
    assert.equal(view,3);
    assert.equal(w.startTime,650);
    assert.equal(flash,0);
    assert.equal(f.pos.x,start.x);assert.equal(f.pos.z,start.z);
    if(m.weather===2)assert.ok(f.pos.y<w.base&&w.rain>.3);
    else assert.equal(f.pos.y,start.y);
    assert.ok(Number.isFinite(w.base)&&Number.isFinite(w.cloud));
  }};
  const scene=titleShot(),start=scene.f.pos.clone(),fair=scene.w,plan=configure();
  const preview=id=>drawTitleFrame(graphics,scene,plan,1/60,false,{reduced:true},id);
  for(const id of [0,1,2,3,4,0]){
    preview(id);
    assert.equal(scene.w.name,fronts[id].name);
    assert.equal(scene.w.variable,id===3?1:0);
    assert.equal(scene.w.gold,fronts[id].gold);
    if(id===2)assert.equal(scene.w.storm,1);
    if(!id)assert.equal(scene.w,fair);
  }
  assert.equal(fair.cloud,.176);
  assert.ok(fair.sun.y>.8&&!fair.rain&&!fair.storm);
});
