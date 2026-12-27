import {frameCadence,flightRates} from './instrumentation.js';
import {preparing} from './assets.js';
import {Flight,clamp,damp,DEG,FT,towHoldSeconds} from './flight.js';
import {makeGraphics} from './visuals.js';
import {ground,resetTerrain} from './terrain.js';
import {resetWorld} from './worldDamage.js';
import {resetScenery} from './settlements.js';
import {missions,locations,sortie,tick} from './missions.js';
import {blendWeather,weather} from './atmosphere.js';
import {drawHud} from './hud.js';
import {drawMap,warmChart} from './chart.js';
import {recorder} from './recorder.js';
import {highlights,playMissionFilm} from './mission-film.js';
import {portrait,titleShot,previewMission,drawTitleFrame} from './portrait.js';
import {flightReview} from './review.js';
import {controls} from './inputs.js';
import {createFormation} from './formation.js';
import {createWeaponCamera} from './weapon-camera.js';
import {weaponAssist} from './weapon-assist.js';
import {reloadWeapons,showReload} from './reload.js';
import {attach,jettison,weaponCode,presets} from './payload.js';
import {mobileQuality} from './mobile-quality.js';
import {startupProfile} from './profile.js';
import {flightAnalytics} from './flight-analytics.js';
import {createImpactAudio} from './impact-audio.js';
import {updateBattleHud} from './battle-hud.js';
import {coastalContact} from './vessels.js';
import {beginRescue,stepRescue} from './rescue.js';
import {drawRescueHud} from './rescue-hud.js';
import {sampleSortie} from './commendations.js';
import {strikeControls,toggleStrikeView} from './strike-optics.js';
import {beginCombat,combat,finishCombat} from './ga-combat.js';

