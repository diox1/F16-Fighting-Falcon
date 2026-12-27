import test from 'node:test';
import assert from 'node:assert/strict';
import {Flight,NM,position} from '../dist/flight.js';
import {PerspectiveCamera,Group} from '../dist/three.module.js';
import {drawMap} from '../dist/chart.js';
import {drawHud} from '../dist/hud.js';
import {projector} from '../dist/combiner.js';
import {battleWeapon,baseTarget} from '../dist/battle-hud.js';
import {waypoint,guidance,setWaypoint,clearWaypoint,waypointCue} from '../dist/navigation.js';

const jet=()=>new Flight({pos:[110500,1200,300],speed:185.2,throttle:.5,hdg:0},()=>0,()=>{});
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-6,a+' != '+b);
function pen(){
  const labels=[],arcs=[],calls=[];
  const ctx={
    labels,arcs,calls,measureText:s=>({width:s.length*9}),
    createImageData:(w,h)=>({data:new Uint8ClampedArray(w*h*4)}),
    fillText(s,x,y){labels.push(s)},arc(x,y,r){arcs.push(r)}
  };
  return new Proxy(ctx,{get:(o,k)=>o[k]??((...args)=>{
    if(args.some(x=>typeof x==='number'&&!Number.isFinite(x)))throw Error('Invalid '+k+' coordinates');
    calls.push(k);
  })});
}
function install(t,globals){
  for(const [key,value] of Object.entries(globals)){
    const descriptor=Object.getOwnPropertyDescriptor(globalThis,key);
    Object.defineProperty(globalThis,key,{value,configurable:true});
    t.after(()=>descriptor?Object.defineProperty(globalThis,key,descriptor):delete globalThis[key]);
  }
}

function chart(t,f,m={path:[],index:0}){
  const panel=new EventTarget(),canvas=new EventTarget(),ctx=pen(),tasks=new Map();
  let resize,dispose,closed=false;
  t.after(()=>dispose?.());
  const tools=['in','out','clear','aircraft','fit'].map(chart=>Object.assign(new EventTarget(),{dataset:{chart}}));
  const status={classList:{toggle(){}},append(){}},info={children:[{},{},{}]};
  panel.querySelector=k=>({'#chartInfo':info,'#chartStatus':status,'#chartClear':tools[2],
    '#close':{click(){closed=true;dispose()}}}[k]);
  panel.querySelectorAll=()=>tools;
  Object.assign(canvas,{clientWidth:1000,clientHeight:600,getContext:()=>ctx,closest:()=>panel,focus(){},
    getBoundingClientRect:()=>({left:13,top:57,width:canvas.clientWidth,height:canvas.clientHeight}),
    classList:{add(){},remove(){}},setPointerCapture(){}});
  install(t,{document:{createElement:()=>({getContext:()=>ctx})},window:{devicePixelRatio:2},
    ResizeObserver:class{constructor(fn){resize=fn}observe(){}disconnect(){resize=null}},
    requestAnimationFrame:fn=>{tasks.set(1,fn);return 1},cancelAnimationFrame:k=>tasks.delete(k)});
  dispose=drawMap(canvas,f,m);
  function paint(){const draw=tasks.get(1);tasks.clear();draw?.()}
  function send(type,x,y,id=0,data={}){
    const event=new Event(type,{cancelable:true});
    canvas.dispatchEvent(Object.assign(event,{clientX:x+13,clientY:y+57,pointerId:id,
      pointerType:id?'touch':'mouse',button:0},data));
  }
  const tap=(x,y,id)=>{send('pointerdown',x,y,id);send('pointerup',x,y,id)};
  const click=name=>tools.find(b=>b.dataset.chart===name).dispatchEvent(new Event('click'));
  function key(code){
    const event=Object.assign(new Event('keydown',{cancelable:true}),{code});
    Object.defineProperty(event,'target',{value:canvas});
    panel.dispatchEvent(event);return event.defaultPrevented;
  }
  return {canvas,send,tap,click,key,paint,status,ctx,dispose,resize:()=>resize?.(),closed:()=>closed};
}

