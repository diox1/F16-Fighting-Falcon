// Coastal listening station. Ground elevations are sampled from the same
// terrain used by the flight model, including each individual fence post.
import * as T from './three.module.js';
import {ground} from './terrain.js';

const X=-10100,Z=-11650,TAU=Math.PI*2,PI=Math.PI;
const V=(...a)=>new T.Vector3(...a),up=V(0,1,0);
const yAt=(x,z)=>ground(X+x,Z+z);
const dishTilt=[.12,.22,.97];
const dishAxis=V(0,1,0).applyEuler(new T.Euler(...dishTilt));
const compound=[[-11,-93],[-47,-88],[-72,-48],[-78,17],[-54,31],[3,31],[51,16],[54,-44],[38,-91],[-1,-93]];
const steel=0x727c80,zinc=0xa9afab,cream=0xd5d4c8,white=0xe2e3de;
const navy=0x283a41,iron=0x414747,concrete=0x88867f,red=0xb53c29;
const amber=0xe0a12f,drab=0x646955,glass=0x304454,tire=0x282a29,grey=0x898d8a;
const vertex=`
attribute vec3 color;
attribute float finish;
varying vec3 albedo,world,axis;
varying float kind;
void main(){
  world=(modelMatrix*vec4(position,1.)).xyz;
  axis=normalize(mat3(modelMatrix)*normal);
  albedo=color;kind=finish;
  gl_Position=projectionMatrix*viewMatrix*vec4(world,1.);
}`;
const fragment=`
varying vec3 albedo,world,axis;
varying float kind;
uniform vec3 sun,sunlight,ambient,haze;
uniform float fog,storm,gold,clock;
float seam(float x,float width){
  float w=max(.0001,fwidth(x));
  return (1.-smoothstep(.003,width+w*.84,abs(fract(x+.5)-.5)))*min(1.,width*2.2/w);
}
void main(){
  vec3 N=normalize(axis);
  vec3 view=normalize(cameraPosition-world);
  vec3 p=world-vec3(-10100.,0.,-11650.);
  float d=distance(cameraPosition,world);
  vec2 uv=abs(N.y)>.7?p.xz:vec2(abs(N.x)>.7?p.z:p.x,p.y);
  vec3 color=albedo;
  float gloss=.052;
  if(kind>.5&&kind<1.5){
    // Fluted steel siding and panel joints.
    float rib=seam(uv.x*3.18,.116);
    color*=1.-rib*.22-seam(uv.x*.241,.021)*.18-seam(uv.y*.414,.028)*.12;
  }else if(kind>1.5&&kind<2.5){
    color*=1.-.28*max(seam(uv.x*.264,.018),seam(uv.y*.313,.021));
    float grit=fract(52.982*fract(dot(floor(uv*8.),vec2(.06711,.00584))));
    color*=1.+.145*(grit-.5)*(1.-smoothstep(45.,220.,d));
    color*=.65+.35*smoothstep(64.,80.,p.y);
  }else if(kind>2.5&&kind<3.5){
    gloss=.47;
    vec3 ray=reflect(-view,N);
    color=mix(color,haze*.56,smoothstep(.026,.33,ray.y));
    color*=1.-.79*seam(uv.x*.62,.033);
  }else if(kind>3.5&&kind<4.5){
    float a=seam(uv.y*3.4,.126);
    color*=.28+.84*a;
  }else if(kind>4.5&&kind<5.5){
    color*=.93+.08*sin(uv.x*1.6)*sin(uv.y*.62);
    gloss=.22;
  }
  float lambert=max(0.,dot(N,sun));
  float shine=pow(max(0.,dot(N,normalize(sun+view))),43.);
  vec3 lit=color*(ambient*(.48+.37*N.y)+sunlight*lambert*.94);
  lit+=sunlight*gloss*shine*lambert;
  if(kind>5.5)lit+=albedo*(.4+1.92*smoothstep(.52,.95,cos(clock*4.1)));
  vec3 mist=mix(vec3(.038,.096,.176),vec3(.083,.105,.162),gold);
  mist=mix(mist,vec3(.144,.193,.242),storm);
  float amount=1.-exp(-fog*max(0.,d-150.));
  gl_FragColor=vec4(mix(lit,mist,amount),1.);
  #include <colorspace_fragment>
}`;

