// The tape stores the aircraft pose at each paired release. All flame,
// sparks and smoke are functions of that pose and elapsed simulation time.
import * as T from './three.module.js';

const {min,max,exp,sin,cos,floor}=Math;
const pairs=6,steps=72,embers=5,smokeLife=2.15;
const V=()=>new T.Vector3();
function fade(a,b,x){
  const t=min(1,max(0,(x-a)/(b-a)));
  return t*t*(3-2*t);
}

// Scene depth clips the distant wake. The first few metres use the
// airframe camera, whose near plane stays close even at high altitude.
const layers=`
uniform float split,closeView;
float visibility(vec3 p){
  float farWeight=smoothstep(split,split+14.,-p.z);
  return mix(farWeight,1.-farWeight,closeView)*smoothstep(1.4,4.,-p.z);
}`;
const flameVertex=layers+`
attribute vec4 head,tail;
attribute float kind;
varying vec2 local;
varying float strength,mode;
void main(){
  vec3 a=(viewMatrix*vec4(head.xyz,1.)).xyz;
  vec3 b=(viewMatrix*vec4(tail.xyz,1.)).xyz;
  vec2 axis=a.xy*b.z-b.xy*a.z;
  axis=dot(axis,axis)>.00001?normalize(axis):vec2(1.,0.);
  local=position.xy;
  vec3 p=mix(a,b,.5+.5*local.x);
  p.xy+=head.w*(axis*local.x+vec2(-axis.y,axis.x)*local.y);
  mode=kind;
  strength=tail.w*visibility(p);
  gl_Position=projectionMatrix*vec4(p,1.);
}`;
const flameFragment=`
varying vec2 local;
varying float strength,mode;
void main(){
  float light;
  vec3 tint;
  if(mode<.5){
    float r=dot(local,local);
    light=exp(-4.9*r)*.26+exp(-29.*r)*.64+exp(-185.*r)*1.5;
    tint=mix(vec3(1.,.153,.012),vec3(1.,.96,.82),exp(-97.*r));
  }else{
    float t=.5+.5*local.x;
    float r=local.y*local.y*(1.+t*2.5);
    light=smoothstep(0.,.12,t)*(1.-smoothstep(.15,1.,t));
    light*=.63*exp(-5.*r)+1.5*exp(-42.*r);
    float heat=exp(-22.*r)*(1.-t)*(mode<1.5?1.:.36);
    tint=mix(vec3(1.,.112,.008),vec3(1.,.92,.61),heat);
  }
  gl_FragColor=vec4(tint,light*strength);
  #include <colorspace_fragment>
}`;
const smokeVertex=layers+`
attribute vec4 state;
varying vec4 wake;
void main(){
  vec4 p=viewMatrix*vec4(position,1.);
  wake=state;
  wake.z*=visibility(p.xyz);
  gl_Position=projectionMatrix*p;
}`;
const smokeFragment=`
uniform highp sampler3D wind;
uniform vec3 lightTint;
varying vec4 wake;
void main(){
  vec3 uv=vec3(wake.x*.071,wake.y*.31,wake.w*.11);
  vec3 curl=texture(wind,uv).rgb-.5;
  float detail=texture(wind,uv*2.43+curl*.147).g-.5;
  float n=.61*curl.x+.51*curl.y+.32*detail;
  float r=abs(wake.x+.39*n);
  float density=(1.-smoothstep(.02,.94,r))*(.78+n*.71);
  vec3 veil=lightTint*(.87+n*.38+.23*curl.z);
  vec3 hot=vec3(1.,.54,.19)*exp(-wake.w*21.)*(1.-r);
  gl_FragColor=vec4(veil+hot,wake.z*density);
  #include <colorspace_fragment>
}`;

function attribute(g,name,size,count,instanced=false){
  const Type=instanced?T.InstancedBufferAttribute:T.BufferAttribute;
  const a=new Type(new Float32Array(size*count),size).setUsage(T.DynamicDrawUsage);
  g.setAttribute(name,a);
  return a;
}
function upload(a,count){
  a.clearUpdateRanges();a.addUpdateRange(0,count*a.itemSize);a.needsUpdate=true;
}

