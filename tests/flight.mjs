// Run with node --test tests/flight.mjs. No browser or test dependencies.
import test, {before} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {Scene} from '../dist/three.module.js';
import {createTerrain,ground} from '../dist/terrain.js';
import {Flight,clamp,RAD,FT,NM,lossNames,onField} from '../dist/flight.js';
import {missions,locations,sortie,tick} from '../dist/missions.js';

before(async()=>{
  // Use the shipped elevation decoder and collision mesh, serving its local file.
  const original=globalThis.fetch;
  globalThis.fetch=async url=>new Response(await readFile(url));
  try {await createTerrain(new Scene()).ready;}
  finally {globalThis.fetch=original;}
  assert.equal(ground(2000,0),35);
  assert.ok(ground(0,5600)<0&&ground(7000,0)>150);
});

test('Greyout responds to sustained G, recovers smoothly and is independent of frame cadence',()=>{
  for(const rate of [60,120]){
    const f=new Flight({pos:[0,1500,0],speed:182,throttle:.55},()=>0,()=>{});
    const hold=(g,s)=>{f.g=g;for(let i=0;i<Math.round(rate*s);i++)f.envelope(1/rate)};
    hold(6.5,8);hold(9,1.45);
    assert.equal(f.greyout,0);
    hold(9,2.5);
    const loaded=f.greyout;
    assert.ok(loaded>.6 && loaded<1);
    hold(1,.75);
    assert.ok(f.greyout>0 && f.greyout<loaded);
    hold(1,3);
    assert.ok(f.greyout<.01);
    assert.equal(f.gDose,0);
  }
});

// The pilot only moves the stick, uses buttons and toggles gear. Inputs change
// at most ten times per second. A 60 Hz frame contains two physics substeps.
function fly(id,pilot,seconds,storm=0){
  const calls=[],play=name=>calls.push(name),toast=()=>{};
  const f=new Flight(missions[id].start,ground,play),m=sortie(id);
  tick(f,m,0,play,toast,ground);
  let u;
  for(let frame=0;frame<seconds*60&&!f.failure&&!m.done;frame++){
    if(frame%6===0)u=pilot(f,m,calls);
    for(let sub=0;sub<2&&!f.failure;sub++)
      f.step(1/120,u,true,storm*clamp((4700-f.alt)/1300));
    tick(f,m,1/60,play,toast,ground);
  }
  assert.ok([f.speed,f.alt,f.ias,f.mach,f.heading,f.bank,f.elevation].every(Number.isFinite));
  return {f,m,calls};
}
function mission(id,pilot,seconds,storm=0){
  const result=fly(id,pilot,seconds,storm);
  assert.ok(!result.f.failure,result.f.failure);
  assert.ok(result.m.done,missions[id].name+' timed out at '+result.m.text);
  assert.equal(result.f.losses,0);
  return result;
}
const unit=v=>clamp(v,-1,1);
const pitch=(f,angle)=>unit((angle-f.elevation)*3.8);
function follow(f,target){
  const delta=Math.atan2(target.x-f.pos.x,f.pos.z-target.z)-f.heading;
  const turn=Math.atan2(Math.sin(delta),Math.cos(delta));
  return {roll:unit(turn*1.6),yaw:unit(turn*.84),pitch:pitch(f,clamp((target.y-f.alt)*.00095,-.1,.1))};
}

