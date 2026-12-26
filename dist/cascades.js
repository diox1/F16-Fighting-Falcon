import * as T from './three.module.js';
import {along,direction,passFloor} from './pass.js';
const {sin,cos,max,min,hypot,atan,sqrt,ceil}=Math;
const sites=[[10800,1,12],[24470,-1,11]];
const clamp=x=>max(0,min(1,x));

// The same path samples drive both the mesh and the wet zone. Keep the
// dense falling sheet local, but let finer drops spread across the pool.
const falls=[];
let wind=0;
export function waterfallSpray(p){
  for(const {base,v,side,span,pool,path} of falls){
    const h=p.y-pool,dx=p.x-base.x,dz=p.z-base.z;
    if(h<0||h>path[0].y-pool+38||dx*dx+dz*dz>580*580)continue;
    const d=side*(dx*v.z-dz*v.x),k=dx*v.x+dz*v.z;
    if(Math.abs(k)>155)continue;
    // Valley flow runs away from the divide. A crosswind in the same
    // direction as the cloud deck shifts older mist farther downstream.
    const drift=(v.y>0?-11:11)-wind*(v.x+.29*v.z);
    const reach=181+span-wind*side*(v.z-.29*v.x);
    const loft=clamp((179-h)/169);
    let wet=0;
    for(const q of path){
      const dy=p.y-q.y-4;
      if(Math.abs(dy)>48)continue;
      const gap=q.d-d;
      if(gap< -32||gap>222)continue;
      const cross=k-q.k-drift*clamp(gap/105);
      const sheet=clamp(1-(gap/(gap<0?27:69))**2-(cross/(span*2+15))**2-(dy/29)**2);
      const mist=clamp(1-(gap/(gap<0?30:reach))**2-(cross/(79+span*1.7))**2-(dy/48)**2);
      wet=max(wet,sheet*sheet,mist*mist*loft*(.83+.17*q.impact));
    }
    return wet;
  }
  return 0;
}

function geometry(index,attributes){
  const g=new T.BufferGeometry();
  g.setIndex(index);
  for(const [name,[data,n]] of Object.entries(attributes))g.setAttribute(name,new T.Float32BufferAttribute(data,n));
  return g;
}

