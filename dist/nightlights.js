// Warm windows and street lamps, each a single soft point that stays visible
// from the other side of the fjord. They come up only when the moon is the sun.
import * as T from './three.module.js';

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
  const geometry=new T.BufferGeometry();
  geometry.setAttribute('position',new T.Float32BufferAttribute(at,3));
  geometry.setAttribute('look',new T.Float32BufferAttribute(look,2));
  const material=new T.ShaderMaterial({
    uniforms:{sunlight:uniforms.sunlight,gold:uniforms.gold,fog:uniforms.fog,pixels:{value:900}},
    transparent:true,depthWrite:false,blending:T.AdditiveBlending,
    vertexShader:`
      attribute vec2 look;uniform vec3 sunlight;uniform float gold,fog,pixels;varying vec3 glow;varying float soft;
      #include <common>
      void main(){
        float night=gold*(1.-smoothstep(.3,.7,sunlight.g));
        vec4 view=modelViewMatrix*vec4(position,1.);
        float range=length(view.xyz),real=pixels*2.4*look.x/max(1.,-view.z);
        // Below a pixel or two the point keeps its size and loses light instead.
        float shown=clamp(real,2.2,26.);
        float power=min(1.,.30+real/shown)*exp(-range*fog*1.6)*(1.-smoothstep(15000.,24000.,range));
        glow=mix(vec3(1.,.55,.20),vec3(1.,.80,.47),look.y)*power*night*1.5;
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
    lights.visible=uniforms.gold.value>.01&&uniforms.sunlight.value.g<.7;
    material.uniforms.pixels.value=(globalThis.innerHeight||800)/(2*Math.tan((camera.fov||49)*Math.PI/360));
  };
}
