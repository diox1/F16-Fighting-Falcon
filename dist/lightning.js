import * as T from './three.module.js';

// One instanced draw for the discharge, its branches and the light scattered
// in the rain. Keep the sky mask in the landscape target's alpha channel.
const vertexShader=`
  attribute vec3 root,tip;
  attribute vec4 profile;
  uniform float height,fog;
  varying vec2 coord;
  varying vec3 shape;
  void main(){
    vec3 a=(modelViewMatrix*vec4(root,1.)).xyz;
    vec3 b=(modelViewMatrix*vec4(tip,1.)).xyz;
    float t=.5+.5*position.y;
    vec3 p=mix(a,b,t);
    float strength=mix(profile.x,profile.y,t);
    float radius=profile.z;
    float atten=exp(-dot(p,p)*fog*fog);
    coord=position.xy;
    if(radius>0.){
      // A soft glow at the cloud base or at the ground contact.
      p.xy+=coord*radius;
    }else{
      // Project the tangent before taking the perpendicular. A minimum
      // angular width preserves the channel at low render resolutions.
      vec2 dir=normalize(a.xy*b.z-b.xy*a.z+vec2(.00001));
      vec2 normal=vec2(dir.y,-dir.x);
      float pixel=max(1.,-2.*p.z)/(height*projectionMatrix[1][1]);
      float core=max(.74*pixel,2.38)*(.43+.57*strength);
      p.xy+=normal*(coord.x*core*8.)+dir*coord.y*core*.45;
    }
    shape=vec3(strength*atten,radius,profile.w);
    gl_Position=projectionMatrix*vec4(p,1.);
  }`;
const fragmentShader=`
  varying vec2 coord;
  varying vec3 shape;
  uniform float flash,transmission;
  void main(){
    float power=shape.x*transmission*flash;
    vec3 energy;
    if(shape.y>0.){
      float r=dot(coord,coord);
      energy=vec3(.46,.62,1.)*(exp(-4.7*r)+.75*exp(-26.*r));
    }else{
      // Fine leaders disappear earlier than the main return channel.
      power*=mix(1.,sqrt(flash),shape.z);
      float d=coord.x*coord.x;
      vec3 hot=vec3(1.83,1.94,2.04)*exp(-92.*d);
      vec3 halo=vec3(.14,.19,.38)*exp(-4.8*d)+vec3(.24,.25,.41)*exp(-18.*d);
      energy=hot+halo;
    }
    gl_FragColor=vec4(energy*power,0.);
  }`;

function randomFor(seed){
  let n=(Math.imul(seed,0x45d9f3b)^0x2cb76eb5)>>>0;
  return ()=>((n=Math.imul(n,1664525)+1013904223>>>0)/4294967296);
}
function location(f,w,start,age){
  const seed=Math.round(start*30), rand=randomFor(seed);
  const pos=f.pos.clone().addScaledVector(f.forward,-age*f.speed);
  const angle=f.heading+(rand()<.5?-1:1)*(.095+.46*rand());
  const distance=1890+rand()*2330+Math.max(0,pos.y-1200)*.73;
  const x=pos.x+distance*Math.sin(angle),z=pos.z-distance*Math.cos(angle);
  const ground=Math.max(0,f.ground(x,z));
  const base=Math.max(ground+520,w.base);
  return {start,seed,pos,angle,base,foot:new T.Vector3(x,ground-4,z)};
}

