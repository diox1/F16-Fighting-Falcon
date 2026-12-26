import assert from 'node:assert/strict';
import test from 'node:test';
import {createTilt} from '../dist/tilt.js';

const level = {pitch:0,roll:0};
function handset(t, angle = 0, legacy = false) {
  let time = 0, timer = 0;
  const tasks = new Map();
  const display = Object.assign(new EventTarget(),{angle});
  const phone = Object.assign(new EventTarget(), {
    screen:legacy ? {} : {orientation:display},
    orientation:angle,
    DeviceMotionEvent:{}, DeviceOrientationEvent:{},
    isSecureContext:true, performance:{now:()=>time},
    setTimeout(fn,ms){tasks.set(++timer,{fn,due:time+ms});return timer;},
    clearTimeout(id){tasks.delete(id);}
  });
  const original = globalThis.window;
  globalThis.window = phone;
  t.after(()=>{if (original) globalThis.window=original; else delete globalThis.window;});
  const tilt = createTilt();
  const advance = (ms=600) => {
    time += ms;
    for (const [id,task] of tasks) if (task.due<=time){tasks.delete(id);task.fn();}
    return tilt.read();
  };
  const emit = (type,data) => phone.dispatchEvent(Object.assign(new Event(type),data));
  const at=(beta,gamma) => emit('deviceorientation',{beta,gamma});
  const accel=(x,y,z) => emit('devicemotion',{accelerationIncludingGravity:{x,y,z}});
  return {phone,tilt,advance,at,accel,display};
}

// beta/gamma with the top edge raised by 35 degrees. Lowering the right
// edge is a positive bank for every screen direction, including legacy iOS.
for(const [angle,neutral,up,right] of [
  [0,[35,0],[46,0],[35,18]],
  [90,[0,-35],[0,-46],[14,-35]],
  [180,[-35,0],[-46,0],[-35,-18]],
  [270,[0,35],[0,46],[-14,35]],
  [-90,[0,35],[0,46],[-14,35]]
]) test('screen '+angle+'° and manual recenter',async t=>{
  const {tilt,advance,at}=handset(t,angle,angle===-90);
  const started=tilt.enable();
  at(...neutral);
  assert.equal(await started,true);
  assert.deepEqual(advance(),level);
  at(...up);
  const climb=advance();
  assert.ok(climb.pitch>.5&&climb.roll===0);
  at(...neutral);advance();
  at(...right);
  const bank=advance();
  assert.ok(bank.roll>.4&&bank.pitch<.06);
  tilt.recenter();
  assert.deepEqual(tilt.read(),level);
  at(...neutral);
  assert.ok(advance().roll<-.4);
  tilt.disable();
  assert.equal(tilt.active,false);
  assert.deepEqual(advance(),level);
});
test('screen rotation suppresses transients, resets neutral, and handles Euler wrap', async t=>{
  const {tilt,advance,at,display}=handset(t);
  const start=tilt.enable();at(48,0);await start;
  at(65,15);assert.ok(advance().pitch>.9);
  display.angle=90;display.dispatchEvent(new Event('change'));
  assert.deepEqual(tilt.read(),level);
  at(10,-40);advance(100);
  at(0,-85);assert.deepEqual(advance(),level);
  at(-180,83); // Tilt through vertical to 97 degrees
  const up=advance();assert.ok(up.pitch>.7&&up.roll===0);
  display.angle=270;
  at(0,45);assert.deepEqual(advance(),level);
  at(0,19);assert.ok(advance().pitch<-.99);
});
test('dead zone, response time and full travel',async t=>{
  const {tilt,advance,at}=handset(t);
  const start=tilt.enable();at(0,0);await start;
  at(-1.2,1.3);assert.deepEqual(advance(),level);
  at(-28,34);
  const half=advance(32);
  assert.ok(half.roll>.3&&half.roll<.8&&half.pitch<-.3);
  const full=advance();
  assert.ok(full.roll>.999&&full.roll<=1&&full.pitch<-.999&&full.pitch>=-1);
});
test('invalid or missing data, disabled sensors and cancellation',async t=>{
  const {phone,tilt,advance,at,accel}=handset(t);
  const start=tilt.enable();at(null,null);at(Infinity,0);accel(0,0,0);
  assert.equal(tilt.active,false);
  advance(4000);
  assert.equal(await start,false);assert.match(tilt.message,/readings/);
  at(10,0);assert.equal(tilt.active,false);
  let grant;
  phone.DeviceOrientationEvent.requestPermission=()=>new Promise(r=>{grant=r;});
  const waiting=tilt.enable();
  assert.equal(typeof grant,'function');
  tilt.disable();grant('granted');await Promise.resolve();
  at(12,0);assert.equal(await waiting,false);assert.equal(tilt.active,false);
  phone.DeviceOrientationEvent.requestPermission=async()=> 'denied';
  assert.equal(await tilt.enable(),false);assert.match(tilt.message,/denied/);
  phone.DeviceOrientationEvent.requestPermission=()=>{throw Error();};
  assert.equal(await tilt.enable(),false);
  phone.isSecureContext=false;
  assert.equal(await tilt.enable(),false);assert.match(tilt.message,/HTTPS/);
  delete phone.DeviceOrientationEvent;delete phone.DeviceMotionEvent;
  assert.equal(await tilt.enable(),false);assert.match(tilt.message,/unavailable/);
});
test('accelerometer fallback and reversed gravity reporting',async t=>{
  const {phone,tilt,advance,at,accel}=handset(t,90);
  const start=tilt.enable();
  at(null,null);accel(6,0,7.7);advance(210);
  assert.equal(await start,true);
  accel(7.6,0,6);assert.ok(advance().pitch>.7);
  tilt.disable();delete phone.DeviceOrientationEvent;
  phone.DeviceMotionEvent.requestPermission=async()=> 'granted';
  const restart=tilt.enable();await Promise.resolve();
  accel(-6,0,-7.7);assert.equal(await restart,true);
  accel(-6,-3,-7.7);assert.ok(advance().roll>.65);
});
test('fused orientation wins over an early accelerometer event',async t=>{
  const {tilt,advance,at,accel}=handset(t);
  const start=tilt.enable();
  accel(-6,0,7.7);at(45,0);await start;
  accel(4,4,6);
  assert.deepEqual(advance(),level);
  at(58,0);assert.ok(advance().pitch>.7);
});
