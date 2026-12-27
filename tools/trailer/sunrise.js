// First light. One port-side dolly, a canopy slider and a low pass that
// accelerates with the shuttle before the jet pulls ahead of the camera.
import {Vector3,Mesh,MeshBasicMaterial,PlaneGeometry,CanvasTexture,DirectionalLight} from '../../dist/three.module.js';
import {Flight,clamp} from '../../dist/flight.js';
import {carrier,catapults,gearY} from '../../dist/airfields.js';
import {ground} from '../../dist/terrain.js';
import {sortie} from '../../dist/missions.js';
import {weather} from '../../dist/atmosphere.js';
import {attach,presets} from '../../dist/payload.js';

const {sin,cos,exp}=Math;
function ease(t){t=clamp(t);return t*t*(3-2*t)}

// The game shadow catcher sits at sea level. Project onto the steel too,
// splitting the near, sharp contact shadow from the elongated low sun cast.
function shadow(scene,sun){
  const map=document.createElement('canvas');
  map.width=1024;map.height=2048;
  const ctx=map.getContext('2d');
  ctx.translate(512,512);ctx.scale(32,32);
  const outline=[[0,-7.88,1.97],[.61,-5.11,1.89],[.9,-3.65,1.9],[1.2,-2.1,2],
    [4.86,.86,1.87],[4.86,2,1.87],[1.43,2.94,1.9],[3.14,5.42,1.87],
    [3.02,6.64,1.84],[.64,5.92,1.92],[0,6.42,1.92]];
  const dx=-sun.x/sun.y,dz=-sun.z/sun.y;
  ctx.fillStyle='#070b19';
  ctx.globalAlpha=.61;ctx.filter='blur(8px)';ctx.beginPath();
  for(const s of [-1,1]){
    if(s===1)outline.reverse();
    for(const [x,z,h] of outline)ctx.lineTo(s*x+h*dx,z+h*dz);
  }
  ctx.closePath();ctx.fill();
  ctx.globalAlpha=.35;ctx.filter='blur(20px)';ctx.beginPath();
  ctx.ellipse(-.36,.6,1.75,6.33,0,0,Math.PI*2);ctx.fill();
  ctx.filter='blur(2px)';
  for(const [x,z] of [[0,-3.006],[1.177,.506],[-1.177,.506]]){
    ctx.globalAlpha=.83;ctx.beginPath();ctx.ellipse(x,z,.25,.45,.2,0,Math.PI*2);ctx.fill();
    ctx.globalAlpha=.49;ctx.beginPath();ctx.moveTo(x-.15,z);
    ctx.lineTo(x+1.8*dx-.15,z+1.8*dz);ctx.lineTo(x+1.8*dx+.15,z+1.8*dz);
    ctx.lineTo(x+.15,z);ctx.fill();
  }
  const material=new MeshBasicMaterial({map:new CanvasTexture(map),transparent:true,
    depthWrite:false,polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-1});
  const plane=new Mesh(new PlaneGeometry(32,64).rotateX(-Math.PI/2),material);
  scene.add(plane);
  return {
    update(f){
      const altitude=f.pos.y-carrier.y-gearY;
      material.opacity=1-ease(altitude/5);
      plane.visible=material.opacity>0;
      plane.position.set(f.pos.x+dx*altitude,carrier.y+.042,f.pos.z+16+dz*altitude);
    },
    dispose(){scene.remove(plane);plane.geometry.dispose();material.map.dispose();material.dispose()}
  };
}

export function create(g,settings){
  const previous=settings.weather;
  settings.weather=1;
  const w=weather(1),m=sortie(0),rail=catapults[0];
  w.sun.set(.242,.103,-.970).normalize();
  w.zenith.set(0x263d69);w.haze.set(0xffcf9f);
  w.sunlight.setRGB(2.21,1.13,.54);w.ambient.setRGB(.373,.397,.49);
  Object.assign(w,{cloud:.39,base:2440,mist:0,wet:0,rain:0,fog:.000043});
  const f=new Flight({pos:[carrier.x+rail.x,carrier.y+gearY,carrier.z+rail.z],
    speed:0,gear:1,grounded:true,throttle:0,skinSeed:227},ground,()=>{});
  attach(f,m,presets.Dogfight);
  f.time=12;
  const contact=shadow(g.landscape,w.sun);
  const rim=new DirectionalLight(0xffc598,.78);
  rim.position.set(-.82,.44,-.64);
  g.planeScene.add(rim);
  const eye=new Vector3(),aim=new Vector3();
  let roll=0,lens=36;
  const input={orbitX:0,orbitY:0,range:1,weaponCamera:{phase:'return',apply(camera){
    camera.position.copy(eye);camera.up.set(0,1,0);camera.lookAt(aim);camera.rotateZ(roll);
    camera.fov=lens;camera.updateProjectionMatrix();camera.updateMatrixWorld();
    return true;
  }}};
  const shot={f,m,w,input,view:0,flash:0};
  let last=0;
  function shoot(t,frame=Math.round(t*60)){
    while(last<frame){
      const release=++last>=465;
      for(let k=0;k<2;k++){
        f.step(1/120,{brake:!release,burner:release,pitch:f.grounded?0:.60},false);
        if(!f.grounded&&f.alt>carrier.y+4.5)f.gearTarget=0;
      }
    }
    contact.update(f);
    if(frame<330){
      // Descend alongside the ship, bringing the island through the
      // right side of the frame as the lens discovers the port shuttle.
      const u=t/5.5,a=.545+.435*u+.303*u*u;
      const r=395*exp(-2.38*u);
      eye.set(-sin(a)*r,3.9+(.112+.089*u)*r,cos(a)*r).add(f.pos);
      aim.set(1.7*(1-u),8.4*(1-u)+.18,7*(1-u)-1.1).add(f.pos);
      roll=.027-.06*u;lens=36.2-4*u;
    }else if(frame<510){
      // Track the bubble canopy from just ahead of the intake. At
      // release the pilot moves forward through the frame.
      const u=(t-5.5)/3,a=.62+1.13*u,r=3.7-1.24*u;
      const run=ease((t-7.75)/.83);
      eye.set(-r*sin(a),1.29-.77*u,-4.01-r*cos(a)+.87*run).add(f.pos);
      aim.set(.01,.724,-4.08+.15*u+.48*run).add(f.pos);
      roll=-.09+.139*u;lens=29.6+3.1*run;
    }else{
      // Stay inches above the deck for the acceleration, then swing
      // behind the left wing as the wheels leave the shuttle.
      const u=(t-8.5)/3,turn=ease((u-.16)/.88),climb=ease((u-.47)/.53);
      const a=.87+1.87*turn,r=15.7-.7*u+10.6*climb;
      eye.set(-sin(a)*r,-1.39+.32*u+4.39*climb,-cos(a)*r).add(f.pos);
      aim.set(.03,.2+.48*climb,-1.4+2.4*turn).add(f.pos);
      roll=.044-.107*turn;lens=41-6*turn;
    }
    rim.intensity=.62+.71*ease((t-4.5)/1.4)-.89*ease((t-7.7)/1.1);
    return shot;
  }
  shoot.dispose=()=>{
    contact.dispose();g.planeScene.remove(rim);rim.dispose();settings.weather=previous;
  };
  return shoot;
}
