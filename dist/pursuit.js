// Original uncrewed range target, training rockets and their visual effects.
// Positions and guidance come from the mission. This module consumes poses.
import * as T from './three.module.js';
import {swiftMissile,longreachMissile,podRocket} from './stores.js';
import {damageScale} from './payload.js';
import {droneScale} from './contact.js';
import {airborne} from './airborne.js';
import {waterImpacts} from './water-impact.js';
import {gearY} from './airfields.js';

const tau=Math.PI*2,side=[-1,1];
const V=(x=0,y=0,z=0)=>new T.Vector3(x,y,z);
const clamp=x=>Math.min(1,Math.max(0,x));
const mix=(a,b,t)=>a+(b-a)*t;
const fade=(a,b,x)=>{const t=clamp((x-a)/(b-a));return t*t*(3-2*t)};
const spow=(x,k)=>Math.sign(x)*Math.abs(x)**k;
const seeded=seed=>()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
const drag=(t,k)=>(1-Math.exp(-k*t))/k;
// In the forward cockpit the airframe stays hidden. The same close camera
// can still draw a passing missile without changing the world depth range.
export const inboundLayer=2;

// All surfaces of one vehicle share a batch, with local paint and markings.
function metalwork(){
  const p=[],c=[],idx=[],color=new T.Color();
  function surface(paint,n,m,fn){
    const first=p.length/3;
    for(let j=0;j<=m;j++)for(let i=0;i<=n;i++){
      const [x,y,z,tint=paint]=fn(i/n,j/m,i,j);
      p.push(x,y,z);color.set(tint);c.push(color.r,color.g,color.b);
      if(i&&j){
        const k=first+j*(n+1)+i;
        idx.push(k-n-2,k-n-1,k,k-n-2,k,k-1);
      }
    }
  }
  function panel(col,a,b,c,d){
    const points=[a,b,d,c];
    surface(col,1,1,(u,v)=>points[2*v+u]);
  }
  // Cross sections run down the longitudinal axis, with a ratio for the
  // flat-sided intakes. The outboard engines have independent centre lines.
  function hull(col,x,sections,n=16){
    surface(col,n,sections.length-1,(u,v,i,j)=>{
      const [z,y,w,h,k=1,tint=col,shift=0]=sections[j];
      return [x+shift+w*spow(Math.sin(tau*u),k),y+h*spow(Math.cos(tau*u),k),z,tint];
    });
  }
  function tube(col,x,y,z,l,r,r2=r,n=12){
    hull(col,x,[[z,y,r,r],[z+l,y,r2,r2]],n);
  }
  function disk(col,x,y,z,r,n=14){
    surface(col,n,1,(u,v)=>[x+r*v*Math.cos(tau*u),y+r*v*Math.sin(tau*u),z]);
  }
  // Airfoil stations store span, two chord limits, camber and half depth.
  function wing(s,sections,paint,vertical=false,cant=0){
    function point(j,t,k){
      const [q,a,b,y,w]=sections[j];
      const h=w*(.046+Math.sin(Math.PI*t)**.62)*k;
      return vertical?[s*(y+cant*q+h),q,mix(a,b,t)]:[s*q,y+h,mix(a,b,t)];
    }
    for(let j=0;j<sections.length-1;j++){
      const col=paint[j];
      for(const k of side)surface(col,8,1,(u,v)=>{
        const t=.5-.5*Math.cos(Math.PI*u);
        return [...point(j+v,t,k),u===0&&col!==red?0x929ca5:col];
      });
      for(const t of [0,1])panel(black,point(j,t,1),point(j+1,t,1),point(j+1,t,-1),point(j,t,-1));
    }
    for(const j of [0,sections.length-1])surface(paint[0],8,1,(u,v)=>point(j,.5-.5*Math.cos(Math.PI*u),2*v-1));
  }
  function finish(name){
    const g=new T.BufferGeometry();
    g.setAttribute('position',new T.Float32BufferAttribute(p,3));
    g.setAttribute('color',new T.Float32BufferAttribute(c,3));
    g.setIndex(idx);g.computeVertexNormals();g.computeBoundingSphere();
    const mat=new T.MeshStandardMaterial({vertexColors:true,metalness:.325,roughness:.42,side:T.DoubleSide});
    const mesh=new T.Mesh(g,mat);mesh.name=name;
    return mesh;
  }
  return {surface,panel,hull,tube,disk,wing,finish,get count(){return idx.length}};
}

const black=0x11161c,graphite=0x303b47,steel=0x64717c,red=0xe23824,ivory=0xe7e0c8;
function drone(){
  const batch=metalwork();
  const {hull,tube,disk,surface,panel,wing,finish}=batch;
  hull(graphite,0,[
    [-7.39,-.14,.014,.014],[-7.14,-.12,.286,.18,.89,0x474e57],
    [-6.35,-.05,.57,.311,.825,0x343d47],[-5.78,-.033,.67,.381,.768,0x262e36],
    [-5.67,-.019,.707,.41,.761,0x70787e],[-5.13,.032,.77,.531,.72],
    [-3.65,.071,.985,.73,.65],[-2.474,.11,1.264,.817,.59],
    [-.719,.095,1.361,.82,.57],[1.657,.043,1.18,.71,.58],
    [3.455,.018,.979,.553,.65],[5.013,-.044,.686,.364,.76],
    [5.576,-.049,.337,.209,.723,0x4c5561],[5.71,-.051,.029,.052,.8,black]
  ],28);
  // Recessed dark sensor blister and red air-data band.
  hull(0x101a22,0,[[-5.837,.268,.078,.057],[-5.17,.397,.439,.255],[-4.078,.59,.56,.318],
    [-3.407,.661,.52,.248,.795,0x29323c],[-2.671,.708,.418,.207,.817],[-1.854,.77,.142,.074]],20);
  hull(red,0,[[-5.738,-.023,.699,.401,.75],[-5.601,-.014,.724,.426,.756]],24);
  hull(0x212b33,0,[[-2.369,.84,.116,.059],[1.029,.801,.231,.188,.51],[3.31,.553,.166,.147,.63],[5.183,.245,.021,.054]],12);
  for(const s of side){
    // The cranked mainplane and high canted fins leave a recognizable
    // silhouette from the player's six-o'clock position even in a hard bank.
    wing(s,[
      [.615,-4.016,4.55,.03,.281],[2.038,-2.619,4.849,.043,.241],[3.42,-.974,4.309,.065,.171],
      [5.75,1.896,4.975,.244,.105],[6.083,2.29,5.071,.303,.093],
      [6.179,2.413,5.099,.318,.089],[6.422,2.709,5.161,.359,.078],
      [7.45,3.941,5.463,.545,.05],[7.748,4.3,5.539,.606,.033]
    ],[graphite,0x434f5b,0x303d4c,0x171f26,ivory,graphite,red,0x7d211c]);
    wing(s,[[1.891,3.205,5.12,-.104,.104],[2.01,3.799,6.703,-.145,.087],
      [3.307,5.301,6.895,-.284,.06],[3.944,6.008,6.942,-.334,.041]],
      [0x263340,graphite,red]);
    wing(s,[[.151,1.257,5.645,1.578,.116],[1.68,2.906,5.969,1.548,.082],
      [2.42,3.704,6.125,1.535,.061],[2.55,3.855,6.15,1.535,.054],
      [3.104,4.477,6.31,1.541,.039],[3.19,4.592,6.229,1.541,.021]],
      [0x2a3641,0x303945,ivory,red,0x802720],true,.488);
    const tail=(y,z)=>[s*(1.634+.488*y),y,z];
    panel(red,tail(.86,3.11),tail(1.04,3.404),tail(2.206,4.93),tail(1.945,4.212));
    panel(ivory,tail(.99,3.627),tail(.991,3.948),tail(1.776,4.978),tail(1.78,4.797));
    panel(0x111923,tail(.614,4.764),tail(.608,4.815),tail(2.32,5.696),tail(2.32,5.656));
    // Knife-edge intake, separate inset throat and twin burner cans.
    const x=s*1.374;
    hull(0x384550,x,[
      [-3.024,-.232,.485,.303,.468,steel,-.245*s],[-2.352,-.186,.686,.434,.523,0x39434d,-.164*s],
      [-1.448,-.119,.74,.617,.606,0x323c47,-.074*s],[.409,-.04,.786,.701,.795],
      [2.647,-.029,.728,.697,.88,0x333d49],[4.157,-.038,.663,.613,.936,0x262d35],
      [4.829,-.056,.591,.581,1,0x525c65],[5.196,-.056,.568,.56,1,0x202933]
    ],22);
    hull(black,x-.245*s,[[-3.026,-.232,.487,.304,.46],[-2.739,-.235,.31,.221,.5],[-2.45,-.233,.013,.022]],16);
    hull(steel,x,[[4.875,-.056,.603,.578],[5.073,-.056,.591,.564],[5.188,-.056,.578,.555]],20);
    surface(steel,42,3,(u,v,i,j)=>{
      const r=[.571,.572,.478,.458][j]+(i%3===1?.024:0),a=u*tau;
      return [x+r*Math.sin(a),-.057+r*Math.cos(a),[5.192,5.263,5.831,5.904][j],i%3===1?0x272e35:0x776d64];
    });
    tube(0x453831,x,-.057,5.47,.426,.394,.452,20);
    disk(black,x,-.057,5.465,.461,20);
    // Intake guards, heat shields, wingtip strobes and deck vents.
    for(let j=0;j<6;j++){
      const y=.599-.012*j,z=.961+j*.185;
      panel(black,[x-.183,y,z],[x+.183,y,z],[x+.163,y+.039,z+.094],[x-.163,y+.039,z+.094]);
    }
    tube(0x1c2730,7.643*s,.592,4.238,1.189,.062,.061);
    tube(red,7.643*s,.592,5.427,.117,.068,.044);
    disk(0xff6437,7.643*s,.592,5.545,.044);
  }
  // Put the hot cores last in the same index buffer. Shutdown can then
  // expose the dark nozzle throats without another material or draw.
  const coldCount=batch.count;
  for(const s of side){
    disk(0xf5501b,s*1.374,-.057,5.486,.33,20);
    disk(0xffbd73,s*1.374,-.057,5.49,.174,14);
  }
  const jet=finish('Kestrel range drone');
  jet.userData.coldCount=coldCount;
  return jet;
}

