// Deep Freeze. Start on the final handover gate and fly the actual autopilot,
// acquisition and release sequence, with one cut from chase ship to the pod.
import {Vector3} from '../../dist/three.module.js';
import {Flight,clamp} from '../../dist/flight.js';
import {ground} from '../../dist/terrain.js';
import {weather} from '../../dist/atmosphere.js';
import {sortie} from '../../dist/missions.js';
import {attach} from '../../dist/payload.js';
import {strikeControls,drawStrikeOptics} from '../../dist/strike-optics.js';
import {tickStrike} from '../../dist/strike-campaign.js';

const quiet=()=>{},dt=1/120;
function podDisplay(f,m,input){
  let hud;
  return (ctx,W,H)=>{
    if(m.strike.pilotView)return;
    if(!m.inset||!m.strike.frame)throw Error('Missing live strike camera');
    // Crop the square EO video to the widescreen frame. Keep its geometry
    // and reticle registered 1:1, repositioning only the two status strips.
    const source=document.getElementById('scene'),{x,y,size}=m.inset;
    ctx.save();
    ctx.imageSmoothingEnabled=true;ctx.imageSmoothingQuality='high';
    ctx.drawImage(source,x,y+size*7/32,size,size*9/16,0,0,W,H);
    const scale=W/1280;
    if(!hud||hud.canvas.width!==W){
      const canvas=document.createElement('canvas');
      canvas.width=canvas.height=W;
      hud=canvas.getContext('2d');
      hud.scale(scale,scale);
    }
    hud.clearRect(0,0,1280,1280);
    drawStrikeOptics(hud,1280,1280,f,{...m,inset:{x:0,y:0,size:1280}},input,false);
    const header=Math.ceil(65*scale),footer=Math.ceil(78*scale);
    ctx.drawImage(hud.canvas,0,(W-H)/2,W,H,0,0,W,H);
    ctx.drawImage(hud.canvas,0,0,W,header,0,0,W,header);
    ctx.drawImage(hud.canvas,0,W-footer,W,footer,0,H-footer,W,footer);
    ctx.restore();
  };
}

export function create(g,settings,clip){
  settings.weather=0;
  const w=weather(0),m=sortie(11),s=m.strike;
  w.cloud=.29;w.wet=w.rain=w.mist=0;w.gold=.2;
  w.sun.set(.86,.61,-.31).normalize();
  const idx=s.plan.gates.length-1,pos=m.path[idx],delta=s.target.clone().sub(pos);
  const f=new Flight({pos:pos.toArray(),speed:s.speed,throttle:.75,
    hdg:Math.atan2(delta.x,-delta.z)*180/Math.PI,skinSeed:771},ground,quiet);
  attach(f,m,{tip:'empty',outer:'empty',inner:'empty'});
  m.index=idx;m.target=pos;f.time=175;
  tickStrike(f,m,0,quiet,quiet,ground);
  s.pilotView=true;
  const input={orbitX:0,orbitY:0,range:1,slewX:0,slewY:0};
  const overlay=podDisplay(f,m,input);
  function step(i){
    if(i>=159){
      // Curve slightly into the gate and settle as the optical zoom closes.
      const x=s.target.x-s.aim.x,z=s.target.z-s.aim.z,r=s.screenUp;
      const u=-x*r.z+z*r.x,v=-x*r.x-z*r.z,d=Math.hypot(u,v);
      const a=.32*clamp(d/90),k=1/Math.max(8,d);
      input.slewX=k*(u*Math.cos(a)-v*Math.sin(a));
      input.slewY=k*(u*Math.sin(a)+v*Math.cos(a));
    }
    const stick=strikeControls(f,m,input,dt);
    if(!stick)throw Error(f.failure||'Failed autopilot handover');
    f.step(dt,stick,false);
    m.action=i>=510&&m.ready;
    tickStrike(f,m,dt,quiet,quiet,ground);
  }
  for(let n=0;s.releaseIn>8.5&&n<9000;n++)step(-1);
  let u=0;
  const relative=(x,y,z)=>new Vector3(x,y,z).applyQuaternion(f.rot).add(f.pos);
  const rig={phase:'return',apply(camera){
    camera.position.copy(relative(13-8*u,8+9*u,6+6*u));
    camera.up.set(0,1,0);
    camera.lookAt(relative(-.7*u,-.35-1.5*u,-.05+.22*u));
    camera.rotateZ(-.13+.26*u);
    camera.fov=40.5+.8*u;camera.updateProjectionMatrix();camera.updateMatrixWorld();
    return true;
  }};
  return (t,i)=>{
    u=clamp(t/2.5);
    s.pilotView=i<150;
    input.weaponCamera=s.pilotView?rig:null;
    step(i);step(i);
    if(i===569&&m.shots!==1)throw Error('Missing B-910 release');
    return {f,m,w,input,view:0,flash:0,overlay};
  };
}
