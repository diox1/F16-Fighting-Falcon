// First Light. All positions, glints and exposure cues are clocked from the
// 8 second shot, so review stills and resumed renders use the same camera.
import * as T from '../../dist/three.module.js';

const W=1920,H=1080,downbeat=3.5;
const {exp,cos,sin,PI,abs}=Math;
const ease=(a,b,t)=>{const x=Math.max(0,Math.min(1,(t-a)/(b-a)));return x*x*(3-2*x)};
const mix=(a,b,t)=>a+(b-a)*t;
function pen(w,h){
  const c=document.createElement('canvas');
  c.width=w;c.height=h;
  return c.getContext('2d');
}

// Trace the silhouette of the supplied transparent artwork, including the
// counters of the letters. Straight runs become straight machined edges.
// Work in artwork pixels with +Y up and the face of the metal at Z = 0.
function dies(mark){
  const w=mark.width,h=mark.height,c=pen(w,h),stride=w+1;
  c.drawImage(mark,0,0);
  const d=c.getImageData(0,0,w,h).data;
  const solid=(x,y)=>x>=0&&x<w&&y>=0&&y<h&&d[(y*w+x)*4+3]>=132;
  const links=new Map();
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){
    if(!solid(x,y))continue;
    const a=y*stride+x,b=a+1,p=a+stride,q=p+1;
    if(!solid(x,y-1))links.set(a,b);
    if(!solid(x+1,y))links.set(b,q);
    if(!solid(x,y+1))links.set(q,p);
    if(!solid(x-1,y))links.set(p,a);
  }
  const cuts=[],holes=[];
  while(links.size){
    const start=links.keys().next().value,points=[];
    let id=start;
    do{
      points.push(new T.Vector2(id%stride-1086,370-Math.floor(id/stride)));
      const next=links.get(id);
      links.delete(id);id=next;
    }while(id!==start&&links.has(id));
    if(id!==start||points.length<35)continue;
    // Split at the farthest point, then simplify each open half.
    let split=0,longest=0;
    for(let i=1;i<points.length;i++){
      const dist=points[0].distanceToSquared(points[i]);
      if(dist>longest){longest=dist;split=i}
    }
    const path=[];
    const reduce=(a,b)=>{
      const u=points[a],v=points[b],dx=v.x-u.x,dy=v.y-u.y;
      let bound=1.75*Math.hypot(dx,dy),index=0;
      for(let k=a+1;k<b;k++){
        const p=points[k],dist=abs(dy*(p.x-u.x)-dx*(p.y-u.y));
        if(dist>bound){bound=dist;index=k}
      }
      if(index){reduce(a,index);reduce(index,b)}
      else path.push(u);
    };
    points.push(points[0]);
    reduce(0,split);reduce(split,points.length-1);
    const area=T.ShapeUtils.area(path);
    if(abs(area)<58)continue;
    if(area<0)cuts.push({shape:new T.Shape(path),bounds:new T.Box2().setFromPoints(path)});
    else holes.push(path);
  }
  for(const path of holes){
    const owner=cuts.find(s=>s.bounds.containsPoint(path[0]));
    if(owner)owner.shape.holes.push(new T.Path(path));
  }
  if(cuts.length<12)throw Error('Incomplete title silhouette');
  const parts=cuts.map(({shape,bounds})=>{
    const small=bounds.max.y< -194,depth=small?27:77,bevel=small?.96:2.85;
    const geo=new T.ExtrudeGeometry(shape,{depth,bevelEnabled:true,bevelSize:bevel,bevelThickness:bevel,bevelSegments:3,steps:1});
    // Keep the chamfer on the small letters below a source pixel so
    // adjacent glyphs still read as separate pieces of metal.
    geo.translate(0,0,-depth-bevel);
    return geo;
  });
  return parts;
}

const vertexShader=`
varying vec3 pt,N;
void main(){
 pt=position;N=normal;
 gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
}`;

