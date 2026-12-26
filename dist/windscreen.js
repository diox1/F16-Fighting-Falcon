import * as T from './three.module.js';
import {canopyPoint,slip} from './canopy.js';
import {clamp} from './flight.js';

// One dynamic draw for the entire bubble. Each fragment writes a small
// refraction vector, highlight and coverage. The sky and the world can then
// be sampled through the water, before the solid cockpit and HUD are drawn.
const vertexShader=`
  attribute vec4 head,tail,flow;
  uniform vec2 pixels;
  varying vec2 coords,across;
  varying vec4 state;
  void main(){
    vec4 p=projectionMatrix*modelViewMatrix*vec4(head.xyz,1.);
    vec4 q=projectionMatrix*modelViewMatrix*vec4(tail.xyz,1.);
    if(p.w<.018||(flow.x<0.&&q.w<.018)){gl_Position=vec4(2.,2.,2.,1.);return;}
    vec2 delta=(p.xy/p.w-q.xy/q.w)*pixels;
    vec2 axis=delta/max(.00001,length(delta));
    vec2 n=vec2(axis.y,-axis.x);
    vec2 xy=position.xy;
    bool line=flow.x<0.;
    float t=line?xy.y*.5+.5:1.;
    vec4 samplePoint=mix(q,p,t);
    float size=mix(tail.w,head.w,t);
    float radius=clamp(size*projectionMatrix[1][1]*pixels.y/samplePoint.w,line?1.68:2.15,line?4.1:15.);
    if(line){
      samplePoint.xy+=(n*xy.x*radius+axis*xy.y*.75)/pixels*samplePoint.w;
    }else{
      // Flatten an impact ring by the local viewing angle on the bubble.
      vec3 normal=mat3(viewMatrix)*tail.xyz;
      vec2 incline=normalize(normal.xy+vec2(.0001));
      vec2 offset=xy-incline*dot(incline,xy)*(1.-max(.39,abs(dot(normal,normalize((modelViewMatrix*vec4(head.xyz,1.)).xyz)))));
      samplePoint.xy+=offset*radius*samplePoint.w/pixels;
    }
    gl_Position=samplePoint;
    coords=xy;across=n;state=flow;
  }`;
const fragmentShader=`
  varying vec2 coords,across;
  varying vec4 state;
  void main(){
    vec2 q=coords;
    float age=state.x,seed=state.y,alpha=state.z,gain=state.w;
    vec2 normal;
    float shine;
    if(age<0.){
      float a=q.y*.5+.5;
      float thickness=mix(gain,alpha,a);
      float ridges=sin(seed+3.1*a)*.07;
      float crossTrack=q.x+ridges;
      normal=across*crossTrack;
      float rim=1.-smoothstep(.17,1.,abs(crossTrack));
      shine=.07+.14*max(0.,dot(vec2(.47,-.88),normal));
      alpha=thickness*rim;
    }else{
      float r=length(q);
      float theta=atan(q.y,q.x);
      float drop=1.-smoothstep(.7,1.,r);
      float spec=1.-smoothstep(.045,.31,length(q-vec2(.27,-.54)));
      float rim=smoothstep(.54,.9,r);
      normal=q;
      shine=.024+spec*.86+rim*max(0.,dot(vec2(-.21,.73),q))*.79;
      if(age<1.){
        // Ring, crown fingers and the small satellite droplets they shed.
        float s=sqrt(age);
        float fingers=sin(theta*9.+seed)+.63*cos(theta*13.-seed);
        float distanceToRim=abs(r-(.18+.56*s)*(1.+.111*fingers));
        float ring=(1.-smoothstep(.018,.13,distanceToRim))*(1.-age);
        float splinters=(1.-smoothstep(.02,.12,abs(r-.19-.72*s)))*smoothstep(.42,1.36,fingers);
        float core=1.-smoothstep(.09,.235,r);
        drop=clamp(core+.97*ring+splinters*(1.-s)*1.73,0.,1.);
        shine=.045+ring*.49+splinters*.84+core*.12;
        normal=q*(1.15+.4*fingers);
      }
      alpha*=drop;
    }
    if(alpha<.008)discard;
    gl_FragColor=vec4(.5+.5*normal,shine,alpha);
  }`;

