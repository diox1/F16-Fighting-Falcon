// The chart table at Lantern Field: the real coast as a carved relief, one lamp
// over it, and everybody who is out there as a small painted counter.
// One unit is one kilometre. Heights are raised so that fjords read as fjords.
import * as T from './three.module.js';
import {model} from './war-models.js';
import {harbours} from './nightlights.js';

const west=-33,east=37,north=-27,south=37,lift=.002;
const V=(x=0,y=0,z=0)=>new T.Vector3(x,y,z);
export const spot=(x,z,ground)=>V(x/1000,Math.max(0,ground(x,z))*lift,z/1000);

// The coast is measured once, on a grid, and everything here reads from that.
function survey(ground,nx,nz){
  const h=new Float32Array((nx+1)*(nz+1));
  for(let j=0;j<=nz;j++)for(let i=0;i<=nx;i++)h[j*(nx+1)+i]=ground((west+(east-west)*i/nx)*1000,(north+(south-north)*j/nz)*1000);
  const at=(x,z)=>{
    const u=Math.min(nx-1e-3,Math.max(0,(x/1000-west)/(east-west)*nx)),v=Math.min(nz-1e-3,Math.max(0,(z/1000-north)/(south-north)*nz)),i=u|0,j=v|0,a=u-i,b=v-j,k=j*(nx+1)+i;
    return (h[k]*(1-a)+h[k+1]*a)*(1-b)+(h[k+nx+1]*(1-a)+h[k+nx+2]*a)*b;
  };
  return Object.assign(at,{nx,nz,h});
}
function seaChart(ground){
  const w=1024,h=Math.round(w*(south-north)/(east-west)),c=document.createElement('canvas');c.width=w;c.height=h;
  const g=c.getContext('2d'),img=g.createImageData(w,h),depth=new Float32Array(w*h);
  const at=(i,j)=>[(west+(east-west)*(i+.5)/w)*1000,(north+(south-north)*(j+.5)/h)*1000];
  for(let j=0;j<h;j++)for(let i=0;i<w;i++)depth[j*w+i]=ground(...at(i,j));
  for(let j=0;j<h;j++)for(let i=0;i<w;i++){
    const k=j*w+i,d=depth[k],t=Math.min(1,Math.max(0,-d/200)),grain=(Math.sin(i*12.9+j*78.2)*43758.5%1)*3;
    // Shallow water is printed lighter, with a thin line round every shore.
    let r=44-26*t,gr=72-38*t,b=92-40*t;
    for(const line of [-12,-60,-130])if((d-line)*((depth[k+1]??d)-line)<0||(d-line)*((depth[k+w]??d)-line)<0){const s=line===-12?34:16;r+=s;gr+=s;b+=s*.9}
    img.data.set([r+grain,gr+grain,b+grain,255],k*4);
  }
  g.putImageData(img,0,0);
  const X=x=>(x-west)/(east-west)*w,Y=z=>(z-north)/(south-north)*h;
  g.strokeStyle='#c9d8dd1f';g.lineWidth=1;
  for(let x=-30;x<east;x+=10){g.beginPath();g.moveTo(X(x),0);g.lineTo(X(x),h);g.stroke()}
  for(let z=-20;z<south;z+=10){g.beginPath();g.moveTo(0,Y(z));g.lineTo(w,Y(z));g.stroke()}
  // A rose in the empty water, as on any chart.
  g.save();g.translate(X(-12),Y(30.4));g.strokeStyle='#d9cba055';g.fillStyle='#d9cba055';g.lineWidth=1.2;
  for(const r of [46,40])g.beginPath(),g.arc(0,0,r,0,7),g.stroke();
  for(let i=0;i<32;i++){g.rotate(Math.PI/16);g.beginPath();g.moveTo(0,-40);g.lineTo(0,i%4===3?-31:-36);g.stroke()}
  g.beginPath();g.moveTo(0,-37);g.lineTo(5,0);g.lineTo(0,37);g.lineTo(-5,0);g.fill();
  g.font='600 15px Cond,sans-serif';g.textAlign='center';g.fillText('N',0,-52);g.restore();
  const t=new T.CanvasTexture(c);t.colorSpace=T.SRGBColorSpace;t.anisotropy=8;return t;
}
function wood(){
  const c=document.createElement('canvas');c.width=c.height=512;const g=c.getContext('2d');
  g.fillStyle='#2a1c14';g.fillRect(0,0,512,512);
  for(let i=0;i<1500;i++){
    const y=Math.random()*512,l=60+Math.random()*380,x=Math.random()*512;
    g.strokeStyle=`rgba(${Math.random()<.5?'12,7,5':'96,62,40'},${.03+Math.random()*.1})`;g.lineWidth=.5+Math.random()*1.6;
    g.beginPath();g.moveTo(x-l/2,y);g.bezierCurveTo(x-l/5,y+Math.random()*5,x+l/5,y-Math.random()*5,x+l/2,y);g.stroke();
  }
  for(const y of [0,128,256,384]){g.fillStyle='#0a0605';g.fillRect(0,y,512,2)}
  const t=new T.CanvasTexture(c);t.colorSpace=T.SRGBColorSpace;t.wrapS=t.wrapT=T.RepeatWrapping;t.repeat.set(5,5);t.anisotropy=8;return t;
}
function glowMap(){
  const c=document.createElement('canvas');c.width=c.height=64;const g=c.getContext('2d'),r=g.createRadialGradient(32,32,0,32,32,32);
  r.addColorStop(0,'#fff');r.addColorStop(.2,'#ffffffa0');r.addColorStop(.5,'#ffffff30');r.addColorStop(1,'#fff0');g.fillStyle=r;g.fillRect(0,0,64,64);
  return new T.CanvasTexture(c);
}
function relief(ground){
  const {nx,nz}=ground,geo=new T.PlaneGeometry(east-west,south-north,nx,nz).rotateX(-Math.PI/2);
  geo.translate((east+west)/2,0,(south+north)/2);
  const p=geo.attributes.position,color=new Float32Array(p.count*3),high=new Float32Array(p.count);
  const low=new T.Color('#6f7a63'),mid=new T.Color('#a79878'),rock=new T.Color('#8b8a88'),snow=new T.Color('#eee9dc'),c=new T.Color();
  for(let i=0;i<p.count;i++){
    const h=ground.h[i];high[i]=h;
    p.setY(i,h>1?.05+h*lift:-.35);
    c.copy(low).lerp(mid,T.MathUtils.smoothstep(h,30,420)).lerp(rock,T.MathUtils.smoothstep(h,420,900)).lerp(snow,T.MathUtils.smoothstep(h,820,1500));
    color.set([c.r,c.g,c.b],i*3);
  }
  geo.setAttribute('color',new T.BufferAttribute(color,3));geo.setAttribute('high',new T.BufferAttribute(high,1));geo.computeVertexNormals();
  const mat=new T.MeshStandardMaterial({vertexColors:true,roughness:.86});
  mat.onBeforeCompile=s=>{
    s.vertexShader=s.vertexShader.replace('#include <common>','#include <common>\nattribute float high;varying float vHigh;').replace('#include <begin_vertex>','#include <begin_vertex>\nvHigh=high;');
    s.fragmentShader=s.fragmentShader.replace('#include <common>','#include <common>\nvarying float vHigh;').replace('#include <color_fragment>',`#include <color_fragment>
      float w=fwidth(vHigh);
      float a=abs(fract(vHigh/100.-.5)-.5)*100./max(w,.001),b=abs(fract(vHigh/500.-.5)-.5)*500./max(w,.001);
      float fine=(1.-smoothstep(.4,1.5,a))*(1.-smoothstep(25.,60.,w)),bold=(1.-smoothstep(.7,2.,b))*(1.-smoothstep(120.,260.,w));
      diffuseColor.rgb*=1.-.34*fine-.42*bold*step(60.,vHigh);`);
  };
  const mesh=new T.Mesh(geo,mat);mesh.castShadow=mesh.receiveShadow=true;return mesh;
}
// Where the long ice stands. It comes south by itself, a little every day.
function iceSheet(ground){
  const geo=new T.PlaneGeometry(east-west,south-north,1,1).rotateX(-Math.PI/2).translate((east+west)/2,.03,(south+north)/2);
  const mat=new T.ShaderMaterial({transparent:true,depthWrite:false,uniforms:{edge:{value:-24}},
    vertexShader:'varying vec2 p;void main(){p=position.xz;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader:`uniform float edge;varying vec2 p;
      vec2 h(vec2 q){return fract(sin(vec2(dot(q,vec2(127.1,311.7)),dot(q,vec2(269.5,183.3))))*43758.5);}
      float n(vec2 q){vec2 i=floor(q),f=fract(q);f=f*f*(3.-2.*f);return mix(mix(h(i).x,h(i+vec2(1,0)).x,f.x),mix(h(i+vec2(0,1)).x,h(i+vec2(1,1)).x,f.x),f.y);}
      void main(){
        float line=edge+n(p*.16)*5.+n(p*.6)*1.6;
        vec2 q=p*1.15,g=floor(q);float a=9.,b=9.;
        for(int y=-1;y<2;y++)for(int x=-1;x<2;x++){vec2 o=vec2(x,y);float d=length(o+h(g+o)-fract(q));if(d<a){b=a;a=d;}else b=min(b,d);}
        float crack=smoothstep(.015,.07,b-a),near=smoothstep(0.,4.5,line-p.y);
        float floe=step(h(floor(q)+7.).x,near*1.25);
        gl_FragColor=vec4(vec3(.66,.73,.78)*(.55+.2*n(p*2.3)),near*crack*max(floe,step(.9,near))*.82);
        #include <colorspace_fragment>
      }`});
  const m=new T.Mesh(geo,mat);m.renderOrder=1;return m;
}

export function makeTable(renderer,terrain,{light=false}={}){
  const ground=light?survey(terrain,250,229):survey(terrain,400,366);
  const scene=new T.Scene();scene.background=new T.Color('#05070b');
  const cam=new T.PerspectiveCamera(30,1,1,260);
  const wide=east-west,deep=south-north,mx=(east+west)/2,mz=(south+north)/2;
  const top=new T.Mesh(new T.PlaneGeometry(260,260),new T.MeshStandardMaterial({map:wood(),roughness:.62,metalness:.05}));
  top.rotation.x=-Math.PI/2;top.position.set(mx,-1.2,mz);top.receiveShadow=true;scene.add(top);
  const plate=new T.Mesh(new T.BoxGeometry(wide+2.4,1.1,deep+2.4),new T.MeshStandardMaterial({color:'#150f0c',roughness:.4}));
  plate.position.set(mx,-.62,mz);plate.castShadow=plate.receiveShadow=true;scene.add(plate);
  const brass=new T.MeshStandardMaterial({color:'#b88a4a',roughness:.32,metalness:.85});
  for(const [w,d,x,z] of [[wide+2.6,.26,mx,north-.9],[wide+2.6,.26,mx,south+.9],[.26,deep+2,west-.9,mz],[.26,deep+2,east+.9,mz]]){
    const b=new T.Mesh(new T.BoxGeometry(w,.3,d),brass);b.position.set(x,-.02,z);b.castShadow=true;scene.add(b);
  }
  const sea=new T.Mesh(new T.PlaneGeometry(wide,deep),new T.MeshPhysicalMaterial({map:seaChart(ground),roughness:.42,clearcoat:.5,clearcoatRoughness:.35}));
  sea.rotation.x=-Math.PI/2;sea.position.set(mx,0,mz);sea.receiveShadow=true;scene.add(sea);
  scene.add(relief(ground));const ice=iceSheet(ground);scene.add(ice);
  // What lies about on a table that is being used.
  const pencil=new T.Group(),body=new T.Mesh(new T.CylinderGeometry(.42,.42,15,6),new T.MeshStandardMaterial({color:'#a8431f',roughness:.5})),
    lead=new T.Mesh(new T.ConeGeometry(.42,1.6,6),new T.MeshStandardMaterial({color:'#d9b98c',roughness:.8}));
  lead.position.y=8.3;pencil.add(body,lead);pencil.rotation.set(Math.PI/2,0,.5);pencil.position.set(-27,-.1,42.5);pencil.traverse(o=>o.castShadow=true);scene.add(pencil);
  const lamp=new T.SpotLight('#ffc88c',19500,240,.74,.85,2);lamp.position.set(-22,58,-20);lamp.target.position.set(4,0,8);
  lamp.castShadow=true;lamp.shadow.mapSize.setScalar(light?1024:2048);lamp.shadow.autoUpdate=false;lamp.shadow.camera.near=20;lamp.shadow.camera.far=130;lamp.shadow.bias=-.0006;lamp.shadow.normalBias=.03;lamp.shadow.radius=3;
  scene.add(lamp,lamp.target,new T.HemisphereLight('#7f9fd2','#1a1210',.95));
  const window_=new T.DirectionalLight('#7ea6e6',.5);window_.position.set(40,30,-60);scene.add(window_);

  const glow=glowMap(),lights=[];
  const shine=(at,color,size)=>{
    const s=new T.Sprite(new T.SpriteMaterial({map:glow,color,blending:T.AdditiveBlending,transparent:true,depthWrite:false,toneMapped:false}));
    s.position.copy(at);s.scale.setScalar(size);s.renderOrder=4;scene.add(s);return s;
  };
  for(const [x,z] of harbours){const s=shine(spot(x,z,ground).add(V(0,.35,0)),'#ffab52',1.7);s.userData.seed=Math.random()*9;lights.push(s)}
  const field=shine(spot(2000,0,ground).add(V(0,.6,0)),'#ffb45c',4.4);field.userData.seed=1;lights.push(field);

  // Painted counters: the machines themselves on round wooden feet.
  const foot=new T.CylinderGeometry(1,1.08,.24,40),ours=new T.MeshStandardMaterial({color:'#c98a3e',roughness:.5}),theirs=new T.MeshStandardMaterial({color:'#8a3526',roughness:.55});
  const shade=new T.PlaneGeometry(1,1).rotateX(-Math.PI/2),shadeMat=new T.MeshBasicMaterial({map:glow,color:'#000',transparent:true,opacity:.8,depthWrite:false});
  const counters=new Map();
  function counter(id,{kind,at,to=null,side='red',size=2.6,jet=false}){
    const g=new T.Group(),base=new T.Mesh(foot,side==='red'?theirs:ours);base.scale.set(size*.42,1,size*.42);base.receiveShadow=true;g.add(base);
    const dark=new T.Mesh(shade,shadeMat);dark.scale.setScalar(size*1.5);dark.position.set(.45,-.08,.45);dark.renderOrder=2;g.add(dark);
    const m=model(kind),s=m.userData.size,long=Array.isArray(s)?Math.max(...s):s?.isVector3?Math.max(s.x,s.y,s.z):new T.Box3().setFromObject(m).getSize(V()).length();
    m.scale.setScalar(size/long);m.position.y=jet?1.1:.2;g.add(m);
    if(jet){const pin=new T.Mesh(new T.CylinderGeometry(.045,.045,1,8),brass);pin.position.y=.6;g.add(pin)}
    g.userData={from:spot(...at,ground),to:to&&spot(...to,ground),phase:Math.random(),id,jet};
    g.position.copy(g.userData.from);scene.add(g);counters.set(id,g);return g;
  }
  const routes=new T.Group();scene.add(routes);
  const thread=new T.MeshBasicMaterial({color:'#e2683a',transparent:true,opacity:.75,toneMapped:false});
  function route(a,b){
    const n=Math.max(4,Math.round(a.distanceTo(b)/1.1)),geo=new T.BoxGeometry(.13,.05,.55),mesh=new T.InstancedMesh(geo,thread,n),o=new T.Object3D();
    for(let i=0;i<n;i++){o.position.lerpVectors(a,b,(i+.5)/n);o.position.y=.1+Math.max(0,ground(o.position.x*1000,o.position.z*1000))*lift;o.lookAt(b.x,o.position.y,b.z);o.updateMatrix();mesh.setMatrixAt(i,o.matrix)}
    routes.add(mesh);
  }
  let pins=[],ring=new T.Mesh(new T.RingGeometry(1.25,1.45,56).rotateX(-Math.PI/2),new T.MeshBasicMaterial({color:'#ffb867',transparent:true,toneMapped:false,depthWrite:false}));
  ring.visible=false;ring.renderOrder=3;scene.add(ring);
  const stem=new T.CylinderGeometry(.06,.06,1,10),head=new T.SphereGeometry(.42,24,16);
  const paint={open:new T.MeshStandardMaterial({color:'#ff8a3c',emissive:'#ff7a24',emissiveIntensity:.7,roughness:.35}),done:new T.MeshStandardMaterial({color:'#e9dfc8',roughness:.5}),later:new T.MeshStandardMaterial({color:'#8c7c62',roughness:.6})};
  // state: {pins:[{id,pin,state}],counters:[{id,kind,at,to,side,size,jet}],day}
  function set(state){
    for(const p of pins)scene.remove(p.g);
    pins=state.pins.map(p=>{
      const g=new T.Group(),at=spot(...p.pin,ground),tall=p.state==='open'?2.3:1.1,s=new T.Mesh(stem,brass),h=new T.Mesh(head,paint[p.state]);
      s.scale.y=tall;s.position.y=tall/2;h.position.y=tall;h.scale.setScalar(p.state==='open'?1.25:.72);s.castShadow=h.castShadow=true;g.add(s,h);g.position.copy(at);scene.add(g);
      return {...p,g,top:at.clone().add(V(0,tall+.3,0)),at};
    });
    for(const g of counters.values())scene.remove(g);counters.clear();routes.clear();
    for(const c of state.counters){const g=counter(c.id,c);if(g.userData.to&&!c.quiet)route(g.userData.from,g.userData.to)}
    ice.material.uniforms.edge.value=-25+Math.min(20,state.day)*.62;
    clock=0;lamp.shadow.needsUpdate=true;
  }
  let clock=0,zoom=0;const eye=V(),aim=V(),wantEye=V(),wantAim=V(),size=new T.Vector2(),tmp=V();let first=true;
  function draw(dt,{focus=null,pointer=[0,0],room=[0,0,0,0]}={}){
    clock+=dt;
    renderer.getDrawingBufferSize(size);const aspect=size.x/size.y,tall=aspect<.9;
    cam.aspect=aspect;cam.fov=tall?36:27;
    const p=focus&&pins.find(p=>p.id===focus);
    const far=tall?152:117,near=p?.7:1;
    wantAim.set(p?mx+(p.at.x-mx)*.55:mx,0,p?mz+(p.at.z-mz)*.55+(tall?8:0):mz+(tall?4:1.5));
    // Leave the side free on which the note lies.
    if(p&&!tall)wantAim.x+=9;
    wantEye.set(wantAim.x+pointer[0]*3.2,far*near*.79,wantAim.z+far*near*(tall?.5:.62)+pointer[1]*2.2);
    const k=first?1:1-Math.exp(-3.4*Math.max(dt,0));eye.lerp(wantEye,k);aim.lerp(wantAim,k);first=false;
    cam.position.copy(eye);cam.lookAt(aim);cam.updateProjectionMatrix();cam.updateMatrixWorld();
    for(const s of lights)s.material.opacity=.72+.16*Math.sin(clock*2.1+s.userData.seed*5)+.08*Math.sin(clock*7.3+s.userData.seed);
    for(const g of counters.values()){
      const {from,to,phase,jet}=g.userData;
      if(to){
        // They come closer while you think about it, then start over.
        const t=((clock*.018+phase*.5)%1),e=t;g.position.lerpVectors(from,to,e);
        g.position.y=Math.max(0,ground(g.position.x*1000,g.position.z*1000))*lift+(jet?.5:0);
        g.rotation.y=Math.atan2(from.x-to.x,from.z-to.z);
        const fade=Math.min(1,t*12,(1-t)*12);g.scale.setScalar(Math.max(.001,fade));
      }
      if(jet)g.position.y+=.12*Math.sin(clock*1.4+phase*6);
    }
    ring.visible=!!p;if(p){const t=clock*.7%1;ring.position.copy(p.at).add(V(0,.16,0));ring.scale.setScalar(.8+t*.9);ring.material.opacity=1-t}
    for(const q of pins)if(q.state==='open')q.g.children[1].position.y=2.3+(q.id===focus?0:.14*Math.sin(clock*2.2+q.at.x));
    const target=renderer.getRenderTarget();renderer.setRenderTarget(null);renderer.clear();renderer.render(scene,cam);renderer.setRenderTarget(target);
  }
  const project=(v,W,H)=>{tmp.copy(v).project(cam);return [(tmp.x*.5+.5)*W,(.5-tmp.y*.5)*H]};
  return {set,draw,pins:(W,H)=>pins.map(p=>({id:p.id,state:p.state,xy:project(p.top,W,H)})),where:(x,z,W,H)=>project(spot(x,z,ground),W,H)};
}