// One retractable assembly for the two main wheels and the nose wheel.
// The service controller positions the jet's origin gearY above the deck.
function undercarriage(){
  const {surface,finish}=metalwork();
  function link(a,b,r,col){
    const axis=V().subVectors(b,a).normalize();
    const across=V().crossVectors(axis,V(0,0,1)).normalize().multiplyScalar(r);
    const along=V().crossVectors(axis,across);
    surface(col,7,1,(u,v)=>V().copy(v?b:a)
      .addScaledVector(across,Math.cos(u*tau)).addScaledVector(along,Math.sin(u*tau)).toArray());
  }
  for(const s of [-1,0,1]){
    const radius=s?.34:.25,x=s*1.48,z=s?1.3:-3.57,y=radius-gearY;
    const profile=[[-.38,0,graphite],[-.38,.44,steel],[-.29,.53,black],[-.32,.8,black],
      [-.21,1,black],[.21,1,black],[.32,.8,black],[.29,.53,black],[.38,.44,steel],[.38,0,graphite]];
    surface(black,16,profile.length-1,(u,v,i,j)=>{
      const [dx,r,paint]=profile[j];
      return [x+dx*radius,y+r*radius*Math.cos(u*tau),z+r*radius*Math.sin(u*tau),paint];
    });
    const axle=V(x-(s||1)*radius*.42,y,z),pivot=V(s*1.02,-.53,z-.38);
    const collar=V().lerpVectors(pivot,axle,.56);
    link(pivot,collar,.078,steel);link(collar,axle,.048,ivory);
    link(axle,V(x,y,z),.068,graphite);
    link(V(s*.93,-.54,z+.63),collar,.036,steel);
  }
  return finish('Kestrel landing gear');
}

function rocketModel(){
  const {hull,tube,disk,panel,finish}=metalwork();
  hull(0xdddfdb,0,[[-1.73,0,.008,.008],[-1.54,0,.068,.068],[-1.292,0,.092,.092],
    [-1.139,0,.098,.098],[1.371,0,.098,.098],[1.511,0,.082,.082]],14);
  for(const [z,c] of [[-1.22,black],[-1.01,0xeda52b],[-.157,steel],[.592,0x933626],[1.336,black]]){
    tube(c,0,0,z,.058,.101);
  }
  for(let i=0;i<4;i++){
    const a=(i+.5)*Math.PI/2;
    const pt=(r,z)=>[r*Math.sin(a),r*Math.cos(a),z];
    panel(steel,pt(.093,-.81),pt(.224,-.582),pt(.227,-.491),pt(.091,-.485));
    panel(graphite,pt(.092,.914),pt(.323,1.262),pt(.322,1.422),pt(.092,1.445));
  }
  tube(0x615451,0,0,1.491,.119,.093,.088);disk(0xffac53,0,0,1.61,.081);
  return finish('Training rocket');
}

// A small periodic noise atlas is shared by the trail ribbons and the
// transient fire and spray. Random phases stay attached to each fragment.
function vaporMap(){
  const n=128,data=new Uint8Array(n*n*4),rng=seeded(8315);
  for(let ch=0;ch<2;ch++){
    const field=new Float32Array(n*n);
    for(let oct=0;oct<5;oct++){
      const size=(ch?6:4)<<oct,grid=Float32Array.from({length:size*size},rng);
      for(let i=0;i<field.length;i++){
        const x=i%n*size/n,y=Math.floor(i/n)*size/n;
        const a=Math.floor(x),b=Math.floor(y),c=(a+1)%size,d=(b+1)%size;
        const p=fade(0,1,x-a),q=fade(0,1,y-b);
        const t=mix(grid[a+b*size],grid[c+b*size],p);
        const s=mix(grid[a+d*size],grid[c+d*size],p);
        field[i]+=(mix(t,s,q)-.5)*.54**oct;
      }
    }
    for(let i=0;i<field.length;i++)data[4*i+ch]=255*clamp(.5+.87*field[i]);
  }
  for(let i=0;i<n*n;i++){data[4*i+2]=255*rng();data[4*i+3]=255}
  const map=new T.DataTexture(data,n,n);
  map.wrapS=map.wrapT=T.RepeatWrapping;map.magFilter=T.LinearFilter;
  map.minFilter=T.LinearMipmapLinearFilter;map.generateMipmaps=true;map.needsUpdate=true;
  return map;
}

const fxVertex=`
attribute vec4 origin,tip,style;
varying vec2 local;
varying vec4 data;
varying float alpha;
varying float sprayLevel;
void main(){
  vec3 a=(viewMatrix*vec4(origin.xyz,1.)).xyz;
  vec3 b=(viewMatrix*vec4(tip.xyz,1.)).xyz;
  vec2 q=position.xy;
  vec3 p=a;
  if(style.w>.5&&style.w<1.5){
    vec2 axis=b.xy-a.xy*(b.z/min(-.001,a.z));
    axis=dot(axis,axis)>.000001?normalize(axis):vec2(1.,0.);
    p=mix(a,b,.5+.5*q.x);
    p.xy+=(q.y*vec2(-axis.y,axis.x)+q.x*axis)*origin.w;
  }else{
    p.xy+=q*origin.w;
  }
  local=q;
  data=style;
  // For water mist, tip is the strike point. Project the billboard's
  // height above that surface so its lower edge can dissolve into foam.
  sprayLevel=origin.y>tip.y?(origin.y-tip.y)/origin.w+dot(viewMatrix[1].xy,q):1.;
  alpha=tip.w*smoothstep(.16,1.9,-p.z);
  gl_Position=projectionMatrix*vec4(p,1.);
}`;