function climbOut(f){
  if(f.grounded)return {burner:1,pitch:f.ias>=145?1:0};
  if(f.gearTarget)f.toggleGear();
  return {burner:1,pitch:pitch(f,15*RAD)};
}
test('Sound Barrier takes off, retracts gear and holds Mach 1 above 10,000 ft',()=>{
  const {f,m,calls}=mission(1,f=>f.alt*FT<10000?climbOut(f):{burner:1,level:1},120);
  assert.ok(calls.includes('airborne')&&!f.grounded&&f.gear===0);
  assert.ok(!calls.includes('gearDown'),'Do not request gear down on climb-out');
  assert.ok(f.alt*FT>=10000&&f.mach>=1&&m.hold>=8&&Math.abs(f.elevation)<8*RAD);
  assert.equal(calls.filter(n=>n==='boom').length,1);
  assert.ok(f.boomAge>=1.85);
});
test('continuing a steep climb through Mach 1 does not finish the link',()=>{
  const {f,m}=fly(1,climbOut,45);
  assert.ok(!f.failure&&f.alt*FT>10000&&f.mach>1&&!m.done&&m.hold===0);
});
test('Fjord Run flies the six waypoints in sequence',()=>{
  const {f,m}=mission(2,(f,m)=>follow(f,m.target),180);
  assert.equal(m.index,6);
  assert.ok(f.distance>18000);
});
test('flying directly over the second signal too high does not capture it',()=>{
  let closest=Infinity;
  const {f,m}=fly(2,(f,m)=>{
    if(m.index===1)closest=Math.min(closest,f.pos.distanceTo(m.target));
    return {};
  },60);
  assert.ok(!f.failure&&closest<.2*NM&&m.index===1);
  assert.match(m.text,/Descend to 1600 ft/);
});
test('Visual Contact closes on the moving aircraft and holds it for five seconds',()=>{
  let low=Infinity,high=-Infinity;
  const {f,m}=mission(3,(f,m)=>{
    low=Math.min(low,f.heading);high=Math.max(high,f.heading);
    return {...follow(f,m.target),throttle:f.pos.distanceTo(m.target)<NM&&f.lever>.52?-1:0};
  },120);
  assert.ok(m.silhouette&&m.lock>=5&&f.pos.distanceTo(m.target)<.8*NM);
  assert.ok(m.target.x< -22000&&high-low>35*RAD);
});
const align=(f,m)=>unit(2.7*(clamp((m.target.x-f.pos.x)*.001,-.15,.15)-f.heading));
for(const storm of [0,1])test('Final Approach touches down and stops in '+(storm?'turbulence':'calm air'),()=>{
  const {f,calls}=mission(4,(f,m)=>{
    if(f.grounded)return {brake:1,throttle:-1};
    const error=m.target.y+.0524*(f.pos.z-m.target.z)-f.alt;
    const glide=f.agl<10?-1.5*RAD:-3*RAD+clamp(error*.0011,-.04,.04);
    return {pitch:pitch(f,glide),yaw:align(f,m)};
  },120,storm);
  assert.ok(calls.includes('touchdown')&&f.grounded&&onField(f.pos.x,f.pos.z));
  assert.ok(f.landRate<6&&f.speed<2&&Math.abs(f.pos.x-2000)<10);
});
test('braking alone on the offset approach misses runway 36',()=>{
  const {f,m}=fly(4,f=>({brake:f.grounded}),110);
  assert.ok(f.grounded&&!m.done&&f.landingSurface!=='runway');
  assert.match(f.failure,/runway 36/);
});
test('a gear-up landing cannot complete Final Approach',()=>{
  const {f,m,calls}=fly(4,(f,m)=>{if(f.gearTarget)f.toggleGear();return {yaw:align(f,m)};},110);
  assert.ok(calls.includes('gearDown'));
  assert.match(f.failure,/gear/i);
  assert.equal(m.done,false);
});
test('level assist recovers a steep bank and descending flight path',()=>{
  let bank=0;
  const {f}=fly(0,f=>{
    bank=Math.max(bank,Math.abs(f.bank));
    return f.time<1.6?{roll:.92,pitch:-.45}:{level:1};
  },8);
  assert.ok(!f.failure&&bank>54*RAD);
  assert.ok(Math.abs(f.bank)<RAD&&Math.abs(f.elevation)<RAD);
});
test('thin air shuts off thrust, then descent allows one automatic relight',()=>{
  let idle=false;
  const {f,calls}=fly(0,(f,m,calls)=>{
    if(f.flameout&&f.engine<.01&&f.burner<.01)idle=true;
    return {burner:1,pitch:pitch(f,(calls.includes('flameout')?-25:42)*RAD)};
  },110);
  assert.deepEqual(calls.filter(k=>k==='flameout'||k==='relight'),['flameout','relight']);
  assert.ok(!f.failure&&idle&&f.maxAlt>17000&&!f.flameout&&f.engine>.95&&f.burner>.9);
});
test('inlet losses remove afterburner first, then spool down and relight without a thrust step',()=>{
  for(const hz of [30,60,120]){
    const played=[],f=new Flight({pos:[0,13200,0],speed:310,throttle:1},()=>0,s=>played.push(s));
    f.burner=1;
    let lowReheat=false,dying=false,last=0,zero=false;
    for(let i=0;i<hz*42;i++){
      const t=i/hz;
      f.pos.y=Math.max(13200,18300-305*Math.abs(t-18));f.sync();
      const before=[f.burner,f.engine,f.throttle];
      f.step(1/hz,{burner:1},false);
      const after=[f.burner,f.engine,f.throttle];
      assert.ok(after.every((v,j)=>Math.abs(v-before[j])*hz<1.4));
      if(f.engine>.32&&f.burner<.1&&!f.flameout&&t<18)lowReheat=true;
      if(!f.flameout&&f.engine<.16&&f.burner<.01&&t<18)dying=true;
      if(f.flameout&&f.engine<.001)zero=true;
      if(f.relight>0)last=t;
    }
    assert.ok(lowReheat&&dying&&zero&&last>25&&f.engine>.99&&f.burner>.99);
    assert.deepEqual(played.filter(s=>s==='flameout'||s==='relight'),['flameout','relight']);
  }
});
test('skin detaches one panel at a time without altering handling or airframe health',()=>{
  for(const rate of [30,60,120]){
    const events=[];
    const f=new Flight({pos:[0,4200,0],speed:570,throttle:1},()=>0,(event,index)=>events.push([event,index]));
    const fresh=new Flight({pos:[0,4200,0],speed:570,throttle:1},()=>0,()=>{});
    let last=0;
    while(f.panels<6&&f.time<7){
      const before=f.panels;
      fresh.skinWear=0;
      const stick={roll:Math.sin(f.time)*.08,pitch:.18,burner:1};
      for(const jet of [fresh,f])jet.step(1/rate,stick,false);
      assert.equal(f.damage,0);assert.equal(f.losses,0);
      assert.equal(f.speed,fresh.speed);assert.ok(f.rot.equals(fresh.rot)&&f.pos.equals(fresh.pos));
      if(f.panels!==before){
        assert.ok(f.time-last>.3&&f.panels===before+1);
        last=f.time;
      }
    }
    assert.deepEqual(events.filter(e=>e[0]==='panel').map(e=>e[1]),[1,2,3,4,5,6]);
    f.speed=210;f.sync();
    for(let i=0;i<2*rate;i++)f.step(1/rate);
    assert.equal(f.damage,0);assert.equal(f.panels,6);
  }
});

