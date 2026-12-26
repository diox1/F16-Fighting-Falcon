// Northstar campaign. Angles, envelope widths and flight times are forgiving
// game rules for fictional unmanned targets. All cues use the same state as
// the projector, input buttons, scope and debrief.
import {contact,droneImpact} from './contact.js';
import {damageReporter} from './ga-damage.js';
import {survey,weaponRail,missileSpec,spreadRocket} from './payload.js';
import {spendWeapon} from './reload.js';
import {weaponReleased,weaponResolved} from './ga-combat.js';
import {releaseCue,separate,flyBomb,sail} from './drops.js';
import {along,direction,length,navigate,bendAhead,nearest} from './pass.js';
import * as T from './three.module.js';
import {clamp,position,FT,NM,RAD} from './flight.js';
const {sin,cos,atan2,round,min,max,hypot}=Math;
const ray=position(),sample=position(),dir=position(),ahead=position(),zAxis=position(0,0,-1);
const rot=new T.Euler(0,0,0,'YXZ'),axis=position(1,0,0),q=new T.Quaternion();
const pursuitStart=790,lineStation=11400; // power crossing in crossings.js
const dashLimit=370,arcTimes=[1.15,1.95,2.9];
// Fly a common, continuous line through the gorge. Key it to river distance
// so the white bend marker previews the same climb at any approach speed.
function climbLine(station,preview=false){
  const s=station-pursuitStart;
  const wave=.00196*s+.23*sin(.0028*s);
  const lift=(66+11*sin(.00112*s))*(1-cos(wave));
  // Roll into a shallow dive beneath the power crossing. Let the white
  // cue lead the descent and ease the climb on the far side.
  const u=clamp((Math.abs(station-lineStation)-(preview?750:300))/(preview?2200:1150));
  const low=preview?-32:-10;
  return low+u*u*(3-2*u)*((preview?22+.5*lift:lift)-low);
}
const reconRoute=[[-13900,98,-9700],[-10100,104,-11650],[-6600,460,-12000],[-4900,312,-13100],[-3500,210,-14700],[-2360,135,-16300]];
const nm=d=>(d/NM).toFixed(1)+' NM';
const remaining=(t,d)=>Math.max(0,d-t).toFixed(1)+' s';
export function prepareOperation(m){
  Object.assign(m,{rotation:new T.Quaternion(),shots:0,rockets:[],blast:null,blastAge:Infinity,exposure:0,
    tracking:0,armed:false,active:false,button:'',ready:false,action:false,transmission:'',until:0,
    sensor:null,focus:0,hold:0,phase:0,aim:0,data:0,checkpoint:0,code:'',cue:'',track:0});
  if(m.id===5){
    m.total=length;m.advance=pursuitStart;
    m.target=along(m.advance);m.speed=247;m.sweepEnd=0;m.breakAge=10;m.breakSide=1;
    m.evadeAge=Infinity;m.evadeLift=0;m.cooldown=0;
    direction(m.advance,dir);
    m.pilot={heading:atan2(dir.x,-dir.z),pitch:0,bank:0,pitchRate:0,rollRate:0,acceleration:0};
    m.rotation.setFromEuler(rot.set(0,-m.pilot.heading,0,'YXZ'));
  }
  if(m.id===6){
    m.path=reconRoute.map(p=>position(...p));m.target=m.path[0];
  }
  if(m.id===7){
    m.ships=[[-25200,3850,-.21],[-29400,10000,.38]].map(([x,z,hdg])=>({
      pos:position(x,0,z),hdg,disabled:false,hitTime:-90
    }));
    m.path=m.ships.map(s=>s.pos.clone().setY(18));m.target=m.path[0];
  }
  return m;
}
export function transmit(m,f,text,sec=4){
  m.transmission=text;m.until=f.time+sec;
}
export function visible(a,b,ground,steps=18){
  for(let i=1;i<steps;i++){
    sample.lerpVectors(a,b,i/steps);
    if(ground(sample.x,sample.z)+6>sample.y)return false;
  }
  return true;
}
function radar(f,m,dt,ceiling,play){
  const height=f.agl*FT;
  const exposed=height>ceiling;
  const old=m.exposure;
  m.exposure=clamp(old+dt*(exposed?1/9:-.18));
  if(old<.34&&m.exposure>=.34)play('alert');
  if(m.exposure===1)f.failure='Radar contact confirmed. Descend below '+ceiling+' ft before the detection meter fills.';
  m.radar=true;
  m.code=exposed?'RADAR '+round(m.exposure*100)+'%':'MASKED';
  return !exposed;
}
export function aimAt(f,m,dt,ok,duration,play){
  const before=m.aim;
  m.aim=clamp(m.aim+dt*(ok?1/duration:-1.22));
  m.ready=ok&&m.aim>=1;
  if(before<1&&m.ready)play('locked');
}
// Both free flight and campaign release the right store first in each pair.
export function launch(f,m,air,play){
  const key=air?'missiles':'bombs',left=m.loadout?.[key]??((m.id===5?4:2)-m.shots);
  if(left<=0)return;
  const side=left%2?-1:1;
  const rail=m.loadout?weaponRail(m.loadout,air):!air||m.id===5&&left<=2?'outer':'tip';
  const outer=rail==='outer';
  const store=m.loadout?.[rail]??(air?'missile':'bomb');
  const offset=!air||store==='rocketPod'?[3.51,-.533,1.241]:outer?[3.51,-.374,1.13]:[4.901,.028,1.13];
  const rot=q.setFromAxisAngle(axis,f.aoa).premultiply(f.rot);
  const pos=position(side*offset[0],offset[1],offset[2]).applyQuaternion(rot).add(f.pos);
  const shot={pos,rot:rot.clone(),age:0,origin:pos.clone(),side,store,serial:m.shots+1};
  if(air){
    shot.dir=zAxis.clone().applyQuaternion(rot);
    shot.launchSpeed=f.speed;
    shot.previous=m.target.clone();
    shot.motion=position();
    shot.arc=0;
    m.rockets.push(spreadRocket(shot));
  }else{
    separate(f,m,shot);
    m.bomb=shot;
  }
  if(m.loadout)spendWeapon(m.loadout,key,f.time);
  weaponReleased(m,shot);
  m.shots++;m.ready=false;m.button='';play(air?'missile':'storeRelease');
}
// Game projectiles get one pass. Resolve contact between consecutive
// positions so the same crossing counts at 30, 60 and 240 Hz.
const drift=position(),goal=position(),sweep=position(),steer=position();
export function flyMissile(f,m,dt,ground){
  const shot=m.rockets[0];
  if(shot.result||dt<=0)return shot.result;
  const {pos,previous,dir}=shot;
  shot.age+=dt;
  const spec=missileSpec(shot.store);
  const speed=shot.launchSpeed+spec.boost*clamp(shot.age*1.61);
  const step=dt*speed;
  drift.subVectors(m.target,previous);
  ray.subVectors(previous,pos);
  // A steady track lets the seeker lead the target. A fast change of
  // direction leaves it leading the old course until the track settles.
  const response=m.id===5?.10:.23;
  shot.motion.lerp(steer.copy(drift).multiplyScalar(1/dt),1-Math.exp(-dt/response));
  goal.subVectors(m.target,pos);
  const ahead=clamp(goal.length()/(speed+20),0,1.2);
  goal.addScaledVector(shot.motion,.83*ahead).normalize();
  steer.crossVectors(dir,goal);
  const turn=min(Math.atan2(steer.length(),dir.dot(goal)),dt*min(.79,(m.id===5?92:120)/speed)*spec.turn);
  if(steer.lengthSq()>1e-12){
    dir.applyAxisAngle(steer.normalize(),turn).normalize();
    shot.arc+=turn;
  }
  shot.rot.setFromUnitVectors(zAxis,dir);
  sweep.copy(drift).addScaledVector(dir,-step);
  const fraction=clamp(-ray.dot(sweep)/max(1e-10,sweep.lengthSq()));
  const separation=ray.addScaledVector(sweep,fraction).lengthSq();
  previous.copy(m.target);
  pos.addScaledVector(dir,step);
  const surface=max(0,ground(pos.x,pos.z));
  const radius=shot.store==='rocketPod'?4:m.id===5?8:7;
  if(pos.y>surface&&separation<radius**2)shot.result='hit';
  else if(pos.y<=surface||shot.age>spec.guidedLife||shot.arc>1.48||goal.subVectors(m.target,pos).dot(dir)<=0||
          (shot.age>.48&&goal.dot(sweep)>=0)){
    if(pos.y<=surface){pos.y=surface;shot.groundHit=true}
    m.burst=pos.clone();m.burst.y=max(m.burst.y,surface+1);
    m.burstTime=f.time;m.bombMiss=false;shot.result='miss';
  }
  if(shot.result)weaponResolved(m,shot,shot.result==='hit',
    shot.result==='hit'?(m.id===5?'drone':'aircraft'):shot.groundHit?(surface?'terrain':'water'):'none');
  return shot.result;
}
export {flyBomb};
// Look through each turn, bank to bend the flight path, then integrate the
// resulting velocity. The route supplies steering cues only. A disturbance
// takes time and bank to correct, just as it does in the player's aircraft.
function flyDrone(f,m,dt,desired,burst,ground){
  const pilot=m.pilot,p=m.target;
  const steps=max(1,Math.ceil(dt*max(120,m.speed*.36))),h=dt/steps;
  for(let i=0;i<steps;i++){
    const v=m.speed;
    const thrust=clamp((desired-v)*(desired>v?1.72:1.22),-29,26+4*burst);
    pilot.acceleration+=(thrust-pilot.acceleration)*(1-Math.exp(-6.6*h));
    m.speed+=pilot.acceleration*h;
    const look=clamp(v*1.76,248,535),s=m.advance+look;
    along(s,ahead);
    // Partial lock makes the drone weave. An inbound missile supersedes
    // that weave with a faster roll and a vertical break. Move the point
    // the pilot steers toward, never the aircraft itself.
    const jink=sin(Math.PI*clamp((m.breakAge+.85)/4.25))**2;
    const dodge=clamp((2.4-m.evadeAge)/1.4);
    if(jink>1e-6||dodge>0){
      // The roll takes time to unwind after the apex. Reserve the full
      // cross-river break for straights and use more pitch in tight turns.
      direction(m.advance-250,dir);direction(m.advance+1000,sample);
      const room=1-.65*clamp((Math.abs(dir.x*sample.z-dir.z*sample.x)-.35)/.48);
      const reach=103-45*clamp((v-180)/110);
      const lateralRoom=room*(1-.8*clamp((v-250)/75));
      const lateralGoal=lateralRoom*m.breakSide*(83*jink*(1-dodge)-reach*dodge);
      direction(s,dir);
      ahead.x-=dir.z*lateralGoal;
      ahead.z+=dir.x*lateralGoal;
    }
    const dx=ahead.x-p.x,dz=ahead.z-p.z;
    const cross=dx*cos(pilot.heading)+dz*sin(pilot.heading);
    const lateral=2*v*v*cross/max(120*120,dx*dx+dz*dz);
    const bank=clamp(Math.atan(lateral/9.81),-1.449,1.449);
    const climb=climbLine(s)+42*jink;
    const height=ahead.y+climb+dodge*(m.evadeLift-climb);
    let pitch=clamp(atan2(height-p.y,look),-.24-.08*dodge,.24+.08*dodge);
    // The turn radius grows with the square of airspeed. Preview the
    // actual banked arc as well as the river, pulling over a spur that
    // would catch the outside wing while the pilot unwinds a break.
    if(v>227){
      const turnRate=9.81*Math.tan(pilot.bank)/v;
      for(const t of arcTimes){
        const distance=v*t,angle=pilot.heading+.5*turnRate*t;
        const rise=ground(p.x+distance*sin(angle),p.z-distance*cos(angle))+76-p.y;
        if(rise>0)pitch=max(pitch,min(.54,atan2(rise,distance*.78))*clamp((v-227)/48));
      }
    }
    const rollDemand=clamp((bank-pilot.bank)*4.8,-1.72,1.72);
    const pullDemand=clamp((pitch-pilot.pitch)*2.95,-.18-.21*dodge,.23+.16*dodge+.12*clamp((pitch-.31)/.2));
    pilot.rollRate+=(rollDemand-pilot.rollRate)*(1-Math.exp(-8.2*h));
    pilot.pitchRate+=(pullDemand-pilot.pitchRate)*(1-Math.exp(-6.3*h));
    pilot.bank=clamp(pilot.bank+pilot.rollRate*h,-1.46,1.46);
    const turn=9.81*Math.tan(pilot.bank)*h/v;
    const pull=pilot.pitchRate*h;
    const yaw=pilot.heading+.5*turn,tilt=pilot.pitch+.5*pull;
    const step=.5*(m.speed+v)*h,advance=step*cos(tilt);
    p.x+=advance*sin(yaw);p.z-=advance*cos(yaw);p.y+=step*sin(tilt);
    pilot.heading+=turn;pilot.pitch+=pull;
    m.advance+=advance;m.breakAge+=h;m.evadeAge+=h;
    // Test the banked wings as well as the body at each physics step
    // (at most 2.8 m of travel), even on the last frame of an escape.
    m.rotation.setFromEuler(rot.set(pilot.pitch,-pilot.heading,-pilot.bank,'YXZ'));
    const hit=droneImpact(p,m.rotation,f.pos,ground);
    if(hit)return hit;
  }
  // Read actual progress to account for cutting inside or swinging wide.
  m.advance=nearest(p).station;
}
function chase(f,m,dt,play,toast,ground){
  if(m.blast){
    m.blastAge+=dt;m.button='';m.code='CLEAR';m.ratio=1;
    m.text=m.traceLost?'Drone lost  ·  Trace incomplete':'Drone down  ·  Clear the ridge';
    if(m.blastAge>3.8){
      if(m.traceLost)f.failure='The drone was destroyed before the trace was complete. Keep some distance.';
      else m.done=true;
    }
    return;
  }
  navigate(f,m,dt,play);
  if(f.failure)return;
  const gap=m.advance-m.station;
  const preview=m.station+clamp(f.speed*(m.bend?3.05:3.6),350,680);
  // Take the inside of its vertical manoeuvre. The heavier pursuing jet
  // needs some lift in reserve for the lateral turn.
  m.lead.y+=climbLine(preview,true);
  // The fast chase needs a cue on intermediate sweeps, too. Hold through
  // small changes in the bend preview sampled at 40 m station intervals.
  direction(m.station+300,dir);direction(m.station+1050,ahead);
  if(!m.bend&&Math.abs(dir.x*ahead.z-dir.z*ahead.x)>.37)m.sweepEnd=m.station+390;
  if(!m.bend&&m.station<m.sweepEnd){
    m.bend=365;
    if(f.ias>380)m.brakeCue='Brake to 365 kt';
  }
  // Sprint between the spurs. Throttle back in advance of each switchback,
  // but ease the brakes if the pursuer is about to come alongside.
  const brakingLead=110+clamp((m.speed-316)*7,0,375);
  const bend=bendAhead(m.advance+brakingLead);
  direction(m.advance+130,dir);direction(m.advance+880,ahead);
  const curve=Math.abs(dir.x*ahead.z-dir.z*ahead.x);
  const sweep=clamp((curve-.405)/.09);
  const departure=m.phase?0:28*clamp((4100-m.advance)/2050);
  const recovery=8*clamp((26-m.evadeAge)/6);
  const cruise=267+departure+recovery+10*sin(f.time*.24)+6*cos(f.time*.43);
  const pressure=clamp(.106*((m.phase?445:986)-gap),m.phase?-72:-58,33);
  const burst=clamp((2.45-min(m.breakAge,m.evadeAge))/1.27);
  const response=m.ready||m.rockets.length?0:24*f.burner*clamp((1050-gap)/415);
  const straight=cruise+pressure+37*burst+response;
  const turn=199+.5*pressure+21*burst;
  const pace=bend?bend[1]*.593+.24*pressure+65*burst:straight+(turn-straight)*sweep;
  const closing=max(0,f.speed-m.speed);
  // Read the pursuer's closing speed before it reaches the tail. Leave
  // a little more separation against fast runs through the wider bends.
  const separation=504+110*clamp((f.speed-233)/76);
  const evade=clamp((separation-gap+2.35*closing)/285);
  const dash=min(dashLimit,f.speed+31+25*f.burner);
  // A tailgater can otherwise command a full-speed dash into a hairpin
  // that the limited bank angle cannot carry. Leave room to roll out.
  const desired=min(bend?218:dashLimit,pace+evade*max(0,dash-pace));
  const impact=flyDrone(f,m,dt,desired,burst,ground);
  if(impact){
    m.groundBlast=true;m.blast=m.sensor=impact;m.blastAge=0;
    m.traceLost=m.phase===0;m.target=m.lead=null;m.rockets.length=0;
    m.ready=false;m.aim=0;m.button='';m.code='IMPACT';m.text='Drone struck terrain';
    play('splashDrone');transmit(m,f,m.traceLost?'Drone struck terrain. Uplink trace lost.':'Drone struck terrain. Uplink secured.');
    return;
  }
  if(m.advance>=m.total){f.failure='The drone escaped over the ice field. Stay on its tail through the turns.';return}
  if(contact(f,m,m.target,dt,play,toast)){
    m.traceLost=m.phase===0;m.target=m.lead=null;m.sensor=m.blast;
    return;
  }
  const d=f.pos.distanceTo(m.target);
  const angle=ray.subVectors(m.target,f.pos).normalize().dot(f.forward);
  const seen=d<.8*NM&&angle>.81&&visible(f.pos,m.target,ground);
  m.sensor=seen?m.target:null;
  const low=!m.offCourse;
  m.cooldown=max(0,m.cooldown-dt);
  if(m.phase===0){
    if(seen&&low)m.tracking=min(80,m.tracking+dt);
    m.ratio=.65*clamp(m.tracking/80);
    m.text=m.offCourse||m.brakeCue||(!seen?'Reacquire the drone  ·  '+nm(d):
      m.tracking<80?'Trace uplink  ·  '+remaining(m.tracking,80):'Stay close until halfway');
    m.code='TRACE';m.aim=0;
    if(m.tracking>=80&&m.station>=m.total*.5){
      m.phase=1;m.aim=0;play('gate');
      transmit(m,f,'Uplink traced. You’re clear to engage the drone.');
    }
  }else if(!m.rockets.length&&m.loadout?.missiles===0){
    m.aim=0;m.ready=false;m.button='';m.code='OUT';m.text='Reload missiles';
  }else if(!m.rockets.length){
    const aiming=m.aim;
    const duration=1.6;
    aimAt(f,m,dt,m.cooldown<=duration-dt&&low&&seen&&angle>.987&&d<.45*NM,duration,play);
    if(aiming<.4&&m.aim>=.4&&m.breakAge>3.5){
      m.breakSide*=-1;m.breakAge=0;
    }
    const cooling=m.cooldown>0;
    m.button=cooling?'':'Fire';
    m.ratio=.65+.2*m.aim;m.code=cooling?'COOL':m.ready?'LOCK':'SEEK';
    m.text=m.offCourse||m.brakeCue||(cooling?'Next missile in '+m.cooldown.toFixed(1)+' s':
      m.ready?'Locked  ·  Fire missile':d>.45*NM?'Close to 0.45 NM':'Center the drone');
    if(m.action&&m.ready&&!cooling){
      launch(f,m,true,play);
      if(m.rockets.length){
        m.evadeAge=0;m.cooldown=4;m.aim=0;
        m.evadeLift=m.target.y-along(m.advance,sample).y>67?-38:174;
      }
    }else if(m.action)toast(cooling?'Missile cooling':'Hold for lock');
  }
  const missile=m.rockets[0];
  if(missile){
    const result=flyMissile(f,m,dt,ground);
    m.code='AWAY';m.text='Missile away  ·  Stay in the pass';m.ratio=.85+.14*clamp(missile.age/4);
    if(result==='hit'){
      m.hit=m.blast=m.target.clone();m.blastAge=0;m.sensor=m.blast;
      damageReporter(m)?.('drone');
      m.target=m.lead=null;m.rockets.length=0;play('splashDrone');m.code='HIT';
      transmit(m,f,'Contact down. We have the location of the listening post.');
    }else if(result==='miss'){
      m.rockets.length=0;m.aim=0;play('airBurst');toast('Missile lost  ·  Reacquire');
      if(!m.loadout&&m.shots>=4)f.failure='Out of missiles. Take the shot on a straight section of the canyon.';
    }
  }
}
function recon(f,m,dt,play,toast,ground){
  const site=m.path[1],d=site.distanceTo(f.pos);
  const alt=f.alt*FT;
  if(m.phase===0){
    const safe=radar(f,m,dt,450,play);
    const inbound=f.pos.distanceTo(m.path[0]);
    if(safe)m.hold+=dt;
    m.text=!safe?'Radar  ·  Descend below 450 ft':m.hold<15?'Stay below 450 ft  ·  '+remaining(m.hold,15):'Fly low to the marker  ·  '+nm(inbound);
    m.ratio=.3*clamp(m.hold/15);
    if(m.hold>=15&&safe&&inbound<.42*NM){
      m.phase=1;m.index=1;m.target=site;m.exposure=0;play('gate');
      transmit(m,f,'Pop up now. Frame the dish and start the camera.');
    }
  }else if(m.phase===1){
    m.sensor=site;
    const heading=ray.subVectors(site,f.pos).setY(0).normalize().dot(dir.copy(f.forward).setY(0).normalize());
    const correct=alt>=1400&&alt<=2100;
    const extended=survey(f);
    const clear=heading>.966&&d<(extended?5600:4300)&&visible(f.pos,site,ground);
    m.ready=correct&&clear&&Math.abs(f.bank)<26*RAD;m.button=m.active?'Recording':'Record';
    m.code=m.active?(m.ready?'REC':'HOLD'):'CAM';
    if(m.action){m.active=true;m.button='Recording';play('select')}
    m.data=m.active&&m.ready?m.data+dt:0;
    m.aim=clamp(m.data/3);m.ratio=.3+.34*m.aim;
    m.text=!correct?(alt<1400?'Climb':'Descend')+' to 1,400–2,100 ft':!clear?'Face the dish within '+(extended?'3.0':'2.3')+' NM':!m.ready?'Level the wings':!m.active?'Start camera  ·  Keep site ahead':'Hold steady  ·  '+remaining(m.data,3);
    if(m.data>=3){
      m.phase=2;m.button='';m.index=2;m.target=m.path[2];m.checkpoint=f.time;
      m.code='SAVED';m.sensor=null;m.active=false;play('gate');
      transmit(m,f,'Images received. Cross the ridge, then get low over the water.');
    }else if(d<800&&heading<0){
      m.text='Turn back for another photo pass';
    }
  }else{
    m.sensor=null;
    const overSea=ground(f.pos.x,f.pos.z)<=0;
    const left=m.target.distanceTo(f.pos);
    if(m.index===2&&left<1070){m.index=3;m.target=m.path[3];m.checkpoint=f.time;play('gate')}
    if(m.index>2){
      if(overSea&&f.agl*FT<650)m.track+=dt;
      if(f.time-m.checkpoint>9)radar(f,m,dt,650,play);
      if(f.pos.distanceTo(m.target)<1100&&m.index<m.path.length-1){m.target=m.path[++m.index];play('gate')}
      m.text=overSea&&f.agl*FT<650?'Transmit low  ·  '+remaining(m.track,9):'Descend below 650 ft over water';
      if(m.track>=9&&m.index>=4){m.done=true;return}
      if(m.track>=9)m.text='Reach the next coastal marker';
    }else{
      m.code='EXIT';m.text='Cross the ridge above 1,300 ft';
    }
    m.ratio=.64+.36*clamp(m.track/9);
  }
}
function offshore(f,m,dt,play,toast,ground){
  m.blastAge+=dt;
  if(m.bombMiss)m.burstAge+=dt;
  for(let i=0;i<2;i++){
    const s=m.ships[i];
    sail(s,dt,f.time);
    m.path[i].copy(s.pos).setY(18);
    if(f.alt<44&&hypot(s.pos.x-f.pos.x,s.pos.z-f.pos.z)<56){f.failure='Collision with a ship.';f.surface='water';f.crashed=true;play('impact');return}
  }
  if(m.index>=2){
    m.code='CLEAR';m.text='Both jammers offline';m.ratio=1;m.button='';
    if(m.blastAge>7)m.done=true;return;
  }
  if(m.failedDrop){
    m.code='MISS';m.text='Missed the ship';m.sensor=m.burst;m.button='';
    if(m.burstAge>3.5)f.failure=m.failedDrop;
    return;
  }
  const d=m.target.distanceTo(f.pos),alt=f.agl*FT;
  const agreement=ray.subVectors(m.target,f.pos).setY(0).normalize().dot(f.forward);
  const aligned=agreement>.83;
  m.sensor=m.blastAge<2.8?m.blast:m.target;
  m.button=m.armed?'Release':'Arm';
  if(!m.armed)m.ready=true;
  if(!m.armed&&m.action){m.armed=true;m.ready=false;play('select');toast('Guided bombs armed');m.action=false}
  if(!m.phase){
    const safe=radar(f,m,dt,400,play);
    if(safe&&aligned)m.hold+=dt;
    m.text=!safe?'Descend below 400 ft':!aligned?'Turn toward the convoy':m.hold<12?'Stay low  ·  '+remaining(m.hold,12):'Stay low until climb cue  ·  '+nm(max(0,d-6900));
    m.ratio=.2*clamp(m.hold/12);
    if(d<6900&&safe&&m.hold>=12){
      m.phase=1;play('gate');transmit(m,f,'Climb for release. Keep the marked ship ahead until impact.');
    }
    return;
  }
  const band=alt>=900&&alt<=1600;
  if(!m.bomb){
    if(!m.armed){m.text='Arm guided bombs';m.code='SAFE';return}
    releaseCue(f,m,play,band?'':(alt<900?'Climb':'Descend')+' to 900–1,600 ft');
    m.ratio=.2+m.index*.4+.12*m.aim;
    if(m.ready&&m.action)launch(f,m,false,play);
    else if(m.action)toast('Wait for the green release cue');
  }else{
    const b=m.bomb;
    const result=flyBomb(f,m,dt,ground);
    m.ready=false;m.button='';m.code=b.blind||b.lost>.3?'LOST':'GUIDE';
    m.ratio=.2+.4*m.index+.12+.28*clamp(b.age/b.time);
    m.text=b.blind?'Guidance lost':b.lost>.3?'Turn back to restore guidance':
      (b.time-b.age<2?'Bomb away':'Keep ship ahead')+'  ·  '+remaining(b.age,b.time);
    if(result==='miss'){
      m.failedDrop=(b.blind?'Guidance lost. ':'Missed the ship. ')+'Keep the marked ship ahead until impact.';
      m.bomb=null;m.sensor=m.burst;m.code='MISS';m.text='Missed the ship';
    }else if(result==='hit'){
      const ship=m.ships[m.index];ship.disabled=true;ship.hitTime=f.time;
      damageReporter(m)?.('ship');
      m.blast=b.pos.clone();m.groundBlast=true;m.blastAge=0;m.bomb=null;m.aim=0;
      m.sensor=m.blast;m.target=m.path[++m.index]||null;
      transmit(m,f,m.index===1?'First jammer is dark. Second ship marked.':'North Coast is back on the air. Bring it home.');
    }
  }
}
export function operation(f,m,dt,play,toast,ground){
  m.radar=false;
  if(m.id===5)chase(f,m,dt,play,toast,ground);
  if(m.id===6)recon(f,m,dt,play,toast,ground);
  if(m.id===7)offshore(f,m,dt,play,toast,ground);
  m.action=false;
}
