// A matched pair of pressure crossings, a split-second head-on intercept,
// and a final wingover. Angles are in radians. Moves are sampled at 60 fps.
import {Euler,Vector3,Quaternion} from '../../dist/three.module.js';
import {Flight,atmosphereAt,clamp} from '../../dist/flight.js';
import {ground} from '../../dist/terrain.js';
import {attach,presets} from '../../dist/payload.js';
import {sortie} from '../../dist/missions.js';
import {weather} from '../../dist/atmosphere.js';
import {create as storm} from './storm.js';

const V=(...a)=>new Vector3(...a),Y=V(0,1,0);
const ease=(a,b,t)=>{const x=clamp((t-a)/(b-a));return x*x*(3-2*x)};
const {sin,cos,PI}=Math;
export function create(g,settings,clip){
  if(clip==='storm')return storm(g,settings,150);
  const inside=clip==='cockpit',wave=clip==='compression',cross=clip==='cross';
  settings.weather=inside||wave?0:1;
  const w=weather(settings.weather),m=sortie(0);
  w.rain=w.mist=0;
  if(wave||inside){
    w.sun.set(.75,.49,.09).normalize();w.cloud=.36;w.base=2180;w.wet=.78;
  }else{
    w.sun.set(-.56,.17,-.82).normalize();w.cloud=.38;w.wet=0;
    w.haze.set(0xf6d5b8);w.zenith.set(0x203e6a);
    w.sunlight.setRGB(1.95,1.22,.73);w.ambient.setRGB(.4,.41,.49);
  }
  const initial=wave?[-6120,1725,17850]:inside?[-5580,1500,16420]:cross?[900,1670,-4750]:[-5400,2980,18800];
  const f=new Flight({pos:initial,speed:305,throttle:1,skinSeed:227},ground,()=>{});
  attach(f,m,presets.Dogfight);
  f.burner=1;
  const relative=(x,y,z)=>V(x,y,z).applyQuaternion(f.rot).add(f.pos);
  const place=(t,speed,pitch,heading,bank,travel=speed*t)=>{
    f.time=t+36;f.speed=speed;
    f.rot.setFromEuler(new Euler(pitch,-heading,bank,'YXZ'));
    f.pos.set(...initial).addScaledVector(V(0,0,-1).applyQuaternion(f.rot),travel);
    f.sync();
  };
  let eye,aim,roll,fov;
  const input={orbitX:0,orbitY:0,range:1,weaponCamera:inside?null:{phase:'return',apply(camera){
    camera.position.copy(eye);camera.up.copy(Y);camera.lookAt(aim);camera.rotateZ(roll);
    camera.fov=fov;camera.updateProjectionMatrix();camera.updateMatrixWorld();
    return true;
  }}};
  if(cross)Object.assign(m,{playerId:'lead',sandbox:true,air:true,networkFrame:{actors:[]}});
  return t=>{
    if(wave||inside){
      const release=inside?1.95:2.35,age=t-release,u=t/(inside?3:3.85);
      const speed=atmosphereAt(initial[1]).sound,accel=inside?14:13;
      place(t,speed+age*accel,inside?.031:0,inside?.025:-.21,
        inside?.62-.92*ease(.07,2.42,t):-.12-.62*ease(1.89,3.88,t),
        (speed-accel*release)*t+.5*accel*t*t);
      f.boomAge=age<0?Infinity:age;f.boomArmed=age<0;
      f.sonicBuild=age<0?ease(-release,-.02,age):0;
      if(inside){
        f.g=2.3;f.roll=-.38;input.orbitY=-.056+.048*u;
      }else{
        const a=-.99+1.94*u,r=18.3+7.15*ease(1.37,2.63,t);
        eye=V(cos(a)*r,2.4+3.25*sin(PI*u),sin(a)*r).add(f.pos);
        aim=relative(.04,.13,-1.37+2.13*u);
        roll=.17-.39*u;fov=34+6*ease(1.81,2.59,t);
      }
    }else if(cross){
      // Both aircraft continue past one another. The lens rides off the
      // near right wing, watching the oncoming jet break through the frame.
      // Brief overcrank through the crossing to keep both silhouettes readable.
      const d=t-.49,delta=d*(.46+1.12*d*d),heading=2.15;
      place(.49+delta,264,.025,-.16,.27+.38*t);
      const bandit=V(900,1670,-4750).addScaledVector(f.forward,264*.49)
        .add(V(-1.5,4,-14)).addScaledVector(V(sin(heading),.047,-cos(heading)),delta*278);
      m.networkFrame.actors=[{id:'opposition',team:'red',alive:true,gear:0,burner:1,
        pos:bandit.toArray(),rot:new Quaternion().setFromEuler(new Euler(.047,-heading,-.92,'YXZ')).toArray()}];
      eye=relative(7.15-.97*t,1.15+t,7.1-1.7*t);
      aim=relative(-.48,1.42,-6.5);
      roll=-.13-.24*t;fov=44;
    }else{
      const u=t/2.5,depart=ease(1.27,2.5,t);
      place(t,346,.139,.65,.32+1.08*ease(.16,2.42,t));
      f.vapor=.63*(1-depart);f.g=5.64-3.32*depart;
      const trail=-37+26.43*t+126*Math.max(0,t-1.45)**2;
      eye=V(-12.92,3.48,trail).applyAxisAngle(Y,-.65).add(f.pos);
      aim=relative(0,0,1.3*depart);
      roll=.102-.36*u;fov=31+14*sin(PI*u);
    }
    return {f,m,w,input,view:inside?1:0,flash:0};
  };
}
