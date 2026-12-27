import {createTilt} from './tilt.js';
import {clamp} from './flight.js';
// Suppress each axis separately so an almost vertical pull doesn't roll
// the aircraft. The zero slope at the edge of the dead zone gives fine
// trim control. Flight.step already damps the stick in simulation time.
const mouseAxis=(pixels,dead,radius)=>Math.sign(pixels)*clamp((Math.abs(pixels)-dead)/(radius-dead));
function response(v){
  const a=Math.abs(v);
  return v*a*(2-a);
}
const keyMap=['ArrowUp','ArrowDown','ArrowRight','ArrowLeft','KeyW','KeyS','KeyA','KeyD','KeyQ','KeyE','KeyB','KeyX','KeyJ','KeyR','KeyT','KeyC','KeyH','KeyL','KeyG','ShiftLeft','ShiftRight','Space','ControlLeft','ControlRight'];
export function controls(api,settings){
  const keys=new Set(),taps=new Map(),$=id=>document.getElementById(id);
  let enabled=false,stick=null,look=null;
  let x=0,y=0,horiz=0,vert=0,gamepad=false,previous=[];
  const pad=$('stick'),dot=pad.firstElementChild;
  const wheels=document.querySelector('[data-tap=gear]'),burner=document.querySelector('[data-act=burner]');
  // The DOM owns the safe area. Read it only at startup and after a screen
  // change, so the canvas HUD can share its edges without a per-frame reflow.
  let bounds;
  function touchBounds(){
    if(!settings.touch||!window.getComputedStyle)return;
    if(bounds)return bounds;
    const style=window.getComputedStyle($('flight'));
    const nav=$('pause').parentElement.getBoundingClientRect();
    const lever=wheels.getBoundingClientRect(),key=burner.getBoundingClientRect();
    if(!lever.width||!key.height||!nav.width)return;
    return bounds={left:parseFloat(style.paddingLeft),right:parseFloat(style.paddingRight),
      top:parseFloat(style.paddingTop),bottom:parseFloat(style.paddingBottom),
      nav:nav.width,bar:nav.height,key:key.height,stack:innerHeight-lever.top,
      columns:innerWidth-lever.left-parseFloat(style.paddingRight)};
  }
  window.addEventListener('resize',()=>{bounds=null});
  function sync(f){
    if(!settings.touch)return;
    const gear=f.gear===1?'true':f.gear>0||f.gearTarget?'mixed':'false';
    if(wheels.getAttribute('aria-pressed')!==gear){
      wheels.setAttribute('aria-pressed',gear);
      wheels.lastElementChild.textContent=gear==='mixed'?'…':gear==='true'?'DOWN':'UP';
    }
    burner.classList.toggle('burning',f.burner>.1);
  }
  const gear=()=>api.gear();
  const tilt=createTilt(),phone=$('tilt'),joystick=$('joystick');
  let keyboardLook=false,request=null;
  function tiltUI(){
    if(tilt.active&&stick?.pad)release();
    joystick.setAttribute('aria-pressed',String(!tilt.active));
    phone.setAttribute('aria-pressed',String(tilt.active));
    phone.setAttribute('aria-busy',String(!!request));
    phone.lastElementChild.textContent=request?'Waiting…':'Phone tilt';
    $('center').hidden=!tilt.active;
    $('stick').hidden=tilt.active;
  }
  function disableTilt(){request=null;tilt.disable();tiltUI()}
  joystick.onclick=()=>{
    if(!request&&!tilt.active)return;
    disableTilt();api.toast('Joystick steering');
  };
  phone.onclick=async()=>{
    if(request||tilt.active)return;
    const pending=request=tilt.enable();
    tiltUI();
    const ok=await pending;
    // A tap on Joystick can cancel a pending sensor permission request.
    if(request!==pending)return;
    request=null;tiltUI();
    api.toast(ok?'Tilt enabled  ·  Tap Center to recalibrate':tilt.message,ok?3:5);
  };
  $('center').onclick=()=>{tilt.recenter();api.toast('Tilt centered')};
  const eye=$('look');
  const eyeEnd=()=>{look=null;horiz=vert=0;eye.classList.remove('active')};
  const release=()=>{stick=null;x=y=0;dot.style.transform='';pad.classList.remove('engaged')};
  eye.onpointerdown=e=>{
    e.preventDefault();eye.setPointerCapture(e.pointerId);
    eye.classList.add('active');look={x:e.clientX,y:e.clientY,id:e.pointerId,eye:true};
  };
  eye.onpointermove=e=>{if(look?.eye)move(e)};
  eye.onlostpointercapture=eye.onpointerup=eye.onpointercancel=eyeEnd;
  window.addEventListener('pointermove',e=>{
    if(!enabled||!keyboardLook||e.pointerType==='touch')return;
    horiz=mouseAxis(e.clientX-innerWidth/2,6,innerWidth/2);
    vert=mouseAxis(e.clientY-innerHeight/2,6,innerHeight/2);
  });
  $('dropTanks').onclick=api.drop;
  $('nextTarget').onclick=api.switchTarget;
  $('reload').onclick=()=>{if(enabled)api.reload()};
  $('weapon').onclick=api.weapon;
  // A press still fires exactly once. Keep the hold independent of the
  // button's visibility, since the release cue disappears after firing.
  const trigger=$('trigger');
  let firingPointer=null;
  trigger.onpointerdown=e=>{
    if(!enabled||firingPointer!==null||e.button>0)return;
    e.preventDefault();
    firingPointer=e.pointerId;
    trigger.setPointerCapture(e.pointerId);
    api.action();
  };
  const lift=e=>{if(e.pointerId===firingPointer)firingPointer=null};
  window.addEventListener('pointerup',lift,true);
  window.addEventListener('pointercancel',lift,true);
  trigger.onclick=e=>{if(enabled&&!e?.detail)api.action()};
  const press={Space:api.action,KeyX:api.weapon,KeyJ:api.drop,KeyR:api.reload,KeyT:api.switchTarget,KeyG:gear,KeyC:api.cycle,KeyH:api.hud};
  const unit=n=>clamp(n,-1,1);
  window.addEventListener('keydown',e=>{
    if(!enabled||document.activeElement?.closest?.('.flightChat'))return;
    const online=$('flight')?.classList?.contains?.('online');
    const code=online&&e.code==='KeyY'?'KeyT':e.code;
    if(online&&e.code==='KeyT'||!keyMap.includes(code)||e.metaKey||e.altKey||e.ctrlKey&&!e.code.startsWith('Control'))return;
    e.preventDefault();
    if(e.repeat)return;
    keys.add(e.code);
    if(e.code==='KeyL'){
      if(stick?.mouse)release();
      keyboardLook=true;eye.classList.add('active');
    }
    press[code]?.();
  });
  window.addEventListener('keyup',e=>{keys.delete(e.code);if(e.code==='KeyL'){keyboardLook=false;eyeEnd()}});
  function reset(){
    firingPointer=null;keyboardLook=false;eyeEnd();keys.clear();taps.clear();release();
    document.querySelectorAll('[data-act].active').forEach(e=>e.classList.remove('active'));
  }
  window.addEventListener('blur',reset);
  window.addEventListener('focusin',e=>{if(e.target.closest?.('.flightChat'))reset()});
  function move(e){
    if(!enabled)return;
    if(stick?.id===e.pointerId){
      const dx=e.clientX-stick.x,dy=e.clientY-stick.y;
      if(stick.mouse){
        // A mouse keeps the same pointer ID across button changes. Don't
        // steer through a right drag, or keep flying on a missed release.
        if(e.buttons!=null&&((e.buttons&3)!==1)){
          if(e.buttons&2)look={id:e.pointerId,mouse:true,x:e.clientX,y:e.clientY};
          release();return;
        }
        const {dead,radius}=stick;
        const rx=mouseAxis(dx,dead,radius),ry=mouseAxis(dy,dead,radius);
        const reach=Math.max(1,Math.hypot(rx,ry));
        stick.dx=rx/reach;stick.dy=ry/reach;
        const roll=response(rx),down=response(ry),scale=Math.max(1,Math.hypot(roll,down));
        x=roll/scale;y=down/scale;
      }else{
        const scale=Math.max(stick.radius,Math.hypot(dx,dy));
        x=dx/scale;y=dy/scale;
        if(stick.pad)dot.style.transform='translate('+x*stick.travel+'px,'+y*stick.travel+'px)';
      }
    }else if(look?.id===e.pointerId){
      if(look.eye){
        const dx=e.clientX-look.x,dy=e.clientY-look.y;
        // The eye control is near a corner. Use the travel available on
        // each side of the initial press so either wing is reachable.
        const spanX=Math.min(innerWidth*.3,265,.91*(dx>0?innerWidth-look.x:look.x));
        const spanY=Math.min(innerHeight*.4,240,.91*(dy>0?innerHeight-look.y:look.y));
        horiz=unit(dx/Math.max(20,spanX));vert=unit(dy/Math.max(18,spanY));
      }else if(look.mouse){
        if(e.buttons!=null&&!(e.buttons&2)){eyeEnd();return}
        horiz=mouseAxis(e.clientX-look.x,5,Math.min(innerWidth*.36,316));
        vert=mouseAxis(e.clientY-look.y,5,222);
      }else{
        horiz=unit((e.clientX-look.x)/Math.min(innerWidth*.36,316));vert=unit((e.clientY-look.y)/222);
      }
    }
  }
  function start(e){
    if(!enabled)return;
    const onPad=e.currentTarget===pad;
    const mouse=!onPad&&e.pointerType!=='touch'&&e.pointerType!=='pen';
    if(mouse&&(keyboardLook||e.button===1||e.button>2))return;
    if(onPad&&stick?.pad)return;
    const rect=e.currentTarget.getBoundingClientRect();
    const base={id:e.pointerId,pad:onPad,mouse,x:onPad?rect.left+rect.width/2:e.clientX,y:onPad?rect.top+rect.height/2:e.clientY};
    if(e.button===2 || (!onPad && e.pointerType==='touch' && stick)){
      if(mouse&&stick?.mouse)release();
      look=base;
    }else{
      if(mouse&&look?.mouse)eyeEnd();
      // Freeze travel in CSS pixels for the whole gesture, including camera
      // changes and dynamic resolution changes. Touch keeps its own travel.
      const radius=onPad?Math.max(45,rect.width*.36):mouse?clamp(Math.min(innerWidth,innerHeight)*.17,96,156):Math.min(114,innerHeight*.21);
      stick={...base,radius,dead:mouse?clamp(radius*.072,7,11):0};
      if(onPad){stick.travel=rect.width*.29;pad.classList.add('engaged')}
    }
    e.currentTarget.setPointerCapture(e.pointerId);move(e);
    e.preventDefault();
  }
  function end(e){
    if(e.pointerId===stick?.id)release();
    if(e.pointerId===look?.id){look=null;horiz=vert=0}
  }
  for(const k of ['world','stick']){
    const el=$(k);el.onpointerdown=start;el.onpointermove=move;el.onlostpointercapture=end;el.onpointerup=end;el.onpointercancel=end;
    el.oncontextmenu=e=>e.preventDefault();
  }
  $('world').addEventListener('wheel',e=>{
    if(!enabled)return;e.preventDefault();api.throttle(-Math.sign(e.deltaY)*.045)
  },{passive:false});
  for(const button of document.querySelectorAll('[data-act]')){
    const key=button.dataset.act;
    button.onpointerdown=e=>{
      e.preventDefault();
      if(!enabled||taps.has(key))return;
      button.setPointerCapture(e.pointerId);taps.set(key,e.pointerId);button.classList.add('active');
    };
    button.onlostpointercapture=button.onpointerup=button.onpointercancel=e=>{
      if(taps.get(key)!==e.pointerId)return;
      taps.delete(key);button.classList.remove('active');
    };
  }
  wheels.onclick=gear;
  const deadzone=v=>Math.sign(v||0)*Math.pow(clamp((Math.abs(v||0)-.1)/.9),1.4);
  const has=k=>Number(keys.has(k));
  const poll=()=>{
    const typing=!!document.activeElement?.closest?.('.flightChat');
    let pad;
    try{pad=Array.from(navigator.getGamepads?.()||[]).find(p=>p?.connected&&p.mapping==='standard')}catch{}
    gamepad=!!pad;
    const b=i=>pad?.buttons[i]?.pressed?1:0;
    for(const [i,fn] of [[10,api.drop],[11,api.switchTarget],[15,api.reload],[8,api.action],[1,gear],[2,api.showMap],[3,api.cycle],[9,api.pause]]){
      if(!typing&&b(i)&&!previous[i])fn();
      previous[i]=b(i);
    }
    if(typing)return {pitch:0,roll:0,yaw:0,throttle:0,burner:0,brake:0,level:0,fireHeld:false,
      orbitX:0,orbitY:0,looking:false,drag:null,gamepad,bounds:touchBounds()};
    const ax=i=>deadzone(pad?.axes[i]);
    const motion=tilt.read();
    const free=keyboardLook||look?.eye||!!look;
    // Positive screen Y is down, exactly like ArrowDown. Apply the pitch
    // preference once to all screen controls, in every camera.
    const down=has('ArrowDown')-has('ArrowUp')+y;
    return {
      // Screen-space axis directions for the stabilized imaging pod.
      slewX:unit(has('ArrowRight')+has('KeyD')-has('ArrowLeft')-has('KeyA')+x+ax(0)),
      slewY:unit(down+ax(1)),
      fireHeld:keys.has('Space')||firingPointer!==null||!!b(8),
      pitch:unit((settings.invert?down:-down)+ax(1)+motion.pitch),
      roll:unit(has('ArrowRight')+has('KeyD')-has('ArrowLeft')-has('KeyA')+x+ax(0)+motion.roll),
      yaw:unit(has('KeyE')-has('KeyQ')+b(5)-b(4)),
      throttle:unit(has('KeyW')-has('KeyS')+taps.has('faster')-taps.has('slower')+b(12)-b(13)),
      burner:b(7)||has('ShiftLeft')||has('ShiftRight')||taps.has('burner'),
      brake:b(6)||has('KeyB')||taps.has('brake'),level:b(0)||has('ControlLeft')||has('ControlRight')||taps.has('level'),
      orbitX:unit((free?-1:1)*horiz-ax(2)),orbitY:unit(vert+ax(3)),looking:!!look||keyboardLook,
      drag:stick&&!stick.pad?{x:stick.x,y:stick.y,dx:stick.dx??x,dy:stick.dy??y,
        radius:stick.radius,dead:stick.dead}:null,gamepad,bounds:touchBounds()
    };
  };
  return {poll,sync,disableTilt,set(on){reset();bounds=null;enabled=on}};
}
