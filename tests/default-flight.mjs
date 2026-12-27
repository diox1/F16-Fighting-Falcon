// Desktop defaults in main.js: fair weather, pull back to climb, bank assist off.
// Exercise the actual input adapter and edge-triggered buttons without a browser.
import test,{before,after} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {PerspectiveCamera,Scene} from '../dist/three.module.js';
import {attach} from '../dist/payload.js';
import {createTerrain,ground} from '../dist/terrain.js';
import {Flight,clamp,FT,RAD} from '../dist/flight.js';
import {missions,sortie,tick} from '../dist/missions.js';
import {controls} from '../dist/inputs.js';
import {drawHud} from '../dist/hud.js';
import {passPilot} from './pass-pilot.js';

const settings={assist:false,invert:true};
let elements;
const original={window:globalThis.window,document:globalThis.document,innerWidth:globalThis.innerWidth,innerHeight:globalThis.innerHeight};
const element=id=>elements[id]??=Object.assign(new EventTarget(),{
  classList:{add(){},remove(){}},firstElementChild:{style:{}},setPointerCapture(){},
  getBoundingClientRect:()=>({left:0,top:0,width:90,height:90})
});
before(async()=>{
  const fetch=globalThis.fetch;
  globalThis.fetch=async url=>new Response(await readFile(url));
  try{await createTerrain(new Scene()).ready}finally{globalThis.fetch=fetch}
  globalThis.document={getElementById:element,querySelector:element,
    querySelectorAll:selector=>selector==='[data-act]'?[Object.assign(element('brake'),{dataset:{act:'brake'}})]:[]};
});
after(()=>{
  for(const [name,prior] of Object.entries(original)){
    if(prior===undefined)delete globalThis[name];else globalThis[name]=prior;
  }
});
function keyboard(api={},options=settings){
  globalThis.window=new EventTarget();
  elements={};
  const input=controls(api,options);
  input.set(true);
  const event=(type,code,repeat=false)=>window.dispatchEvent(Object.assign(new Event(type),{code,repeat}));
  let held=[];
  function press(...keys){
    for(const code of held)if(!keys.includes(code))event('keyup',code);
    for(const code of keys)if(code&&!held.includes(code))event('keydown',code);
    held=keys.filter(Boolean);
  }
  return {input,press,event};
}

function pointer(invert=true){
  globalThis.innerWidth=1440;globalThis.innerHeight=900;
  const options={...settings,invert,view:0};
  const keys=keyboard({cycle(){options.view=(options.view+1)%3}},options);
  const el=element('world');
  function point(type,x=0,y=0,buttons=1,pointerType='mouse'){
    const e={currentTarget:el,pointerId:4,clientX:720+x,clientY:450+y,buttons,button:buttons===2?2:0,pointerType,preventDefault(){}};
    el[type==='lostpointercapture'?'onlostpointercapture':'onpointer'+type](e);
    if(type==='move')window.dispatchEvent(Object.assign(new Event('pointermove'),{clientX:e.clientX,clientY:e.clientY,pointerType}));
    return keys.input.poll();
  }
  return {...keys,point,options};
}

