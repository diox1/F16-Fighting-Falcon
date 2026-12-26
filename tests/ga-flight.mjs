import test from 'node:test';
import assert from 'node:assert/strict';
import {flightAnalytics} from '../dist/flight-analytics.js';
import {Flight,FT,RAD,clamp} from '../dist/flight.js';
import {missions} from '../dist/missions.js';

const noop=()=>{};
const aircraft=()=>({grounded:false,surface:'air',alt:900,distance:0,time:0,g:1,mach:.5,speed:154,burner:0});
const close=(a,b)=>assert.ok(Math.abs(a-b)<.000001,a+' != '+b);
function capture(){
  const log=[];
  const events=type=>log.filter(e=>e.type===type).map(e=>e.params);
  const total=metric=>events('flight_progress').reduce((sum,e)=>sum+e[metric],0);
  const flights=flightAnalytics((type,params)=>log.push({type,params}));
  return {flights,log,events,total};
}

test('periodic flight deltas sum exactly through visibility changes and repeated exit callbacks',()=>{
  const {flights,log,events,total}=capture(),f=aircraft();
  flights.sample();flights.flush();flights.camera(2);flights.end('quit');
  assert.deepEqual(log,[]);
  const m={id:0,weather:1};
  flights.start(f,m,0,4);flights.start(f,m,1,3);
  assert.deepEqual(events('flight_start'),[{game_mode:'free_flight',mission_id:0,weather_id:1,
    surface:'air',camera_view:'chase',location_id:4}]);
  assert.ok(flights.active);
  for(let i=1;i<=71*60;i++){
    f.time=i/60;f.distance=1609.344*f.time/10;
    f.burner=i<=30*60?1:.02;
    f.mach=i>45*60?1.2:.5;
    flights.sample();
    if(i===1800)assert.equal(events('flight_progress').length,1);
    if(i>1900&&i%257===0){
      flights.flush();const n=log.length;
      flights.flush();flights.sample();flights.flush();
      assert.equal(log.length,n);
    }
  }
  flights.end('pagehide');flights.end('quit');flights.flush();
  assert.ok(!flights.active);
  assert.equal(events('flight_end').length,1);
  assert.equal(log.at(-1).params.end_reason,'pagehide');
  close(total('distance_miles'),7.1);
  close(total('nautical_miles'),7.1*1609.344/1852);
  close(total('flight_seconds'),71);
  close(total('afterburner_seconds'),30);
  close(total('supersonic_seconds'),26);
  close(total('airborne_seconds'),71);
  for(const key of Object.keys(events('flight_progress')[0]))
    if(!['game_mode','mission_id'].includes(key))assert.ok(!(key in log.at(-1).params));
});

test('mission continuation bases free flight on the current position, clock and peaks',()=>{
  const {flights,events,total}=capture(),f=aircraft();
  flights.start(f,{id:3,weather:0},0,4);
  f.distance=1852;f.time=20;f.alt=3080;f.mach=1.8;f.g=7;
  flights.sample();flights.end('complete');
  f.maxAlt=f.alt;f.alt=1200;f.maxMach=f.mach;f.mach=.7;f.g=1;
  flights.start(f,{id:0,weather:0},1);
  f.time=25;f.distance=3704;
  flights.end('restart');
  assert.deepEqual(events('flight_start').map(p=>p.game_mode),['mission','free_flight']);
  assert.ok(events('flight_start').every(p=>!('location_id' in p)));
  assert.deepEqual(events('flight_end').map(p=>p.peak_mach),[1.8,.7]);
  assert.deepEqual(events('flight_progress').map(p=>p.flight_seconds),[20,5]);
  assert.equal(total('nautical_miles'),2);
  assert.equal(events('flight_end')[0].peak_altitude_ft,Math.round(3080*FT));
});

test('multiplayer respawns reset local pose counters while keeping one match and one crash per life',()=>{
  const {flights,events,total,log}=capture(),f=aircraft();
  const match={online:true,id:0,weather:0,playerId:'pilot-private',room:'sensitive'};
  flights.start(f,match,0);
  Object.assign(f,{time:9,distance:1609.344,mach:1.25,g:8,crashed:true,failure:'crash details'});
  flights.sample();flights.sample();
  f.time+=5;flights.sample();
  const second=aircraft();flights.respawn(second,match);
  Object.assign(second,{time:8,distance:1609.344,surface:'water',crashed:true});
  flights.sample();flights.end('disconnect');
  assert.equal(events('flight_start').length,1);
  assert.equal(events('player_crash').length,2);
  assert.equal(total('distance_miles'),2);
  assert.equal(total('flight_seconds'),17);
  assert.deepEqual(events('flight_end'),[{game_mode:'multiplayer',mission_id:0,
    end_reason:'disconnect',peak_speed_mph:344.49,peak_altitude_ft:2953,
    peak_mach:1.25,peak_g:8,takeoffs:0,landings:0,crashes:2,respawns:1}]);
  assert.doesNotMatch(JSON.stringify(log),/pilot-private|sensitive|crash details/);
});