// Separate static structures from the sweeping antenna assembly, then
// merge by pivot rather than dispatching hundreds of small meshes.
function batch(material,name){
  const pos=[],normal=[],rgb=[],finish=[],index=[];
  const cube=new T.BoxGeometry(1,1,1),cache=new Map(),col=new T.Color();
  const tmp=V(),n=V(),zero=V(),one=V(1,1,1);
  const m=new T.Matrix4(),nm=new T.Matrix3();
  let frame=new T.Matrix4();
  const rotation=q=>q?.isQuaternion?q:new T.Quaternion().setFromEuler(new T.Euler(...(q||[0,0,0])));
  function pose(at,q,callback){
    const saved=frame;
    frame=m.compose(V(...at),rotation(q),one).premultiply(saved).clone();
    callback();frame=saved;
  }
  function add(g,at,q,scale,c,k=0){
    const first=pos.length/3;
    m.compose(at?V(...at):zero,rotation(q),scale).premultiply(frame);
    nm.getNormalMatrix(m);col.setHex(c);
    const a=g.attributes;
    for(let i=0;i<a.position.count;i++){
      tmp.fromBufferAttribute(a.position,i).applyMatrix4(m);
      n.fromBufferAttribute(a.normal,i).applyNormalMatrix(nm);
      pos.push(tmp.x,tmp.y,tmp.z);normal.push(n.x,n.y,n.z);
      rgb.push(col.r,col.g,col.b);finish.push(k);
    }
    for(const i of g.index.array)index.push(first+i);
  }
  function box(x,y,z,w,h,d,c,k,q){add(cube,[x,y,z],q,V(w,h,d),c,k)}
  function post(x,y,z,r,h,c,k=0,segments=10,ratio=1,q=null){
    const key=segments+'-'+ratio;
    let g=cache.get(key);
    if(!g){g=new T.CylinderGeometry(ratio,1,1,segments);cache.set(key,g)}
    add(g,[x,y,z],q,V(r,h,r),c,k);
  }
  function rod(a,b,r,c,k=0,round=false){
    const from=V(...a),to=V(...b),dir=to.clone().sub(from);
    const center=to.lerp(from,.5),h=dir.length();
    const q=new T.Quaternion().setFromUnitVectors(up,dir.normalize());
    if(round)post(...center.toArray(),r,h,c,k,8,1,q);
    else box(...center.toArray(),r,h,r,c,k,q);
  }
  function build(){
    const g=new T.BufferGeometry();
    for(const [key,data,size] of [['position',pos,3],['normal',normal,3],['color',rgb,3],['finish',finish,1]]){
      g.setAttribute(key,new T.Float32BufferAttribute(data,size));
    }
    g.setIndex(index);g.computeBoundingSphere();
    const mesh=new T.Mesh(g,material);mesh.name=name;return mesh;
  }
  return {pose,box,rod,post,build,add};
}