const finish=`
varying vec3 pt,N;
uniform sampler2D mark;
uniform sampler2D noiseMap;
uniform float clock,hit;
float lobe(float d,float w){return exp(-abs(d)/w);}
void main(){
  vec3 n=normalize(N);
  vec2 p=vec2(pt.x+1086.,370.-pt.y);
  vec4 ink=texture2D(mark,p/vec2(2172.,724.));
  float fine=texture2D(noiseMap,vec2(pt.x*.00011,pt.y*.009)).r-.5;
  float rough=texture2D(noiseMap,vec2(pt.x*.00037,pt.y*.0018)).g-.5;
  float gold=smoothstep(.12,.36,ink.r-ink.b)*ink.a;
  float small=step(567.,p.y);
  vec3 v=normalize(cameraPosition-pt);
  vec3 R=reflect(-v,n);
  float face=smoothstep(.09,.94,n.z);
  float shade=.5+.5*dot(n,normalize(vec3(-.51,.81,.1)));
  float brushed=(fine*.048+rough*.029)*(1.-small*.68);
  float env=R.y+.12*R.x+brushed*.095;
  float band=lobe(env-.25,.12)+.38*lobe(env+.23,.039)+.22*lobe(env-.44,.018);
  float along=p.x+.35*p.y;
  float intro=190.+clock*275.;
  float sun=clock<3.5?intro:1152.+1520.*(clock-3.5);
  float streak=lobe(along-sun,117.);
  float after=1.-smoothstep(4.25,5.33,clock);
  float wake=streak*after;
  float lamp=lobe(along-1210.-(clock-3.34)*2100.,320.);
  float sky=smoothstep(.0,1.,shade);
  vec3 rims=mix(vec3(.029,.052,.075),vec3(.36,.58,.77),sky*sky);
  vec3 metal=mix(vec3(.47,.69,.88),vec3(.98,.91,.76),.38+.29*R.x);
  float level=.075+.12*band+.064*R.x+.052*rough+.06*streak;
  float turn=smoothstep(1.73,3.58,clock);
  float title=smoothstep(3.22,3.61,clock);
  float reveal=mix(turn,title,small);
  level*=mix(1.,.28,small);
  level+=reveal*(.71+.17*band+.06*hit);
  vec3 color=ink.rgb*metal*(level+brushed);
  color+=vec3(.33,.53,.77)*(.58*band+.24*wake)*pow(1.-v.z,1.5);
  float silver=ink.r;
  // Edge light, dark steel sides and the tiny recessed brushed accent.
  color+=ink.a*smoothstep(.92,1.,silver)*(.13+.38*wake+.13*lamp)*vec3(.71,.89,1.);
  color+=ink.a*(.44*wake+.26*lamp+.22*hit)*vec3(.93,1.,1.)*silver;
  vec3 trim=ink.rgb*(.22+.68*reveal+1.17*streak+.41*band+brushed);
  trim+=vec3(1.,.54,.18)*streak*(.66+hit*.26);
  color=mix(color,trim,gold);
  vec3 wall=vec3(.009,.023,.039)+rims*(.07+.61*band+.24*lamp+.17*streak);
  wall*=.56+.42*smoothstep(-80.,0.,pt.z);
  wall+=vec3(.026,.041,.06)*(lobe(pt.z+7.,1.)+lobe(pt.z+58.,1.9));
  wall+=rims*(.25+.88*streak+.57*hit)*smoothstep(-4.,0.,pt.z);
  color=mix(wall,color,face);
  float lap=lobe(p.x+1.3*p.y-2850.+(clock-4.93)*930.,223.)*smoothstep(4.36,4.97,clock);
  color+=vec3(.16,.19,.23)*lap*ink.a;
  gl_FragColor=vec4(min(color,vec3(1.)),1.);
}`;

