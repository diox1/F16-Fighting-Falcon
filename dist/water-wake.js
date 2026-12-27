// Pressure wash left by a low pass. Fixed-distance samples stay in the
// world while the jet turns away. Each pair draws both a foam patch and
// the droplets it threw up, using the weather volume for turbulent breakup.
import * as T from './three.module.js';
import {ground,riverWater} from './terrain.js';
import {onDeck} from './airfields.js';

const spacing=3.4,lifetime=2.45,capacity=Math.ceil(790*lifetime/spacing)+2;
const ease=x=>(x<=0?0:x>=1?1:x*x*(3-2*x));
export function washPower(speed,height){
  if(!(height>0))return 0;
  const flow=ease((speed-47)/405);
  return (.24+.76*flow)*ease((speed-47)/72)*(1-ease((height-2)/(19+41*flow)));
}

function water(x,z){
  if(onDeck(x,z))return NaN;
  const h=ground(x,z);
  return h<0?0:riverWater(x,z,h)?h:NaN;
}

// Estimate the available water on both sides only once per station.
// Don't push foam around a headland, across the deck or up gravel bars.
function bank(x,z,dx,dz,h){
  for(let r=3;r<=57;r+=6){
    if(!(Math.abs(water(x+dx*r,z+dz*r)-h)<1.55))return Math.max(.4,r-3);
  }
  return 60;
}

const vertexShader=`
  uniform float clock,storm;
  attribute vec4 start,end,flowA,flowB,shore;
  varying vec4 parcel;
  varying vec3 ripple;
  varying float mist;
  void main(){
    mist=abs(position.z);
    float air=step(.5,mist);
    // Start each spray burst at its newest endpoint, at zero age.
    float a=mix(position.y,1.,air);
    vec4 sampleAt=mix(start,end,a);
    vec4 current=mix(flowA,flowB,a);
    vec2 limit=mix(shore.xy,shore.zw,a);
    vec2 right=current.xy;
    float t=max(0.,clock-sampleAt.w);
    float power=current.z;
    float delay=1.-exp(-13.*t);
    float fan=(.26+.74*power)*(4.8+11.*delay+26.*(1.-exp(-1.7*t))+6.*t);
    vec3 p=sampleAt.xyz;
    float weight=smoothstep(.0,.019,t)*power;
    if(air<.5){
      float x=position.x*fan;
      p.xz+=right*x;
      // Skim the top of the wave field instead of slicing through
      // the large, coarser wave triangles at a grazing rear angle.
      p.y+=(p.y>0. ? .44 : .65+storm*1.08);
      float edge=x<0.?limit.x:limit.y;
      // A central depressed sheet, two breaking shoulders and a long
      // tail of turbulent foam. Each station rolls out independently.
      weight*=smoothstep(.007,.035,t)*(1.-smoothstep(.06,2.32,t));
      weight*=.35+.65*exp(-2.4*t);
      parcel=vec4(position.x,t,edge-abs(x),weight);
      ripple=vec3(p.xz*.077,clock*.17);
      gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
    }else{
      float side=sign(position.z);
      float fine=mist-1.;
      float key=fract(current.w*1.71+position.z*.351);
      vec3 seed=fract(vec3(15.923,53.671,23.711)*key);
      float expel=1.-.62*exp(-46.*t)-.38*exp(-9.*t);
      float spread=fan*side*(.27+.27*fine+.31*seed.x)+2.4*side*power*(expel-delay);
      float rise=(.26+.74*power)*(.18+expel*(3.6+5.8*seed.y+2.9*fine));
      p.xz+=right*spread+vec2(right.y,-right.x)*(seed.z-.5)*4.;
      p.xz-=vec2(1.,.29)*(2.2+storm*5.)*t*t;
      p.y+=rise*exp(-2.05*t);
      float size=(.45+.55*power)*(.84+expel*(2.8+4.5*seed.z+2.4*fine)+1.5*t);
      float edge=side<0.?limit.x:limit.y;
      weight*=smoothstep(.0,size,edge-abs(spread))*(1.-smoothstep(.055,.78+.78*fine,t));
      vec4 eye=viewMatrix*vec4(p,1.);
      weight*=smoothstep(.5,1.42,-eye.z/size)*(.4+.25*seed.y-.27*fine);
      weight*=(.043+.957*exp(-19.*t))*(.47+.53*power);
      // Tilt the billow in the direction the slipstream throws it, with
      // a broad low skirt of foam beneath the finer suspended spray.
      vec2 span=(viewMatrix*vec4(right.x*side,.41,right.y*side,0.)).xy;
      // Collapse spent billboards before rasterization.
      vec2 uv=position.xy*step(.002,weight);
      eye.xy+=size*(uv+span*dot(uv,span)*.46)*vec2(1.23,.9);
      parcel=vec4(uv,t,weight);
      ripple=vec3(key*3.+t*.21,seed.y,seed.z);
      gl_Position=projectionMatrix*eye;
    }
  }
`;