test('mouse, keyboard and screen stick agree in both pitch modes and all three views',()=>{
  for(const invert of [true,false]){
    const {point,press,input,options}=pointer(invert);
    for(const sign of [-1,1]){
      const expected=sign*(invert?1:-1);
      press(sign>0?'ArrowDown':'ArrowUp');
      const key=input.poll();press();
      assert.equal(key.pitch,expected);
      point('down');
      const mouse=point('move',0,sign*180);
      for(let i=0;i<3;i++){
        assert.equal(options.view,i);assert.equal(input.poll().pitch,key.pitch);
        press('KeyC');press();
      }
      assert.equal(point('up').pitch,0);
      const pad=element('stick');
      pad.onpointerdown({currentTarget:pad,pointerId:5,clientX:45,clientY:45+sign*45,preventDefault(){}});
      assert.equal(input.poll().pitch,key.pitch);pad.onpointerup({pointerId:5});
      const fly=u=>{
        const f=new Flight({pos:[0,4000,0],speed:220,hdg:0,throttle:.5},()=>0,()=>{});
        for(let j=0;j<60;j++)f.step(1/120,u,false,0);
        return f.elevation;
      };
      assert.equal(fly(mouse),fly(key));
      assert.equal(Math.sign(fly(mouse)),expected);
    }
  }
});
test('mouse has a quiet center, fine trim, independent axes and fixed throw during a drag',()=>{
  const {point}=pointer();
  for(const h of [480,900,2160]){
    globalThis.innerHeight=h;
    const {dead,radius}=point('down').drag;
    assert.ok(dead>=7&&dead<=11&&radius>dead);
    globalThis.innerHeight=h+220;
    for(let j=0;j<120;j++){
      const p=point('move',Math.sin(j)*6,Math.cos(j*2.1)*6);
      assert.ok(!p.pitch&&!p.roll&&!p.drag.dx&&!p.drag.dy);
    }
    const at=t=>point('move',dead+(radius-dead)*t,5);
    const fine=at(.1),medium=at(.5),full=at(1.05);
    assert.ok(fine.roll>0&&fine.roll<.03&&medium.roll>.31&&medium.roll<.43);
    assert.ok(full.roll===1&&!full.pitch&&full.drag.radius===radius);
    const diagonal=point('move',-radius,radius);
    assert.ok(diagonal.pitch>.7&&diagonal.roll<-.7&&Math.hypot(diagonal.roll,diagonal.pitch)<=1.00001);
    assert.ok(!point('move',-3,4).pitch&&!point('move',-3,4).roll);
    assert.equal(point('cancel').drag,null);
  }
});
test('right drag and L separate looking from steering, stale mouse gestures never steer',()=>{
  const {point,input,press}=pointer();
  const neutral=u=>assert.ok(!u.roll&&!u.pitch&&!u.drag);
  point('down',0,0,2);
  const pan=point('move',160,95,2);neutral(pan);
  assert.ok(pan.looking&&pan.orbitX<0&&pan.orbitY>0);
  assert.ok(!point('up').looking);
  point('down');assert.ok(point('move',90,95).pitch>0);
  press('KeyL');neutral(point('move',90,-120));
  assert.ok(input.poll().orbitY<0);press();neutral(point('move',100,60));
  point('down');point('move',92,76);neutral(point('move',94,74,3));
  assert.ok(point('move',100,112,2).looking);
  assert.ok(!point('lostpointercapture').looking);
  point('down');point('move',91,81);neutral(point('move',91,81,0));
  point('down');point('move',91,81);window.dispatchEvent(new Event('blur'));
  neutral(input.poll());
});
test('held free look can orbit repeatedly with L, right drag, touch or a controller',t=>{
  const pad=standardPad(t);
  for(const hz of [30,60,240])for(const side of [-1,1])for(const mode of ['L','mouse','eye','controller']){
    const {point,input,press}=pointer();
    const eye=element('look'),id=7,far=side>0?1440:0;
    if(mode==='mouse'){
      point('down',0,0,2);
      assert.ok(-side*point('move',side*580,0,2).orbitX>1,'drag past the rear bearing');
      point('move',side*720,0,2);
    }else if(mode==='L'){
      press('KeyL');point('move',side*720);
    }else if(mode==='eye'){
      eye.onpointerdown({pointerId:id,clientX:1380,clientY:150,preventDefault(){}});
      eye.onpointermove({pointerId:id,clientX:far,clientY:150});
    }else pad.axes[2]=side;
    const at=input.poll().orbitX;
    for(let i=0;i<6*hz;i++){
      const u=input.poll(null,1/hz);
      assert.ok(u.looking&&!u.pitch&&!u.roll&&!u.yaw);
      assert.ok(Math.abs(u.orbitX-at+side*.82*(i+1)/hz)<1e-9,mode);
    }
    if(mode==='mouse')point('up');
    else if(mode==='L')press();
    else if(mode==='eye')eye.onpointercancel();
    else pad.axes[2]=0;
    assert.equal(input.poll(null,1/hz).orbitX,0);
    assert.equal(input.poll().looking,false);
  }
});
test('looking away from the edge holds a steady heading until release or loss of focus',()=>{
  const {point,input}=pointer();
  point('down',0,0,2);point('move',720,0,2);
  for(let i=0;i<300;i++)input.poll(null,1/60);
  const heading=point('move',540,0,2).orbitX;
  for(let i=0;i<300;i++)assert.equal(input.poll(null,1/60).orbitX,heading);
  window.dispatchEvent(new Event('blur'));
  assert.equal(input.poll().orbitX,0);
});
test('cockpit and outside views mark identical mouse limits only during a drag',()=>{
  const {point}=pointer();
  const camera=new PerspectiveCamera(60,1.6,1,70000);
  const f=new Flight(missions[5].start,ground,()=>{}),m=sortie(5);
  camera.position.copy(f.pos);camera.quaternion.copy(f.rot);camera.updateMatrixWorld();
  const render=(view,u,hidden=false)=>{
    const arcs=[];
    const c=new Proxy({arc(...args){arcs.push(args)}},{get:(o,k)=>o[k]??(()=>{})});
    drawHud(c,1440,900,f,m,camera,{},view,0,u,hidden,0,true);
    return arcs;
  };
  point('down');
  const u=point('move',60,90);
  const arcs=render(1,u);
  assert.equal(arcs.length,6);assert.equal(arcs[1][2],u.drag.radius);
  assert.ok(arcs.at(-1)[0]>720&&arcs.at(-1)[1]>450);
  for(const view of [0,2])assert.deepEqual(render(view,u).slice(-arcs.length),arcs);
  assert.deepEqual(render(1,u,true),[]);
  assert.deepEqual(render(1,point('up')),[]);
});