const air=`
uniform sampler2D noiseMap;
uniform float clock,hit;
uniform vec2 center;
float murk(vec2 uv){
  mat2 A=mat2(1.49,1.32,-1.32,1.49);
  float v=0.,g=.54;
  for(int i=0;i<6;i++){v+=g*texture2D(noiseMap,uv).r;uv=A*uv+.21;g*=.52;}
  return v;
}
void main(){
  vec2 p=(gl_FragCoord.xy-vec2(960.,540.))/vec2(960.,540.);
  vec2 drift=vec2(-.0015,.0022)*clock;
  float n=murk(p*vec2(.029,.017)+drift+vec2(.76,.131));
  float band=exp(-dot(p*vec2(.98,1.62),p*vec2(.98,1.62)));
  float fog=smoothstep(.0,.95,n);
  vec3 color=vec3(.005,.009,.018)+vec3(.062,.14,.206)*band*(.25+1.4*fog);
  vec2 delta=(gl_FragCoord.xy-center)/680.;
  float beam=exp(-abs(delta.y)*6.-abs(delta.x)*2.4);
  color+=vec3(.18,.26,.33)*beam*(.38+fog);
  color+=vec3(.88,.71,.43)*(.92*beam+.42*band)*hit;
  color*=1.-.92*smoothstep(.28,1.74,dot(p,p));
  float d=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
  gl_FragColor=vec4(color+(d-.5)*.009,1.);
}`;

function glowSprite(tint){
  const p=pen(384,384),g=p.createRadialGradient(192,192,0,192,192,192);
  for(const [t,a] of [[0,'ff'],[.012,'fa'],[.05,'c8'],[.11,'7d'],[.28,'39'],[.6,'0e'],[1,'00']])g.addColorStop(t,tint+a);
  p.fillStyle=g;p.fillRect(0,0,384,384);
  return p.canvas;
}