const glowFragment=`
varying vec2 local;
varying vec4 data;
varying float alpha;
void main(){
  float intensity;
  if(data.w<.5){
    float r=dot(local,local);
    intensity=exp(-4.56*r)*.39+exp(-19.*r)*.68+exp(-131.*r)*1.36;
  }else if(data.w<1.5){
    float x=local.x*.5+.5;
    float axial=(1.-smoothstep(.265,1.,x))*smoothstep(0.,.197,x);
    float r=local.y*local.y*(1.+x*3.1);
    intensity=axial*(.57*exp(-5.3*r)+1.59*exp(-35.*r));
  }else if(data.w<2.5){
    float r=length(local);
    intensity=exp(-abs(r-.771)*24.)*.37+exp(-abs(r-.784)*67.)*.45;
  }else{
    intensity=exp(-abs(local.y)*67.-local.x*local.x*4.3);
  }
  gl_FragColor=vec4(data.rgb,alpha*intensity);
  #include <colorspace_fragment>
}`;

const cloudFragment=`
uniform sampler2D eddy;
uniform vec3 lightTint;
varying vec2 local;
varying vec4 data;
varying float alpha;
varying float sprayLevel;
void main(){
  float r2=dot(local,local);
  if(r2>1.)discard;
  float seed=data.z,heat=data.y,t=data.x;
  vec2 drift=vec2(seed,-seed*.719)+vec2(.044*t,.171*t);
  vec2 p=vec2(local.x+.18*local.y,local.y-.18*local.x);
  vec2 low=texture2D(eddy,p*.343+drift).rg;
  vec2 med=texture2D(eddy,p*.796+drift*.918+low*.147).rg;
  vec2 high=texture2D(eddy,p*2.31+drift*1.08+med*.16).gr;
  float noise=dot(low-.5,vec2(.563,.376))+dot(med-.5,vec2(.237,.205))+dot(high-.5,vec2(.097,.107));
  float density=.816-sqrt(r2)+noise*.61;
  float a=smoothstep(-.065,.487,density);
  float light=clamp(.48+.38*p.y-.21*p.x+noise*1.52,0.,1.);
  vec3 soot=mix(vec3(.014,.016,.019),vec3(.184,.174,.17),light);
  vec3 ash=mix(vec3(.37,.404,.439),vec3(.915,.948,.994),light);
  float h=clamp(heat+.628*noise-.39*r2+.11*med.g,0.,1.);
  vec3 coal=mix(soot,vec3(.37,.056,.009),smoothstep(.154,.406,h));
  vec3 flame=mix(vec3(1.21,.168,.017),vec3(1.8,.702,.132),smoothstep(.44,.818,h));
  flame=mix(flame,vec3(2.,1.63,.783),smoothstep(.741,1.,h));
  vec3 tint=mix(coal,flame,smoothstep(.32,.536,h));
  if(data.w>3.5)tint=mix(vec3(.116,.09,.077),vec3(.58,.476,.36),light);
  else if(data.w>2.5){
    tint=ash*lightTint;
    a*=smoothstep(.01,.39,sprayLevel);
  }
  gl_FragColor=vec4(tint,alpha*a);
  #include <colorspace_fragment>
}`;

function billows(parent,count,uniforms,glow,near=false){
  const g=new T.InstancedBufferGeometry(),base=new T.PlaneGeometry(2,2);
  g.index=base.index;g.attributes.position=base.attributes.position;
  const attrs=['origin','tip','style'].map(name=>{
    const a=new T.InstancedBufferAttribute(new Float32Array(4*count),4);
    a.setUsage(T.DynamicDrawUsage);g.setAttribute(name,a);return a;
  });
  const [origin,tip,style]=attrs;
  const mat=new T.ShaderMaterial({
    transparent:true,depthWrite:false,toneMapped:false,uniforms,
    vertexShader:fxVertex,fragmentShader:glow?glowFragment:cloudFragment,
    ...(glow?{blending:T.CustomBlending,blendSrc:T.SrcAlphaFactor,blendDst:T.OneFactor,
      blendSrcAlpha:T.ZeroFactor,blendDstAlpha:T.OneFactor}:{})
  });
  const obj=new T.Mesh(g,mat);
  obj.frustumCulled=false;obj.renderOrder=glow?9:7;obj.visible=false;
  obj.name=glow?'Motor glare and incandescent debris':'Combustion and spray';
  parent.add(obj);
  if(!near)airborne(obj);
  else obj.layers.enable(inboundLayer);
  let n=0;
  return {
    get visible(){return obj.visible},
    begin(){n=0},
    add(a,r,opacity,x,y,z,kind=0,b=a){
      if(n>=count||opacity<.003||r<.006)return;
      origin.setXYZW(n,a.x,a.y,a.z,r);tip.setXYZW(n,b.x,b.y,b.z,opacity);style.setXYZW(n,x,y,z,kind);n++;
    },
    end(){
      obj.visible=n>0;g.instanceCount=n;
      if(n)for(const a of attrs){a.clearUpdateRanges();a.addUpdateRange(0,4*n);a.needsUpdate=true}
    }
  };
}

