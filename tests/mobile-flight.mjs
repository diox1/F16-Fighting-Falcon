import test from 'node:test';
import assert from 'node:assert/strict';
import {controls} from '../dist/inputs.js';
import {drawHud} from '../dist/hud.js';
import {Flight} from '../dist/flight.js';
import {PerspectiveCamera} from '../dist/three.module.js';

const noop=()=>{};
function handset(t){
  for(const key of ['window','document','innerWidth','innerHeight']){
    const previous=Object.getOwnPropertyDescriptor(globalThis,key);
    t.after(()=>{if(previous)Object.defineProperty(globalThis,key,previous);else delete globalThis[key]});
  }
  const map=new Map();
  function get(id){
    if(!map.has(id)){
      const cls=new Set();
      map.set(id,Object.assign(new EventTarget(),{
        classList:{add:s=>cls.add(s),remove:s=>cls.delete(s),contains:s=>cls.has(s),
          toggle:(s,v)=>v?cls.add(s):cls.delete(s)},
        firstElementChild:{style:{}},lastElementChild:{},
        getAttribute(k){return this[k]},setAttribute(k,v){this[k]=v},
        setPointerCapture:noop
      }));
    }
    return map.get(id);
  }
  const throttle=get('[data-act=burner]'),brake=get('[data-act=brake]'),gear=get('[data-tap=gear]');
  throttle.dataset={act:'burner'};brake.dataset={act:'brake'};
  globalThis.document={getElementById:get,querySelector:get,
    querySelectorAll:s=>[throttle,brake].filter(b=>s==='[data-act]'||b.classList.contains('active'))};
  globalThis.window=Object.assign(new EventTarget(),{setTimeout,clearTimeout,DeviceOrientationEvent:{}});
  globalThis.innerWidth=844;globalThis.innerHeight=390;
  let reads=0;
  window.getComputedStyle=()=>{
    reads++;
    return {paddingLeft:'47px',paddingRight:'47px',paddingTop:'8px',paddingBottom:'21px'};
  };
  gear.getBoundingClientRect=()=>({top:272,left:625,width:54,height:96});
  throttle.getBoundingClientRect=()=>({top:221,left:743,width:54,height:45});
  get('pause').parentElement={getBoundingClientRect:()=>({width:209,height:42})};
  const stick=get('stick');
  stick.getBoundingClientRect=()=>({left:70,top:200,width:120,height:120});
  const input=controls({toast:noop},{touch:true,invert:true});
  input.set(true);
  const finger=(pointerId,clientX,clientY)=>({pointerType:'touch',pointerId,currentTarget:stick,clientX,clientY,preventDefault:noop});
  return {get,input,gear,throttle,brake,stick,finger,reads:()=>reads};
}

test('the stick and held controls each keep their original finger until release',t=>{
  const {input,throttle,stick,brake,finger}=handset(t);
  stick.onpointerdown(finger(1,130,260));
  stick.onpointermove(finger(1,190,260));
  stick.onpointerdown(finger(2,70,260));
  throttle.onpointerdown(finger(3));
  throttle.onpointerdown(finger(4));
  throttle.onpointerup(finger(4));
  brake.onpointerdown(finger(5));
  const u=input.poll();
  assert.equal(u.roll,1);
  assert.ok(u.burner&&u.brake);
  const px=parseFloat(stick.firstElementChild.style.transform.slice(10));
  assert.ok(px>30&&px+120*.2<=60,'thumb knob stays inside the pad');
  throttle.onpointercancel(finger(3));
  assert.ok(!input.poll().burner&&input.poll().brake);
  window.dispatchEvent(new Event('blur'));
  assert.ok(!input.poll().roll&&!input.poll().brake);
  assert.equal(stick.firstElementChild.style.transform,'');
});

test('Joystick and Phone tilt select exactly one steering mode and preserve Center',async t=>{
  const {get,input,stick,finger}=handset(t);
  stick.onpointerdown(finger(1,130,320));
  assert.equal(input.poll().pitch,1);
  const toggle=get('tilt'),enabled=toggle.onclick();
  window.dispatchEvent(Object.assign(new Event('deviceorientation'),{beta:30,gamma:0}));
  await enabled;
  assert.equal(input.poll().pitch,0);
  assert.equal(toggle.lastElementChild.textContent,'Phone tilt');
  assert.equal(toggle['aria-pressed'],'true');
  assert.equal(get('joystick')['aria-pressed'],'false');
  assert.ok(stick.hidden&&!get('center').hidden);
  await toggle.onclick();
  assert.ok(stick.hidden);
  get('center').onclick();
  get('joystick').onclick();
  assert.equal(toggle['aria-pressed'],'false');
  assert.equal(get('joystick')['aria-pressed'],'true');
  assert.ok(!stick.hidden&&get('center').hidden);
});