const fragmentShader=`
  precision highp sampler3D;
  uniform sampler3D noise;
  uniform vec3 light;
  varying vec4 parcel;
  varying vec3 ripple;
  varying float mist;
  void main(){
    if(parcel.w<.002)discard;
    float alpha,shade;
    if(mist<.5){
      float t=parcel.y;
      vec4 swirl=texture(noise,ripple*.176);
      vec4 a=texture(noise,ripple+swirl.rbg*.14);
      vec4 b=texture(noise,ripple*3.72+a.bga*.21);
      float x=abs(parcel.x+.43*(swirl.b-.5)+.45*(a.r-.5)+.11*(b.g-.5));
      float crest=1.-smoothstep(.012,.164,abs(x-.63));
      float breaker=1.-smoothstep(.0,.082,abs(x-.81));
      float bubbles=.28*a.g+.32*a.a+.28*b.b+.24*b.r;
      float foam=smoothstep(.28,.82,bubbles+.24*crest+.19*breaker-.09*t);
      float skirt=1.-smoothstep(.68,.99,abs(parcel.x));
      float rim=smoothstep(.05,2.,parcel.z);
      float wash=smoothstep(.13,.82,.63*swirl.g+.43*swirl.b+.21*a.g);
      alpha=parcel.w*skirt*rim*(.07+.44*foam+.27*crest+.16*breaker)*(.28+.85*wash);
      shade=.48+.68*foam+.15*crest;
    }else{
      vec2 uv=parcel.xy;
      if(dot(uv,uv)>1.)discard;
      vec4 cloud=texture(noise,ripple+vec3(uv*.46,0.));
      vec4 jets=texture(noise,ripple.yzx+vec3(uv*1.44,.12)+.23*cloud.gbr);
      vec2 offset=uv+.41*(cloud.rg-.5)+.18*(jets.ab-.5);
      float d=dot(offset,offset);
      float flecks=.51*cloud.g+.47*cloud.b+.31*jets.g+.31*jets.a;
      float lobe=smoothstep(.18,.83,flecks-d*.72);
      alpha=parcel.w*lobe*(1.-smoothstep(.47,1.,dot(uv,uv)));
      shade=.49+.34*jets.r+.32*cloud.a+.22*uv.y;
    }
    gl_FragColor=vec4(light*shade,alpha);
    #include <colorspace_fragment>
  }
`;

function patch(compact){
  const geo=new T.InstancedBufferGeometry(),verts=[],index=[];
  for(let i=0;i<=8;i++){
    const x=i*.25-1,j=i*2;
    verts.push(x,0,0,x,1,0);
    if(i)index.push(j-2,j-1,j,j,j-1,j+1);
  }
  for(const layer of compact?[-1,1]:[-1,1,-2,2]){
    const j=verts.length/3;
    verts.push(-1,-1,layer,1,-1,layer,-1,1,layer,1,1,layer);
    index.push(j,j+1,j+2,j+1,j+3,j+2);
  }
  geo.setAttribute('position',new T.Float32BufferAttribute(verts,3));
  geo.setIndex(index);
  for(const name of ['start','end','flowA','flowB','shore'])
    geo.setAttribute(name,new T.InstancedBufferAttribute(new Float32Array(capacity*4),4).setUsage(T.DynamicDrawUsage));
  geo.instanceCount=0;
  return geo;
}