// Store emitted segments in world space. Banking the launcher later cannot
// bend or rotate the part of the smoke trail already left behind.
function stream(type,offset,seed){
  return {
    type,offset,seed,run:0,life:type===0?2.46:type===1?1.43:2.08,
    tmp:V(),nodes:[],
    place(model,time){
      const p=this.tmp.copy(offset).applyQuaternion(model.quaternion).multiplyScalar(model.scale.x).add(model.position);
      // Keep the first segment attached to the nozzle between emissions,
      // without increasing the number of trail nodes at 120/240 Hz.
      const a=this.nodes[0];
      if(!a||time-a.emission>.012||a.p.distanceToSquared(p)>225){
        if(a)this.run+=Math.min(90,a.p.distanceTo(p));
        const el=this.pool.pop()||{p:V()};
        el.p.copy(p);el.stamp=el.emission=time;el.dist=this.run;
        this.nodes.unshift(el);
      }else{
        this.run+=a.p.distanceTo(p);
        a.p.copy(p);a.stamp=time;a.dist=this.run;
      }
    },
    expire(time){
      while(this.nodes.length&&time-this.nodes[this.nodes.length-1].stamp>this.life)this.pool.push(this.nodes.pop());
    },
    pool:[]
  };
}
const wakeVertex=`
attribute vec4 state;
varying vec4 ribbon;
void main(){
  ribbon=state;
  gl_Position=projectionMatrix*viewMatrix*vec4(position,1.);
}`;
const wakeFragment=`
uniform sampler2D eddy;
uniform vec3 lightTint;
uniform float clock;
varying vec4 ribbon;
void main(){
  vec2 p=vec2(ribbon.x*.68,ribbon.y);
  vec2 coarse=texture2D(eddy,p*vec2(.33,.213)+vec2(clock*.033,0.)).rg;
  vec2 detail=texture2D(eddy,p*vec2(1.13,.746)+coarse*.156+vec2(clock*.07,0.)).rg;
  float n=.68*(coarse.r-.5)+.56*(coarse.g-.5)+.34*(detail.r-.5)+.26*(detail.g-.5);
  float d=abs(ribbon.x+n*.283);
  float body=(1.-smoothstep(.062,.96,d))*(.78+n*.73);
  float fine=(1.-smoothstep(.0,.326,d))*.32;
  vec3 dark=mix(vec3(.12,.131,.145),vec3(.41,.405,.387),clamp(.31+n,0.,1.));
  vec3 lit=lightTint*(.864+detail.r*.187+n*.153);
  gl_FragColor=vec4(mix(dark,lit,ribbon.w),ribbon.z*clamp(body+fine,0.,1.));
  #include <colorspace_fragment>
}`;
function ribbons(parent,uniforms,nearby=false){
  const segments=2048;
  const p=new T.BufferAttribute(new Float32Array(segments*2*3),3).setUsage(T.DynamicDrawUsage);
  const state=new T.BufferAttribute(new Float32Array(segments*2*4),4).setUsage(T.DynamicDrawUsage);
  const index=new T.BufferAttribute(new Uint16Array(segments*6),1).setUsage(T.DynamicDrawUsage);
  const g=new T.BufferGeometry();
  g.setAttribute('position',p);g.setAttribute('state',state);g.setIndex(index);
  const mat=new T.ShaderMaterial({uniforms,transparent:true,depthWrite:false,side:T.DoubleSide,forceSinglePass:true,
    toneMapped:false,vertexShader:wakeVertex,fragmentShader:wakeFragment});
  const veil=new T.Mesh(g,mat);
  veil.name='Range smoke';veil.frustumCulled=false;veil.visible=false;veil.renderOrder=6;parent.add(veil);
  if(!nearby)airborne(veil);
  else veil.layers.enable(inboundLayer);
  let n=0,j=0;
  const dir=V(),toward=V(),pos=V(),axis=V(),last=V();
  return {
    begin(){n=0;j=0},
    write(trail,time,camera,near){
      const {type,nodes,life,seed}=trail;
      const rocket=type===2,wing=type===1;
      let join=false;
      last.set(0,0,0);
      for(let k=0;k<nodes.length&&n<segments*2-2;k++){
        if(nodes.length<2)break;
        const node=nodes[k],age=Math.max(0,time-node.stamp),t=clamp(age/life);
        const wave=node.dist*.026+seed;
        pos.copy(node.p);
        pos.x+=age*(.81*Math.sin(wave+time*.39)+.65*Math.cos(wave*2.75));
        pos.y+=age*(1.27+.67*Math.sin(.54*wave)+.39*Math.cos(1.83*wave));
        const d=toward.subVectors(camera.position,pos).length();
        const split=Math.max(13,camera.near+6);
        if((near&&d>split+26)||(!near&&d<split-8)){join=false;continue}
        toward.multiplyScalar(1/Math.max(.001,d));
        dir.subVectors(nodes[Math.min(nodes.length-1,k+1)].p,nodes[Math.max(0,k-1)].p).normalize();
        axis.crossVectors(dir,toward);
        const view=axis.length();
        if(view<.0002)axis.set(1,0,0).applyQuaternion(camera.quaternion);
        else axis.multiplyScalar(1/view);
        if(last.dot(axis)<0)axis.negate();
        last.copy(axis);
        const section=rocket?.39+4.65*t**.713:wing?.158+1.63*t:.768+5.8*t**.76;
        const width=(section+d*(rocket?.00073:.00046))*(1+.17*Math.sin(3.68*wave)+.094*Math.cos(11.16*wave));
        const opacity=(rocket?.656:wing?.312:.413)*(1-fade(.087,1,t))*(.27+.73*fade(0,.174,view));
        const distanceFade=near?1-fade(split-8,split+26,d):fade(split-8,split+26,d);
        const blend=opacity*distanceFade*fade(1,6,d);
        for(const s of side){
          p.setXYZ(n,pos.x+axis.x*width*s,pos.y+axis.y*width*s,pos.z+axis.z*width*s);
          state.setXYZW(n,s,wave,blend,rocket?1:wing?.85:.089);n++;
        }
        if(join){
          index.setX(j++,n-4);index.setX(j++,n-3);index.setX(j++,n-1);
          index.setX(j++,n-4);index.setX(j++,n-1);index.setX(j++,n-2);
        }
        join=true;
      }
    },
    end(){
      g.setDrawRange(0,j);veil.visible=j>0;
      if(j){
        for(const a of [p,state,index]){
          a.clearUpdateRanges();a.addUpdateRange(0,a===index?j:n*a.itemSize);a.needsUpdate=true;
        }
      }
    }
  };
}

// The pressure front travels at sound speed. Only draw its tangent rim
// and the intersection with the sea/ground, avoiding a full-screen sphere.
function pressureRings(parent,uniforms){
  const N=128,points=(N+1)*2,bands=12;
  const pos=new T.BufferAttribute(new Float32Array(bands*points*3),3).setUsage(T.DynamicDrawUsage);
  const uv=new T.BufferAttribute(new Float32Array(bands*points*4),4).setUsage(T.DynamicDrawUsage);
  const g=new T.BufferGeometry(),indices=[];
  for(let i=0;i<bands;i++)for(let j=0;j<N;j++){
    const k=i*points+j*2;indices.push(k,k+1,k+2,k+2,k+1,k+3);
  }
  g.setIndex(indices);g.setAttribute('position',pos);g.setAttribute('band',uv);
  const material=new T.ShaderMaterial({uniforms,transparent:true,depthWrite:false,side:T.DoubleSide,forceSinglePass:true,
    vertexShader:`
      attribute vec4 band;
      varying vec4 crest;
      void main(){
        crest=band;
        gl_Position=projectionMatrix*viewMatrix*vec4(position,1.);
      }`,
    fragmentShader:`
      varying vec4 crest;
      uniform sampler2D eddy;
      uniform float clock;
      void main(){
        float side=crest.x;
        vec2 cell=vec2(crest.y,side*.13-clock*.56);
        float grain=texture2D(eddy,cell).r+.45*texture2D(eddy,cell*3.1).g;
        float h=side+.09*(grain-.72);
        float edge=exp(-abs(h-.16)*24.);
        float mist=exp(-abs(h-.32)*4.6)*smoothstep(.12,1.26,grain);
        float wake=exp(-abs(h-.63)*17.)*grain;
        float opacity=(edge*.81+mist*.91+wake*.29)*crest.w;
        vec3 hue=crest.z>1.5?vec3(.59,.51,.42):vec3(.78,.892,1.);
        gl_FragColor=vec4(hue,opacity*smoothstep(0.,.06,side)*(1.-smoothstep(.74,1.,side)));
        #include <colorspace_fragment>
      }`});
  const mesh=new T.Mesh(g,material);
  mesh.name='Blast pressure front';mesh.visible=false;mesh.frustumCulled=false;mesh.renderOrder=5;parent.add(mesh);
  airborne(mesh);
  let count=0;
  const origin=V(),axis=V(),x=V(),z=V();
  function band(radius,width,type,strength,terrain){
    if(count>=bands||radius<1||strength<.003)return;
    width=Math.min(radius*.77,width);
    for(let i=0;i<=N;i++){
      const angle=tau*i/N,a=Math.cos(angle),b=Math.sin(angle);
      for(let j=0;j<2;j++){
        const r=radius-j*width,k=count*points+2*i+j;
        const X=origin.x+r*(x.x*a+z.x*b),Z=origin.z+r*(x.z*a+z.z*b);
        const y=terrain?Math.max(0,terrain(X,Z))+2.3:origin.y+r*(x.y*a+z.y*b);
        pos.setXYZ(k,X,y,Z);uv.setXYZW(k,j,12*i/N,type,strength);
      }
    }
    count++;
  }
  return {
    begin(){count=0;mesh.visible=false},
    add(e,cam,ground){
      const {p,age:t,sea,miss}=e,r=340*t;
      const power=Math.min(1.25,e.scale)*(1-fade(.21,miss?1.86:4.25,t))/(1+.37*t);
      if(power<.003)return;
      axis.subVectors(cam.position,p);
      const d=axis.length();
      if(d>r&&d>1){
        axis.multiplyScalar(1/d);
        x.set(1,0,0).applyQuaternion(cam.quaternion).cross(axis);
        if(x.lengthSq()<.001)x.set(0,1,0).cross(axis);
        x.normalize();z.crossVectors(axis,x);
        origin.copy(p).addScaledVector(axis,r*r/d);
        const cosine=Math.sqrt(1-(r/d)**2);
        band(r*cosine,(9+.055*r)*cosine,0,.38*power);
      }
      origin.copy(p);origin.y=e.water?p.y+.94:sea?1.7:e.floor+1.4;
      x.set(1,0,0);z.set(0,0,1);
      const rad=Math.sqrt(Math.max(0,r*r-(origin.y-p.y)**2));
      band(rad,15+.048*r,sea?1:2,(sea?.93:.68)*power,sea?null:ground);
    },
    end(){
      if(!count)return;
      g.setDrawRange(0,count*N*6);mesh.visible=true;
      for(const a of [pos,uv]){
        a.clearUpdateRanges();a.addUpdateRange(0,count*points*a.itemSize);a.needsUpdate=true;
      }
    }
  };
}