test('sustained diving overspeed sheds parts in order before airborne breakup',()=>{
  let diving=false;
  const {f,calls}=fly(0,f=>{
    if(f.alt>10300)diving=true;
    return {burner:1,pitch:pitch(f,(diving?-50:27)*RAD)};
  },120);
  assert.match(f.failure,/breakup/i);
  assert.ok(f.agl>0&&f.damage===1);
  assert.deepEqual(f.queue.filter(name=>lossNames.includes(name)),lossNames);
  assert.equal(calls.filter(k=>k==='break').length,lossNames.length);
  assert.equal(calls.filter(k=>k==='panel').length,6);
  assert.ok(calls.lastIndexOf('panel')<calls.indexOf('break'));
});
import {passPilot} from './pass-pilot.js';
import {along,direction,passFloor,gateStations,gateHalfWidth} from '../dist/pass.js';
test('Glacier Pass needs opposing banks through sixteen low gates',()=>{
  let last=0,reversals=0,peak=0;
  const {f,m}=mission(8,(f,m)=>{
    if(Math.abs(f.bank)>40*RAD&&Math.sign(f.bank)!==last){if(last)reversals++;last=Math.sign(f.bank)}
    peak=Math.max(peak,Math.abs(f.bank));
    return passPilot(f,m);
  },235);
  assert.equal(m.index,16);
  assert.ok(f.distance>33800&&reversals>=9&&peak>60*RAD);
});
test('Pass cannot be cut straight, flown above the walls or cleared wide',()=>{
  const {f,m}=fly(8,()=>({}),60);
  assert.ok(f.failure&&m.index<=1);
  for(const id of [5,8]){
    const high=fly(id,()=>({pitch:.3}),15);
    assert.match(high.f.failure,/Radar/);
  }
  const wide=sortie(8),p=new Flight(missions[8].start,ground,()=>{});
  const s=gateStations[0]+1,dir=direction(s);
  p.pos.copy(along(s));p.pos.x+=dir.z*(gateHalfWidth+3);p.pos.z-=dir.x*(gateHalfWidth+3);p.sync();
  tick(p,wide,.016,()=>{},()=>{},ground);
  assert.match(p.failure,/Missed gate/);
});
test('Glacier Pass channel connects across physical pinch points',()=>{
  const widths=[];
  for(let s=3400;s<30600;s+=25){
    const p=along(s),v=direction(s);
    assert.ok(Math.abs(ground(p.x,p.z)-passFloor(s))<5);
    let width=0;
    for(const side of [-1,1]){
      let d=0;
      while(d<500&&ground(p.x+side*v.z*d,p.z-side*v.x*d)<p.y)d+=2;
      width+=d;
    }
    widths.push(width);
  }
  widths.sort((a,b)=>a-b);
  // Before tightening the canyon, minimum and median widths were
  // 236 m and 384 m at the 109 m guidance height.
  const median=widths[Math.floor(widths.length*.5)];
  assert.ok(widths[0]>=142&&widths[0]<=166);
  assert.ok(median>=230&&median<=269);
  for(const s of gateStations){
    const p=along(s),v=direction(s);
    for(const side of [-1,1]){
      const d=side*(gateHalfWidth+5);
      assert.ok(ground(p.x+v.z*d,p.z-v.x*d)<p.y,'wing clearance at gate '+s);
    }
  }
});
test('nosewheel and airframe stay aligned while parked, rolling drives yaw',()=>{
  const f=new Flight(missions[1].start,ground,()=>{});
  for(let n=0;n<480;n++)f.step(1/120,{roll:1,yaw:1},false);
  assert.equal(f.speed,0);assert.equal(f.heading,0);assert.equal(f.pos.x,2000);
  for(let n=0;n<240;n++)f.step(1/120,{roll:1,throttle:1},false);
  assert.ok(f.speed>0&&f.heading>0&&f.pos.x>2000&&!f.failure);
});
test('grass adds rolling resistance and rumble, with no artificial attitude oscillation',()=>{
  function coast(x,z){
    const f=new Flight({...missions[1].start,pos:[x,36.92,z],speed:34},ground,()=>{});
    for(let i=0;i<240;i++)f.step(1/120,{},false);
    assert.ok(!f.failure&&f.grounded&&f.bank===0&&f.heading===0&&f.alt===36.92);
    return f;
  }
  const a=coast(2000,1100),b=coast(1920,1100),c=coast(2116,1100);
  assert.equal(a.surface,'runway');assert.equal(b.surface,'grass');assert.equal(c.surface,'pavement');
  assert.ok(a.speed-b.speed>4&&b.roughness>.61&&!a.roughness&&!c.roughness);
});
test('a gentle grass landing is survivable but does not win Final Approach',()=>{
  const f=new Flight({pos:[1912,38,1120],gear:1,pitch:-3,speed:77,throttle:.17},ground,()=>{});
  const m=sortie(4);
  for(let i=0;i<1800&&!f.failure&&!m.done;i++){
    f.step(1/120,{brake:f.grounded?1:0},false);tick(f,m,1/120,()=>{},()=>{},ground);
  }
  assert.ok(f.grounded&&!f.crashed&&f.surface==='grass'&&!m.done);
  assert.match(f.failure,/runway 36/);
});
test('impact classification distinguishes sea, belly slides, structures and parked aircraft',()=>{
  for(const [x,z,h,speed,hdg,surface,sound] of [[0,5600,9,215,0,'water','splash'],[2000,58,37,84,0,'runway','scrape'],[2166,937,37,38,90,'pavement','scrape'],[2262,575,37,21,90,'pavement','scrape']]){
    const events=[],f=new Flight({pos:[x,h,z],gear:0,pitch:h>37?-35:-4,speed,hdg,throttle:.35,grounded:hdg===90},ground,k=>events.push(k));
    for(let i=0;i<240&&!f.failure;i++)f.step(1/120,{},false);
    assert.ok(f.crashed);assert.equal(f.surface,surface);assert.ok(events.includes(sound));
    if(hdg===90)assert.match(f.failure,/structure/);
  }
});
test('manual hard bank reverses heading, sheds speed, creates vapor, then stalls',()=>{
  const f=new Flight({pos:[0,3000,0],speed:265,throttle:.62},()=>-20,()=>{});
  let turn=false,peak=0,vapor=0,stall=0;
  for(let n=0;n<12*120;n++){
    if(f.bank>1.29)turn=true;
    f.step(1/120,{pitch:turn?1:0,roll:turn?0:1},false);
    peak=Math.max(peak,Math.abs(f.heading));vapor=Math.max(vapor,f.vapor);stall=Math.max(stall,f.stall);
  }
  assert.ok(peak>179*RAD&&vapor>.7&&stall>.52&&f.maxG>8.9);
  for(let i=0;i<200;i++)f.step(1/120,{level:1,burner:1},false);
  assert.ok(f.vapor<.1);
});