const $=id=>document.getElementById(id);
export async function createGame({settings,sound,pause:pauseMenu,result,showMap}){
  // makeGraphics creates the WebGL context synchronously, then yields
  // before choosing the compact aircraft and cockpit texture sizes.
  const canvas=$('world'),loading=makeGraphics(canvas,settings);
  const autoProfile=startupProfile(canvas,settings);
  const sizing=mobileQuality(settings,autoProfile);
  const graphics=await loading;
  const hud=$('hud'),c=hud.getContext('2d');
  const deckGuide=$('deckGuide');
  let touch=settings.touch;
  document.body.classList.toggle('touchDevice',touch);
  function touchControls(){
    touch=settings.touch;
    document.body.classList.toggle('touchDevice',touch);
    if(!touch)input.disableTilt();
  }
  const cadence=frameCadence(),watch=createWeaponCamera(ground,settings);
  const impactAudio=createImpactAudio(watch,sound.play);
  let net=null,formation=null;
  let f,m,w,view=0,last=0,notification=0,run=false,staged=false,hide=false,raf=0,paused=true;
  let flash=0,thunderAt=0,nextFlash=10;
  const flights=flightAnalytics();
  function endFlight(reason){
    if(!flights.active)return;
    const result=reason==='complete'||reason==='restart'?reason:reason==='failed'||reason==='crash'?'failure':'exit';
    finishCombat(m,result);
    flights.end(reason);
  }
  const play=(name,index,side)=>{
    // The receiver handles hostile tracking and launch continuously. Do
    // not layer the generic three-beep caution over those same events.
    if(name==='alert'&&m?.sandbox&&(m.incoming||m.threat>=.32))return;
    if(!impactAudio.capture(name,index,side))sound.play(name,index,side);
  };
  const toast=(text,seconds=2)=>{
    $('notice').textContent=text;notification=f.time+seconds;
  };
  function change(v){
    if(f?.crashed||watch.active)return;
    if(v!==view)flights.camera(v);
    view=v;toast(['Chase camera','Cockpit','Wide chase'][v],1.15);
  }
  const cycle=()=>change((view+1)%3);
  function gear(){
    if(f.crashed||m.strike?.optics)return;
    if(f.grounded||f.settling)return toast('Weight on wheels');
    f.toggleGear();flights.gear(f.gearTarget);toast(f.gearTarget?'Gear down':'Gear up',1.5)
  }
  const input=controls({cycle,gear,toast,
    drop(){
      if(!run||f.crashed||m.strike?.optics)return;
      if(jettison(f)){flights.jettison();toast('Tanks away  ·  Internal fuel only');play('gear')}
      else toast(f.grounded?'Drop tanks once airborne':'No external tanks');
    },
    reload(){if(run&&!watch.active&&reloadWeapons(f,m,play,toast))flights.resupply('manual')},
    switchTarget(){if(run&&!watch.active&&m.sandbox)m.switchTarget=true},
    weapon(){
      if(!run||f.crashed||m.online&&!m.battle||watch.active)return;
      if(toggleStrikeView(m))return;
      if(m.id===0)m.chooseWeapon=true;
      else toast('Mission equipment assigned',1.2);
    },
    action(){if((m.button||m.freeAim||m.chooseWeapon||m.battle)&&!f.crashed&&!watch.active)m.action=true},hud(){hide=!hide;ui()},throttle:n=>f.lever=clamp(f.lever+n),pause:pauseMenu,showMap},settings);
  function resize(){
    graphics.resize(sizing.layout(innerWidth,innerHeight,devicePixelRatio||1));
    const dpr=Math.min(2,devicePixelRatio||1);
    hud.width=Math.round(innerWidth*dpr);hud.height=Math.round(innerHeight*dpr);
    c.setTransform(dpr,0,0,dpr,0,0);
    if(staged)render(0,center);
  }
  window.addEventListener('resize',resize);resize();
  // Compile the actual forward, reflection and exterior passes before
  // control is handed to the player. First camera change is now a view
  // change with the same textures and programs already resident on the GPU.
  await preparing('Warming cockpit lighting');
  const sample=new Flight(missions[0].start,ground,()=>{}),check=sortie(0),sky=weather(settings.weather);
  attach(sample,check,settings.loadout);
  const center={orbitX:0,orbitY:0};
  graphics.draw(sample,check,center,0,1,sky,0);
  await preparing('Checking exterior cameras');
  sample.time+=1/60;
  graphics.draw(sample,check,center,1/60,0,sky,0);
  if(sizing.enabled()&&!document.hidden){
    await preparing('Testing graphics on this screen');
    const frameTime=()=>new Promise(resolve=>requestAnimationFrame(resolve));
    const times=[],idle=[];
    let previous=await frameTime();
    // Usually one idle interval is enough to rule out a 30 Hz cap.
    for(let i=0;i<6&&!document.hidden;i++){
      const now=await frameTime(),dt=(now-previous)*.001;
      previous=now;
      if(dt<.030||dt>.037)break;
      idle.push(dt);
    }
    for(let i=0;i<12&&!document.hidden;i++){
      sample.time+=1/60;
      graphics.draw(sample,check,center,1/60,0,sky,0);
      const now=await frameTime(),dt=(now-previous)*.001;
      if(i>=3&&dt>0&&dt<.15)times.push(dt);
      previous=now;
    }
    if(!document.hidden){
      sizing.calibrate(times,idle);
      graphics.resize(sizing.scale);
    }
  }
  function frameCost(dt){
    dt=sizing.interval(dt);
    if(sizing.sample(dt,graphics.unscaled))graphics.resize(sizing.scale);
    else graphics.sampleFrame(dt);
  }
  warmChart();
  await preparing('Flight systems ready');
  document.addEventListener('visibilitychange',()=>{if(document.hidden)flights.flush()});
  window.addEventListener('pagehide',event=>{
    if(event.persisted)flights.flush();
    else endFlight('pagehide');
  });
  function ui(){
    $('task').hidden=hide||!m.id&&!m.sandbox;
    $('taskName').textContent=net?.room?.title||missions[m.id].name;
    document.querySelector('.flightbar').style.opacity=hide?0:1;
    $('coach').textContent='';
    if(!hide&&settings.hints&&!touch){
      const help=m.id===1||!m.id&&locations[settings.location]?.start.grounded?[['Shift','Afterburner'],[settings.invert?'↓':'↑','Climb'],['G','Gear'],['Ctrl','Level']]:
        m.id===4?[['↑ ↓','Pitch'],['Q E','Yaw'],['W S','Throttle'],['B','Brakes']]:
        [['↑ ↓','Pitch'],['← →','Bank'],['W S','Throttle'],['Shift','Afterburner'],['C','View']];
      $('coach').innerHTML=help.map(([key,desc])=>'<span><kbd>'+key+'</kbd>'+desc+'</span>').join('');
    }
  }
  const tape=recorder(),reel=highlights(tape);
  const review=flightReview(tape,graphics,sound);
  const silent=()=>sound.update(.02,{paused:true});
  function pause(){
    if(run&&!net)tape.record(f,m,w,flash,true);
    watch.reset();impactAudio.reset();
    staged=false;run=false;paused=true;cancelAnimationFrame(raf);input.set(false);
    silent();play('silence');
  }
  function resume(){
    if(run)return;staged=false;paused=false;last=performance.now();run=true;input.set(true);
    cadence.reset();ui();raf=requestAnimationFrame(frame);
  }
  function render(dt,u){
    u.weaponCamera=watch.active?watch:null;
    graphics.camera.userData.hideGlass=hide||watch.active;
    const orbit=graphics.draw(f,m,u,dt,view,w,flash);
    $('flight').classList.toggle('wreck',!!f.crashed&&!m.rescue);
    $('flight').classList.toggle('recovering',!!m.rescue);
    $('flight').classList.toggle('imaging',!!m.strike?.optics&&!m.rescue);
    $('flight').classList.toggle('following',watch.active);
    updateBattleHud($('flight'),m,touch);
    const guide=!hide&&!f.crashed&&!watch.active&&(f.tow||f.canTow);
    if(deckGuide.hidden!==!guide)deckGuide.hidden=!guide;
    if(guide){
      const key=u.gamepad?'LT':touch?'Brake':'B';
      const label=f.tow?'Aligning with catapult':'Hold '+key+' to line up · '+towHoldSeconds+' s';
      if(deckGuide.firstElementChild.textContent!==label)deckGuide.firstElementChild.textContent=label;
      deckGuide.lastElementChild.value=f.tow?f.tow.elapsed/f.tow.duration:f.towHold/towHoldSeconds;
    }
    if(f.crashed||watch.active){
      c.clearRect(0,0,innerWidth,innerHeight);
      if(m.rescue)drawRescueHud(c,innerWidth,innerHeight,f,m,u,touch,ground);
      return;
    }
    if(touch)input.sync?.(f);
    drawHud(c,innerWidth,innerHeight,f,m,graphics.camera,w,view,orbit,u,hide,flash,touch);
    const trigger=$('trigger');
    trigger.hidden=!m.button||hide&&!touch;
    if(!trigger.hidden){
      const key=u.gamepad?'View':'Space';
      if(trigger.firstElementChild.textContent!==key)trigger.firstElementChild.textContent=key;
      if(trigger.lastElementChild.textContent!==m.button)trigger.lastElementChild.textContent=m.button;
      trigger.classList.toggle('ready',!!m.ready||m.button==='Arm');
    }
    const orders=$('orders');
    const optics=!!m.strike?.optics;
    orders.hidden=hide||optics&&!m.strike.pilotView||!m.transmission||f.time>m.until;
    if(!orders.hidden&&orders.lastElementChild.textContent!==m.transmission)orders.lastElementChild.textContent=m.transmission;
    const kit=f.loadout;
    $('flightKit').hidden=hide||!kit||view===1&&!touch&&!optics&&!m.battle;
    if(kit){
      const label='FUEL  '+Math.ceil(f.fuel)+' KG';
      if($('fuelReadout').textContent!==label)$('fuelReadout').textContent=label;
      $('fuelReadout').classList.toggle('low',f.fuel<400);
      $('dropTanks').hidden=!kit.extra||kit.droppedAt>=0||f.losses>=2||f.grounded;
      $('weapon').hidden=!optics&&!m.battle&&(m.online||m.id!==0||!(kit.missiles||kit.bombs||m.freeAim));
      const selected=m.battle?({air:'Dogfight',bomb:'Base · Bomb',missile:'Base · MSL'}[m.baseMode]||'Dogfight'):optics?(m.strike.pilotView?'Sensor':'Pilot view'):m.freeAim?weaponCode(kit,m.air):'Weapon';
      const labelNode=$('weapon').lastElementChild;
      if(labelNode.textContent!==selected)labelNode.textContent=selected;
      $('nextTarget').hidden=!!m.battle&&m.baseMode!=='air'||!(m.sandbox&&(m.online||m.freeAim||m.enemies&&m.targets));
      showReload($('reload'),f,m);
    }
    if(m.id||m.sandbox){
      if(m.online&&m.scores){
        for(const team of ['red','blue']){
          const label=$(team+'Kills'),count=String(m.scores[team]);
          if(label.textContent!==count)label.textContent=count;
        }
        if($('duel').dataset.team!==m.team)$('duel').dataset.team=m.team;
      }
      $('exposure').hidden=!m.radar;
      if(m.radar){
        const line=m.exposure>.004?'Radar exposure  '+Math.round(m.exposure*100)+'%':'Below radar';
        if($('exposure').textContent!==line)$('exposure').textContent=line;
        $('exposure').classList.toggle('hot',m.exposure>.01);
      }
      if($('taskText').textContent!==m.text)$('taskText').textContent=m.text;
      $('progress').firstElementChild.style.width=clamp(m.ratio)*100+'%';
    }
    if(notification<=f.time && $('notice').textContent)$('notice').textContent='';
    $('coach').hidden=optics||f.time>11||hide||view===1||u.gamepad||!orders.hidden||!!m.button;
  }
  function start(id,session=null,respawn=false){
    if(respawn)finishCombat(m,'respawn');
    else endFlight('restart');
    pause();resetTerrain();resetScenery();resetWorld();
    net=session;formation=net?createFormation(net):null;
    $('flight').classList.toggle('online',!!net);
    $('nextTarget').querySelector('kbd').textContent=net?'Y':'T';
    $('notice').textContent='';
    graphics.resize(sizing.scale);
    f=new Flight(net?net.spawn():id?missions[id].start:locations[settings.location||0].start,ground,play);
    m=sortie(id,net?{}:settings);m.weather=net?0:settings.weather;
    if(net)Object.assign(m,{online:true,sandbox:true,enemies:true,air:true,heard:true,playerId:net.id});
    attach(f,m,net?presets.Dogfight:settings.loadout);
    if(!respawn){view=settings.view;hide=false}
    w=weather(m.weather);blendWeather(w,m.weather,15,f,graphics.noise);flash=thunderAt=0;nextFlash=5+Math.random()*4;
    notification=0;
    if(!id&&f.grounded)toast(touch?'Hold A/B and pull up at 145 kt':'Hold Shift to accelerate · '+(settings.invert?'↓':'↑')+' to climb at 145 kt',8);
    if(net&&respawn&&f.grounded)toast((f.surface==='carrier'?'Carrier deck':'Runway 36')+'  ·  Afterburner to launch, then raise gear',7);
    if(net&&!respawn&&net.room?.mode==='teams')toast(touch?'Weapon cycles dogfight, bombs and base missiles':'X selects air or base weapons  ·  Y changes air target',6);
    else if(net&&!respawn)toast(touch?'4 missiles  ·  Land and stop for 5 s to rearm':'4 missiles  ·  T to chat  ·  Y to switch  ·  Space to fire',5);
    if(!net&&!id&&settings.location===9)toast('Hold afterburner to launch  ·  Pull up off the bow',7);
    if(!net&&!id&&settings.location===10)toast('Aim for the wires  ·  Idle throttle on touchdown',7);
    if(!net&&!id&&settings.location===7)toast('After liftoff, climb and turn right to 180°',10);
    if(!net&&!id&&settings.location===4)toast(touch?'Hold A/B to cross Mach 1':'Hold Shift to cross Mach 1',5);
    beginCombat(f,m);
    tick(f,m,0,play,toast,ground);
    tape.clear();reel.reset();
    if(net)formation.update(f,m,0,play,toast);
    else tape.record(f,m,w,flash,true);
    staged=!!id;render(0,center);
    if(respawn)flights.respawn(f,m);
    else if(!id)flights.start(f,m,view,settings.location||0);
    if(!id){play('launch');resume()}
  }
  function flyMission(){
    if(!m?.id||run||flights.active)return;
    flights.start(f,m,view,settings.location||0);
    play('launch');resume();
  }
  function frame(now){
    if(!run)return;
    if(!cadence.due(now,flightRates[settings.flightLimit])){raf=requestAnimationFrame(frame);return}
    const u=input.poll();if(!run)return;
    const raw=(now-last)*.001,dt=clamp(raw,.0001,.075);last=now;
    if(f.time>.3)frameCost(raw);
    blendWeather(w,net?0:settings.weather,dt,f,graphics.noise);
    const autopilot=!f.crashed&&m.strike?.optics?strikeControls(f,m,u,dt,settings.assist):null;
    if(!autopilot&&!f.crashed)watch.before(f,m,u,dt);
    const steps=Math.ceil(dt*120);
    for(let i=0;i<steps&&!f.crashed;i++){
      f.step(dt/steps,autopilot||(watch.active?weaponAssist(f,u,settings.assist,m):u),settings.assist,w.storm*clamp((4700-f.alt)/1300));
      if(!f.crashed&&!f.grounded)coastalContact(f,m,dt/steps,w.startTime||0);
      flights.step();
      if(f.queue.length){toast(f.queue.shift(),2.5);if(f.losses>=4&&view===1)view=2}
      if(f.failure)break;
    }
    if(w.storm>.51&&f.time>=nextFlash && f.alt<3900){
      flash=1;nextFlash=f.time+6+Math.random()*9;thunderAt=f.time+.8+Math.random()*1.95;
    }
    if(thunderAt&&f.time>thunderAt){thunderAt=0;play('thunder')}
    flash*=Math.exp(-dt*7);
    if(m.done&&watch.active&&m.blast)m.blastAge+=dt;
    tick(f,m,dt,play,toast,ground);
    if(m.id&&!m.rescue)sampleSortie(f,m,dt);
    if(!m.done&&!m.rescue&&f.losses>=5)beginRescue(f,m,ground);
    const respawn=formation?.update(f,m,dt,play,toast);
    flights.sample();
    if(respawn)return start(0,net,true);
    if(flights.active){
      combat(f,m);
      if(m.formationWon)endFlight(m.battle?.winner&&m.battle.winner!==m.team?'failed':'complete');
    }
    if(!m.done&&!m.rescue&&f.crashed)beginRescue(f,m,ground);
    if(m.rescue){
      if(!m.rescue.time){
        input.disableTilt();watch.reset();hide=false;
        $('flight').querySelector('.flightbar').style.opacity=1;
      }
      stepRescue(f,m,u,dt,ground);
    }else if(!autopilot)watch.after(f,m,dt);
    impactAudio.update(f,m);
    if(f.crashed){
      f.crashTime+=dt;
      f.impact=.175*Math.exp(-5*f.crashTime);
      silent();
    }else{
      const live=m.sandbox&&(!net||net.room?.phase==='playing'&&m.code!=='SYNC');
      sound.update(dt,{...f,storm:w.storm*clamp((4000-f.alt)/1100),rain:w.rain||0,mist:w.mist||0,
        cockpit:view===1&&!watch.active,paused,threat:live?m.threat:0,incoming:live&&!!m.incoming});
    }
    if(!net){
      tape.record(f,m,w,flash);
      if(m.id)reel.collect(f,m);
    }
    render(dt,u);
    const finished=m.rescue?m.rescue.status!=='descending'&&m.rescue.elapsed>=3.2:
      (f.failure&&(!f.crashed||f.crashTime>3.6))||m.done;
    if(!net&&!watch.active&&finished){
      pause();
      endFlight(f.crashed?'crash':f.failure?'failed':'complete');
      if(m.done&&m.id&&!f.crashed&&!f.failure&&!m.rescue){
        playMissionFilm({tape:reel.take(),f,m,name:missions[m.id].name,ground,graphics,sound,
          onFinish(){
            // Restore the pilot's view before showing the report or allowing
            // Continue. The film never becomes a frame of the flight recorder.
            render(0,center);
            result(f,m);
          }
        });
      }else result(f,m);
    }else raf=requestAnimationFrame(frame);
  }
  let cover,inspection;
  return {
    stats:graphics.stats,hangar:graphics.hangar,
    autoProfile:()=>settings.autoQuality?settings.quality:autoProfile(),
    titleFrame(dt,dispatch,orbit){
      if(run)return;
      if(!cover)cover=titleShot();
      if(dt>0)frameCost(dt);
      drawTitleFrame(graphics,cover,settings.loadout,dt,dispatch,orbit);
      c.clearRect(0,0,innerWidth,innerHeight);
    },
    start,flyMission,endFlight,pause,resume,toast,touchControls,resize,cycle,view:change,disableTilt:input.disableTilt,
    review(close){
      c.clearRect(0,0,innerWidth,innerHeight);
      $('flight').hidden=true;
      review(()=>{
        $('flight').hidden=false;render(0,center);
        close();
      });
    },
    showcase(orbitX=0,orbitY=0,range=1,angle=0,elapsed=0){
      if(run)pause();
      if(inspection?.angle!==angle)inspection={...portrait(angle),angle};
      const scene=inspection;
      f=scene.f;w=scene.w;m=previewMission(scene,settings.loadout);
      f.time=angle===2?elapsed:0;
      graphics.camera.userData.hideGlass=false;
      graphics.draw(f,m,{orbitX,orbitY,range,angle,transform:scene.transform},0,3,w,0);
      c.clearRect(0,0,innerWidth,innerHeight);
    },map:canvas=>drawMap(canvas,f,m,!net&&settings.weather===3?w.condition||'Variable':''),
    continueFlight(){
      m=sortie(0,settings);m.loadout=f.loadout;m.heard=true;m.weather=settings.weather;
      beginCombat(f,m);flights.start(f,m,view);
      play('silence');resume();
    }
  };
}