const capacity=512;
export function lightning(landscape){
  const quality=landscape.getObjectByName('Open water')?.material.uniforms.quality;
  const g=new T.InstancedBufferGeometry(), quad=new T.PlaneGeometry(2,2);
  g.index=quad.index;
  g.setAttribute('position',quad.attributes.position);
  function attribute(name,size){
    const a=new T.InstancedBufferAttribute(new Float32Array(size*capacity),size);
    g.setAttribute(name,a.setUsage(T.DynamicDrawUsage));
    return a;
  }
  const roots=attribute('root',3),tips=attribute('tip',3),weights=attribute('profile',4);
  const uniforms={height:{value:900},fog:{value:0},flash:{value:0},transmission:{value:0}};
  const material=new T.ShaderMaterial({uniforms,vertexShader,fragmentShader,
    transparent:true,depthTest:true,depthWrite:false,toneMapped:false,
    blending:T.CustomBlending,blendSrc:T.OneFactor,blendDst:T.OneFactor,
    blendSrcAlpha:T.ZeroFactor,blendDstAlpha:T.OneFactor});
  const mesh=new T.Mesh(g,material);
  mesh.name='Storm discharge';
  mesh.frustumCulled=false;
  mesh.visible=false;
  mesh.onBeforeRender=renderer=>{uniforms.height.value=renderer.getRenderTarget()?.height||900};
  landscape.add(mesh);

  function generate(event,detail){
    const {seed,foot,angle,base}=event, rand=randomFor(seed+7919);
    const lateral=new T.Vector3(Math.cos(angle),0,Math.sin(angle));
    const depth=new T.Vector3(-lateral.z,0,lateral.x);
    const length=base-foot.y,top=foot.clone();
    top.y=base+440;
    top.addScaledVector(lateral,(rand()-.5)*length*.77);
    top.addScaledVector(depth,(rand()-.5)*length*.47);
    let count=0;
    function part(a,b,width,taper,radius=0,branch=0){
      if(count>=capacity)return;
      roots.setXYZ(count,a.x,a.y,a.z);
      tips.setXYZ(count,b.x,b.y,b.z);
      weights.setXYZW(count++,width,taper,radius,branch);
    }
    function split(a,b,n,points){
      if(n===0){points.push(b);return}
      const amount=a.distanceTo(b);
      const p=a.clone().lerp(b,.39+.22*rand());
      p.x+=(rand()-.5)*amount*.36;
      p.y+=(rand()-.5)*amount*.17;
      p.z+=(rand()-.5)*amount*.36;
      split(a,p,n-1,points);
      split(p,b,n-1,points);
    }
    // Generate the same high-resolution channel for every quality. Skip
    // alternate knots on mobile without shifting its large forks in replay.
    function channel(a,b,levels,intensity,branch){
      const points=[a];
      split(a,b,levels,points);
      const last=points.length-1;
      const stride=detail===0?2:1;
      const value=i=>{
        const fade=Math.min(1,Math.max(.02,(top.y-points[i].y)/400));
        return intensity*fade*(branch?(1-i/last)**.71:1-.22*i/last);
      };
      for(let i=0;i<last;i+=stride){
        part(points[i],points[i+stride],value(i),value(i+stride),0,branch);
      }
      return points;
    }
    const main=channel(top,foot,7,1,0);
    const forks=6+Math.floor(rand()*4);
    for(let i=0;i<forks;i++){
      const p=main[Math.floor(22+rand()*80)], q=p.clone();
      const reach=Math.min(p.y-foot.y,length*(.12+.5*rand()));
      const side=(rand()<.5?-1:1)*reach;
      q.addScaledVector(lateral,side*(.35+.55*rand()));
      q.addScaledVector(depth,reach*(rand()-.5));
      q.y-=reach*(.32+.54*rand());
      const fork=channel(p,q,5,.34+.25*rand(),1);
      if(rand()<.57){
        const j=fork[Math.floor(6+rand()*13)], end=j.clone();
        end.addScaledVector(lateral,side*(rand()-.52)*.49);
        end.y-=reach*(.12+.23*rand());
        if(detail===2)channel(j,end,3,.22,1);
        else split(j,end,3,[]);
      }
    }
    const cloud=main.reduce((a,b)=>Math.abs(b.y-base)<Math.abs(a.y-base)?b:a);
    part(cloud,cloud,.21,.21,Math.min(length*.56,740));
    part(cloud,cloud,.29,.29,Math.min(length*.19,295));
    const contact=foot.clone();contact.y+=14;
    part(contact,contact,.38,.38,87);
    g.instanceCount=count;
    roots.needsUpdate=tips.needsUpdate=weights.needsUpdate=true;
  }

  // game.js already drives a single exp(-7t) flash. Reconstruct its start
  // time and retain recent strikes for the 45-second flight recorder. The
  // tolerance covers interpolation across the onset in either seek direction.
  const history=[];
  let drawn,qualityAtDraw;
  return (f,w,flash,detail=quality?.value??1)=>{
    mesh.visible=flash>.016&&(w.deckStorm??w.storm)>.35;
    if(!mesh.visible)return;
    const age=-Math.log(Math.min(1,flash))/7;
    const start=f.time+(f.crashTime||0)-age;
    let event=history.find(e=>Math.abs(e.start-start)<.76&&e.pos.distanceToSquared(f.pos)<1200*1200);
    if(!event){
      event=location(f,w,start,age);
      history.unshift(event);
      if(history.length>10)history.pop();
    }
    if(drawn!==event||qualityAtDraw!==detail){
      generate(event,detail);
      drawn=event;qualityAtDraw=detail;
    }
    uniforms.fog.value=w.fog;
    uniforms.flash.value=flash;
    uniforms.transmission.value=(1-.79*(w.mist||0))*Math.min(1,(flash-.016)*26);
  };
}