test('Free Flight starts are flyable and a single Mach run triggers one boom',()=>{
  for(const {name,start} of locations){
    const calls=[];
    const f=new Flight(start,ground,call=>calls.push(call));
    const machRun=name==='Mach run';
    for(let i=0;i<2100&&!f.failure;i++)f.step(1/120,{burner:machRun?1:0},false,0);
    assert.ok(!f.failure,name+' '+f.failure);
    assert.equal(calls.filter(c=>c==='boom').length,machRun?1:0,name);
  }
});

test('one shock per sustained transonic run, even in repeated Mach crossings',()=>{
  for(const rate of [60,120,240]){
    const calls=[];
    const f=new Flight({pos:[-22200,600,13000],speed:319,throttle:1},()=>0,name=>calls.push(name));
    const hold=(mach,seconds)=>{
      for(let i=0;i<Math.round(rate*seconds);i++){
        f.speed=mach*f.speed/f.mach;f.sync();
        f.step(1/rate,{burner:1},false,0);
      }
    };
    const cross=()=>{
      f.speed=.999999*f.speed/f.mach;f.sync();f.burner=1;
      f.step(1/rate,{burner:1},false,0);
      assert.ok(f.mach>1);
    };
    const count=()=>calls.filter(n=>n==='boom').length;
    cross();assert.equal(count(),1);
    hold(.86,3);cross();assert.equal(count(),1);
    for(let turn=0;turn<6;turn++){
      hold(.95,2.6);hold(.865,.85);cross();
    }
    assert.equal(count(),1);
    hold(.875,2.6);cross();assert.equal(count(),2);
    assert.ok(!f.failure);
  }
});