function dish(b){
  const {box,rod,post,pose,add}=b;
  post(0,76,0,16,16,concrete,2,24);
  post(0,84.32,0,15.65,.64,iron,0,36);
  post(0,84.69,0,14.99,.16,0x8f9187,2,36);
  post(0,89,0,9.6,8.7,cream,1,24,.68);
  post(0,92.96,0,10.83,.97,iron,0,36);
  post(0,94.05,0,7.82,1.78,steel,4,32);
  post(0,95.1,0,8.17,.77,cream,0,32);
  for(let i=0;i<26;i++){
    const a=i*TAU/26,t=(i+1)*TAU/26;
    const v=(r,y,q=a)=>[r*Math.cos(q),y,r*Math.sin(q)];
    rod(v(10.4,93.3),v(10.4,94.8),.119,steel);
    for(const y of [94.1,94.79])rod(v(10.4,y),v(10.4,y,t),.105,zinc);
    rod(v(15.3,84.64),v(15.3,84.64,t),.145,zinc);
    rod(v(9.86,84.7),v(6.84,92.46),.43,white);
  }
  for(const s of [-1,1]){
    box(3.15,99.1,s*4.8,4.15,8,1.22,zinc);
    rod([-.42,95.41,s*4.8],[3.59,103.8,s*4.8],1.6,steel);
    rod([6.11,95.4,s*4.8],[3.59,103.8,s*4.8],1.23,iron);
    post(3.43,103.51,s*5.3,2.16,3.3,0x949b97,0,20,1,[PI/2,0,0]);
    post(3.43,103.51,s*6.98,1.75,.26,0x515c5f,0,20,1,[PI/2,0,0]);
  }
  pose([-2.6,104.8,0],dishTilt,()=>{
    post(0,-1.64,0,5.38,3.31,zinc,0,32,.85);
    const wedges=28,rings=12,rad=21.6;
    const point=(r,a,offset=0)=>[r*Math.cos(a),r*r*.0118+offset,r*Math.sin(a)];
    // Individual rolled aluminium petals form a true parabolic surface.
    for(let i=0;i<wedges;i++){
      const p=[],n=[],ix=[],a=i*TAU/wedges,t=(i+1)*TAU/wedges;
      for(let j=0;j<=rings;j++){
        const r=1.17+(rad-1.17)*j/rings;
        for(const v of [a,.5*(a+t),t]){
          const q=point(r,v);
          p.push(...q);n.push(...V(-q[0]*.0236,1,-q[2]*.0236).normalize().toArray());
        }
        if(j)for(let k=0;k<2;k++){
          const u=(j-1)*3+k;
          ix.push(u,u+1,u+3,u+3,u+1,u+4);
        }
      }
      const g=new T.BufferGeometry();
      g.setAttribute('position',new T.Float32BufferAttribute(p,3));
      g.setAttribute('normal',new T.Float32BufferAttribute(n,3));g.setIndex(ix);
      add(g,null,null,V(1,1,1),[0xcfd1ca,0xe0dfd6,0xd5d7d3,0xd9d8d0][i%4],5);
      for(let j=0;j<6;j++){
        const r=1.23+j*3.395,h=r+3.395;
        rod(point(r,a,.017),point(h,a,.017),.087,0x858f90);
        rod(point(r,a,-.24),point(h,a,-.24),.32,0x8d9997);
        if(i%2===0){
          rod(point(r,a,-1.72),point(h,a,-1.72),.27,steel);
          rod(point(r,a,-1.72),point(h,a,-.25),.16,zinc);
          rod(point(h,a,-1.72),point(h,a,-.25),.14,steel);
        }
      }
      rod(point(rad,a),point(rad,t),.39,white);
      rod(point(rad,a,-.51),point(rad,t,-.51),.22,iron);
      for(const r of [7.92,14.96,19.95])rod(point(r,a,-.74),point(r,t,-.74),.168,steel);
    }
    post(0,.19,0,1.93,.56,navy,0,16);
    for(let i=0;i<4;i++){
      const a=i*PI*.5+.72;
      for(const k of [-1,1]){
        rod(point(16.3,a+.084*k),[1.36*Math.cos(a),19.43,1.36*Math.sin(a)],.2,steel,0,true);
      }
      rod(point(19.8,a),[1.1*Math.cos(a),19.03,1.1*Math.sin(a)],.086,iron);
    }
    post(0,19.79,0,1.84,2.93,navy,0,12,.88);
    post(0,21.32,0,1.76,.39,cream,0,12);
    post(0,21.92,0,.91,1.31,white,0,12,.63);
    post(0,18.27,0,1.77,.36,amber,0,12);
  });
}

function mast(b,bulbs){
  const {box,rod,post}=b;
  const x=18,z=-75,y=yAt(x,z);
  const point=(level,leg)=>{
    const a=TAU*leg/3+.23,r=3.11-level*.165;
    return [x+r*Math.cos(a),y+level*4.85,z+r*Math.sin(a)];
  };
  post(x,y-2,z,5.42,7.3,concrete,2,8);
  for(let i=0;i<14;i++)for(let j=0;j<3;j++){
    const c=i%4<2?white:red;
    rod(point(i,j),point(i+1,j),.34,c);
    rod(point(i,j),point(i,j+1),.21,c);
    rod(point(i,j),point(i+1,j+1),.147,c);
    rod(point(i,j+1),point(i+1,j),.136,c);
    if([5,9,12].includes(i)){
      const p=point(i,j);
      box(p[0],p[1],p[2],.86,2.73,.81,zinc);
      box(p[0],p[1]+1.68,p[2],.42,.59,.44,red,6);bulbs.push(p[0],p[1]+1.7,p[2]);
    }
  }
  for(let i=0;i<3;i++){
    const p=point(11,i),u=x+(p[0]-x)*17,v=z+(p[2]-z)*17;
    rod(p,[u,yAt(u,v),v],.062,iron);
  }
  post(x,y+67,z,.22,6.1,zinc);
  post(x,y+70.31,z,.56,.91,red,6);
  bulbs.push(x,y+70.5,z);
}