test('cursor zoom, drag and resize preserve world coordinates across the terrain repeat',t=>{
  const f=jet(),ui=chart(t,f);
  ui.paint();
  assert.equal(ui.canvas.width,2000);
  ui.tap(660,210);
  const p=waypoint(f);
  near(p.x,f.pos.x+160*30.5);near(p.z,f.pos.z-90*30.5);
  ui.send('wheel',660,210,0,{deltaY:-120});
  ui.tap(660,210);near(waypoint(f).distanceTo(p),0);
  ui.tap(670,210);assert.ok(waypoint(f).x-p.x<305);
  const mark=waypoint(f);
  ui.send('pointerdown',420,210);ui.send('pointermove',350,290);ui.send('pointerup',350,290);
  assert.equal(waypoint(f),mark);
  ui.tap(590,290);near(waypoint(f).distanceTo(p),0);
  ui.canvas.clientWidth=400;ui.canvas.clientHeight=760;ui.resize();ui.paint();
  ui.tap(290,370);near(waypoint(f).distanceTo(p),0);
  ui.click('aircraft');ui.tap(200,380);near(waypoint(f).x,f.pos.x);near(waypoint(f).z,f.pos.z);
  assert.match(ui.status.textContent,/ARRIVED/);
  ui.click('clear');assert.equal(waypoint(f),undefined);
  ui.dispose();ui.tap(10,20);assert.equal(waypoint(f),undefined);
});

test('touch pinch anchors the midpoint and neither pinch nor cancellation places a mark',t=>{
  const f=jet(),{tap,send,paint,click}=chart(t,f);
  tap(420,300,1);const initial=waypoint(f);
  send('pointerdown',370,300,1);send('pointerdown',470,300,2);
  send('pointermove',320,300,1);send('pointermove',520,300,2);
  send('pointerup',520,300,2);send('pointerup',320,300,1);
  send('pointerdown',50,50,1);send('pointercancel',50,50,1);
  assert.equal(waypoint(f),initial);
  tap(440,300,1);near(waypoint(f).x-initial.x,20*30.5/2);
  for(const key of ['in','out'])for(let i=0;i<60;i++)click(key);
  click('fit');paint();
});

test('keyboard pans the center marker, forwards M and Escape, and closing cancels terrain work',t=>{
  const timers=new Map();
  let id=0;
  install(t,{setTimeout:fn=>{timers.set(++id,fn);return id},clearTimeout:n=>timers.delete(n)});
  function next(){
    const [n,fn]=timers.entries().next().value;
    timers.delete(n);fn();
  }
  const f=jet(),ui=chart(t,f);
  assert.equal(ui.key('Escape'),false);assert.equal(ui.key('KeyM'),false);
  assert.ok(ui.key('ArrowUp'));assert.ok(ui.key('Enter'));
  near(waypoint(f).z,f.pos.z-60*30.5);
  next();assert.equal(timers.size,1);
  ui.key('Equal');assert.equal(timers.size,1);
  while(timers.size)next();
  ui.paint();assert.ok(ui.ctx.calls.includes('putImageData'));
  ui.key('Delete');assert.equal(waypoint(f),undefined);
  ui.key('Home');next();ui.dispose();assert.equal(timers.size,0);
  assert.equal(ui.key('ArrowDown'),false);
});

test('a controller can place and clear marks without the opening X or closing B leaking through',t=>{
  const pad={connected:true,mapping:'standard',axes:[0,0],buttons:Array.from({length:16},()=>({pressed:false,value:0}))};
  pad.buttons[2].pressed=true;
  let poll;
  install(t,{navigator:{getGamepads:()=>[pad]},setInterval:fn=>{poll=fn;return 5},clearInterval:()=>{poll=null}});
  const f=jet(),ui=chart(t,f);
  const button=(i,on)=>{pad.buttons[i].pressed=on;poll()};
  poll();button(2,false);assert.ok(!ui.closed());
  pad.axes[0]=1;poll();pad.axes[0]=0;
  button(0,true);button(0,false);
  assert.ok(waypoint(f).x>f.pos.x);
  button(3,true);button(3,false);assert.equal(waypoint(f),undefined);
  button(1,true);assert.ok(!ui.closed());
  button(1,false);assert.ok(ui.closed());assert.equal(poll,null);
});

test('guidance uses horizontal range, closing speed, shortest turn and the active aircraft only',()=>{
  const f=jet();
  setWaypoint(f,f.pos.x,f.pos.z-NM,-160);
  const nav=guidance(f);
  assert.equal(nav.point.y,0);assert.equal(nav.course,'000');
  assert.equal(nav.nm,'1.0');assert.equal(nav.ete,'0:10');
  f.pos.y=12000;f.pos.z-=NM/2;
  assert.equal(guidance(f).nm,'0.5');assert.equal(guidance(f).ete,'0:05');
  f.forward.set(0,0,1);f.heading=359*Math.PI/180;
  assert.equal(guidance(f).ete,'');near(guidance(f).turn,Math.PI/180);
  f.pos.z-=NM/2;assert.ok(guidance(f).arrived);
  assert.equal(guidance(jet()),null);
  clearWaypoint(f);assert.equal(guidance(f),null);
});