test('keyboard and touch pull back to climb, release returns the stick to neutral',()=>{
  const {input,press}=keyboard();
  press('ArrowDown','ArrowRight','KeyW');
  const held=input.poll();
  assert.equal(held.pitch,1);assert.equal(held.roll,1);assert.equal(held.throttle,1);
  press('ArrowUp','ArrowLeft','KeyS');
  const reverse=input.poll();
  assert.equal(reverse.pitch,-1);assert.equal(reverse.roll,-1);assert.equal(reverse.throttle,-1);
  input.set(false);input.set(true);
  assert.equal(input.poll().pitch,0);assert.equal(input.poll().roll,0);
  const pad=element('stick');
  pad.onpointerdown({currentTarget:pad,pointerId:7,clientX:72,clientY:81,preventDefault(){}});
  assert.ok(input.poll().pitch>.79&&input.poll().roll>.59);
  pad.onpointercancel({pointerId:7});
  assert.equal(input.poll().pitch,0);assert.equal(input.poll().roll,0);
});
test('G, Q and X separately request gear, weapon selection and sensor view once per press',()=>{
  const calls=[];
  const {input,press,event}=keyboard({gear:()=>calls.push('gear'),weapon:()=>calls.push('weapon'),
    sensor:()=>calls.push('sensor'),action:()=>assert.fail('A selector fired a weapon')});
  for(const code of ['KeyG','KeyQ','KeyX']){
    press(code);event('keydown',code,true);
    assert.equal(input.poll().yaw,0);
  }
  input.set(false);press();press('KeyG','KeyQ','KeyX');
  assert.deepEqual(calls,['gear','weapon','sensor']);
});
test('A and D command rudder independently of the bank keys',()=>{
  const {input,press}=keyboard();
  for(const [code,arrow,sign] of [['KeyA','ArrowRight',-1],['KeyD','ArrowLeft',1]]){
    press(code);
    assert.equal(input.poll().roll,0);assert.equal(input.poll().yaw,sign);
    press(code,arrow);
    assert.equal(input.poll().roll,-sign);assert.equal(input.poll().yaw,sign);
  }
  press('KeyA','KeyD');assert.equal(input.poll().yaw,0);
});
test('E is a continuous ejection request which clears on release, blur or pause',()=>{
  const {input,press,event}=keyboard();
  press('KeyE');event('keydown','KeyE',true);
  assert.ok(input.poll().ejectHeld&&input.poll().ejectHeld);
  assert.equal(input.poll().yaw,0);
  press();assert.equal(input.poll().ejectHeld,false);
  press('KeyE');event('blur');event('keydown','KeyE',true);
  assert.equal(input.poll().ejectHeld,false);
  press();press('KeyE');input.set(false);input.set(true);
  assert.equal(input.poll().ejectHeld,false);
  window.dispatchEvent(Object.assign(new Event('keydown'),{code:'KeyE',ctrlKey:true}));
  assert.equal(input.poll().ejectHeld,false);
});
test('Space fires once per press, either Ctrl levels and modified shortcuts do not fire',()=>{
  let shots=0;
  const {input,press,event}=keyboard({action:()=>shots++});
  press('Space');event('keydown','Space',true);
  assert.equal(shots,1);assert.ok(!input.poll().level);press();
  for(const code of ['ControlLeft','ControlRight']){
    window.dispatchEvent(Object.assign(new Event('keydown'),{code,ctrlKey:true}));
    assert.equal(input.poll().level,1);
    window.dispatchEvent(Object.assign(new Event('keydown'),{code:'KeyX',ctrlKey:true}));
    assert.equal(shots,1);event('keyup',code);assert.ok(!input.poll().level);
  }
  press('Space');assert.equal(shots,2);
});
function standardPad(t){
  const originalNav=Object.getOwnPropertyDescriptor(globalThis,'navigator');
  t.after(()=>{
    if(originalNav)Object.defineProperty(globalThis,'navigator',originalNav);
    else delete globalThis.navigator;
  });
  const pad={connected:true,mapping:'standard',axes:[.09,-.09,0,0],
    buttons:Array.from({length:16},()=>({pressed:false}))};
  Object.defineProperty(globalThis,'navigator',{configurable:true,value:{getGamepads:()=>[null,pad]}});
  return pad;
}
test('reload and target switching stay independent on keyboard, touch and controller',t=>{
  const pad=standardPad(t),calls=[];
  const {input,event,press}=keyboard({reload:()=>calls.push('reload'),switchTarget:()=>calls.push('target')});
  press('KeyR');event('keydown','KeyR',true);press('KeyT');press();
  for(const modifier of ['ctrlKey','metaKey','altKey']){
    window.dispatchEvent(Object.assign(new Event('keydown'),{code:'KeyR',[modifier]:true}));
  }
  element('reload').onclick();element('nextTarget').onclick();
  pad.buttons[15].pressed=true;input.poll();input.poll();
  pad.buttons[11].pressed=true;input.poll();
  input.set(false);press('KeyR');element('reload').onclick();
  assert.deepEqual(calls,['reload','target','reload','target','reload','target']);
});