// The fire front and the fragments move separately. Fast, short-lived
// sparks trace the first impulse. Larger tumbling panels retain heat and
// roll off into long dark wakes. Several ship hits may overlap.
function breakup(parent,fire,glow,uniforms,nearPuff,nearGlow){
  const waves=pressureRings(parent,uniforms);
  const spray=waterImpacts(parent,uniforms.eddy);
  const random=seeded(77891),dummy=new T.Object3D();
  const steel=new T.BufferGeometry();
  steel.setAttribute('position',new T.Float32BufferAttribute([
    -1,-.11,-.68, .77,0,-.48, .63,.28,.16, -.03,.182,1.21, -.96,-.34,.58, -.24,.13,.014
  ],3));
  steel.setIndex([0,1,5,1,2,5,2,3,5,3,4,5,4,0,5]);steel.computeVertexNormals();
  const fragments=new T.InstancedMesh(steel,new T.MeshStandardMaterial({
    color:0x545761,side:T.DoubleSide,metalness:.31,roughness:.584
  }),108);
  fragments.name='Tumbling target panels';fragments.frustumCulled=false;fragments.visible=false;
  fragments.instanceMatrix.setUsage(T.DynamicDrawUsage);parent.add(fragments);
  const particles=Array.from({length:128},(_,i)=>{
    const theta=tau*(i*.618034+.05*random()),z=2*random()-1;
    const dir=V(Math.sqrt(1-z*z)*Math.cos(theta),z,Math.sqrt(1-z*z)*Math.sin(theta));
    return {dir,roll:random()*tau,rate:2+random()*8,seed:random(),spread:random(),arc:random(),delay:random()*.12};
  });
  let previous=Infinity,previousMiss=-Infinity,budget=1;
  const events=[],at=V(),tmp=V(),base=V(),axis=V(),north=V(0,0,-1);
  const plank=new T.Color(0x393d46),hot=new T.Color(0xe34b22),tint=new T.Color();
  function trigger(m,time,t,ground,miss=false){
    const p=(miss?m.burst:m.blast).clone();
    const surface=!!(miss||m.id===7||m.groundBlast);
    const sea=surface&&(miss||m.id===5?p.y<2:!m.tower&&m.surfaceLabel!=='HANGAR'&&m.surfaceLabel!=='CARRIER'&&m.id!==11);
    const floor=sea?0:m.surfaceLabel==='CARRIER'?p.y:ground?.(p.x,p.z)??p.y;
    const forward=V(0,0,-1);
    if(m.rotation)forward.applyQuaternion(m.rotation);
    // Keep the plume's phase fixed across backward replay seeks.
    const phase=tau*Math.sin(p.x*.18+p.z*.3);
    const scale=miss&&m.burstGround&&!m.bombMiss ? .46 :
      (miss?.49:1)*(surface&&m.id!==5?damageScale(m.loadout?.outer):1);
    const event={p,surface,sea,miss,floor,forward,start:time-t,phase,age:t,scale};
    events.push(event);
    if(events.length>3)events.shift();
    return event;
  }
  function eruption(event,cam){
    const {p,phase,age:t,miss,sea,floor}=event;
    const scale=event.scale;
    const rise=1-Math.exp(-2.8*t),flash=Math.exp(-8.7*t);
    const finish=1-fade(miss?1.54:4.52,miss?3.25:6.15,t);
    const core=1-fade(.41,miss?1.33:2.74,t);
    const cap=scale*(5+71*rise+6.5*t);
    const top=p.y+scale*(8+68*rise+25*t);
    base.set(p.x-6.1*t,top,p.z-2.46*t);
    const detail=fade(165,373,cam.position.distanceTo(base)/scale);
    glow.add(p,(103+510*t)*scale,flash*1.74,1,.75,.44);
    glow.add(p,(341+831*t)*scale,flash*.87,1,.45,.15,3);
    glow.add(base,cap*2.07,.42*core,1,.267,.039);
    // The updraft narrows halfway up, feeds a rolling cap, then drifts
    // downwind. Secondary jets of fuel keep the base alight after lift-off.
    for(let i=0;i<16;i++){
      const w=particles[73+i],u=i/16;
      const width=scale*(11+rise*(12+62*(u-.43)**2+12*w.seed));
      at.lerpVectors(p,base,u);
      at.x+=width*.53*Math.sin(phase+3*t+2.4*i);
      at.z+=width*.53*Math.cos(phase+3*t+2.4*i);
      at.y+=width*w.dir.y*.2;
      const heat=(.89+.43*w.seed)*Math.exp(-t*(.29+u*.58))-.18*u;
      fire.add(at,width,finish*.95,t*1.3,heat,phase+w.roll);
      if(i<3)glow.add(at,width*1.7,.18*finish*(1-fade(.7,3.8,t)),1,.195,.034);
    }
    // Nested rings of cooling, overturning smoke around the hot interior.
    // Avoid stacking large transparent quads as the pilot flies through.
    for(let i=0;i<31;i++){
      const w=particles[i],a=i*2.39996+phase;
      const outer=i>=11,roll=w.arc*2.1+t*(.96+.39*w.seed);
      const reach=cap*(outer?.79+.17*Math.sin(roll):.5*w.spread);
      at.set(base.x+reach*Math.cos(a),
        top+cap*((outer?-.07+.232*Math.cos(roll):.21)+w.dir.y*.15),base.z+reach*Math.sin(a));
      const size=cap*(.43+.23*w.seed+(outer?0:.15));
      const heat=(1.32+.37*w.seed)*Math.exp(-t*(outer?.68:.58))-.14*w.spread;
      fire.add(at,size,.92*finish*(i%2?detail:1),t*.72,heat,phase+35*w.seed);
    }
    // A low turbulent skirt separates the column from the expanding front.
    if(t<3.7)for(let i=0;i<18;i++){
      const w=particles[36+i],reach=scale*(51+93*w.seed)*drag(t,.99);
      const a=phase+i*2.39996;
      at.set(p.x+reach*Math.sin(a),floor+scale*(8+8*t*w.arc),p.z+reach*Math.cos(a));
      fire.add(at,scale*(12+21*rise+7*t),.74*finish*(1-fade(.6,3.7,t)),t,.1,a,sea?3:4);
    }
  }
  function airborne({p,phase,forward,age:t},flame){
    const size=1;
    base.copy(p).addScaledVector(forward,drag(t,2.17)*61);
    base.y+=6.5*t;
    const pulse=Math.exp(-9.6*t);
    const radius=5.7+27.2*(1-Math.exp(-8.48*t));
    glow.add(base,39*size+116*t,pulse*1.54,1,.65,.298);
    glow.add(base,175*size+381*t,pulse*.69,1,.463,.189,3);
    glow.add(base,size*(8+341*t),.357*(1-fade(.094,.45,t)),.93,.954,.92,2);
    glow.add(base,radius*2.47,flame*.39,1,.253,.041);
    // Volumetric rosettes, with cool smoke on the outside, expanding away
    // from a much brighter short-lived centre. Tail wind folds one lobe over.
    for(let i=0;i<34;i++){
      const part=particles[i],age=t-part.delay*(i<10?.24:1);
      if(age<0)continue;
      const w=part.spread,a=part.arc;
      const face=part.dir;
      const shell=drag(age,1.33)*size;
      const reach=(17+57*w)*shell;
      at.copy(base).addScaledVector(face,reach);
      at.x+=.94*t*t;at.z+=Math.sin(phase)*1.38*t*t;
      at.y+=t*t*2.67+6*a*t;
      const r=size*(3.8+(1-Math.exp(-age*5.61))*(8.93+13.1*a)+3.31*age);
      const coverage=.911*(1-fade(1.12+a*.89,4.41+1.4*w,age));
      const heat=(1.04+.361*a)*Math.exp(-age*2.11)-.14*w;
      fire.add(at,r,coverage,t,heat,phase+part.seed*35);
    }
    for(let i=0;i<12;i++){
      const part=particles[i+66];
      const age=t-.11*part.seed;
      if(age<0&&i>0)continue;
      at.copy(base).addScaledVector(part.dir,radius*(.186+.338*part.arc));
      const heat=(1.25+.39*part.seed)*Math.exp(-Math.max(0,age)*1.98);
      fire.add(at,radius*(.448+.26*part.spread),.94*flame,t,heat,part.seed*14+phase);
    }
  }
  // The practice jet survives a tag. A missile bursting at close range
  // leaves a tight smoke puff and hot sparks, never a falling wreck.
  function interception(p,t,size,phase,cam){
    if(t>=1.6)return;
    // The landscape camera can clip its first 75 m at altitude. Leave
    // enough overlap for the whole burst when it reaches that plane.
    const close=cam.position.distanceTo(p)<cam.near*1.6+18;
    const light=close?nearGlow:glow,smoke=close?nearPuff:fire;
    const flash=Math.exp(-18*t),cover=1-fade(.14,1.6,t);
    light.add(p,(36+96*t)*size,1.47*flash,1,.74,.39);
    light.add(p,(93+181*t)*size,.59*flash,1,.49,.23,3);
    for(let i=0;i<18;i++){
      const part=particles[i],reach=size*(16+61*part.spread)*drag(t,2.4);
      at.copy(p).addScaledVector(part.dir,reach);
      at.y+=2*t*t;
      smoke.add(at,size*(4+13*drag(t,2.1)+7*part.seed),cover*.87,t,
        (1.05+.39*part.arc)*Math.exp(-5.1*t),phase+part.roll);
      if(t<.47){
        tmp.copy(at).addScaledVector(part.dir,size*(5+13*part.seed));
        light.add(at,1.88*size,1.15*(1-fade(.025,.47,t)),1,.54,.16,1,tmp);
      }
    }
  }
  function render(event,cam,ground,weather){
    const {surface,sea,miss,forward,p,phase,age:t}=event;
    if(event.hostile&&!surface)return interception(p,t,event.scale,phase,cam);
    const size=surface?2.18*event.scale:1;
    const flame=1-fade(.097,surface?2.12:1.077,t);
    if(surface){
      waves.add(event,cam,ground);
      if(event.water){
        // White mist hangs in the air after the denser jets rain back
        // into the water. A clear-water detonation has no fuel or panels.
        const H=100*event.scale**1.16,peak=.35+.96*Math.sqrt(event.scale),q=t/peak;
        if(q>=3.73||t>=6.1)return;
        spray.add(p,t,H,peak,phase,weather);
        const billow=1-Math.exp(-3*q);
        const opacity=(1-fade(.64,3.73,q))*(1-fade(4.4,6.1,t));
        const n=Math.max(10,Math.ceil(31/Math.sqrt(budget)));
        for(let i=0;i<n;i++){
          const part=particles[i],a=phase+i*2.39996;
          const rim=i%2,reach=H*billow*(rim?.31+.28*part.seed:.11*part.seed);
          const y=H*billow*(rim?.042+.049*part.arc:.16+.49*part.spread)*(1-fade(1.38,3.7,q));
          const wind=t*t*(.71+.66*part.seed);
          at.set(p.x+reach*Math.sin(a)-wind,p.y+y,p.z+reach*Math.cos(a)-wind*.28);
          const r=H*(.04+billow*(.092+.17*part.arc+.047*q));
          fire.add(at,r,opacity*(rim?.67:.54),t*.38,0,part.roll+a,3,p);
        }
        return;
      }
      eruption(event,cam);
      if(event.hostile)return;
    }else airborne(event,flame);
    // Water thrown up by a hull strike breaks into an irregular fan of
    // bright spray around the lower, black portion of the smoke column.
    if(sea&&t<2.54)for(let i=0;i<(miss?13:26)/budget;i++){
      const part=particles[43+i],h=part.arc;
      const reach=drag(t,.794)*(43+83*h)*event.scale*1.39;
      const angle=i*2.39996+phase;
      for(let j=1;j<=4;j++){
        const k=j*.25;
        at.set(p.x+Math.sin(angle)*reach*k,1+event.scale*((95+72*part.seed)*k*t*(1-h*.84)-49*t*t*k),p.z+Math.cos(angle)*reach*k);
        if(at.y<0)continue;
        fire.add(at,3+6.1*t+8.83*(1-k),(.83-.33*k)*(1-fade(.49,2.28,t)),t*.48,0,part.roll+j,3);
      }
      at.set(p.x+Math.sin(angle)*reach,1.3,p.z+Math.cos(angle)*reach);
      fire.add(at,4+8*t,.79*(1-fade(.37,2.54,t)),t*.46,0,part.roll,3);
    }
    // Burning panels and fast fragments. Sampling the same ballistic path
    // for each smoke knot keeps the trail connected as the wreckage falls.
    for(let i=0;i<(miss?21:particles.length)/budget;i++){
      const part=particles[i],age=t-part.delay;
      const chunk=i<30/budget,smoker=i<14/budget;
      if(age<=0||age>(chunk?4.71:1.09))continue;
      const speed=(chunk?38+158*part.spread:127+209*part.arc)*(surface?1.44*event.scale:1);
      axis.copy(part.dir).multiplyScalar(speed);
      if(surface)axis.y=Math.abs(axis.y)*.94+21;
      else axis.addScaledVector(forward,53+99*part.seed);
      const damping=chunk?.564+.507*part.arc:1.13+part.seed;
      const locate=(dst,q)=>{
        dst.copy(p).addScaledVector(axis,drag(q,damping));
        dst.y-=(surface?10.8:8.2)*q*q;
        return dst;
      };
      locate(at,age);
      if(surface&&at.y<event.floor)continue;
      if(chunk&&fragments.count<108){
        const k=size*(.479+1.326*part.arc)*(1-fade(3.159,4.71,t));
        dummy.position.copy(at);dummy.scale.set(k,k*.661,k*(.812+.72*part.arc));
        dummy.rotation.set(part.rate*age,phase+part.roll+age*1.96,part.rate*age*.58);
        dummy.updateMatrix();
        fragments.setMatrixAt(fragments.count,dummy.matrix);
        fragments.setColorAt(fragments.count,tint.copy(plank).lerp(hot,flame*part.arc));fragments.count++;
      }
      const remain=1-fade(chunk?.47:.095,chunk?(surface?2.55:1.41)+part.seed:1.015,age);
      glow.add(at,size*(chunk?3.64+4.27*part.seed:1.69),remain*1.134,1,.48+.31*part.seed,.111);
      locate(tmp,Math.max(0,age-(chunk?.047:.087)*(surface?1.6:1)));
      glow.add(at,size*(chunk?2.93:1.373),.963*remain,1,.281,.047,1,tmp);
      if(smoker&&age<3.9){
        for(let j=0;j<12;j++){
          const linger=(surface?.062:.0386)*j;
          if(linger>age)break;
          locate(tmp,age-linger);
          tmp.y+=linger*5.36;
          const heat=(.832-.54*linger)*remain;
          const depth=(1-j/12)*.77*(1-fade(1.24,3.71,age));
          fire.add(tmp,(surface?1.37:1)*(2.7+linger*9.06),depth,age,heat,part.seed*13+.035*j);
        }
      }
    }
  }
  let current;
  return {
    reset(){events.length=0;previous=Infinity;previousMiss=-Infinity;fragments.visible=false;waves.begin();spray.begin()},
    draw(m,time,cam,ground,weather){
      waves.begin();
      spray.begin();
      const missAge=time-m.burstTime;
      // Free-flight missile strikes already enter the manual impact list.
      if(!m.burstWater&&(m.bombMiss||m.id===5&&m.burstGround)&&m.burst&&missAge>=0&&missAge<3.25&&previousMiss!==m.burstTime){
        trigger(m,time,missAge,ground,true);
        previousMiss=m.burstTime;
      }
      const age=m.blastAge??0;
      if(m.blast&&age>=0&&age<6.15){
        if(previous===Infinity||age<previous-.001)current=trigger(m,time,age,ground);
        previous=age;
        current.age=age;
      }else previous=Infinity;
      fragments.count=0;
      const manual=m.impacts||[];
      budget=Math.max(1,manual.length+events.length);
      for(const hit of manual){
        const age=time-hit.time,p=hit.pos;
        if(age<0||age>6.15)continue;
        if(events.some(e=>Math.abs(e.start-hit.time)<.1&&p.distanceToSquared(e.p)<4))continue;
        const water=hit.kind==='water'||(!hit.kind&&hit.sea);
        const sea=water||hit.kind==='ship'||(hit.sea??p.y<1),air=hit.kind==='air';
        render({p,age,sea,water,surface:!air,hostile:hit.hostile,scale:hit.scale??1,phase:tau*Math.sin(p.x*.18+p.z*.3),
          forward:north,floor:sea?0:ground?.(p.x,p.z)??p.y},cam,ground,weather);
      }
      for(let i=events.length-1;i>=0;i--){
        const ev=events[i];
        if(previous===Infinity||ev!==current)ev.age=Math.max(ev.age,time-ev.start);
        if(ev.age>(ev.miss?3.25:6.15)){events.splice(i,1);continue}
        render(ev,cam,ground,weather);
      }
      waves.end();
      spray.end();
      fragments.visible=fragments.count>0;
      if(fragments.visible){
        fragments.instanceMatrix.needsUpdate=true;
        fragments.instanceColor.needsUpdate=true;
      }
    }
  };
}