function scanner(b,rotor){
  const {box,post,rod}=b;
  const x=35,z=-29,y=yAt(x,z)+4.5;
  post(x,y-7,z,9.21,14,concrete,2,18);
  for(const s of [-1,1])for(const k of [-1,1]){
    const u=x+s*3.4,v=z+k*3.4;
    for(let i=0;i<3;i++){
      const t=y+i*6.77;
      rod([u,t,v],[u,t+6.8,v],.48,zinc);
      rod([u,t,v],[x-s*3.4,t+6.8,v],.22,iron);
      rod([u,t,v],[u,t+6.8,z-k*3.4],.22,iron);
      rod([u,t,v],[x-s*3.4,t,v],.28,steel);
      rod([u,t,v],[u,t,z-k*3.4],.28,steel);
    }
  }
  post(x,y+20.22,z,7.45,1.26,iron,0,20);
  post(x,y+22.1,z,3.22,3.33,zinc,4,16);
  post(x,y+23.8,z,3.8,.56,red,0,16);
  box(x,y+23,z-1.9,3.3,1.62,2.9,zinc);
  for(let j=-6;j<=6;j++){
    const a=.071*j;
    rotor.box(j*1.99,2.85,j*j*.071,1.94,5.48,.52,0x61706f,4,[.11,-a,0]);
    rotor.box(j*1.99,2.83,j*j*.071+.29,.13,5.6,.17,zinc,0,[.11,-a,0]);
    for(const h of [.17,5.57])rotor.box(j*1.99,h,j*j*.071,2.13,.19,.77,white,0,[0,-a,0]);
    if(j%2===0)rotor.rod([j,0,-1],[j*2,4.91,j*j*.071-.37],.24,iron);
  }
  rotor.box(0,.13,0,13.2,.85,2.54,steel);
  rotor.post(0,.21,0,2.42,1.78,iron,0,16);
  return [x,y+24.3,z];
}