test('standard controller uses View for mission actions, X for map, and releases cleanly on disconnect',t=>{
  const pad=standardPad(t);
  const calls=[];
  const {input}=keyboard({action:()=>calls.push('act'),showMap:()=>calls.push('map'),gear:()=>calls.push('gear')});
  assert.equal(input.poll().pitch,0);assert.equal(input.poll().roll,0);
  pad.axes=[1,1,1,-1];
  for(const i of [8,7,5,12])pad.buttons[i].pressed=true;
  const u=input.poll();
  assert.ok(u.gamepad&&u.burner&&u.yaw===1&&u.throttle===1);
  assert.deepEqual([u.roll,u.pitch,u.orbitX,u.orbitY],[1,1,-1,-1]);
  input.poll();
  pad.buttons[8].pressed=false;pad.buttons[2].pressed=true;input.poll();
  pad.buttons[8].pressed=true;pad.buttons[1].pressed=true;input.poll();
  assert.deepEqual(calls,['act','map','act','gear']);
  pad.connected=false;
  const neutral=input.poll();
  assert.ok(!neutral.gamepad&&!neutral.burner&&!neutral.throttle&&!neutral.pitch&&!neutral.roll&&!neutral.yaw);
});

function fly(id,command,seconds=241,difficulty=1){
  const sounds=[],launches=[],play=name=>sounds.push(name),toast=()=>{};
  const f=new Flight(missions[id].start,ground,play),m=sortie(id,{difficulty});
  attach(f,m);
  const {press,input}=keyboard({
    gear(){if(!f.grounded)f.toggleGear()},
    action(){if(m.button&&!f.crashed)m.action=true}
  });
  tick(f,m,0,play,toast,ground);
  let bank=0,clearance=Infinity;
  for(let i=0;i<seconds*60&&!f.failure&&!m.done;i++){
    // Sample commands at 6 Hz. Touch and gamepad pilots return no keys.
    if(i%10===0)press(...command(f,m));
    const u=input.poll();
    for(let step=0;step<2&&!f.failure;step++)f.step(1/120,u,settings.assist,0);
    tick(f,m,1/60,play,toast,ground);
    // Keep the actual missile after it leaves the active list. A drone
    // hitting the terrain or jet can also complete the mission.
    if(id===5&&m.rockets.length&&launches.at(-1)?.shot!==m.rockets[0]){
      launches.push({shot:m.rockets[0],time:f.time,station:m.station});
    }
    bank=Math.max(bank,Math.abs(f.bank));
    clearance=Math.min(clearance,f.agl);
  }
  return {f,m,sounds,bank,clearance,launches};
}

