// Glacier Pursuit. One continuous river run, filmed by four cameras.
// The shot and explosion use the same state the campaign renderer consumes.
import * as T from '../../dist/three.module.js';
import {Flight,clamp} from '../../dist/flight.js';
import {ground} from '../../dist/terrain.js';
import {weather,blendWeather} from '../../dist/atmosphere.js';
import {points} from '../../dist/pass.js';
import {sortie} from '../../dist/missions.js';
import {attach} from '../../dist/payload.js';
import {launch,flyMissile} from '../../dist/operations.js';

const v=(...args)=>new T.Vector3(...args),up=v(0,1,0),north=v(0,0,-1);
const snap=(a,b,t)=>{const s=clamp((t-a)/(b-a));return s*s*(3-2*s)};
const start=22528,gap=770;
const launchFrame=240,wingCut=198,missileCut=258,droneCut=310;

// Smooth over the 40 m samples of the game's river centreline. Use the
// same path tangent for aircraft attitude, camera rails and lateral offsets.
const path=new T.CatmullRomCurve3(points.slice(550,626).map(([x,z])=>v(x,0,z)),false,'catmullrom');
const centre=s=>path.getPoint((s-22000)/3000);
function lane(s,x,y){
  const r=centre(s+64).sub(centre(s-64)).normalize().cross(up);
  return centre(s).addScaledVector(r,x).setY(y);
}
function falcon(t){
  const lean=-27*Math.exp(-((t-3.03)**2)/1.18);
  return lane(start+214*t,lean,207-9.35*t+6*Math.cos(1.28*t+.57));
}
function quarry(t){
  const jink=20*Math.sin(t*1.41+.16)+7;
  return lane(start+gap+202*t,jink,195-5.8*t+9*Math.sin(t*1.38)+9*snap(4.2,5.75,t));
}
function attitude(curve,t,pos,rot){
  const h=.33;
  pos.copy(curve(t));
  const velocity=curve(t+h).sub(curve(t-h)).divideScalar(2*h),speed=velocity.length();
  // Integrate the bank demand over the roll-in. A pointwise curvature
  // estimate would snap the aircraft from lock to lock at inflections.
  let bank=0,weight=0;
  for(let i=-8;i<=8;i++){
    const s=t+i*.08,a=curve(s-h),b=curve(s+h),k=.58+.42*Math.cos(i*Math.PI/8);
    const right=b.clone().sub(a).cross(up).normalize();
    const lateral=b.add(a).addScaledVector(curve(s),-2).dot(right)/(h*h);
    bank+=k*Math.atan2(lateral,10.5);
    weight+=k;
  }
  bank/=weight;
  rot.setFromEuler(new T.Euler(Math.asin(velocity.y/speed),-Math.atan2(velocity.x,-velocity.z),-bank,'YXZ'));
  return speed;
}