function equipment(b){
  const {box,post,rod}=b;
  function building(x,y,z,w,d,h,c){
    box(x,y-9,z,w+2,18,d+2,concrete,2);
    box(x,y+h*.5,z,w,h,d,c,1);
    box(x,y+h+.23,z,w+1.27,.51,d+1.27,iron,1);
    box(x,y+.64,z,w+.31,1.24,d+.31,0x61655e,2);
    const face=x-w/2,r=y+h+.48;
    for(const s of [-1,1]){
      box(x,r,z+s*d*.5,w+.51,.47,.51,zinc);
      box(x+s*w*.5,r,z,.51,.47,d+.51,zinc);
      box(x,y+h*.59,z+s*(d*.5+.08),w-2,1.37,.18,glass,3);
      post(face-.3,y+.47*h,z+s*(d*.5-.6),.17,h,steel);
      box(face-.14,y+h*.63,z+d*.27*s,.41,1.72,d*.31,iron);
      box(face-.37,y+h*.63,z+d*.27*s,.21,1.39,d*.295,glass,3);
      box(face-.46,y+h*.63+1,z+d*.27*s,.84,.18,d*.315,zinc);
      box(x,r+.85,z+s*d*.23,w*.365,1.71,d*.231,steel,4);
      box(x,r+1.78,z+s*d*.23,w*.376,.18,d*.242,zinc);
      for(const i of [-1,1])post(x+i*w*.089,r+1.99,z+s*d*.23,w*.067,.31,iron,4,12);
      for(let i=0;i<3;i++)box(face-.21,y+2,z+s*(d*.19+i*1.95),.41,1.29,1.36,0x4c5354,4);
    }
    box(face-.14,y+1.82,z,.26,3.64,3.67,navy);
    box(face-.66,y+3.84,z,1.9,.18,4.43,grey);
    for(const s of [-1,1])box(face-.31,y+2.44,z+.69*s,.15,1.1,1.02,glass,3);
    box(face-1.46,y+.27,z,2.98,.53,4.67,concrete,2);
    box(face-2.91,y+.15,z,1.1,.27,5.2,concrete,2);
    // A gallery above the sloping concrete retaining wall.
    box(face-1.69,y+.04,z,3.5,.41,d+2,steel);
    for(const h of [.91,1.54])box(face-3.39,y+h,z,.096,.11,d+2,iron);
    for(let i=0;i<=6;i++){
      const v=z+(i-3)*d/6;
      box(face-3.36,y+.83,v,.124,1.5,.124,iron);
      rod([face-3.36,y-.12,v],[face-1,y-2.84,v],.29,steel);
      box(face-1.16,y-6,v,.52,12,.64,0x797970,2);
    }
    for(let i=0;i<3;i++)post(x+w*.36,r+2.93,z+3.2*i,.15,6.12+1.84*i,zinc);
    for(let i=0;i<5;i++)box(x-3,r+.26,z+i*1.26,w*.26,.25,1.17,0x344958,5);
  }
  building(-22,76.8,-48,19,34,8.9,0x909585);
  building(-56,73.2,1,14,20,5.2,0x7f877b);
  box(-35,74.5,-8,22,9.1,38,concrete,2);
  box(-35,79.14,-8,22.4,.25,38.4,0x66685f,2);
  for(const z of [-24,7])box(-35,79.29,z,21.8,.08,.22,cream);
  for(let j=0;j<4;j++)box(-44+6*j,79.29,-18,.24,.08,12,cream);
  for(let i=0;i<14;i++){
    const z=-32+i*1.15;
    box(-22,76.8+.2*i,z,6.11,.77,1.31,concrete);
  }
  for(const s of [-1,1]){
    rod([-22+s*2.84,78.5,-31.85],[-22+s*2.84,81,-17.45],.12,zinc);
    for(let i=0;i<7;i++)box(-22+s*2.84,77.5+i*.4,-31+i*2.3,.13,1.83,.13,steel);
  }
  // A bridge connects the uphill lane to the vehicle ramp.
  box(-6.94,74.45,-34,8.15,8.55,20.36,concrete,2);
  box(-17.6,74.47,-25.4,25,9.59,6.5,concrete,2);
  box(-17.6,79.26,-25.4,24,.19,6.64,iron);
  for(let i=0;i<18;i++){
    box(-25.33+i*.598,79.19+i*.302,-6,.66,.49,3.39,steel);
  }
  for(const k of [-1,1]){
    const v=-6+1.57*k;
    rod([-25.33,80.62,v],[-15.1,85.77,v],.11,zinc);
    rod([-25.33,78.89,v],[-15.1,84.08,v],.32,iron);
    for(let j=0;j<7;j++)box(-25.33+1.7*j,79.9+.86*j,v,.128,1.62,.128,steel);
    for(let j=0;j<4;j++){
      const x=-24+2.73*j;
      const y=yAt(x,v),top=79.5+1.38*j;
      box(x,(y+top)*.5,v,.34,top-y+1.2,.34,iron);
    }
  }
  // Backup generator, exhaust and feed cables.
  box(-55,69,-22,9,6.4,13,0x65695c,1);
  box(-55,72.36,-22,9.42,.26,13.46,zinc);
  box(-59.55,69.1,-22,.28,2.44,9,iron,4);
  post(-53,73,-25,.48,5.32,iron,0,10);
  post(-53,75.61,-25,.84,.23,steel);
  for(let i=0;i<3;i++){
    rod([-51,71,-26+1.13*i],[-35,78,-32+1.13*i],.24,iron,0,true);
    rod([-35,78,-32+1.13*i],[-27,80,-35+1.13*i],.24,iron,0,true);
  }
  function vehicle(x,z,c,van){
    const y=79.29;
    box(x,y+.91,z,2.45,.87,5.73,c);
    box(x,y+1.78,z+.57,2.18,1.17,3.87,c);
    box(x,y+1.96,z+.6,2.26,.78,3.94,glass,3);
    box(x,y+2.41,z+.57,2.37,.23,4.22,c);
    box(x,y+.63,z-2.87,2.51,.23,.21,steel);
    box(x,y+1.08,z-2.9,1.53,.48,.096,iron,4);
    if(van)box(x,y+2.11,z+1.51,2.36,2.21,2.91,cream,1);
    for(const s of [-1,1]){
      box(x+.93*s,y+1.11,z-2.91,.28,.25,.1,cream);
      box(x+1.09*s,y+1.74,z-1.38,.14,1.31,.14,c);
      box(x+1.37*s,y+1.91,z-1.12,.41,.23,.14,iron);
      for(const k of [-1,1]){
        post(x+s*1.15,y+.52,z+1.87*k,.51,.42,tire,0,10,1,[0,0,PI/2]);
        post(x+s*1.39,y+.52,z+1.87*k,.28,.125,steel,0,10,1,[0,0,PI/2]);
      }
    }
  }
  vehicle(-41,-16,drab,false);vehicle(-34.8,-16,0xafab96,true);
  vehicle(-28.6,-16,0x454d44,false);
  for(const x of [-45,-39,-29]){
    box(x,79.94,5,1.95,1.4,2.43,drab,1);
    box(x,80.67,5,2.12,.18,2.55,iron);
  }
  // Terraced service lane from the access gate to the northern spur.
  const path=[];
  for(let i=0;i<35;i++){
    const z=-167+i*3.62,x=-6.8+2.9*Math.sin(.112*i);
    const y=Math.max(yAt(x,z),81.4-1.05*i,77.9-1.14*(34-i));
    path.push([x,y,z]);
  }
  for(let i=1;i<path.length;i++){
    const a=path[i-1],d=path[i],grade=Math.atan2(a[1]-d[1],d[2]-a[2]);
    box((a[0]+d[0])*.5,(a[1]+d[1])*.5-1.43,(a[2]+d[2])*.5,6.71,4.56,4.61,0x777568,2,[grade,0,0]);
  }
  // A small helipad on a retaining wall at the end of the lane.
  post(-9,76,-167,18,13.1,concrete,2,24);
  post(-9,82.69,-167,17.45,.28,iron,0,24);
  for(let i=0;i<28;i++){
    const v=j=>[-9+13.8*Math.sin(j*TAU/28),82.93,-167+13.8*Math.cos(j*TAU/28)];
    rod(v(i),v(i+1),.32,amber);
  }
  for(const s of [-1,1])box(-9+s*3.7,82.94,-167,1.52,.25,12.72,white);
  box(-9,82.94,-167,7.1,.25,1.53,white);
}