function flyPad(pad,f,cue,fire){
  const u=passPilot(f,cue);
  // passPilot's analog roll requests a bank angle with assist on. On the
  // default settings, move the stick to roll in, then counter the roll rate.
  const x=cue.lead?clamp((1.19*u.roll-f.bank-.34*f.roll)*1.7,-1,1):0;
  const y=clamp(2*(u.pitch||0),-1,1);
  const reach=Math.max(1,Math.hypot(x,y));
  pad.axes[0]=x/reach;pad.axes[1]=y/reach;
  pad.buttons[12].pressed=u.throttle>0;
  pad.buttons[13].pressed=u.throttle<0;
  pad.buttons[6].pressed=!!u.brake;
  pad.buttons[7].pressed=!!u.burner;
  pad.buttons[8].pressed=fire;
  return [];
}

// Delays are measured in 1/6 s command intervals. React to the displayed
// speed cue and the fire indicator, with no knowledge of the next dodge.
function pursue(pad,brakeDelay,fireDelay,skipFirst=false){
  let samples=0,goal=0,locks=0,held=0;
  const exits=[];
  const result=fly(5,(f,m)=>{
    if(!m.bend){
      if(goal&&goal<300)exits.push({goal,speed:f.ias});
      samples=goal=0;
    }
    if(m.brakeCue&&m.text===m.brakeCue&&++samples>brakeDelay)goal=m.bend;
    const cue={id:m.id,lead:m.lead,bend:goal,brakeCue:goal&&m.brakeCue};
    if(m.ready&&!held)locks++;
    held=m.ready?held+1:0;
    // Save the last round for the exit. The delayed scenario waits
    // through the first three hairpins before taking its first shot.
    const range=m.station/m.total;
    const free=(!skipFirst||locks>1&&range>.65)&&(m.loadout.missiles>1||range>.79);
    const fire=held===fireDelay+1&&free;
    return pad?flyPad(pad,f,cue,fire):passPilot(f,cue,true,fire);
  });
  const {m,launches}=result;
  assert.equal(launches.length,m.shots);
  assert.equal(m.loadout.missiles,4-m.shots);
  for(const [i,launch] of launches.entries()){
    assert.ok(launch.station>=0&&launch.station<m.total);
    if(i)assert.ok(launch.time-launches[i-1].time>=4-1e-6,'fired during cooldown');
  }
  return {...result,exits};
}