test('the cue stays conformal ahead, moves to the edge and turns back for a waypoint behind',()=>{
  const view=ray=>waypointCue(ray,-1,100,60,40);
  assert.deepEqual(view(position(5,3,-10)),{x:50,y:-30,angle:null});
  const right=view(position(12,0,-10));
  near(right.x,60);near(right.y,0);near(right.angle,0);
  assert.equal(view(position(0,-500,20)).angle,Math.PI);
  assert.equal(view(position(0,-100,-5)).angle,Math.PI/2);
});

test('team battles map both bases and distinguish predicted impacts from air locks in both views',t=>{
  const f=jet();
  f.pos.set(2000,220,5000);
  const target=position(2000,0,0);
  const m={online:true,sandbox:true,id:0,path:[],index:0,target,team:'red',battle:{},
    baseMode:'bomb',air:false,ready:true,aim:1,loadout:{bombs:2,missiles:3},
    prediction:{point:target,time:5,range:5000}};
  const {paint,ctx}=chart(t,f,m);
  paint();
  assert.ok(ctx.labels.some(s=>s.includes('RED  ·  CARRIER')));
  assert.ok(ctx.labels.some(s=>s.includes('BLUE  ·  NORTH COAST')));
  assert.ok(!ctx.labels.includes('CONTACT'));
  const camera=new PerspectiveCamera(60,16/9,.1,90000);
  camera.position.copy(f.pos);camera.updateMatrixWorld();
  const display=projector(new Group());
  for(const [mode,label,action] of [['bomb','BOMB × 2','RELEASE'],['missile','ASM × 3','FIRE']]){
    m.baseMode=mode;
    const c=pen();
    drawHud(c,1280,720,f,m,camera,{},0,0,{},false,0,false);
    assert.ok(c.labels.includes(label));
    assert.ok(c.labels.some(s=>s.startsWith(action+'  5.0 S')));
    assert.ok(c.labels.some(s=>s.startsWith('AIRFIELD  ')));
    assert.ok(!c.labels.some(s=>s.startsWith('LOCK  ')||s.startsWith('RADAR  ')));
    ctx.arcs.length=0;
    f.time+=1;display(f,m,{},camera);
    // The combiner uses stroke lettering and renders an impact ring
    // instead of a target lock. Only canvas fallback text uses fillText.
    assert.equal(battleWeapon(m,' '),label.replace(' × ',' '));
    assert.equal(baseTarget(m),'AIRFIELD');
    assert.ok(ctx.arcs.includes(20));
    assert.ok(!ctx.arcs.includes(28));
  }
});

test('online lock, mission target, aim and weapon cues survive marking and clearing',t=>{
  const f=jet(),target=position(f.pos.x,f.pos.y,f.pos.z-2*NM);
  const m=Object.freeze({online:true,sandbox:true,id:0,path:[],index:0,target,air:true,ready:true,aim:1,shots:0});
  const {tap,click,paint,ctx}=chart(t,f,m);
  tap(720,85);paint();
  assert.ok(ctx.labels.includes('CONTACT'));assert.ok(ctx.labels.includes('WP'));
  const camera=new PerspectiveCamera(60,16/9,.1,90000);
  camera.position.copy(f.pos);camera.updateMatrixWorld();
  function labels(){
    const c=pen();
    drawHud(c,1280,720,f,m,camera,{},0,0,{},false,0,false);
    return c.labels;
  }
  const marked=labels();
  assert.ok(marked.some(s=>s.startsWith('WP  ')&&s.includes(' NM')));
  assert.ok(marked.some(s=>s.startsWith('LOCK  2.0 NM')));
  const deck=new Group(),display=projector(deck);
  f.time=1;display(f,m,{},camera);
  const tex=deck.children[0].material.uniforms.imagePlane.value,version=tex.version;
  click('clear');display(f,m,{},camera);
  assert.ok(tex.version>version,'refresh cockpit mark even at the same simulation time');
  assert.ok(!labels().some(s=>s.startsWith('WP')));
  assert.equal(m.target,target);assert.equal(m.aim,1);assert.equal(m.ready,true);
});
