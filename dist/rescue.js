import {position,clamp,damp} from './flight.js';
import {carrier,onDeck} from './airfields.js';
import {riverWater} from './terrain.js';
import {traceScenery} from './ruins.js';
import {traceWorld} from './worldDamage.js';

const {min,max,abs,hypot,sin,cos}=Math;
const from=position(),to=position(),last=position();
const glide=13,settledSink=5.2,finalHeight=60,compression=.32;
const surface=(x,z,ground)=>onDeck(x,z)?carrier.y:max(0,ground(x,z));

// Compress only the long vertical part of the trip. Controls and the last
// 60 metres always run in real time. The HUD integrates the same sink curve.
export function descentTime(agl,sink=settledSink){
  const low=min(finalHeight,max(0,agl));
  sink=max(1,sink);
  return low/sink+Math.log1p(compression*max(0,agl-low)/sink)/compression;
}

// The forecast and live contacts use the same trees and roofs as the
// damage system. A blasted clearing stays clear throughout the descent.
function obstacle(a,b){
  return traceWorld(a,b,traceScenery(a,b));
}
function obstruction(hit,y){
  if(hit?.kind==='tree')return hit.y-y>4.5?'tree':'';
  return hit?'structure':'';
}
function groundHazard(x,z,ground,y){
  if(onDeck(x,z)){
    const side=x-carrier.x,along=z-carrier.z;
    return side>=27.5&&side<=42.5&&along>=-26&&along<=22?'structure':'';
  }
  if(y<=0||riverWater(x,z,y))return 'water';
  const dx=ground(x+2,z)-ground(x-2,z),dz=ground(x,z+2)-ground(x,z-2);
  return hypot(dx,dz)>2.3?'slope':'';
}
export function rescueSurface(x,z,ground){
  const y=surface(x,z,ground);
  const hit=obstacle(from.set(x,y+160,z),to.set(x,y,z));
  const hazard=obstruction(hit,y);
  return hazard?{y:hit.y,hazard}:{y,hazard:groundHazard(x,z,ground,y)};
}

// Leave recoverable skin damage, stores and the clipped wingtip alone.
// Once the tail is gone the flight model forces an accelerating spin.
// Let that first roll develop unless the wing is already gone or low.
export function beginRescue(f,m,ground){
  if(m.rescue)return m.rescue;
  if(m.done||f.grounded||f.settling||f.surface!=='air')return null;
  const spin=f.losses>=6||f.losses>=5&&(abs(f.bank)>.58||f.agl<90);
  // Bridge and wire strikes use the air explosion too, but the pilot has
  // already hit a solid object. A failed mission alone never ejects.
  if(f.crashed){
    if(!/^(Shot down|Midair collision|Airframe breakup)/i.test(f.failure))return null;
  }else if(!spin||f.failure)return null;
  const pos=f.pos.clone().addScaledVector(f.up,.8).addScaledVector(f.forward,3.3);
  const agl=pos.y-surface(pos.x,pos.z,ground);
  if(agl<1)return null;
  const vel=f.forward.clone().multiplyScalar(min(85,f.speed));
  vel.y=clamp(vel.y*.55,-48,16)+22;
  // Retain the jet's crash pose and failure for the recorder and debrief.
  if(!f.crashed)f.play('impact');
  f.crashed=true;f.failure||='Airframe lost in a spin.';
  m.ready=m.action=false;m.button='';m.warning='';
  return m.rescue={pos,vel,heading:f.heading,bank:0,deploy:0,flare:0,steer:0,
    agl,time:0,elapsed:0,compression:1,sink:settledSink,status:'descending',
    reason:'',beacon:false};
}

export function loseRescue(m,reason='Pilot lost'){
  const r=m.rescue;
  if(r?.status==='descending'){
    r.status='lost';r.reason=reason;r.elapsed=0;
  }
  return r;
}

const failure={
  tree:'Canopy caught in tall trees',structure:'Collision with a structure',
  water:'Water landing',slope:'Slope too steep'
};
function touchdown(m,ground){
  const r=m.rescue,{pos,vel}=r;
  const hazard=groundHazard(pos.x,pos.z,ground,pos.y);
  const reason=failure[hazard]||(r.deploy<.95?'Canopy did not open in time':
    abs(r.bank)>.52?'Too much bank at touchdown':
    -vel.y>7.2||hypot(vel.x,vel.z)>16.5?'Touchdown too fast':'');
  if(reason)return loseRescue(m,reason);
  r.status='safe';r.beacon=true;r.reason='Beacon transmitting';
  r.elapsed=0;r.vel.set(0,0,0);
}

function integrate(m,steer,pitch,dt,ground){
  const r=m.rescue,{pos,vel}=r;
  last.copy(pos);r.time+=dt;
  const open=clamp((r.time-.78)/1.4);
  r.deploy=open*open*(3-2*open);
  r.steer=damp(r.steer,steer*r.deploy,5.4,dt);
  r.bank=damp(r.bank,r.steer*.64,4.7,dt);
  r.flare=damp(r.flare,max(0,pitch)*r.deploy,4.8,dt);
  const dive=max(0,-pitch)*r.deploy;
  const speed=glide-8*r.flare+5.5*dive;
  r.heading+=dt*r.bank*1.64*(1-.34*r.flare);
  const drag=.92+2.1*r.deploy;
  vel.x=damp(vel.x,sin(r.heading)*speed,drag,dt);
  vel.z=damp(vel.z,-cos(r.heading)*speed,drag,dt);
  if(r.deploy<1){
    vel.y=damp(vel.y-9.81*dt,-settledSink,4.1*r.deploy,dt);
  }else{
    r.sink=damp(r.sink,settledSink-1.8*r.flare+4.5*dive+6.4*r.bank*r.bank,3.8,dt);
    const boost=compression*max(0,r.agl-finalHeight)*clamp((r.time-2.18)/1.6);
    vel.y=-(r.sink+boost);r.compression=-vel.y/r.sink;
  }
  pos.addScaledVector(vel,dt);
  const y=surface(pos.x,pos.z,ground);
  r.agl=max(0,pos.y-y);
  if(r.agl<160){
    const hit=obstacle(last,pos),hazard=obstruction(hit,y);
    if(hazard){
      pos.copy(hit);r.agl=max(0,pos.y-y);
      loseRescue(m,failure[hazard]);return;
    }
  }
  if(pos.y<=y){
    // Drifting into a ship's side below deck height is a hull impact.
    // Never lift the pilot from the waterline back onto the flight deck.
    if(last.y<y&&onDeck(pos.x,pos.z)&&!onDeck(last.x,last.z)){
      loseRescue(m,'Collision with carrier hull');return;
    }
    pos.y=y;
    touchdown(m,ground);
  }
}

export function stepRescue(f,m,input,dt,ground){
  const r=m.rescue;
  if(!r||!(dt>0)||!Number.isFinite(dt))return r;
  if(r.status!=='descending'){r.elapsed+=dt;return r}
  const steer=clamp(input.slewX??input.roll??0,-1,1);
  const pitch=clamp(input.slewY??input.pitch??0,-1,1);
  const n=Math.ceil(dt*120);
  for(let i=0;i<n&&r.status==='descending';i++)integrate(m,steer,pitch,dt/n,ground);
  return r;
}