for(const device of ['keyboard','gamepad']){
  test('Glacier Pursuit on '+device+' allows delayed braking and a second lock',t=>{
    // Allow half a second to brake. Let the first lock expire, then
    // tap Space or View a third of a second after each fresh lock.
    const pad=device==='gamepad'&&standardPad(t);
    const {f,m,clearance,sounds,launches,exits}=pursue(pad,3,2,true);
    assert.ok(!f.failure&&m.done,f.failure||m.text);
    assert.ok(exits.length>=3&&clearance>30&&!f.losses);
    for(const {goal,speed} of exits)assert.ok(speed<=goal+12,'exited a '+goal+' kt switchback at '+Math.round(speed)+' kt');
    assert.ok(m.droneKill&&m.hit&&launches.at(-1).shot.result==='hit');
    assert.ok(sounds.filter(name=>name==='locked').length>=2);
  });

  test('Glacier Pursuit on '+device+' punishes holding straightaway speed in the bends',t=>{
    const pad=device==='gamepad'&&standardPad(t);
    const {f,m}=fly(5,(f,m)=>{
      // Steer for the same marker, ignoring only the bend speed and brake cue.
      const cue={id:m.id,lead:m.lead};
      return pad?flyPad(pad,f,cue,false):passPilot(f,cue,true,false);
    });
    assert.ok(f.failure&&!m.done&&m.station<m.total*.5,'made it through the tight bends at 500 kt');
  });
}

test('Glacier Pursuit launch timing sweep measures direct hits per shot',t=>{
  // 48 deterministic sorties, equally weighted across devices and reaction
  // delays. Count every launch, including retries, until the flight ends.
  const pad=standardPad(t);
  let hits=0,shots=0,wins=0,empty=0,early=0,earlyHits=0,late=0,lateHits=0;
  for(const connected of [false,true]){
    pad.connected=connected;
    for(let brake=1;brake<=4;brake++)for(let fire=1;fire<=6;fire++){
      const {m,launches}=pursue(connected&&pad,brake,fire);
      hits+=launches.filter(({shot})=>shot.result==='hit').length;
      for(const {shot,station} of launches){
        if(station<m.total*.25){early++;if(shot.result==='hit')earlyHits++}
        if(station>m.total*.75){late++;if(shot.result==='hit')lateHits++}
      }
      shots+=m.shots;
      if(m.done)wins++;
      if(!m.loadout.missiles)empty++;
    }
  }
  const rate=hits/shots;
  t.diagnostic(hits+'/'+shots+' missiles hit ('+(rate*100).toFixed(1)+'%), '+wins+'/48 missions won, '+empty+' flights used all four missiles');
  assert.ok(empty>0,'no opportunity to use the fourth missile');
  t.diagnostic('First quarter '+earlyHits+'/'+early+', final quarter '+lateHits+'/'+late);
  assert.ok(early>=24&&late>=6,'sample both the opening and the endgame');
  assert.ok(earlyHits/early<.25&&lateHits/late>.5,'the initial dodges should weaken as the chase progresses');
});