// Near rocket motors briefly share the player depth pass. Everything else
// remains in the landscape so terrain and weather can hide a distant contact.
export function pursuit(landscape,planeScene){
  const uniform={clock:{value:0},eddy:{value:vaporMap()},lightTint:{value:new T.Color()}};
  const plume=billows(landscape,728,uniform,false);
  const flare=billows(landscape,624,uniform,true);
  const nearby=billows(planeScene,64,uniform,true,true);
  const nearPuff=billows(planeScene,18,uniform,false,true);
  const smoke=ribbons(landscape,uniform),closeSmoke=ribbons(planeScene,uniform,true);
  const batches=[plume,flare,nearby,nearPuff,smoke,closeSmoke];
  const explosion=breakup(landscape,plume,flare,uniform,nearPuff,nearby);
  const target=drone(),missile=rocketModel();
  target.visible=false;landscape.add(target);
  const tracks=[];
  for(const s of side){
    tracks.push(stream(0,V(s*1.374,-.057,6.01),s*6.65));
    tracks.push(stream(1,V(s*7.643,.592,5.538),s*12.74));
  }
  const flights=new Map(),standard=[],short=[],long=[],pod=[];
  const p=V(),tail=V(),aim=V();
  let owner=null,previous=-1,counter=0,gear;
  function recycle(entry){
    entry.model.visible=false;
    entry.pool.push(entry.model);
  }
  function reset(){
    explosion.reset();target.visible=false;
    for(const entry of flights.values())recycle(entry);
    flights.clear();
    for(const trace of tracks){
      trace.nodes.length=0;trace.run=0;
    }
    counter=0;
    for(const layer of batches){layer.begin();layer.end()}
  }
  function track(trace,time,cam){
    trace.expire(time);
    if(trace.nodes.length>1){
      smoke.write(trace,time,cam,false);closeSmoke.write(trace,time,cam,true);
    }
  }
  function updateTarget(m,time,cam,observer){
    const pos=m.sandbox?m.foe?.pos:m.target;
    target.visible=!!pos&&(m.sandbox||!m.blast&&!m.hit);
    if(!target.visible)return;
    if(m.sandbox&&target.position.distanceToSquared(pos)>600*600){
      for(const trace of tracks){trace.nodes.length=0;trace.run=0}
    }
    target.position.copy(pos);
    if(m.rotation)target.quaternion.copy(m.rotation);
    else target.rotation.set(0,Math.PI*.5-.34*Math.cos(.046*time),.27*Math.sin(.046*time),'YXZ');
    const d=cam.position.distanceTo(target.position);
    const jet=m.sandbox?m.foe:null,phase=jet?.servicePhase;
    const extension=fade(0,1,jet?.gear||0);
    const scale=mix(droneScale(m.id===5&&observer?observer.distanceTo(pos):d),1,extension);
    target.scale.setScalar(scale);
    if(extension>0&&!gear){gear=undercarriage();target.add(gear)}
    if(gear){
      gear.visible=extension>0;
      gear.position.y=.93*(1-extension);
      gear.scale.y=.86+.14*extension;
    }
    const parked=phase==='refuel',cold=parked||jet?.fuel===0;
    target.geometry.setDrawRange(0,cold?target.userData.coldCount:target.geometry.index.count);
    if(parked){
      for(const trace of tracks)trace.nodes.length=0;
      return;
    }
    const power=cold?0:phase==='approach'?.12:phase==='launch'?fade(0,12,jet.speed):
      phase?.52+.48*(jet.burner||0):1;
    if(power>.3&&!extension)for(const trace of tracks)trace.place(target,time);
    // Keep the distant burner pair visible without putting a screen-space icon
    // on the range target. Distinct hot cores sit inside a wider exhaust haze.
    for(const s of side){
      const f=power*(.821+.117*Math.sin(113*time+s)+.062*Math.sin(71*time+s*1.95));
      p.set(s*1.374,-.057,5.974).multiplyScalar(scale).applyQuaternion(target.quaternion).add(target.position);
      tail.set(s*1.374,-.057,6.39+f*1.77).multiplyScalar(scale).applyQuaternion(target.quaternion).add(target.position);
      const cone=.742*scale+d*.00083;
      flare.add(p,cone,f*1.097,1,.369,.119,1,tail);
      flare.add(p,cone*1.256,f*1.11,1,.481,.122);
      flare.add(p,cone*2.914,.35*f,1,.179,.042);
      p.set(7.643*s,.592,5.562).multiplyScalar(scale).applyQuaternion(target.quaternion).add(target.position);
      const strobe=.136+.864*Math.exp(-58*(time*1.86%1));
      flare.add(p,.33*scale+d*.00197,strobe,1,.059,.015);
    }
  }
  function launch(r,pool){
    const model=pool.pop()||(pool===short?swiftMissile():pool===long?longreachMissile():pool===pod?podRocket():missile.clone());
    model.traverse(o=>{o.castShadow=false});
    const exhaust=pool===short?1.37:pool===long?1.81:pool===pod?.83:1.64;
    const wake=stream(2,V(0,0,exhaust+.311),++counter*3.739);
    const entry={model,wake,pool,exhaust,active:true};
    flights.set(r,entry);return entry;
  }
  // Small course corrections about the simulated path, in the round's
  // local frame. Age and serial survive replay and network interpolation.
  // Keep all collision, guidance and server positions authoritative.
  function trim(model,round,d){
    const age=round.age||0;
    if(age<=.04||d>=46)return;
    const seed=(round.serial>>>0)*2.4;
    const gain=fade(.04,.43,age)*(1-fade(14,46,d));
    const t=age*(round.store==='missileHeavy'?.82:round.store==='rocketPod'?1.24:1);
    const a=4.83*t+seed,b=8.95*t-seed,c=5.96*t-.67*seed,e=12.44*t+seed;
    const x=.31*Math.sin(a)+.115*Math.sin(b),y=.21*Math.sin(c)+.067*Math.sin(e);
    model.translateX(gain*x).translateY(gain*y);
    // Let the nose lead each correction and ease off the roll as the
    // motor settles. The nozzle, flame and smoke all use this same pose.
    model.rotateY(-gain*(.008*Math.cos(a)+.005*Math.cos(b)))
      .rotateX(gain*(.006*Math.cos(c)+.004*Math.cos(e)))
      .rotateZ(gain*(.105*Math.sin(a-.5)+.17*Math.sin(e)/(1+5*age)));
  }
  function updateRockets(m,time,cam){
    for(const entry of flights.values())entry.active=false;
    // Network shots already travel in m.rockets. Solo incoming rounds
    // stay out of the pilot's ammo, lock, follow-camera and release lists.
    if(m.id===0&&m.sandbox&&!m.networkFrame&&m.incoming?.hostile&&m.incoming.rot&&m.incoming.pos)
      drawRound(m.incoming,true);
    if(m.rockets)for(const rocket of m.rockets)drawRound(rocket,false);
    if(m.manualShots)for(const rocket of m.manualShots)drawRound(rocket,false);
    function drawRound(rocket,inbound){
      if(rocket.kind==='bomb')return;
      // Replay can reuse a pose object for a later round from a different rail.
      const pool=rocket.store==='missileLite'?short:rocket.store==='missileHeavy'?long:rocket.store==='rocketPod'?pod:standard;
      // A fresh replay pose still belongs to the same airborne missile.
      const key=inbound?rocket.serial:rocket;
      let entry=flights.get(key);
      if(entry&&entry.pool!==pool){recycle(entry);entry=null}
      if(!entry)entry=launch(key,pool);
      entry.active=true;
      const {model,wake,exhaust}=entry;
      const d=cam.position.distanceTo(rocket.pos);
      const close=d<Math.max(13,cam.near*(inbound?1.6:1)+5);
      const layer=close?nearby:flare,scene=close?planeScene:landscape;
      if(inbound)model.layers.enable(inboundLayer);
      else model.layers.disable(inboundLayer);
      if(model.parent!==scene)scene.add(model);
      const s=1+1.143*fade(46,722,d);
      model.scale.setScalar(s);model.position.copy(rocket.pos);model.quaternion.copy(rocket.rot);model.visible=true;
      if(!inbound)trim(model,rocket,d);
      wake.place(model,time);
      const t=rocket.age||0,pulse=.892+.079*Math.sin(t*118)+.029*Math.cos(t*67);
      const flame=(1-.27*fade(.134,1.71,t))*pulse;
      p.set(0,0,exhaust*s).applyQuaternion(model.quaternion).add(model.position);
      const motor=pool===pod?.54:pool===long?1.1:1;
      tail.set(0,0,(exhaust+.09+4.77*flame*motor)*s).applyQuaternion(model.quaternion).add(model.position);
      layer.add(p,(.346*s+d*.00158)*motor,1.62*flame,1,.63,.143,1,tail);
      layer.add(p,(.76*s+d*.00362)*motor,.93*flame,1,.401,.061);
      layer.add(p,(.37*s+d*.00181)*motor,1.443*flame,1,.901,.56);
      if(t<.295){
        aim.lerpVectors(p,tail,.314);
        layer.add(aim,3.685*motor,1.29*(1-fade(.019,.295,t)),1,.434,.153);
      }
      // A brief ignition flash and expanding exhaust stay on the launch
      // point as the enemy banks away. The motor and ribbon follow the round.
      if(inbound&&rocket.start&&t<.75){
        const start=rocket.start,release=1-fade(.04,.75,t);
        flare.add(start,7+cam.position.distanceTo(start)*.005,
          1.83*(1-fade(.018,.16,t)),1,.61,.27);
        for(let i=0;i<5;i++){
          const a=i*2.4;
          p.set(Math.sin(a)*(1+7*t),t*(i-1),Math.cos(a)*(1+7*t)).add(start);
          plume.add(p,1.8+8*t,release*.62,t,0,a,3);
        }
      }
    }
    for(const [rocket,entry] of flights){
      entry.model.visible=entry.active;
      track(entry.wake,time,cam);
      if(!entry.active&&!entry.wake.nodes.length){
        recycle(entry);flights.delete(rocket);
      }
    }
  }
  return (f,m,dt,cam,w)=>{
    if(!m||!m.sandbox&&!m.manualShots?.length&&!m.impacts?.length&&![3,5,7,9,10,11].includes(m.id)){
      if(owner){reset();owner=null}
      return;
    }
    const time=(f.time??previous+dt)+(f.crashTime||0);
    if(m!==owner||time<previous){reset();owner=m}
    previous=time;
    uniform.clock.value=time;
    const c=uniform.lightTint.value;
    c.copy(w.ambient).multiplyScalar(.529);
    c.r+=.443+.19*w.sunlight.r;c.g+=.445+.197*w.sunlight.g;c.b+=.453+.206*w.sunlight.b;
    for(const layer of batches)layer.begin();
    if(m.id===7||m.id>=9||m.id===0&&!m.sandbox){
      target.visible=false;
    }else{
      updateTarget(m,time,cam,f.pos);
      for(const trace of tracks)track(trace,time,cam);
    }
    updateRockets(m,time,cam);
    // A self-destruct has a single brief flash, no aircraft debris.
    const age=time-m.burstTime;
    if(!m.burstWater&&!m.bombMiss&&!m.burstGround&&m.burst&&age>=0&&age<1.3){
      const flash=Math.exp(-age*13);
      flare.add(m.burst,18+59*age,1.55*flash,1,.8,.42);
      flare.add(m.burst,79+94*age,.64*flash,1,.57,.2,3);
      for(let i=0;i<9;i++){
        const angle=i*2.4,r=(3+i*.64)*(1-Math.exp(-age*7));
        p.copy(m.burst);
        p.x+=Math.sin(angle)*r;p.z+=Math.cos(angle)*r;p.y+=age*5+(i-4)*r*.26;
        plume.add(p,6+9*age,.54*(1-fade(.1,1.3,age)),age*.84,flash,angle,3);
      }
    }
    explosion.draw(m,time,cam,f.ground,w);
    for(const layer of batches)layer.end();
    return nearPuff.visible||!!(m.incoming?.hostile&&nearby.visible);
  };
}