const N=1640,history=8,tick=1/60;
const axis=new T.Vector3(1,0,0);
// The spray gripped by a surface survives the plume. Use flight time so
// pausing, replaying and high-refresh playback share the same runoff.
export function sprayFilm(){
  let owner,last=-1,mode,film=0;
  const state={hit:0,film:0,reset:false};
  return (f,view,amount,seek=false)=>{
    const elapsed=f.time-last;
    const reset=owner!==f||mode!==view||seek||elapsed<0||elapsed>.4;
    if(reset)film=0;
    const hit=clamp(1.7*amount);
    const rate=view===1?1.48:2.15;
    film=Math.max(hit,film*Math.exp(-Math.max(0,elapsed)*rate*(.72+.46*clamp(f.speed/250))));
    if(film<.004)film=0;
    last=f.time;owner=f;mode=view;
    state.hit=hit;state.film=film;state.reset=reset;
    return state;
  };
}
export function windshield(renderer){
  const map=new T.WebGLRenderTarget(2,2,{depthBuffer:false});
  const camera=new T.PerspectiveCamera(60,1,.012,2.7),plane=new T.PlaneGeometry(2,2);
  const geo=new T.InstancedBufferGeometry();
  geo.index=plane.index;geo.setAttribute('position',plane.attributes.position);
  const attr=new T.InstancedInterleavedBuffer(new Float32Array(N*history*12),12).setUsage(T.DynamicDrawUsage);
  for(const [i,name] of ['head','tail','flow'].entries())geo.setAttribute(name,new T.InterleavedBufferAttribute(attr,4,4*i));
  const pixels=new T.Vector2();
  const mesh=new T.Mesh(geo,new T.ShaderMaterial({
    uniforms:{pixels:{value:pixels}},vertexShader,fragmentShader,transparent:true,
    depthTest:false,depthWrite:false,side:T.DoubleSide,forceSinglePass:true
  }));
  mesh.frustumCulled=false;
  const data=attr.array;
  const drops=Array.from({length:N},()=>({path:new Float32Array(history*3),age:10}));
  let seed=156724,prev=null,last=-1,acc=0,spawn=0,next=0;
  const random=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
  const down=new T.Vector3(),incident=down.clone(),air=down.clone(),inv=new T.Quaternion();
  const hit={};
  function advance(speed,rain,mist,wet){
    // Flux is highest at the stagnation region. At rest the roof catches
    // most of the rain. In flight, slip and downwash move the impact zone.
    spawn+=(rain*(1490+5400*speed)+mist*615+wet*187)*tick;
    while(spawn>=1){
      spawn--;
      const u=(random()-.5)*3.03,z=-5.405+2.41*random();
      const p=canopyPoint(hit,u,z);
      const incidence=-(p.nx*incident.x+p.ny*incident.y+p.nz*incident.z);
      const fog=random()*(rain*(1490+5400*speed)+mist*615+wet*187)>=rain*(1490+5400*speed);
      if(!fog&&random()>.091+1.53*incidence)continue;
      const d=drops[next];next=(next+1)%N;
      d.u=u;d.station=z;d.age=0;d.length=0;d.index=0;d.du=0;d.dz=0;
      const size=random()**2;
      d.seed=random()*6.283;
      d.r=(.00088+.0034*size)*(fog?.54:1);
      d.strength=(fog?.38:.72+.25*size)*(.67+.33*clamp(incidence*3));
      d.burst=(!fog&&size>.23&&incidence>.05)?.048+.046*random():0;
      d.hold=fog?.23+.45*random():d.burst+.025+.134*(1-size)*random();
      d.mobility=(.38+size*.98)*(.72+.53*random());
      d.lifetime=d.hold+(.17+.39*random())*(1.61-.91*speed);
    }
    for(const d of drops){
      if(!(d.age<d.lifetime))continue;
      d.age+=tick;
      if(d.age>d.hold){
        const p=slip(canopyPoint(hit,d.u,d.station),air);
        const drift=.14*Math.sin(d.seed+d.station*122)+.086*Math.cos(d.seed*6+d.u*69);
        d.du+=(d.mobility*(p.du+p.dz*drift)-d.du)*.27;
        d.dz+=(d.mobility*(p.dz-.064*p.du*drift)-d.dz)*.27;
        d.u+=tick*d.du;d.station+=tick*d.dz;
        if(Math.abs(d.u)>1.542||d.station<-5.486||d.station>-2.926){d.age=10;continue}
      }
      const p=canopyPoint(d,d.u,d.station);
      const i=d.index=(d.index+3)%d.path.length;
      d.path[i]=p.x;d.path[i+1]=p.y;d.path[i+2]=p.z;
      d.length=d.age<=d.hold?1:Math.min(history,d.length+1);
    }
  }
  // On the chase camera the glass is a much smaller round lens. Beads
  // hold for an instant, then stream out from the stagnation point.
  function lensStep(speed,hit,aspect){
    spawn+=tick*hit*(1360+2170*speed);
    while(spawn>=1){
      spawn--;
      const d=drops[next];next=(next+1)%N;
      const size=random()**3;
      d.x=(random()-.5)*1.16*aspect;d.y=(random()-.5)*1.16;d.z=-1;
      d.nx=0;d.ny=0;d.nz=1;d.age=d.index=d.length=0;
      d.r=.0016+.011*size;d.seed=random()*6.28;
      d.strength=.42+.44*size;d.burst=size>.2?.046+.035*random():0;
      d.hold=d.burst+.045+.23*random();
      d.mobility=(.84+1.6*size)*(.35+.85*speed);
      d.lifetime=d.hold+.15+.48*random();
    }
    for(const d of drops){
      if(!(d.age<d.lifetime))continue;
      d.age+=tick;
      if(d.age>d.hold){
        const drive=d.mobility*tick*clamp((d.age-d.hold)*9);
        d.x+=drive*(d.x+.052*Math.sin(d.seed+d.age*33));
        d.y+=drive*(d.y+.115+.03*Math.cos(d.seed+d.age*27));
      }
      if(Math.abs(d.x)>.61*aspect||Math.abs(d.y)>.61){d.age=10;continue}
      const i=d.index=(d.index+3)%d.path.length;
      d.path[i]=d.x;d.path[i+1]=d.y;d.path[i+2]=d.z;
      d.length=d.age<=d.hold?1:Math.min(history,d.length+1);
    }
  }
  let lens=false;
  function draw(f,w,cam,glass,spray,wet){
    if(!glass){
      camera.quaternion.identity();camera.position.set(0,0,0);
    }else{
      inv.setFromAxisAngle(axis,f.aoa).premultiply(f.rot).invert();
      camera.quaternion.copy(inv).multiply(cam.quaternion);
      camera.position.copy(cam.userData.eyeOffset);
    }
    // Keep the near plane in centimetres even at cruising altitude.
    camera.fov=glass?cam.fov:60;camera.aspect=cam.aspect;camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
    const speed=clamp(f.speed/257)**.72;
    incident.set(6,-14,-2.5).addScaledVector(f.forward,-f.speed).applyQuaternion(inv).normalize();
    down.set(0,-1,0).applyQuaternion(inv);
    air.copy(incident).multiplyScalar(.079+speed*2.31).addScaledVector(down,.163*(1-speed));
    air.x+=speed*(f.yaw*.178-f.roll*.039);
    air.y+=speed*(.092-.018*clamp(f.g-1,-2,7));
    const hit=spray?.hit||0;
    if(f!==prev||f.time<last||f.time-last>.4||lens===glass||spray?.reset){
      lens=!glass;prev=f;acc=hit&&!w.wet?.12:.42;next=spawn=0;
      for(const d of drops)d.age=10;
    }else acc+=f.time-last;
    last=f.time;
    while(acc>=tick){
      if(glass)advance(speed,Math.max(w.rain||0,hit),Math.max(w.mist||0,.83*hit),wet);
      else lensStep(speed,hit,cam.aspect);
      acc-=tick;
    }
    let k=0;
    for(const d of drops){
      if(!(d.age<d.lifetime))continue;
      // Reject points outside the pilot's current hemisphere.
      const e=camera.matrixWorldInverse.elements;
      if(d.x*e[2]+d.y*e[6]+d.z*e[10]+e[14]>.14)continue;
      const fade=d.strength*clamp((d.lifetime-d.age)*9)*clamp(wet*5);
      const radius=1.28*d.r*(1-.32*d.age/d.lifetime);
      if(d.length>1){
        const b=d.path;
        let i=d.index;
        for(let j=1;j<d.length;j++){
          const h=(i+b.length-3)%b.length;
          const u=1-(j-1)/history,v=1-j/history;
          const dep=.84+.16*Math.cos(j*1.7+d.seed+d.age*61);
          data[k++]=b[i];data[k++]=b[i+1];data[k++]=b[i+2];data[k++]=radius*.51*u;
          data[k++]=b[h];data[k++]=b[h+1];data[k++]=b[h+2];data[k++]=radius*.51*v;
          data[k++]=-1;data[k++]=d.seed;data[k++]=fade*u*u*.79*dep;data[k++]=fade*v*v*.79*dep;i=h;
        }
      }
      const phase=d.burst>0?Math.min(1,d.age/d.burst):1;
      data[k++]=d.x;data[k++]=d.y;data[k++]=d.z;data[k++]=radius*(phase<1?4.24:1);
      data[k++]=d.nx;data[k++]=d.ny;data[k++]=d.nz;data[k++]=0;
      data[k++]=phase;data[k++]=d.seed;data[k++]=fade;data[k++]=1;
    }
    geo.instanceCount=k/12;
    attr.clearUpdateRanges();attr.addUpdateRange(0,k);attr.needsUpdate=true;
    renderer.setRenderTarget(map);
    const alpha=renderer.getClearAlpha();renderer.setClearAlpha(0);renderer.clear();renderer.setClearAlpha(alpha);
    if(k)renderer.render(mesh,camera);
  }
  return {texture:map.texture,draw,resize(w,h){
    const scale=Math.min(1,1740/Math.max(w,h));
    pixels.set(Math.round(w*scale),Math.round(h*scale));map.setSize(pixels.x,pixels.y);
  }};
}