test('afterburner can cross Mach 1 in level flight but loses speed under a hard transonic pull',()=>{
  function run(g){
    const f=new Flight({pos:[-22000,400,10000],speed:337,throttle:1},()=>0,()=>{});
    f.burner=1;
    for(let i=0;i<120;i++){
      f.g=g;f.rot.identity();f.sync();
      f.step(1/120,{burner:1},false,0);
    }
    return f;
  }
  const straight=run(1),turn=run(5.8);
  assert.ok(straight.mach>1&&straight.boomAge<1);
  assert.ok(turn.speed<335&&turn.boomAge===Infinity);
});

test('compression gathers for several seconds, then releases once at Mach 1',()=>{
  for(const rate of [30,60,120,240]){
    for(const altitude of [140,3900,9000,13400]){
      let booms=0,first,peak=0,steady=0;
      const f=new Flight({pos:[0,altitude,0],speed:230,throttle:1},()=>-20,name=>{if(name==='boom')booms++});
      while(f.time<11&&!booms){
        f.step(1/rate,{burner:1,level:1},false);
        if(f.sonicBuild>.1)first??=f.time;
        if(f.sonicBuild>.15&&f.sonicBuild<.82)steady+=1/rate;
        peak=Math.max(peak,f.sonicBuild);
      }
      assert.equal(booms,1);
      assert.equal(f.sonicBuild,0);
      assert.ok(f.time-first>=2.7&&f.time-first<5.5&&steady>1.4&&peak>.96,JSON.stringify({rate,altitude,first,peak,steady}));
    }
  }
});
test('braking before the crossing disperses the cone and a subsonic cruise stays clear',()=>{
  const f=new Flight(locations[4].start,()=>-20,()=>{});
  for(let i=0;i<240;i++)f.step(1/120,{burner:1,level:1},false);
  assert.ok(f.sonicBuild>.45);
  for(let i=0;i<300;i++)f.step(1/120,{brake:1,level:1},false);
  assert.equal(f.boomAge,Infinity);
  assert.equal(f.sonicBuild,0);
});