// Find the first crest, not a higher ridge behind the stream. Trace the
// downhill path in metres and integrate travel time with gravity and drag.
function cascade(station,side,span,ground){
  const base=along(station),v=direction(station),pool=passFloor(station);
  const point=(d,k=0)=>[base.x+side*v.z*d+v.x*k,base.z-side*v.x*d+v.z*k];
  const height=d=>ground(...point(d));
  let foot=30;
  while(height(foot)<pool+3&&foot<190)foot+=2;
  let lip=foot+75;
  for(;lip<foot+286;lip+=4){
    const y=height(lip);
    if(y>pool+155&&(height(lip+18)-y<5||y>pool+460))break;
  }
  const path=[],seed=station*.041;
  let length=0,elapsed=0,speed=4;
  const n=ceil((lip-foot+12)/1.8),step=(lip-foot+12)/n;
  for(let i=0;i<=n;i++){
    const d=lip-step*i;
    const k=span*(.23*sin(d*.054+seed)+.12*cos(d*.093)+.071*sin(d*.164+seed));
    const y=ground(...point(d,k)),prev=path.at(-1);
    const slope=max(0,(height(d+6)-height(d-6))/12);
    const turn=atan((height(d+15)-height(d))/15)-atan((height(d)-height(d-15))/15);
    const impact=clamp(turn*2.6+.55*clamp((34-y+pool)/30));
    if(prev){
      const ds=hypot(step,y-prev.y,k-prev.k);
      const next=min(48,sqrt(max(18,speed*speed*(1-ds*(.009+.023*impact))+19.62*(prev.y-y))));
      length+=ds;elapsed+=2*ds/(speed+next);speed=next;
    }
    path.push({d,k,y,slope,impact,s:length,t:elapsed});
  }

  // A rock-hugging wet bed and a second veil thrown out over the ledges.
  // Both use the same time coordinate. Only the bed has exact 0/1 banks,
  // which are also used by forest.js for the clearing beside the water.
  const pos=[],flow=[],bed=[],index=[];
  function grid(rows,cols,vertex){
    for(let i=0;i<=rows;i++)for(let j=0;j<=cols;j++){
      const m=pos.length/3;
      vertex(i,j/cols);
      if(i<rows&&j<cols)index.push(m,m+cols+1,m+1,m+1,m+cols+1,m+cols+2);
    }
  }
  for(let layer=0;layer<2;layer++)grid(n,layer?8:14,(i,u)=>{
    const {d,k,slope,s,t,impact}=path[i],a=s/length;
    const radius=span*(.84+.62*a+.61*impact+.14*sin(s*.092+seed)+.19*cos(s*.043));
    const offset=(2*u-1)*radius;
    const [x,z]=point(d,k+offset);
    const y=ground(x,z);
    const jump=layer*clamp(slope*1.4)*clamp(a*12)*(.78+.31*cos(s*.09+offset*.36))*(1.4+impact*2.7);
    const [px,pz]=point(d-jump,k+offset);
    pos.push(px,y+.24+slope*.44+jump*.48,pz);
    flow.push(layer?.001+.998*u:u,a,t);
    bed.push(s+seed,offset,impact,layer);
  });

  // Whitecaps at the hydraulic jump fan out across the actual river mesh.
  // The flow drifts downstream as the eddies leave the point of impact.
  const width=span*2.9;
  grid(18,20,(i,u)=>{
    const r=i/18*1.9-.38,b=(u-.5)*2;
    const [x,z]=point(foot-5-r*width,b*width-.24*r*width);
    const h=ground(x,z);
    pos.push(x,h+.24,z);flow.push(.001+.998*u,1,0);
    bed.push(r,b,clamp((pool+7-h)/5),2);
  });
  const sheet=geometry(index,{position:[pos,3],flow:[flow,3],bed:[bed,4]});

  // Spray is emitted all the way down the wall, denser at ledges, then
  // rises in an expanding arc from the pool. Motion is evaluated from the
  // simulation clock so replay, restart and frame rate never change it.
  const verts=[],plume=[],arc=[],uv=[],faces=[];
  let state=station;
  const rand=()=>((state=Math.imul(state,1664525)+1013904223>>>0)/4294967296);
  function puff(d,k,y,size,drift,spread,drop,rise,rate,alpha){
    const [x,z]=point(d,k),[tx,tz]=point(d-drift,k+spread);
    const id=rand()*64,m=verts.length/3;
    for(let i=0;i<4;i++){
      verts.push(x,y,z);arc.push(tx-x,-drop,tz-z,rise);
      plume.push(id,size,rate,alpha);
      uv.push(i%2?1:-1,i<2?-1:1);
    }
    faces.push(m,m+1,m+2,m+1,m+3,m+2);
  }
  for(let i=1;i<n-1;i++){
    const {d,k,impact,s,y}=path[i];
    if(y<pool+3||rand()>.32+.48*impact)continue;
    const offset=k+(rand()-.5)*span*(.73+.78*s/length);
    const h=ground(...point(d,offset)),size=(.22+.42*rand()+.29*impact)*span;
    const drift=5+rand()*7;
    puff(d-1.35,offset,h+1.3,size,drift,(rand()-.5)*size*1.44,
      max(1,h-ground(...point(d-drift,offset))),impact*size*.6,.65+rand()*.6,.37+.32*impact);
  }
  for(let j=0;j<49;j++){
    const fine=j<15,sideways=rand()-.5;
    const size=(fine?.53+.51*rand():.17+.36*rand())*span;
    puff(foot-2-rand()*span*.72,span*sideways*1.7,pool+1.7,size,
      (.54+1.22*rand())*span,sideways*span,0,span*(fine?.8+rand()*.63:.2+rand()*.42),
      fine?.24+rand()*.2:.63+rand()*.41,fine?.31:.59);
  }
  const spray=geometry(faces,{position:[verts,3],arc:[arc,4],plume:[plume,4],uv:[uv,2]});
  spray.computeBoundingSphere();spray.boundingSphere.radius+=span*4;
  return {sheet,spray,zone:{base,v,side,span,pool,path}};
}

