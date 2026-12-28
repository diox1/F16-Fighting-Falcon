// Warm windows and street lamps, each a single soft point that stays visible
// from the other side of the fjord. They come up only when the moon is the sun.
import * as T from './three.module.js';

// Lantern Run: the storm took the power, so every village starts almost dark.
// It wakes from the water outwards once its harbour has answered.
const calls=Array.from({length:6},()=>new T.Vector3()); // x, z, seconds since the answer (below zero: still waiting)
// The six bends of the fjord run (missions.js) and, under each, a small harbour.
export const harbours=[[-400,1150],[-850,-3100],[900,-6050],[3140,-9480],[3060,-11890],[-80,-13900]];
export function shoreNear(ground,[x,z]){
  for(let r=0;r<2600;r+=40)for(let i=0;i<32;i++){
    const a=i*Math.PI/16,dx=Math.cos(a),dz=Math.sin(a),px=x+r*dx,pz=z+r*dz,y=ground(px,pz);
    if(y<1.5||y>16)continue;
    // Which way is the water? A pier needs to know.
    for(let j=0;j<16;j++){
      const b=j*Math.PI/8,sx=Math.cos(b),sz=Math.sin(b);
      if(ground(px+sx*70,pz+sz*70)<0&&ground(px+sx*150,pz+sz*150)<0)return {x:px,z:pz,sx,sz};
    }
  }
  return null;
}
let told=null,answered=[];
export function lanternCalls(m,time){
  if(m?.id!==12){told=null;return null}
  if(told!==m){told=m;answered=[]}
  const reached=m.done?m.path.length:m.index;
  for(let i=0;i<calls.length;i++){
    if(i<reached)answered[i]??=time;
    calls[i].set(m.path[i].x,m.path[i].z,i<reached?Math.max(0,time-answered[i]):-1);
  }
  return calls;
}

export function nightLights(parent,ground,uniforms,poles,buildings){
  const at=[],look=[],seen=new Set();
  const add=(x,y,z,size,tone)=>{at.push(x,y,z);look.push(size,tone)};
  // A fixed scatter per place, so the same windows are lit on every flight.
  const chance=(x,z)=>{const v=Math.sin(x*12.9898+z*78.233)*43758.5453;return v-Math.floor(v)};
  for(const [x,y,z] of poles)add(x,y,z,1.25,.35+.3*chance(x,z));
  for(const group of buildings.values())for(const b of group){
    if(seen.has(b)||b.kind==='car')continue;
    seen.add(b);
    const luck=chance(b.x,b.z);
    if(luck>.74)continue;
    const y=ground(b.x,b.z);
    add(b.x+b.dx*b.w,y+2.2,b.z+b.dz*b.w,1,luck);
    if(luck<.4)add(b.x-b.dz*b.d,y+2.2+3*(luck<.15),b.z+b.dx*b.d,.8,1-luck);
  }
  for(const place of harbours){
    const shore=shoreNear(ground,place);
    if(!shore)continue;
    const {x,z,sx,sz}=shore;
    // Houses thin out along the shore and up the slope.
    for(let i=0;i<150;i++){
      const u=chance(x+i*3.7,z),v=chance(z+i*5.1,x),along=(u-.5)*900*(.35+.65*Math.abs(u-.5)*2),up=230*v*v-20;
      const px=x-sz*along-sx*up,pz=z+sx*along-sz*up,y=ground(px,pz);
      if(y>1.2&&y<70)add(px,y+3,pz,1.1,u);
    }
    for(let i=0;i<9;i++)add(x+sx*i*17,5,z+sz*i*17,1.2,.75);
    add(x-sx*8,ground(x-sx*8,z-sz*8)+17,z-sz*8,7,.22);
  }
  const geometry=new T.BufferGeometry();
  geometry.setAttribute('position',new T.Float32BufferAttribute(at,3));
  geometry.setAttribute('look',new T.Float32BufferAttribute(look,2));
  const material=new T.ShaderMaterial({
    uniforms:{sunlight:uniforms.sunlight,gold:uniforms.gold,fog:uniforms.fog,pixels:{value:900},calls:{value:calls},waiting:{value:0}},
    transparent:true,depthWrite:false,blending:T.AdditiveBlending,
    vertexShader:`
      attribute vec2 look;uniform vec3 sunlight;uniform float gold,fog,pixels,waiting;uniform vec3 calls[6];varying vec3 glow;varying float soft;
      #include <common>
      void main(){
        float night=gold*(1.-smoothstep(.3,.7,sunlight.g));
        vec4 view=modelViewMatrix*vec4(position,1.);
        float range=length(view.xyz),real=pixels*2.4*look.x/max(1.,-view.z);
        // Below a pixel or two the point keeps its size and loses light instead.
        float shown=clamp(real,look.x>5.?8.:2.7,look.x>5.?90.:26.);
        float power=min(1.,.30+real/shown)*exp(-range*fog*1.6)*(1.-smoothstep(15000.,24000.,range));
        if(waiting>.5){
          float near=1.e9,age=-1.;
          for(int i=0;i<6;i++){float d=distance(position.xz,calls[i].xy);if(d<near){near=d;age=calls[i].z;}}
          // The light runs outwards at about 900 m a second, flares up and settles.
          float since=age-near/900.-look.y*.35;
          float on=age<0.?0.:smoothstep(0.,.5,since);
          power*=.13+.87*on+1.3*on*exp(-1.6*max(0.,since));
        }
        glow=mix(vec3(1.,.55,.20),vec3(1.,.80,.47),look.y)*power*night*2.7;
        soft=smoothstep(2.,9.,shown);
        gl_PointSize=shown;
        gl_Position=night<.01?vec4(0.,0.,2.,1.):projectionMatrix*view;
      }`,
    fragmentShader:`
      varying vec3 glow;varying float soft;
      void main(){
        float r=length(gl_PointCoord-.5)*2.;
        float light=mix(1.-smoothstep(.5,1.,r),exp(-7.*r*r)+.22*exp(-2.2*r*r)*(1.-smoothstep(.7,1.,r)),soft);
        gl_FragColor=vec4(glow*light,1.);
      }`
  });
  const lights=new T.Points(geometry,material);
  lights.name='Village lights';lights.frustumCulled=false;lights.renderOrder=2;
  parent.add(lights);
  return camera=>{
    material.uniforms.waiting.value=told?1:0;
    lights.visible=uniforms.gold.value>.01&&uniforms.sunlight.value.g<.7;
    material.uniforms.pixels.value=(globalThis.innerHeight||800)/(2*Math.tan((camera.fov||49)*Math.PI/360));
  };
}
