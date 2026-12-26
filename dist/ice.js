import * as T from './three.module.js';
import {clamp,position} from './flight.js';

// Engine-exhaust ice crystals can persist at altitude long after the
// brief leading-edge vapor has cleared. Samples are in world space, so
// a climbing turn draws an arc that gradually shears in the wind.
const lifetime=28,spacing=.087,count=336;
const smooth=(a,b,v)=>{const k=clamp((v-a)/(b-a));return k*k*(3-2*k)};
const vertexShader=`
  attribute vec4 parcel;
  uniform float nearPlane;
  varying vec4 s;
  void main(){
    s=parcel;
    vec4 local=modelViewMatrix*vec4(position,1.);
    s.w*=smoothstep(nearPlane+1.,nearPlane+65.,-local.z);
    gl_Position=projectionMatrix*local;
  }
`;
const fragmentShader=`
  precision highp sampler3D;
  uniform sampler3D drift;
  uniform vec3 tint;
  varying vec4 s;
  void main(){
    float u=s.x,age=s.z;
    vec3 st=vec3(s.y*.00089,age*.43,u*.115);
    vec4 a=texture(drift,st);
    vec4 b=texture(drift,st*vec3(3.13,1.54,2.24)+a.rgb*.093);
    float slip=(a.r-.5)*.48+(b.g-.5)*.26;
    float core=abs(u+slip*(.34+age));
    float veil=1.-smoothstep(.02,.89,core);
    float density=clamp(.70+.85*(a.g-.5)+.91*(b.a-.5),0.,1.);
    float alpha=veil*veil*s.w*density;
    if(alpha<.003)discard;
    gl_FragColor=vec4(tint,alpha);
    #include <colorspace_fragment>
  }`;
export function iceWake(scene,noise){
  const geo=new T.BufferGeometry(),idx=[];
  const p=new Float32Array(count*6),st=new Float32Array(count*8);
  for(let i=2;i<count*2;i+=2)idx.push(i-2,i-1,i,i,i-1,i+1);
  geo.setIndex(idx);
  geo.setAttribute('position',new T.BufferAttribute(p,3).setUsage(T.DynamicDrawUsage));
  geo.setAttribute('parcel',new T.BufferAttribute(st,4).setUsage(T.DynamicDrawUsage));
  const tint=new T.Color();
  const material=new T.ShaderMaterial({vertexShader,fragmentShader,
    uniforms:{nearPlane:{value:1},tint:{value:tint},drift:{value:noise}},
    transparent:true,depthWrite:false,forceSinglePass:true,side:T.DoubleSide});
  const mesh=new T.Mesh(geo,material);
  mesh.frustumCulled=false;mesh.name='High altitude ice trail';mesh.visible=false;scene.add(mesh);
  const samples=Array.from({length:count},()=>({v:position(),t:-100,q:0,dist:0}));
  const toEye=position(),axis=position(),side=position(),pt=position(),edge=position(),lastEdge=position();
  let owner,last=-1,active=0,first=0,n=0;
  function append(f,w){
    const {x,y,z}=f.pos;
    const moisture=.65+.32*Math.sin(.00076*x+.00036*z)+.24*Math.cos(.00031*x-.00048*z)+.45*w.storm;
    const ice=smooth(7910,9880,y)*(1-smooth(15200,19100,y))*clamp(moisture+.17)*f.engine;
    if(ice>0)active=f.time+lifetime;
    if(f.time>=active)return;
    if(f.time-last<spacing)return;
    last=f.time;first=(first+count-1)%count;
    const sample=samples[first];
    sample.v.copy(f.pos);
    sample.t=f.time;sample.dist=f.distance;sample.q=ice*(.36+.49*f.throttle);
    n=Math.min(count,n+1);
  }
  return (f,w,camera,input)=>{
    if(owner!==f||f.time<last||input.seek||f.time-last>.35&&n){
      owner=f;last=-1;n=first=active=0;
      if(input.replay&&input.trace)input.trace(f.time-lifetime,f.time,append);
    }
    if(!f.crashed)append(f,w);
    mesh.visible=n>2&&active>f.time;
    if(!mesh.visible)return;
    material.uniforms.nearPlane.value=camera.near;
    tint.copy(w.ambient).multiplyScalar(.64);
    tint.r+=w.sunlight.r*.51;tint.g+=w.sunlight.g*.51;tint.b+=w.sunlight.b*.51;
    const t=f.time+(f.crashTime||0);
    let used=0;
    for(let i=0;i<n;i++){
      const k=(first+i)%count,s=samples[k],age=t-s.t;
      if(age>lifetime)break;
      const fraction=age/lifetime;
      const dz=.41*Math.cos(.0053*s.dist+age*.21);
      pt.copy(s.v);pt.x-=age*(9.7+dz);pt.z-=age*3.6;pt.y+=age*(.79+.24*dz);
      toEye.subVectors(camera.position,pt);
      axis.subVectors(samples[(k+1)%count].v,i?samples[(k+count-1)%count].v:f.pos);
      side.crossVectors(toEye,axis);
      if(side.lengthSq()<.01)side.copy(f.right);
      side.normalize();
      if(i&&side.dot(lastEdge)<0)side.negate();
      lastEdge.copy(side);
      const width=(3.2+age*3.32+9.*fraction*fraction)*(1.+dz*.22);
      const alpha=s.q*smooth(.069,.243,age)*(1-smooth(.1,1,fraction))*(1.-.35*fraction);
      for(const sign of [-1,1]){
        edge.copy(pt).addScaledVector(side,width*sign).toArray(p,used*3);
        const j=used++*4;
        st[j]=sign;st[j+1]=s.dist;st[j+2]=fraction;st[j+3]=i===n-1?0:alpha;
      }
    }
    geo.setDrawRange(0,Math.max(0,used-2)*3);
    geo.attributes.position.needsUpdate=geo.attributes.parcel.needsUpdate=true;
  };
}