function security(b){
  const {box,post,rod}=b;
  const points=compound;
  for(let i=1;i<points.length;i++){
    const [x0,z0]=points[i-1],[x1,z1]=points[i];
    const n=Math.ceil(Math.hypot(x1-x0,z1-z0)/4.7);
    let prev;
    for(let j=0;j<=n;j++){
      const x=x0+(x1-x0)*j/n,z=z0+(z1-z0)*j/n,y=yAt(x,z);
      box(x,y+1.29,z,.22,3.65,.22,iron);
      box(x,y+.08,z,.36,.76,.36,concrete);
      if(prev){
        const [u,h,v]=prev;
        for(const lift of [.35,1.52,2.61,3.05])rod([u,h+lift,v],[x,y+lift,z],lift>2?.096:.068,zinc);
        rod([u,h+.26,v],[x,y+2.66,z],.053,iron);
        rod([u,h+2.66,v],[x,y+.26,z],.053,iron);
      }
      prev=[x,y,z];
    }
  }
  for(const x of [-11,-1]){
    const z=-93,y=yAt(x,z);
    post(x,y+1.7,z,.34,4.43,steel);
    box(x,y+3.65,z,.72,.43,.77,amber,6);
    for(const t of [1.73,2.22,2.71])post(x,y+t,z,.36,.24,amber);
  }
  const level=yAt(-6,-93)+2.21;
  box(-6,level,-93,10,.34,.23,white);
  for(let x=-10;x<0;x+=2)box(x,level,-93,.94,.36,.27,red);
}