test('wheel rebounds and initial parked fuel never register duplicate landing or supply events',()=>{
  const {flights,events}=capture(),f=aircraft(),m={id:0,weather:4,parking:{elapsed:5}};
  Object.assign(f,{grounded:true,surface:'carrier'});
  flights.start(f,m,0,9);flights.sample();
  f.time=1;f.grounded=false;f.surface='air';m.parking=null;flights.sample();
  flights.gear(0);flights.jettison();flights.resupply('manual');flights.camera(2);flights.gear(1);
  Object.assign(f,{grounded:true,settling:true,landSpeed:70,landRate:2.1,surface:'runway',
    landingRunway:29,landingSurface:'runway',time:11});
  flights.sample();
  f.grounded=false;f.surface='air';flights.sample();
  f.grounded=true;f.surface='runway';f.settling=false;flights.sample();
  m.parking={elapsed:5};flights.sample();flights.sample();
  flights.end('quit');
  assert.equal(events('landing').length,1);
  assert.equal(events('landing')[0].runway,29);
  assert.equal(events('landing')[0].sink_rate_fps,6.89);
  assert.equal(events('takeoff').length,1);
  assert.equal(events('takeoff')[0].surface,'carrier');
  assert.deepEqual(events('gear_change').map(p=>p.gear_position),['up','down']);
  assert.deepEqual(events('resupply').map(p=>p.resupply_type),['manual','base']);
  assert.equal(events('camera_change')[0].camera_view,'wide');
  assert.equal(events('tank_jettison').length,1);
});

test('production Flight crosses Mach 1 and takes off exactly once on the first mission',()=>{
  const {flights,events,total}=capture();
  const f=new Flight(missions[1].start,()=>35,noop);
  flights.start(f,{id:1,weather:0},1);
  let takeoffDistance=0,takeoffTime=0;
  for(let frame=0;frame<60*85&&f.mach<1.12&&!f.failure;frame++){
    if(!f.grounded&&f.gearTarget)f.toggleGear();
    const pitch=f.grounded?Number(f.ias>=145):clamp((15*RAD-f.elevation)*3.8,-1,1);
    const u=f.alt*FT<10000?{burner:1,pitch}:{burner:1,level:1};
    for(let sub=0;sub<2;sub++){
      const rolling=f.grounded;
      f.step(1/120,u,true,0);
      flights.step();
      if(rolling){takeoffDistance=f.distance;takeoffTime=f.time}
    }
    flights.sample();
  }
  assert.ok(!f.failure&&f.mach>=1.12);
  flights.end('complete');
  assert.equal(events('takeoff').length,1);
  assert.equal(events('mach_crossing').length,1);
  close(total('flight_seconds'),f.time);
  assert.ok(takeoffDistance>50&&takeoffTime>1);
  close(total('distance_miles'),(f.distance-takeoffDistance)/1609.344);
  close(total('airborne_seconds'),f.time-takeoffTime);
});

test('flight events survive the production privacy allowlist without sending any player data',async t=>{
  const {connectAnalytics}=await import('../dist/analytics.js');
  const prior=globalThis.window,events=[];
  globalThis.window={navigator:{},gtag:(event,type,params)=>events.push({type,params})};
  t.after(()=>{if(prior===undefined)delete globalThis.window;else globalThis.window=prior});
  await connectAnalytics(async()=>'G-TEST123456');
  const flights=flightAnalytics(),f=aircraft(),m={id:0,online:true,weather:0,playerId:'private-player'};
  flights.start(f,m,1);
  flights.camera(0);flights.gear(1);flights.jettison();
  Object.assign(f,{grounded:true,surface:'carrier',time:3,distance:530});
  flights.sample();
  m.code='BASE';m.ratio=1;f.time=8;
  flights.sample();flights.sample();
  Object.assign(f,{grounded:false,surface:'air',time:17,distance:1875});
  flights.sample();
  Object.assign(f,{time:32,speed:350,mach:1.03,distance:5642,burner:1});
  flights.sample();
  Object.assign(f,{time:33,crashed:true,failure:'private-crash-details'});
  flights.sample();flights.end('lobby');
  const names=events.map(e=>e.type);
  for(const name of ['flight_start','flight_end','takeoff','landing','player_crash','mach_crossing',
    'camera_change','resupply','gear_change','tank_jettison'])assert.equal(names.filter(s=>s===name).length,1,name);
  for(const {type,params} of events){
    if(type==='game_open')continue;
    assert.equal(params.game_mode,'multiplayer');assert.equal(params.mission_id,0);
    if(type==='flight_progress')assert.equal(typeof params.afterburner_seconds,'number');
    if(type==='resupply')assert.equal(params.resupply_type,'base');
    if(type==='flight_end')assert.equal(params.end_reason,'lobby');
  }
  assert.doesNotMatch(JSON.stringify(events),/private/);
});

test('taxi and landing roll are excluded even with several physics steps per rendered frame',()=>{
  const {flights,total,events}=capture(),f=aircraft();
  f.grounded=true;f.surface='runway';f.burner=1;
  flights.start(f,{id:0,weather:0},0,0);
  function step(time,distance,grounded,settling=false){
    Object.assign(f,{time,distance,grounded,settling});
    flights.step();
  }
  step(4,55,true);step(12,600,true);step(13,700,false);step(14,803,false);
  flights.sample();flights.flush();
  close(total('distance_miles'),103/1609.344);
  f.burner=0;
  step(20,1400,false);step(26,2150,true,true);step(26.5,2184,false,true);
  step(27,2210,true);step(31,2473,true);
  flights.sample();flights.end('quit');
  close(total('distance_miles'),1450/1609.344);
  close(total('nautical_miles'),1450/1852);
  close(total('flight_seconds'),31);
  close(total('afterburner_seconds'),14);
  close(total('airborne_seconds'),13);
  assert.equal(events('landing').length,1);
  assert.equal(events('takeoff').length,1);
});