test('Glacier Pursuit drone can stay ahead of sustained burner between braking cues',()=>{
  let closest=Infinity,fastest=0,boost=0;
  const {f,m}=fly(5,(f,m)=>{
    const command=passPilot(f,m,true,false);
    // Disregard the nominal cruise speed, run afterburner through every
    // straight and deliberately hold fire all the way to the end.
    if(!m.bend&&!command.includes('KeyB')){command.push('ShiftLeft');boost++}
    closest=Math.min(closest,m.advance-m.station);
    fastest=Math.max(fastest,f.ias);
    return command;
  });
  assert.match(f.failure,/drone escaped/);
  assert.ok(!m.shots&&m.tracking>=80&&boost/6>60&&fastest>550);
  assert.ok(closest>180&&closest<800);
});

test('releasing bank holds the turn until the pilot uses Ctrl to recover',()=>{
  let coast;
  const {f,bank}=fly(0,f=>{
    if(f.time<.45)return ['ArrowRight'];
    if(f.time<2)return [];
    coast??=f.bank;
    return ['ControlRight'];
  },7);
  assert.ok(!f.failure&&bank>65*RAD&&coast>60*RAD);
  assert.ok(Math.abs(f.bank)<RAD&&Math.abs(f.elevation)<RAD);
});

test('phone controls can land the offset approach with coarse stick movements and BRK alone',()=>{
  let held=false,braking=false;
  const {f,m,bank}=fly(4,(f,m)=>{
    const pad=element('stick');
    if(f.grounded){
      if(!braking){
        pad.onpointerup({pointerId:1});
        element('brake').onpointerdown({pointerId:2,preventDefault(){}});
        braking=true;
      }
      return [];
    }
    // No rudder buttons on touch. Bank toward the centre line in 9 px steps.
    const error=clamp((m.target.x-f.pos.x)*.001,-.15,.15)-f.heading;
    const roll=clamp(error*2.55,-.35,.35)-f.bank-.34*f.roll;
    const x=9*clamp(Math.round(roll*10),-5,5);
    const y=f.agl<7&&f.climb< -3.65&&f.pitch<.1?45:0;
    const event={currentTarget:pad,pointerId:1,clientX:45+x,clientY:45+y,preventDefault(){}};
    if(held)pad.onpointermove(event);else pad.onpointerdown(event);
    held=true;
    return [];
  },120);
  assert.ok(!f.failure&&m.done&&braking&&f.grounded&&f.surface==='runway'&&f.speed<2);
  assert.ok(bank>10*RAD&&f.landRate<4&&Math.abs(f.pos.x-2000)<20);
});

function guide(f,m,act){
  if(m.id===8||m.id===5)return passPilot(f,m,true,act);
  if(m.id===1)return ['ShiftLeft',f.grounded?f.ias>=145&&'ArrowDown':f.elevation<.207&&'ArrowDown',
    !f.grounded&&f.gearTarget&&'KeyG',f.alt*FT>10000&&'ControlLeft'];
  if(m.id===4){
    if(f.grounded)return ['KeyB'];
    const error=clamp((m.target.x-f.pos.x)*.001,-.15,.15)-f.heading-.02*f.yaw;
    return [Math.abs(error)>.014&&(error>0?'KeyD':'KeyA'),
      f.agl<7&&f.climb< -3.65&&f.pitch<.1&&'ArrowDown'];
  }
  // Turn toward the current marker using bank alone. Allow for stick lag
  // before tapping the opposite arrow. Hold a broad altitude band per stage.
  const p=m.target;
  const error=p?Math.atan2(p.x-f.pos.x,f.pos.z-p.z)-f.heading:0;
  // The release bar leads a moving ship. Make the last heading corrections
  // from that cue and fly straight when passing overhead.
  const command=m.drop ? .39*m.drop.steer :
    m.bomb&&m.bomb.time-m.bomb.age<2?0:2.24*Math.atan2(Math.sin(error),Math.cos(error));
  const bank=clamp(command,-1.15,1.15);
  const roll=bank-f.bank-.34*f.roll;
  const height=m.id===6?(!m.phase?98:m.index<3?516:131):m.id===7?(m.phase?(m.index===1?600:335):90):
    m.id===3||m.id===2?p.y:540;
  // The identification pass needs speed control too. Close with Shift,
  // then slow down inside the sight range instead of overtaking the contact.
  const distance=m.id===3?f.pos.distanceTo(p):0;
  const speedKey=m.id===3&&(distance>2300&&f.speed<280?'ShiftLeft':distance<1350&&f.speed>179&&'KeyB');
  const path=clamp((height-f.alt)*.0016,-.18,.18);
  const pitch=path-f.elevation-.045*f.pitch-.006*(f.g-1)+.026*f.bank*f.bank;
  return [Math.abs(roll)>.26&&(roll>0?'ArrowRight':'ArrowLeft'),
    Math.abs(pitch)>.036&&(pitch>0?'ArrowDown':'ArrowUp'),speedKey,act&&'Space'];
}