export function defensiveFlares(landscape,airframe,noise){
  const flame=new T.InstancedBufferGeometry(),quad=new T.PlaneGeometry(2,2);
  flame.setIndex(quad.index);flame.setAttribute('position',quad.attributes.position);
  const count=pairs*2*(2+embers);
  const head=attribute(flame,'head',4,count,true),tail=attribute(flame,'tail',4,count,true);
  const kind=attribute(flame,'kind',1,count,true);
  const smoke=new T.BufferGeometry(),vertices=pairs*4*(steps+1);
  const path=attribute(smoke,'position',3,vertices),state=attribute(smoke,'state',4,vertices);
  const index=new T.BufferAttribute(new Uint16Array(pairs*12*steps),1).setUsage(T.DynamicDrawUsage);
  smoke.setIndex(index);
  const split={value:0},lightTint={value:new T.Color()},sunlight=new T.Color();
  function layer(scene,near){
    const uniforms={wind:{value:noise},lightTint,split,closeView:{value:near?1:0}};
    function add(name,geometry,vertexShader,fragmentShader,glow){
      const mesh=new T.Mesh(geometry,new T.ShaderMaterial({
        uniforms,vertexShader,fragmentShader,transparent:true,depthWrite:false,
        side:T.DoubleSide,forceSinglePass:true,toneMapped:false,
        ...(glow?{blending:T.CustomBlending,blendSrc:T.SrcAlphaFactor,blendDst:T.OneFactor,
          blendSrcAlpha:T.ZeroFactor,blendDstAlpha:T.OneFactor}:{})
      }));
      scene.add(mesh);mesh.name=name;mesh.renderOrder=glow?10:6;
      mesh.frustumCulled=false;mesh.visible=false;
      return mesh;
    }
    const fire=add('Defensive flares',flame,flameVertex,flameFragment,true);
    const plume=add('Flare smoke',smoke,smokeVertex,smokeFragment,false);
    return show=>{
      fire.visible=show&&flame.instanceCount>0;
      plume.visible=show&&smoke.drawRange.count>0;
    };
  }
  const far=layer(landscape,false),near=layer(airframe,true);
  const origin=V(),velocity=V(),wind=V(),p=V(),v=V(),end=V(),eye=V(),axis=V(),last=V(),look=V();
  const wake=Array.from({length:steps+1},()=>({pos:V(),age:0,flow:0}));
  let sparks,n,j;
  function emit(type,a,b,width,energy){
    head.setXYZW(sparks,a.x,a.y,a.z,width);
    tail.setXYZW(sparks,b.x,b.y,b.z,energy);
    kind.setX(sparks++,type);
  }
  function release(event,side,age,camera,w,ground){
    const phase=event.time*13.71+side*2.17,burn=2.35+.22*sin(phase);
    if(age<0||age>=burn+smokeLife)return;
    origin.copy(event.pos).addScaledVector(event.right,side*1.07)
      .addScaledVector(event.up,-.52).addScaledVector(event.forward,-3.04);
    velocity.copy(event.vel).addScaledVector(event.right,side*(23+4*cos(phase)))
      .addScaledVector(event.up,-7.8-2*sin(phase)).addScaledVector(event.forward,-6.5);
    // Solve linear drag in the moving air. The vertical terminal speed
    // includes gravity. Cooler smoke loses its momentum much faster.
    const drag=.93+.13*cos(phase*2.37),shear=1+.24*sin(origin.y*.013+.4*event.time);
    wind.set(-7*shear,-9.81/drag,-2*shear);
    velocity.sub(wind);
    const stop=min(age,burn);
    // In chase view the aircraft quickly leaves the entire wake behind.
    // Bound its forward reach, allowing for smoke drift and the streak.
    const reach=max(0,velocity.dot(look))*((1-exp(-drag*stop))/drag+.04);
    const drift=max(0,wind.dot(look))*age+(5-wind.y)*min(smokeLife,age);
    if(eye.subVectors(origin,camera.position).dot(look)+reach+drift+8<0)return;
    let points=0,hit=false;
    for(let i=0;i<=steps;i++){
      const t=min(stop,burn*(i/steps)**1.36),d=age-t;
      const retain=exp(-drag*t),run=(1-retain)/drag;
      p.copy(origin).addScaledVector(velocity,run).addScaledVector(wind,t);
      if(p.y<=max(0,ground(p.x,p.z))){hit=true;break}
      v.copy(velocity).multiplyScalar(retain).add(wind);
      if(d<smokeLife){
        const node=wake[points++],coast=(1-exp(-27*d))/27;
        const flow=phase+run*23,twist=flow*1.53+d*2.1;
        node.age=d;node.flow=flow;
        node.pos.copy(p).addScaledVector(v,coast);
        node.pos.x+=(wind.x+1.12*sin(twist)+.66*cos(flow*3.74))*(d-coast);
        node.pos.z+=(wind.z+.86*cos(twist*.83))*(d-coast);
        node.pos.y+=(1.38+.85*cos(twist)+.37*sin(3.15*flow))*(d-coast);
      }
      if(t===stop)break;
    }
    last.set(0,0,0);
    for(let i=0;i<points;i++){
      const {pos,age:d,flow}=wake[i];
      const distance=eye.subVectors(camera.position,pos).length();
      v.subVectors(wake[min(i+1,points-1)].pos,wake[max(0,i-1)].pos).normalize();
      axis.crossVectors(v,eye);
      const projected=axis.length();
      if(projected<.0001)axis.set(1,0,0).applyQuaternion(camera.quaternion);
      else axis.multiplyScalar(1/projected);
      if(axis.dot(last)<0)axis.negate();
      last.copy(axis);
      const width=(.23+1.23*d+distance*.00081)*(1+.16*sin(3.47*flow+d));
      const opacity=.61*exp(-1.09*d)*(1-fade(1.38,smokeLife,d))
        *(.22+.78*fade(0,.2,projected/max(.01,distance)))*(1-.53*w.storm);
      if(i){
        index.setXYZ(j,n-2,n-1,n);index.setXYZ(j+3,n-1,n+1,n);j+=6;
      }
      for(let s=-1;s<=1;s+=2){
        end.copy(pos).addScaledVector(axis,s*width);
        path.setXYZ(n,end.x,end.y,end.z);
        state.setXYZW(n++,s,flow,opacity,d);
      }
    }
    if(hit||age>=burn)return;
    const range=p.distanceTo(camera.position);
    const power=(1-fade(burn-.67,burn,age))*(1+.14*sin(phase+83*age)+.057*sin(161*age))
      *exp(-range*w.fog)*(1-.63*(w.mist||0));
    emit(0,p,p,1.38+range*.0072,power);
    const exposure=min(.034,age);
    end.copy(p).addScaledVector(velocity,-exposure*exp(-drag*age)).addScaledVector(wind,-exposure)
      .addScaledVector(event.vel,exposure*exp(-6*age));
    emit(1,p,end,.36+.0026*range,power);
    // Small pieces peel away and cool independently. Anchor each to its
    // own shedding instant so scrubbing the tape never advances a pool.
    for(let i=0;i<embers;i++){
      const tick=floor(age*32)-i;
      if(tick<0)break;
      const t=tick/32,d=age-t,angle=tick*2.4+phase,retain=exp(-drag*t);
      const drift=(1-exp(-11*d))/11;
      p.copy(origin).addScaledVector(velocity,(1-retain)/drag+drift*retain).addScaledVector(wind,age)
        .addScaledVector(event.right,8*sin(angle)*drift).addScaledVector(event.up,7*cos(angle)*drift);
      end.copy(p).addScaledVector(velocity,-.008*retain*exp(-11*d));
      emit(2,p,end,.054+.0011*range,power*.86*(1-fade(.013,.15,d)));
    }
  }
  return (f,m,camera,w,cockpit)=>{
    far(false);near(false);
    if(!m.flares?.length)return;
    sparks=n=j=0;
    split.value=max(17,camera.near+3);
    look.set(0,0,-1).applyQuaternion(camera.quaternion);
    lightTint.value.copy(w.ambient).multiplyScalar(.92).add(sunlight.copy(w.sunlight).multiplyScalar(.31));
    for(let i=max(0,m.flares.length-pairs);i<m.flares.length;i++){
      const event=m.flares[i],age=f.time+(f.crashTime||0)-event.time;
      release(event,-1,age,camera,w,f.ground);
      release(event,1,age,camera,w,f.ground);
    }
    flame.instanceCount=sparks;smoke.setDrawRange(0,j);
    if(sparks){upload(head,sparks);upload(tail,sparks);upload(kind,sparks)}
    if(j){upload(path,n);upload(state,n);upload(index,j)}
    far(true);near(!cockpit);
  };
}
