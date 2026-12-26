// Two matched cameras on a continuous 270-frame pass. The pilot flies the
// game's flight model, while the two interceptors fly constant-rate arcs.
import {Quaternion,Vector3,Euler} from '../../dist/three.module.js';
import {Flight,clamp} from '../../dist/flight.js';
import {weather} from '../../dist/atmosphere.js';
import {ground} from '../../dist/terrain.js';
import {attach,presets} from '../../dist/payload.js';

const {sin,cos,atan2}=Math;
const V=(...p)=>new Vector3(...p),up=V(0,1,0),nose=V(0,0,-1);
const launch=26,cut=120,closePass=185;
const flares=[123,138,153,189,213,237];
const smooth=(a,b,t)=>{const x=clamp((t-a)/(b-a));return x*x*(3-2*x)};
const forward=h=>V(sin(h),0,-cos(h));
const right=h=>V(cos(h),0,sin(h));
const offset=(o,r,y,d)=>o.pos.clone().addScaledVector(right(o.heading),r)
  .addScaledVector(up,y).addScaledVector(forward(o.heading),d);

function pilotTape(){
  const jet=new Flight({pos:[900,1670,-4750],speed:255,throttle:1,hdg:-9,pitch:-4,skinSeed:481},ground,()=>{});
  attach(jet,{},presets.Dogfight);
  jet.time=82;jet.burner=1;
  const tape=[];
  for(let n=-60;n<270;n++){
    const t=n/60;
    if(n===launch)jet.loadout.missiles--;
    if(n>=0){
      const state={};
      for(const [key,value] of Object.entries(jet)){
        if(typeof value==='number'||typeof value==='boolean')state[key]=value;
      }
      state.pos=jet.pos.clone();state.rot=jet.rot.clone();
      state.right=jet.right.clone();state.up=jet.up.clone();state.forward=jet.forward.clone();
      tape.push(state);
    }
    const bank=.19-1.6*smooth(.79,1.54,t)+.36*smooth(3.63,4.62,t);
    const roll=clamp((bank-jet.bank)*1.6,-1,1);
    const pitch=.07+.79*smooth(.99,1.42,t)-.28*smooth(3.93,4.66,t);
    for(let i=0;i<2;i++)jet.step(1/120,{roll,pitch,burner:1},false);
  }
  return {f:jet,tape};
}

function bandit(id,pose,frame,x,y,z,course,pitch,turn){
  const mark=offset(pose,x,y,z),heading=pose.heading+course;
  const speed=249,rate=speed*cos(pitch)/turn;
  const bank=atan2(speed*turn,9.81);
  const actor={id,team:'red',alive:true,gear:0,burner:1};
  return n=>{
    const s=(n-frame)/60,a=heading+turn*s;
    actor.pos=[mark.x+rate*(cos(heading)-cos(a)),mark.y+speed*sin(pitch)*s,
      mark.z+rate*(sin(heading)-sin(a))];
    actor.rot=new Quaternion().setFromEuler(new Euler(pitch,-a,-bank,'YXZ')).toArray();
    return actor;
  };
}

function missile(burn=Infinity){
  const round={kind:'missile',store:'missile',pos:V(),rot:new Quaternion()};
  return (age,start,velocity,acceleration)=>{
    round.age=age;
    const boost=Math.min(burn,age);
    round.pos.copy(start).addScaledVector(velocity,age).addScaledVector(acceleration,boost*(age-.5*boost));
    round.rot.setFromUnitVectors(nose,velocity.clone().addScaledVector(acceleration,boost).normalize());
    return round;
  };
}

export function create(g,settings){
  settings.weather=1;
  const w=weather(1);
  // The entire turn stays at least 680 m below the fair-weather deck.
  w.mist=w.wet=w.rain=0;w.condition=w.name;
  w.sun.set(-.56,.119,-.82).normalize();
  w.haze.set(0xf6d5b8);w.zenith.set(0x203e6a);w.cloud=.44;
  w.sunlight.setRGB(1.95,1.16,.62);w.ambient.setRGB(.4,.41,.49);
  const {f,tape}=pilotTape();
  const m={id:0,playerId:'lead',sandbox:true,air:true,loadout:f.loadout,networkFrame:{actors:[]},rockets:[]};
  const crossing=bandit('one',tape[80],80,-40,8,113,-.89,.035,-.29);
  const pursuit=bandit('two',tape[242],242,81,4,-111,-.61,.074,-.22);
  const pairs=flares.map(n=>{
    const {time,pos,up,right,forward,speed}=tape[n];
    return {time,pos,up,right,forward,vel:forward.clone().multiplyScalar(speed)};
  });
  const outgoing=missile(2.1),inbound=missile(),rail=tape[launch],pass=tape[closePass];
  const start=rail.pos.clone().addScaledVector(rail.right,4.901)
    .addScaledVector(rail.up,.028).addScaledVector(rail.forward,-1.13);
  const departure=rail.forward.clone().multiplyScalar(rail.speed);
  const motor=rail.forward.clone().multiplyScalar(252).addScaledVector(rail.right,-34).addScaledVector(up,25);
  const miss=offset(pass,1,-12,0);
  const velocity=forward(pass.heading).multiplyScalar(575)
    .addScaledVector(right(pass.heading),-206).addScaledVector(up,30);
  const steer=right(pass.heading).multiplyScalar(-55);
  const origin=miss.clone().addScaledVector(velocity,-2).addScaledVector(steer,2);
  const initial=velocity.clone().addScaledVector(steer,-2);
  return (t,frame)=>{
    Object.assign(f,tape[frame]);
    m.shots=Number(frame>=launch);m.loadout.missiles=4-m.shots;
    m.networkFrame.actors=[crossing(frame),pursuit(frame)];
    m.flares=pairs.filter(pair=>pair.time<=f.time);
    m.rockets.length=0;
    if(frame>=launch)m.rockets.push(outgoing((frame-launch)/60,start,departure,motor));
    if(frame>=closePass-120)m.rockets.push(inbound((frame-closePass+120)/60,origin,initial,steer));
    const back=frame<cut;
    const u=back?t/2:(t-2)/2.5;
    const turn=smooth(1.09,1.88,t);
    const eye=back?offset(f,5+5*u,3.5+2*u,-19+3*u-4.7*turn):offset(f,-7.4-5.8*u,6.45-2.85*u,18-3.1*u);
    const aim=back?offset(f,1.8-1.2*turn,1.24-1.96*turn,1+.6*turn):offset(f,2.7,-.35,-2.9);
    const weaponCamera={phase:'return',apply(camera){
      camera.position.copy(eye);camera.up.copy(up);camera.lookAt(aim);
      camera.rotateZ(back?.055-.23*smooth(.93,1.94,t):-.16+.26*u);
      camera.fov=back?36-4*u+7*turn:35+2*u;
      camera.updateProjectionMatrix();camera.updateMatrixWorld();
      return true;
    }};
    const input={orbitX:0,orbitY:0,range:1,weaponCamera};
    return {f,m,w,input,view:0,flash:0};
  };
}