const lighting=`
  precision highp sampler3D;
  uniform sampler3D noise;
  uniform float time,mist,gold;
  vec3 foamLight(float light){
    return mix(vec3(.53,.67,.78),vec3(.46,.48,.56),gold)*light*(1.-mist*.48);
  }
`;
export function cascades(scene,ground,noiseTex){
  const uniforms={noise:{value:noiseTex},time:{value:0},mist:{value:0},gold:{value:0}};
  const mat=new T.ShaderMaterial({uniforms,transparent:true,side:T.DoubleSide,
    forceSinglePass:true,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-.65,
    vertexShader:`
      attribute vec3 flow;
      attribute vec4 bed;
      varying vec3 v;
      varying vec4 bank;
      varying float d;
      void main(){
        v=flow;bank=bed;
        vec4 p=modelViewMatrix*vec4(position,1.);
        d=-p.z;
        gl_Position=projectionMatrix*p;
      }`,
    fragmentShader:lighting+`
      varying vec3 v;
      varying vec4 bank;
      varying float d;
      vec4 pool(){
        vec2 p=bank.xy;
        float r=length(p*vec2(.81,1.22));
        vec4 eddy=texture(noise,vec3(p*.84,time*.055));
        vec2 q=vec2(mix(p.x,r,.52)-time*.137,p.y)+.59*(eddy.rg-.5);
        vec4 bubbles=texture(noise,vec3(q*1.84,time*.046));
        vec4 ripples=texture(noise,vec3(q*4.6,time*.072));
        float cap=.48*eddy.g+.53*bubbles.a+.28*ripples.b+.18*bubbles.r;
        float white=smoothstep(.47,.91,cap-.26*r+.12);
        float edge=smoothstep(-.38,-.04,p.x)*(1.-smoothstep(.54,1.13,r+.48*(eddy.r-.5)));
        float skirt=1.-smoothstep(.79,1.,abs(p.y));
        vec3 tint=mix(vec3(.057,.25,.29),foamLight(1.09),white);
        return vec4(tint,edge*skirt*bank.z*(.38+.53*white));
      }
      vec4 falling(){
        float s=bank.x,impact=bank.z,layer=bank.w;
        float a=v.y,x=v.x*2.-1.,travel=v.z-time;
        // Direction and splitting at the rock face stay put. Smaller
        // eddies advect with the falling water, shearing in free air.
        vec4 rock=texture(noise,vec3(x*.56,s*.009,.34+layer*.16));
        vec4 boil=texture(noise,vec3(x*.79,travel*.28,s*.003+layer*.29));
        float bend=x+.38*(rock.g-.5)+.24*(boil.r-.5)+.058*sin(s*.124+4.*rock.r);
        vec3 q=vec3(bend*1.72,travel*.46,s*.002+time*.029);
        vec4 plume=texture(noise,q+.16*(boil.gba-.5));
        float dx=bend+.11*(plume.g-.5);
        vec4 fleck=texture(noise,vec3(dx*5.7,travel*.87,boil.b*.3+time*.032));
        vec4 veins=texture(noise,vec3(dx*4.23,s*.018+rock.r*.18,time*.026));
        // Narrow strands dissolve into broader plumes rather than
        // turning into sparkling pixels at oblique or distant views.
        float detail=1.-smoothstep(.027,.21,fwidth(dx));
        float wisps=detail*(.58*(veins.g-.5)+.51*(fleck.r-.5)+.41*(fleck.b-.5));
        float froth=.52*plume.g+.34*plume.b+.48*boil.g+.23*rock.r+wisps;
        float foam=smoothstep(.37,1.05,froth);
        float obstacle=.68*sin(s*.043)+.48*cos(s*.061)+.21*sin(s*.109);
        float split=smoothstep(.19,1.12,abs(obstacle));
        float grit=.52*(rock.r-.5)-.44*(boil.g-.5)-.44*(plume.r-.5);
        float core=abs(dx-.16*obstacle);
        float lace=abs(dx+.49*obstacle+.08*(boil.b-.5));
        float fringeJet=split*(1.-smoothstep(.01,.20,lace+grit*.42));
        float coverage=max(.73*fringeJet,1.-smoothstep(.015,.66+.16*impact-.17*split,core+grit));
        float fringe=1.-smoothstep(.69,1.,abs(x));
        float broken=smoothstep(.34,.91,froth+.34*impact);
        float air=coverage*(.12+.57*broken);
        float wet=coverage*(.34+.47*foam)+.15*(1.-smoothstep(.4,.86,core+grit));
        float alpha=mix(wet,air,layer)*fringe*smoothstep(0.,.064,a)*(1.-smoothstep(.92,1.,a));
        float light=.46+.42*foam+.16*layer+.14*impact+.37*(boil.b-.5);
        vec3 tint=mix(vec3(.042,.124,.19),foamLight(light),min(1.,.36+.68*foam+.25*layer));
        return vec4(tint,alpha);
      }
      void main(){
        if(d>4400.)discard;
        vec4 col=bank.w>1.5?pool():falling();
        col.a*=1.-smoothstep(2200.,4400.,d);
        if(col.a<.009)discard;
        gl_FragColor=col;
        #include <colorspace_fragment>
      }`
  });
  const air=new T.ShaderMaterial({uniforms,transparent:true,depthWrite:false,
    vertexShader:`
      attribute vec4 plume,arc;
      varying vec4 vapor;
      uniform float time;
      void main(){
        float age=fract(plume.x+time*plume.z);
        vec3 p=position+arc.xyz*age;
        p.y+=arc.w*4.*age*(1.-age);
        vec4 pos=modelViewMatrix*vec4(p,1.);
        pos.xy+=uv*plume.y*(.49+age*1.28);
        float fade=smoothstep(0.,.19,age)*(1.-smoothstep(.48,1.,age));
        fade*=1.-smoothstep(1220.,3040.,-pos.z);
        vapor=vec4(uv,plume.x+age*.22,plume.w*fade);
        gl_Position=projectionMatrix*pos;
      }`,
    fragmentShader:lighting+`
      varying vec4 vapor;
      void main(){
        if(vapor.w<.004)discard;
        vec4 roll=texture(noise,vec3(vapor.xy*.38,vapor.z));
        vec4 spray=texture(noise,vec3(vapor.xy*1.21+.24*roll.rg,vapor.z+.23));
        float veil=dot(vapor.xy,vapor.xy);
        float density=.57*roll.g+.42*roll.b+.42*spray.r+.20*spray.b;
        float alpha=smoothstep(.24,.92,density-.77*veil)*(1.-smoothstep(.56,1.,veil));
        gl_FragColor=vec4(foamLight(.53+.42*roll.g+.24*spray.r),vapor.w*alpha);
        #include <colorspace_fragment>
      }`
  });
  falls.length=0;
  for(const site of sites){
    const {sheet,spray,zone}=cascade(...site,ground);
    falls.push(zone);
    const water=new T.Mesh(sheet,mat),mist=new T.Mesh(spray,air);
    water.name='Glacier spillway';water.renderOrder=2;
    mist.name='Waterfall spray';mist.renderOrder=3;
    scene.add(water,mist);
  }
  return (t,w)=>{
    wind=6+9*(w.storm||0)+3*sin(t*.71);
    uniforms.time.value=t;uniforms.mist.value=w.storm;uniforms.gold.value=w.gold||0;
  };
}
