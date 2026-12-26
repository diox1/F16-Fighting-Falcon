import * as T from './three.module.js';
import {clamp} from './flight.js';

export {condensation} from './condensation.js';

// Wheel spray is left in world space so the wake follows a winding taxi path.
export function tireWake(scene){
  const N=188,p=new Float32Array(N*3),attributes=new Float32Array(N*4);
  const geo=new T.BufferGeometry();
  geo.setAttribute('position',new T.BufferAttribute(p,3));
  geo.setAttribute('particle',new T.BufferAttribute(attributes,4));
  const u={resolution:{value:900},drizzle:{value:0}};
  const fx=new T.Points(geo,new T.ShaderMaterial({transparent:true,depthWrite:false,uniforms:u,
    vertexShader:`uniform float resolution;attribute vec4 particle;varying vec3 data;
    void main(){
      vec4 pt=modelViewMatrix*vec4(position,1.);
      gl_Position=projectionMatrix*pt;
      gl_PointSize=clamp(resolution*particle.x/max(.1,-pt.z),1.,155.);
      data=particle.yzw;
    }`,
    fragmentShader:`varying vec3 data;
    void main(){
      vec2 p=2.*gl_PointCoord-1.;
      float d=dot(p,p)+sin(9.*p.x+data.z)*cos(p.y*10.)*.076;
      float a=(1.-smoothstep(.04,1.,d))*data.x;
      gl_FragColor=vec4(mix(vec3(.48,.398,.26),vec3(.84,.9,.94),data.y),a);
    }`
  }));scene.add(fx);fx.frustumCulled=false;
  const pool=Array.from({length:N},()=>({at:new T.Vector3(),age:2}));
  let write=0,acc=0,last=-1;
  return (f,dt,w,h,show)=>{
    if(f.time<=last){pool.forEach(e=>e.age=2);acc=0}
    last=f.time;
    const dust=f.surface==='grass',wet=w.rain||0;
    const intensity=f.grounded?clamp((f.speed-4)/42)*clamp((dust?.79:0)+wet+f.touch*1.75+f.brake*.27):0;
    acc+=dt*intensity*184;
    while(acc>=1){
      acc--;
      const e=pool[write++%N],r=Math.random;
      const s=r()>.5?1:-1;
      e.at.copy(f.pos).addScaledVector(f.forward,-.54-r()*f.speed*dt).addScaledVector(f.right,s*1.177);
      e.at.y-=1.79;
      e.age=0;e.lift=.42+r()*1.95;e.side=s*(r()*.86+.54);e.strength=intensity*(.25+r()*.47);
      e.colour=dust?wet*.67:1;e.seed=r()*7;
    }
    let n=0;
    for(const e of pool){
      if(e.age>1.12)continue;
      e.age+=dt;
      e.at.y+=e.lift*dt;e.at.addScaledVector(f.right,e.side*dt);e.at.toArray(p,n*3);
      const k=n*4;
      attributes[k]=.36+e.age*4;attributes[k+1]=e.strength*clamp(1-e.age*.91)**2;
      attributes[k+2]=e.colour;attributes[k+3]=e.seed;n++;
    }
    u.resolution.value=h;fx.visible=show&&n>0&&!f.crashed;geo.setDrawRange(0,n);
    if(fx.visible)geo.attributes.position.needsUpdate=geo.attributes.particle.needsUpdate=true;
  };
}