export function waterWake(scene,noise,compact=false){
  const uniforms={clock:{value:0},storm:{value:0},noise:{value:noise},light:{value:new T.Color()}};
  const geo=patch(compact),attr=geo.attributes,keyLight=new T.Color();
  const dynamic=[attr.start,attr.end,attr.flowA,attr.flowB,attr.shore];
  const mat=new T.ShaderMaterial({uniforms,vertexShader,fragmentShader,transparent:true,
    depthWrite:false,forceSinglePass:true,side:T.DoubleSide});
  const mesh=new T.Mesh(geo,mat);
  mesh.visible=mesh.frustumCulled=false;
  mesh.name='Low pass • spray and foam';mesh.renderOrder=3;
  scene.add(mesh);
  const stations=Array.from({length:capacity},()=>({}));
  const prev=new T.Vector3();
  let owner,last=-1,first=0,n=0,carry=0,linked=false,prevSpeed=0,dirty=false;

  function sample(x,y,z,dx,dz,speed,t){
    // Compression begins under the nose, ahead of the wing.
    x+=dx*4.8;z+=dz*4.8;
    const h=water(x,z),power=washPower(speed,y-h);
    if(!(power>.003)){linked=false;return}
    if(n===capacity){first=(first+1)%capacity;n--}
    const s=stations[(first+n++)%capacity];
    dirty=true;
    s.x=x;s.y=h;s.z=z;s.t=t;
    s.power=power;s.rx=-dz;s.rz=dx;
    s.left=bank(x,z,dz,-dx,h);s.right=bank(x,z,-dz,dx,h);
    s.join=linked;linked=true;
    s.seed=(Math.sin(x*2.39+z*.31)*.5+.5);
  }
  function append(f){
    const t=f.time+(f.crashTime||0),dt=t-last;
    const {x,y,z}=f.pos;
    const dx=x-prev.x,dz=z-prev.z,length=Math.hypot(dx,dz);
    // Keep the crash clock running to leave the water settling naturally.
    if(f.crashed||f.grounded||f.speed<47||y>300||last<0||dt>.35||length>dt*830+5){
      carry=0;linked=false;
    }else if(length>.0001){
      for(let d=spacing-carry;d<=length;d+=spacing){
        const u=d/length;
        sample(prev.x+dx*u,prev.y+(y-prev.y)*u,prev.z+dz*u,dx/length,dz/length,
          prevSpeed+(f.speed-prevSpeed)*u,last+dt*u);
      }
      carry=(carry+length)%spacing;
    }
    last=t;prev.copy(f.pos);prevSpeed=f.speed;
  }
  function upload(){
    let count=0;
    for(let i=1;i<n;i++){
      const b=stations[(first+i)%capacity];
      if(!b.join)continue;
      const a=stations[(first+i-1)%capacity];
      attr.start.setXYZW(count,a.x,a.y,a.z,a.t);
      attr.end.setXYZW(count,b.x,b.y,b.z,b.t);
      attr.flowA.setXYZW(count,a.rx,a.rz,a.power,a.seed);
      attr.flowB.setXYZW(count,b.rx,b.rz,b.power,b.seed);
      attr.shore.setXYZW(count,a.left,a.right,b.left,b.right);
      count++;
    }
    mesh.visible=count>0;
    geo.instanceCount=count;
    if(!count)return;
    for(const field of dynamic){
      field.clearUpdateRanges();field.addUpdateRange(0,count*4);field.needsUpdate=true;
    }
  }
  return (f,w,input)=>{
    const time=f.time+(f.crashTime||0);
    if(owner!==f||time<last||input.seek||time-last>.35){
      owner=f;first=n=carry=0;linked=false;last=-1;dirty=true;
      if(input.replay&&input.trace)input.trace(time-lifetime,time,append);
    }
    if(time!==last)append(f);
    while(n&&time-stations[first].t>lifetime){first=(first+1)%capacity;n--;dirty=true}
    // A paused frame or a high-refresh display only advances the uniforms
    // until a new station enters the trail or an old one expires.
    if(dirty){upload();dirty=false}
    if(!mesh.visible)return;
    uniforms.clock.value=time;uniforms.storm.value=w.storm||0;
    uniforms.light.value.copy(w.ambient).multiplyScalar(.91).add(keyLight.copy(w.sunlight).multiplyScalar(.39));
  };
}
