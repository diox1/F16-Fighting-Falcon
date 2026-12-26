// Four tracking rigs. Durations are locked to the sound mix in audio.py.
import {Euler,Vector3,Mesh,MeshBasicMaterial,CanvasTexture,PlaneGeometry} from '../../dist/three.module.js';
import {Flight,clamp,gearY,atmosphereAt} from '../../dist/flight.js';
import {carrier} from '../../dist/airfields.js';
import {ground} from '../../dist/terrain.js';
import {attach,presets} from '../../dist/payload.js';
import {sortie} from '../../dist/missions.js';
import {weather} from '../../dist/atmosphere.js';

const ease=(a,b,t)=>{const v=clamp((t-a)/(b-a));return v*v*(3-2*v)};
const {sin,cos}=Math,V=(...a)=>new Vector3(...a);
// Project the wheel contact patches and the aircraft silhouette onto the
// carrier itself. The standard ground shadow lies below the raised deck.
function deckShadow(scene){
  const canvas=document.createElement('canvas');canvas.width=canvas.height=1024;
  const c=canvas.getContext('2d');
  c.translate(512,512);c.scale(32,32);
  c.fillStyle='#04070d';c.globalAlpha=.55;c.filter='blur(7px)';
  c.beginPath();
  for(const side of [-1,1]){
    const p=[[0,-7.94],[.58,-5.6],[.98,-2],[4.88,.89],[4.84,2],[1.34,2.83],[3,5.86],[3,6.4],[.64,5.82],[0,6.3]];
    if(side===1)p.reverse();
    for(const [x,z] of p)c.lineTo(x*side-6.7,z-5.1);
  }
  c.closePath();c.fill();c.filter='blur(2px)';
  for(const [x,z] of [[0,-3.006],[1.177,.506],[-1.177,.506]]){
    c.globalAlpha=.75;c.beginPath();c.ellipse(x-.16,z-.11,.42,.162,.59,0,Math.PI*2);c.fill();
    c.globalAlpha=.44;c.beginPath();c.moveTo(x,z-.11);c.lineTo(x-3.67,z-2.98);
    c.lineTo(x-4.5,z-3);c.lineTo(x-.14,z+.08);c.fill();
  }
  c.filter='blur(23px)';c.globalAlpha=.34;c.beginPath();c.ellipse(0,0,1.52,5.9,0,0,Math.PI*2);c.fill();
  const material=new MeshBasicMaterial({map:new CanvasTexture(canvas),transparent:true,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-1});
  const plane=new Mesh(new PlaneGeometry(32,32).rotateX(-Math.PI/2),material);
  scene.add(plane);
  return {sync(f){plane.position.set(f.pos.x,carrier.y+.043,f.pos.z)},dispose(){scene.remove(plane);plane.geometry.dispose();material.map.dispose();material.dispose()}};
}

export function create(g,settings,clip){
  const deck=clip==='carrier',hot=clip==='burn',wave=clip==='boom';
  settings.weather=deck?1:hot?4:wave?0:1;
  const w=weather(settings.weather),m=sortie(0);
  w.wet=w.mist=w.rain=0;
  if(deck){
    w.sun.set(.8,.151,.59).normalize();
    w.cloud=.38;w.ambient.setRGB(.47,.44,.47);
  }else if(hot){
    w.sun.set(.95,.28,.47).normalize();w.cloud=.31;w.base=2400;
  }else if(wave){
    w.sun.set(.75,.49,.09).normalize();w.cloud=.36;w.base=2080;w.wet=.61;
  }else{
    w.sun.set(.63,.22,-.665).normalize();w.cloud=.29;w.haze.set(0xf7ceb1);
  }
  const initial=deck?[0,carrier.y+gearY,carrier.z+31]:hot?[-4200,1640,15820]:wave?[-6120,1725,17850]:[-5400,3140,18800];
  const f=new Flight({pos:initial,speed:deck?0:286,gear:+deck,grounded:deck,throttle:deck?.28:.89,skinSeed:227},ground,()=>{});
  attach(f,m,presets.Dogfight);
  const relative=(x,y,z)=>V(x,y,z).applyQuaternion(f.rot).add(f.pos);
  const place=(t,speed,pitch,heading,bank)=>{
    f.time=t+36;f.speed=speed;
    f.rot.setFromEuler(new Euler(pitch,-heading,bank,'YXZ'));
    f.sync();
    f.pos.copy(V(...initial)).addScaledVector(f.forward,t*speed);
    f.sync();
  };
  let eye,aim,roll,fov;
  const input={orbitX:0,orbitY:0,range:1,weaponCamera:{phase:'return',apply(camera){
    camera.position.copy(eye);camera.up.set(0,1,0);camera.lookAt(aim);camera.rotateZ(roll);
    camera.fov=fov;camera.updateProjectionMatrix();camera.updateMatrixWorld();
    return true;
  }}};
  const contact=deck?deckShadow(g.landscape):null;
  const shoot=(t,i)=>{
    if(deck){
      // Glide in from the port bow just as the catapult engages.
      const u=t/2.25,run=ease(1.08,2.25,t);
      if(i)for(let s=0;s<2;s++)f.step(1/120,{burner:t>=1.12?1:0,brake:t<1.12},false);
      contact.sync(f);
      const angle=.97-.68*u;
      eye=relative(-sin(angle)*(20-6*u),3.85-4.1*u,-cos(angle)*(20-6*u)-run*2);
      aim=relative(0,.35,-.7-u*1.6);
      roll=-.046+.085*u;fov=33+u*4;
    }else if(hot){
      const ignition=ease(.285,.48,t),pull=ease(.66,2.5,t),u=t/2.15;
      place(t,278,.051,.27,-.13-.32*u);
      f.throttle=.79+.21*ignition;f.burner=ignition;
      eye=relative(.28+u*1.73+pull*2.52,.28+.47*pull,8.95+pull*6.45);
      aim=relative(.03+.42*pull,-.03+.09*pull,5.96-3.2*pull);
      roll=-.04-.18*u;fov=33+pull*6;
    }else if(wave){
      const u=t/2.85,age=t-1.2;
      place(t,atmosphereAt(initial[1]).sound+age*16,0,-.21,-.18-.56*ease(1.26,2.9,t));
      f.burner=f.throttle=1;f.boomAge=age<0?Infinity:age;f.boomArmed=age<0;
      const a=-.77+1.64*u,r=18.8+5.85*ease(.47,1.54,t);
      eye=V(cos(a)*r,3.7+3*sin(3.14*u),sin(a)*r).add(f.pos);
      aim=relative(.04,.14,-1+1.65*u);
      roll=.155-.33*u;fov=34+6*ease(.83,1.6,t);
    }else{
      // A closing, banked pass. The camera ship stays on its own heading
      // as the Falcon overtakes it and disappears towards the light.
      const u=t/1.5,depart=ease(.55,1.5,t);
      place(t,346,.139,.65,.46+.88*ease(0,1.52,t));
      f.throttle=f.burner=1;f.vapor=.49*(1-depart);f.g=5-2*depart;
      const trail=-19+28*t+112*Math.max(0,t-.77)**2;
      eye=V(-11.4,3.15,trail).applyAxisAngle(V(0,1,0),-.65).add(f.pos);
      aim=relative(0,0,1.3*depart);
      roll=.102-.36*u;fov=34+10*sin(Math.PI*u);
    }
    return {f,m,w,input,view:0,flash:0};
  };
  shoot.dispose=()=>contact?.dispose();
  return shoot;
}