// The real chase HUD draws once after mission completion, before the debrief.
// Use the touch layout to exercise gate projection without a DOM minimap.
function finalFrame(f,m){
  const camera=new PerspectiveCamera(60,16/9,1,70000);
  camera.position.copy(f.pos).addScaledVector(f.forward,-30);
  camera.quaternion.copy(f.rot);camera.updateMatrixWorld();
  const draw=(...args)=>assert.ok(args.every(x=>typeof x!=='number'||Number.isFinite(x)));
  const context=new Proxy({},{get:(obj,key)=>obj[key]??draw});
  drawHud(context,1024,576,f,m,camera,{},0,0,{},false,0,true);
}
// The three imaging-pod sorties have a dedicated pilot in strike-campaign.mjs.
for(let id=1;id<=8;id++){
  test(missions[id].name+' requires pilot input and is winnable with default keys',()=>{
    const idle=fly(id,()=>[]);
    assert.ok(!idle.m.done,'hands-off flight completed '+missions[id].name);
    // React to short drone locks in half a second. Allow two seconds
    // for the other missions, including both release cues.
    let available;
    const {f,m,sounds,bank,clearance}=fly(id,(f,m)=>{
      const canAct=m.button==='Arm'?m.phase:m.button&&m.ready&&!m.active;
      if(canAct)available??=f.time;else available=undefined;
      const saveLast=id===5&&m.loadout.missiles===1&&m.station<m.total*.79;
      return guide(f,m,!saveLast&&canAct&&f.time-available>=(id===5?.5:2));
    });
    assert.ok(!f.failure,f.failure);
    assert.ok(m.done,'timed out at '+m.text);
    assert.doesNotThrow(()=>finalFrame(f,m),'HUD could not render the final frame');
    assert.ok(f.losses===0&&!f.crashed);
    if(id===1)assert.ok(f.gear===0&&f.alt*FT>=10000&&f.mach>=1&&m.hold>=8&&sounds.includes('boom'));
    else if(id===4)assert.ok(f.grounded&&f.landRate<4&&f.speed<2&&f.surface==='runway'&&Math.abs(f.heading)<2*RAD);
    else assert.ok(clearance>30&&bank>10*RAD);
    if(id===2||id===8)assert.equal(m.index,m.path.length);
    if(id===3)assert.ok(m.silhouette&&m.lock>=5&&bank>30*RAD&&f.time<120);
    if(id===5)assert.ok(m.droneKill&&m.hit&&m.shots>0&&m.loadout.missiles===4-m.shots);
    if(id===6)assert.ok(m.data>=3&&m.track>=10&&m.index===6);
    if(id===7)assert.ok(m.shots===2&&m.secondHold>=10&&m.ships.every(s=>s.disabled));
  });
}

test('Visual Contact is flyable with the same keyboard strategy on all four tiers',()=>{
  for(let tier=0;tier<4;tier++){
    const {m,f}=fly(3,(f,m)=>guide(f,m,false),121,tier);
    assert.ok(m.silhouette&&m.done&&m.lock>=5&&!f.failure,'tier '+tier+' '+m.text);
  }
});