// The listening station is small enough that its shadows can be evaluated
// on a patch of the elevation grid. The grid shares the land mesh diagonal.
function siteShadow(group,uniforms){
  const g=new T.BufferGeometry(),p=[],ix=[],side=17;
  for(let j=0;j<side;j++)for(let i=0;i<side;i++){
    const x=(i-8)*25,z=(j-8)*25;
    p.push(x,yAt(x,z)+.093,z);
    if(i<side-1&&j<side-1){
      const a=side*j+i;
      ix.push(a,a+side,a+1,a+1,a+side,a+side+1);
    }
  }
  g.setAttribute('position',new T.Float32BufferAttribute(p,3));g.setIndex(ix);
  const m=new T.ShaderMaterial({uniforms,transparent:true,depthWrite:false,
    polygonOffset:true,polygonOffsetUnits:-2,
    vertexShader:`
      varying vec3 local,world;
      void main(){
        local=position;
        world=(modelMatrix*vec4(position,1.)).xyz;
        gl_Position=projectionMatrix*viewMatrix*vec4(world,1.);
      }`,
    fragmentShader:`
      varying vec3 local,world;
      uniform vec3 sun;
      uniform float storm;
      float building(vec3 p,vec3 center,vec3 halfSize){
        vec3 d=p-center;
        vec3 inv=1./(sun+mix(vec3(-.0001),vec3(.0001),step(vec3(0.),sun)));
        vec3 h=abs(inv)*halfSize;
        vec3 lo=-d*inv-h,hi=-d*inv+h;
        float nearDist=max(0.,max(lo.x,max(lo.y,lo.z)));
        float farDist=min(hi.x,min(hi.y,hi.z));
        return smoothstep(-1.6,1.6,farDist-nearDist);
      }
      void main(){
        vec3 p=local;
        float shade=building(p,vec3(-22.,75.,-48.),vec3(10.,11.,17.));
        shade=max(shade,building(p,vec3(-56.,71.,1.),vec3(8.,8.,11.)));
        shade=max(shade,building(p,vec3(-35.,73.,-8.),vec3(11.,6.,19.)));
        shade=max(shade,building(p,vec3(0.,84.,0.),vec3(9.,9.,9.)));
        shade=max(shade,building(p,vec3(18.,113.,-75.),vec3(1.6,34.,1.6))*.58);
        shade=max(shade,building(p,vec3(35.,109.,-29.),vec3(6.,4.,6.))*.73);
        vec3 axis=normalize(vec3(-.81,.56,.21));
        vec3 v=p-vec3(-4.,106.,0.);
        float q=dot(sun,axis);
        float t=-dot(v,axis)/(q<0.?min(-.001,q):max(.001,q));
        float dish=(1.-smoothstep(20.,23.,length(v+t*sun)))*step(.0,t);
        shade=max(shade,dish);
        float falloff=1.-smoothstep(1050.,1610.,distance(cameraPosition,world));
        falloff*=1.-smoothstep(159.,197.,max(abs(p.x),abs(p.z)));
        gl_FragColor=vec4(.011,.019,.031,shade*falloff*(.53-.39*storm));
      }`
  });
  const mesh=new T.Mesh(g,m);
  mesh.name='Station shadow';group.add(mesh);return mesh;
}

function signals(group,p,uniforms){
  const g=new T.BufferGeometry();
  g.setAttribute('position',new T.Float32BufferAttribute(p,3));
  const m=new T.ShaderMaterial({
    uniforms,transparent:true,blending:T.AdditiveBlending,depthWrite:false,
    vertexShader:`
      uniform float clock,fog;
      varying float strength;
      void main(){
        vec4 p=modelViewMatrix*vec4(position,1.);
        strength=exp(-fog*length(p.xyz))*(.12+.88*smoothstep(.56,.95,cos(clock*4.1)));
        gl_PointSize=clamp(5.+3578./max(2.,length(p.xyz)),3.,23.);
        gl_Position=projectionMatrix*p;
      }`,
    fragmentShader:`
      varying float strength;
      void main(){
        vec2 q=gl_PointCoord-.5;
        float r=dot(q,q);
        gl_FragColor=vec4(vec3(1.,.089,.013)*strength*(1.8*exp(-r*37.)+.28*exp(-r*7.)),1.);
      }`
  });
  const lights=new T.Points(g,m);
  lights.renderOrder=2;lights.name='Obstruction strobes';
  group.add(lights);
}