export async function createLogo(canvas){
  const image=new Image();
  image.src='/dist/falcon-logo.webp';
  await image.decode();
  const renderer=new T.WebGLRenderer({antialias:true,alpha:false,powerPreference:'high-performance'});
  renderer.setSize(W,H,false);
  const c=canvas.getContext('2d'),stage=new T.Scene();
  const lens=new T.PerspectiveCamera(36,W/H,5,7200),eye=lens.position;
  const mark=new T.Texture(image);
  mark.flipY=false;mark.needsUpdate=true;
  mark.anisotropy=Math.min(8,renderer.capabilities.getMaxAnisotropy());
  let seed=669207;
  const rand=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
  const data=new Uint8Array(256*256*4);
  for(let i=0;i<data.length;i++)data[i]=rand()*256;
  const noiseMap=new T.DataTexture(data,256,256);
  noiseMap.wrapS=noiseMap.wrapT=T.RepeatWrapping;
  noiseMap.magFilter=noiseMap.minFilter=T.LinearFilter;
  noiseMap.needsUpdate=true;
  const hotspot=new T.Vector2();
  const uniforms={mark:{value:mark},noiseMap:{value:noiseMap},clock:{value:0},hit:{value:0},center:{value:hotspot}};
  const die=new T.ShaderMaterial({vertexShader,fragmentShader:finish,uniforms});
  const letters=dies(image);
  for(const geometry of letters)stage.add(new T.Mesh(geometry,die));
  const atmosphere=new T.Mesh(new T.PlaneGeometry(2,2),new T.ShaderMaterial({
    vertexShader:'void main(){gl_Position=vec4(position.xy,0.,1.);}',
    fragmentShader:air,uniforms,depthWrite:false,depthTest:false
  }));
  atmosphere.renderOrder=-1;atmosphere.frustumCulled=false;stage.add(atmosphere);
  const cold=glowSprite('#9fdaff'),amber=glowSprite('#ffbd66');
  const motes=Array.from({length:264},()=>{
    const a=rand()*PI*2,k=rand();
    return {u:cos(a),v:sin(a),r:115+420*rand(),z:rand(),speed:k*k*485+95,
      warm:rand()<.29,life:1.07+2.23*rand(),phase:rand()*7};
  });
  const target=new T.Vector3(),pin=new T.Vector3();
  function shoot(t){
    const age=t-downbeat,positive=Math.max(0,age);
    const hit=ease(-.11,.012,age)*exp(-positive*5.6);
    const open=ease(.3,3.53,t),turn=ease(.12,3.47,t);
    const settle=exp(-positive*5.2)*sin(positive*17.1);
    const distance=386+2225*(.13*open+.87*open**1.88)+41*settle+23*positive;
    const yaw=-1.087*(1-turn)-.032*settle;
    const climb=.318*(1-turn)+.023*settle;
    target.set(mix(-767,0,.16*ease(0,1.3,t)+.84*open),mix(43,0,open),0);
    eye.set(sin(yaw)*cos(climb),sin(climb),cos(yaw)*cos(climb)).multiplyScalar(distance).add(target);
    lens.up.set(0,1,0);lens.lookAt(target);
    lens.rotateZ(-.197*(1-turn)+.0031*settle);
    lens.updateMatrixWorld();
    const glint=(x,y,sprite,k,size)=>{
      if(k<.001)return;
      pin.set(x-1086,370-y,2).project(lens);
      const X=(.5+.5*pin.x)*W,Y=(.5-.5*pin.y)*H;
      c.globalAlpha=Math.min(1,k);
      c.drawImage(sprite,X-size,Y-size,2*size,2*size);
      c.drawImage(sprite,X-size*4,Y-6,8*size,12);
      c.globalAlpha=Math.min(1,k*.53);
      c.drawImage(sprite,X-size*5.7,Y-20,size*11.4,40);
    };
    const sx=282+342*ease(.1,1.93,t);
    pin.set(sx-1086,370-309,2).project(lens);
    hotspot.set(mix((.5+.5*pin.x)*W,1010,open),mix((.5+.5*pin.y)*H,538,open));
    uniforms.hit.value=hit;uniforms.clock.value=t;
    renderer.render(stage,lens);
    c.save();
    c.setTransform(canvas.width/W,0,0,canvas.height/H,0,0);
    c.drawImage(renderer.domElement,0,0);
    c.globalCompositeOperation='lighter';
    const travel=1-exp(-positive*2.63);
    c.lineCap='round';
    for(const m of motes){
      if(age>m.life)continue;
      const x=954+m.u*(m.r*1.46+travel*m.speed)+m.z*t*7;
      const y=571+m.v*(m.r*.44+travel*m.speed)+m.z*t*3;
      const blink=.28+.63*Math.max(0,sin(6*t+m.phase))**6;
      const opacity=(.082+.71*hit+.45*travel)*(1-ease(.18,m.life,age));
      c.globalAlpha=Math.min(1,opacity*blink*(.4+m.z));
      c.strokeStyle=m.warm?'#ffd59e':'#9ccdf2';c.lineWidth=.38+m.z*m.z*1.57;
      const len=.44+.027*hit*m.speed;
      c.beginPath();c.moveTo(x-m.u*len,y-m.v*len);c.lineTo(x,y);c.stroke();
    }
    glint(sx,309,amber,ease(.05,.72,t)*(1-ease(1.43,2.37,t)),160);
    glint(1119,134,cold,.32*ease(1.91,2.46,t)*(1-ease(2.5,2.93,t)),131);
    glint(1299,51,cold,hit,251);
    glint(1651,53,cold,.8*exp(-(((age-.34)/.129)**2)),147);
    glint(2142,56,cold,.66*exp(-(((age-.678)/.158)**2)),131);
    glint(662,309,amber,.62*exp(-(((age-1.83)/.44)**2)),122);
    c.globalCompositeOperation='source-over';
    const fade=1-ease(.012,.72,t)*(1-ease(6.77,7.88,t));
    if(fade>0){c.globalAlpha=fade;c.fillStyle='#000';c.fillRect(0,0,W,H)}
    c.restore();
  }
  shoot.dispose=()=>{
    letters.forEach(g=>g.dispose());die.dispose();
    atmosphere.geometry.dispose();atmosphere.material.dispose();mark.dispose();noiseMap.dispose();
    renderer.dispose();
  };
  return shoot;
}