export function create(g,settings){
  settings.weather=0;
  const w=weather(settings.weather),m=sortie(5);
  const f=new Flight({pos:falcon(0).toArray(),speed:214,throttle:1,skinSeed:7205},ground,()=>{});
  attach(f,m,{tip:'missile',outer:'missile',inner:'empty'});
  m.heard=true;m.phase=1;m.tracking=80;
  const eye=v(),look=v(),forward=v(),right=v(),jetSkin=new T.Quaternion();
  let fov,roll;
  const weaponCamera={
    phase:'return',
    apply(camera){
      camera.position.copy(eye);
      camera.up.copy(up);
      camera.lookAt(look);
      camera.rotateZ(roll);
      camera.fov=fov;
      camera.updateProjectionMatrix();
      camera.updateMatrixWorld(true);
      return true;
    }
  };
  const input={orbitX:0,orbitY:0,range:1,weaponCamera};
  const shot={f,m,w,input,view:0,flash:0};
  function compose(t,frame){
    const missile=m.rockets[0];
    weaponCamera.phase=frame<missileCut?'return':'flight';
    if(frame<wingCut){
      // Chase the high wing around the bend, then cross the tail as the
      // pilot rolls back. A lightly coupled horizon preserves the bank.
      const u=snap(0,3.35,t);
      right.copy(f.forward).cross(up).normalize();
      eye.copy(f.pos).addScaledVector(f.forward,-21.1-1.7*u).addScaledVector(right,-3.6+8.6*u);
      eye.y+=3.58+1.48*u+1.09*Math.sin(1.18*t);
      look.copy(f.pos).addScaledVector(f.forward,6+3*u);
      look.y+=.12+.93*u;
      look.addScaledVector(right,-3.85*(1-u));
      roll=-.14*f.bank;
      fov=46-5*u;
    }else if(frame<missileCut){
      // Track the right rail from outside the wing, clear of the plume.
      const u=snap(3.3,4.3,t);
      jetSkin.copy(f.rot).multiply(new T.Quaternion().setFromAxisAngle(v(1,0,0),f.aoa));
      eye.set(10.6-1.9*u,2.35-.82*u,8.1+.5*u).applyQuaternion(jetSkin).add(f.pos);
      look.set(3.05+1.45*u,.6,-1.2-3*u).applyQuaternion(jetSkin).add(f.pos);
      roll=-f.bank*.67;
      fov=39+4*u;
    }else if(frame<droneCut&&missile){
      // Pace the actual missile from above and outboard. Keep the smoke
      // ribbon below the lens and the moving drone above the seeker.
      const u=snap(4.3,5.17,t);
      forward.copy(missile.dir);
      right.copy(forward).cross(up).normalize();
      eye.copy(missile.pos).addScaledVector(forward,-6.5-2*u).addScaledVector(right,2.75-1.6*u);
      eye.y+=1.7+.62*u;
      look.copy(missile.pos).addScaledVector(forward,6.7+3.1*u);
      look.y-=.41;
      roll=-.19+.24*u;
      fov=38-4*u;
    }else{
      // Compress the last approach against the cliff. The lens opens
      // out as the drone breaks apart and its panels fan downriver.
      const age=Number.isFinite(m.blastAge)?m.blastAge:0;
      const hit=m.blast??m.target;
      forward.copy(north).applyQuaternion(m.rotation);
      right.copy(forward).cross(up).normalize();
      const boom=snap(0,.8,age);
      eye.copy(hit).addScaledVector(forward,-83-43*boom).addScaledVector(right,36+18*boom);
      eye.y+=12+20*boom;
      look.copy(hit).addScaledVector(forward,age?24*(1-Math.exp(-2.17*age)):0);
      look.y+=age*8;
      const shake=age?Math.exp(-6*age):0;
      look.y+=shake*1.45*Math.sin(94*age);
      look.addScaledVector(right,shake*.86*Math.sin(73*age));
      fov=18+27*snap(0,.66,age);
      roll=-.1+.14*boom;
      shot.flash=age?.54*Math.exp(-11*age):0;
    }
  }
  return (t,frame)=>{
    f.time=103+t;
    const last=f.bank;
    f.speed=attitude(falcon,t,f.pos,f.rot);
    f.sync();
    f.climb=f.forward.y*f.speed;
    f.burner=.83+.17*snap(.2,2.5,t);
    f.g=1+.98*(1/Math.max(.13,Math.cos(f.bank))-1);
    f.pull=f.pitch=clamp((f.g-1)/7);
    f.aoa=.013+.033*f.pull;
    f.vapor=.74*clamp((f.g-1.7)/4);
    f.roll=frame?clamp((f.bank-last)*18,-1,1):0;
    f.distance=t*214;
    if(!m.blast){
      m.speed=attitude(quarry,t,m.target,m.rotation);
      m.station=start+214*t;m.advance=start+gap+202*t;
      if(frame===launchFrame)launch(f,m,true,()=>{});
      else if(m.rockets.length&&flyMissile(f,m,1/60,ground)==='hit'){
        m.blast=m.hit=m.target.clone();m.blastAge=0;m.target=null;m.rockets.length=0;
      }
    }else m.blastAge+=1/60;
    if(g.noise)blendWeather(w,settings.weather,1/60,f,g.noise);
    else w.mist=w.wet=w.rain=0;
    compose(t,frame);
    return shot;
  };
}