// Contact probes are local to the station. Keep the clearing between
// structures flyable, including the air beneath the dish's outer rim.
function stationContact(x,y,z){
  const a=Math.abs;
  if(y<87&&a(x+22)<11.6&&a(z+48)<18.6)return true;
  if(y<80&&a(x+56)<8.6&&a(z-1)<11.6)return true;
  if(y<73.4&&a(x+55)<5.1&&a(z+22)<7.1)return true;
  if(y<79.9&&a(x+35)<11.8&&a(z+8)<20.1)return true;
  if(y<82.6&&a(x+35)<8.9&&a(z+16)<3.55)return true;
  if(y<83.6&&(x+9)**2+(z+167)**2<345)return true;
  const radius=x*x+z*z;
  if(radius<275&&y<85.3||radius<124&&y<95.74||radius<57&&y<106.3)return true;
  if(radius<720&&y<129){
    const u=x+2.6,v=y-104.8;
    const t=u*dishAxis.x+v*dishAxis.y+z*dishAxis.z;
    const r2=u*u+v*v+z*z-t*t;
    if(r2<501&&t>.0118*r2-2.4&&t<.0118*r2+.88)return true;
    if(t>=.5&&t<23&&r2<(2.5+.9*Math.max(0,19-t))**2)return true;
  }
  const mastDist=(x-18)**2+(z+75)**2;
  if(mastDist<36){
    const h=y-yAt(18,-75);
    if(h<2.9||h<71&&(4.1-.032*h)**2>mastDist)return true;
  }
  const radar=(x-35)**2+(z+29)**2;
  if(radar<192){
    const h=y-yAt(35,-29);
    if(h<5.16&&radar<99||h<24.6&&radar<32||h>=24&&h<35.4)return true;
  }
  if(y>yAt(x,z)+4)return false;
  for(let i=1;i<compound.length;i++){
    const [u,v]=compound[i-1],dx=compound[i][0]-u,dz=compound[i][1]-v;
    const t=Math.min(1,Math.max(0,((x-u)*dx+(z-v)*dz)/(dx*dx+dz*dz)));
    if((x-u-t*dx)**2+(z-v-t*dz)**2<.83)return true;
  }
  return false;
}
export function hitOutpost(f){
  const x=f.pos.x-X,y=f.pos.y,z=f.pos.z-Z;
  if(x< -89||x>72||z< -197||z>46||y>159)return false;
  if(stationContact(x,y-1.03-.91*(f.gear||0),z))return true;
  const nose=f.forward,wing=f.right;
  for(let i=-3;i<=3;i++){
    const q=i*2.26;
    if(stationContact(x+nose.x*q,y+nose.y*q,z+nose.z*q))return true;
    if(i&&stationContact(x+wing.x*i*1.61-nose.x,y+wing.y*i*1.61-nose.y,z+wing.z*i*1.61-nose.z))return true;
  }
  return false;
}

export function outpost(landscape){
  const group=new T.Group();
  group.name='North headland listening post';group.position.set(X,0,Z);
  group.visible=false;landscape.add(group);
  const uniforms={
    sun:{value:V(-.83,.52,-.4).normalize()},sunlight:{value:new T.Color(1.14,1.03,.9)},
    ambient:{value:new T.Color(.38,.47,.59)},haze:{value:new T.Color(0xc6dded)},
    fog:{value:.00004},storm:{value:0},gold:{value:0},clock:{value:0}
  };
  let scannerRotor,small,shadow;
  function build(){
    const mat=new T.ShaderMaterial({uniforms,vertexShader:vertex,fragmentShader:fragment,side:T.DoubleSide});
    const major=batch(mat,'Dish, mast and antenna tower'),detail=batch(mat,'Station, ramp and perimeter');
    const moving=batch(mat,'Surveillance radar');
    const bulbs=[];
    dish(major);mast(major,bulbs);
    const pivot=scanner(major,moving);
    equipment(detail);security(detail);
    scannerRotor=moving.build();scannerRotor.position.set(...pivot);
    small=detail.build();
    group.add(major.build(),small,scannerRotor);
    signals(group,bulbs,uniforms);
    shadow=siteShadow(group,uniforms);
  }
  return (time,cam,w)=>{
    const p=cam.position,d=Math.hypot(p.x-X,p.y-104,p.z-Z);
    group.visible=d<15000;
    if(!group.visible)return;
    if(!scannerRotor){
      if(yAt(0,0)<1)return;
      build();
    }
    small.visible=d<5900;
    shadow.visible=d<1810;
    scannerRotor.rotation.y=.17+time*1.091;
    uniforms.clock.value=time;
    for(const k of ['sun','sunlight','ambient','haze','fog','storm','gold']){
      if(w?.[k]!=null)uniforms[k].value=w[k];
    }
  };
}