test('returning to joystick cancels pending tilt and unsupported phones retain steering',async t=>{
  const {get,stick}=handset(t),phone=get('tilt');
  const waiting=phone.onclick();
  assert.equal(phone['aria-busy'],'true');
  get('joystick').onclick();
  await waiting;
  window.dispatchEvent(Object.assign(new Event('deviceorientation'),{beta:30,gamma:0}));
  assert.equal(phone['aria-busy'],'false');
  assert.equal(get('joystick')['aria-pressed'],'true');
  assert.ok(!stick.hidden&&get('center').hidden);
  delete window.DeviceOrientationEvent;
  await phone.onclick();
  assert.equal(phone['aria-pressed'],'false');
  assert.ok(!stick.hidden&&get('center').hidden);
});

test('safe-area measurements are cached and gear and reheat indicate aircraft state',t=>{
  const {input,gear,throttle,reads}=handset(t);
  assert.deepEqual(input.poll().bounds,{left:47,right:47,top:8,bottom:21,nav:209,bar:42,key:45,stack:118,columns:172});
  for(let i=0;i<120;i++)input.poll();
  assert.equal(reads(),1);
  window.dispatchEvent(new Event('resize'));
  input.poll();
  assert.equal(reads(),2);
  for(const [value,state,label] of [[0,'false','UP'],[.4,'mixed','…'],[1,'true','DOWN']]){
    input.sync({gear:value,burner:value});
    assert.equal(gear['aria-pressed'],state);
    assert.equal(gear.lastElementChild.textContent,label);
    assert.equal(throttle.classList.contains('burning'),value>.1);
  }
});

test('mobile HUD leaves navigation, the notch, and the stores row clear',()=>{
  const f=new Flight({pos:[0,1300,0],speed:195,hdg:0,throttle:.56},()=>0,noop);
  for(const [W,H,bounds] of [
    [844,390,{left:47,right:47,top:8,bottom:21,nav:209,bar:42,key:45,stack:118,columns:172}],
    [670,320,{left:44,right:44,top:5,bottom:21,nav:185,bar:37,key:40,stack:106,columns:147}],
    [390,844,{left:12,right:12,top:47,bottom:34,nav:207,bar:41,key:50,stack:200,columns:175}]
  ]){
    const camera=new PerspectiveCamera(60,W/H,1,70000);
    camera.position.copy(f.pos);camera.quaternion.copy(f.rot);camera.updateMatrixWorld();
    const labels=[],boxes=[];
    const c=new Proxy({
      fillText(s,x,y){labels.push({s,x,y})},strokeRect(x,y,w,h){boxes.push({x,y,w,h})}
    },{get:(o,k)=>o[k]??noop});
    drawHud(c,W,H,f,{sandbox:true,air:true},camera,{},0,0,{bounds},false,0,true);
    const heading=boxes[0],ammo=labels.find(p=>p.s.startsWith('AIM-9'));
    if(W>H){
      assert.ok(heading.x+heading.w<W-bounds.nav-bounds.right);
      assert.ok(heading.y>=bounds.top-1);
      assert.ok(ammo.y+7<H-bounds.bottom-bounds.key);
    }else{
      assert.ok(heading.y>bounds.top+bounds.bar+50);
      assert.ok(ammo.y+7<H-bounds.stack-bounds.key);
    }
  }
});

test('co-op and team scores clear Space / Fire on short keyboard and controller screens',t=>{
  handset(t);
  document.createElement=()=>({getContext:()=>({
    createImageData:(w,h)=>({data:new Uint8ClampedArray(w*h*4)}),putImageData:noop
  })});
  const f=new Flight({pos:[0,1300,0],speed:195,hdg:0,gear:1,throttle:.56},()=>0,noop);
  for(const [W,H] of [[670,320],[844,390],[1024,430]]){
    const camera=new PerspectiveCamera(60,W/H,1,70000);
    camera.position.copy(f.pos);camera.quaternion.copy(f.rot);camera.updateMatrixWorld();
    for(const scores of [null,{blue:17,red:3}]){
      const labels=[];
      const c=new Proxy({fillText(s,x,y){labels.push({s,x,y})}},{get:(o,k)=>o[k]??noop});
      const m={sandbox:true,online:true,air:true,enemies:true,button:'Fire',team:'blue',scores,kills:17};
      drawHud(c,W,H,f,m,camera,{},0,0,{},false,0,false);
      const score=labels.find(p=>p.s.includes(scores?'K 17':'JETS 17'));
      const gear=labels.find(p=>p.s.includes('GEAR DN'));
      assert.ok(score.y+8<H*.95-46);
      assert.ok(gear.y+14<score.y);
    }
  }
});
