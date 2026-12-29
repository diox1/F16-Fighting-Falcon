// The wingtip rounds belong to the fighter itself. Additional range stores
// attach only to the active airframe and never to the aircraft on the ramp.
import * as T from './three.module.js';
import {catalog,remaining} from './payload.js';

const tau=2*Math.PI,signs=[-1,1];
const mix=(a,b,t)=>a+(b-a)*t;
const dim=0x343f45,nickel=0x929c9d,light=0xd5d4c4,ochre=0xe3a33f,blue=0x39759d;

// Axial markings on the shell. Collars, fins, hanging lugs and optics have
// their own geometry and share an unpainted texel.
function livery(title,legend,full){
  const canvas=document.createElement('canvas');
  canvas.width=full?1536:768;canvas.height=full?512:256;
  const c=canvas.getContext('2d');
  if(!full)c.scale(.5,.5);
  c.fillStyle='#e7e9e6';c.fillRect(0,0,1536,512);
  const grad=c.createLinearGradient(0,0,1536,0);
  for(const [t,color] of [[0,'#a6aaac'],[.113,'#d1d5d9'],[.39,'#eff2f2'],[.735,'#dddfde'],[1,'#92999b']])grad.addColorStop(t,color);
  c.fillStyle=grad;c.fillRect(0,0,1536,512);
  let seed=81517;
  const rnd=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
  for(let i=0;i<4300;i++){
    c.fillStyle='rgba(17,23,27,'+(.019+.107*rnd())+')';
    c.fillRect(rnd()*1536,rnd()*512,1+rnd()*(i%9===0?129:6),rnd()*1.78);
  }
  for(const x of [221,256,339,430,438,539,731,1047,1111,1134,1190,1226,1288,1380,1492]){
    c.fillStyle='#939c9e';c.fillRect(x,0,2,512);
    c.fillStyle='#fcfcf9';c.fillRect(x+3,0,1,512);
    for(let i=0;i<20;i++){
      c.fillStyle='#6d7376';c.fillRect(x-6,8+i*25.6,2.6,2.6);
    }
  }
  for(const side of signs){
    c.save();c.translate(768,256+128*side);c.scale(-side,-side);
    c.fillStyle='#475052';c.fillRect(-162,-33,13,73);
    c.font='900 23px Arial, sans-serif';c.fillText(title,-132,-8,194);
    c.font='bold 13px Arial, sans-serif';c.fillText(legend,-132,12,198);
    c.fillText('SERIAL   728  /  063',-132,32,186);
    for(let i=0;i<5;i++)c.fillRect(108,-23+i*9,92+rnd()*40,4);
    c.fillStyle='#848d8c';c.fillRect(-211,-87,342,2);
    for(const k of signs){
      c.beginPath();c.arc(211*k,56,14,0,tau);c.fillStyle='#898d8b';c.fill();
      c.beginPath();c.arc(211*k,56,11,0,tau);c.fillStyle='#d0d0c7';c.fill();
      c.fillStyle='#686b68';c.fillRect(211*k-3,51,6,10);
    }
    c.restore();
  }
  c.fillStyle='#ffffff';c.fillRect(0,0,24,24);
  const map=new T.CanvasTexture(canvas);
  map.colorSpace=T.SRGBColorSpace;map.anisotropy=4;
  return map;
}

// Share geometry and two draw calls per rigid store across all its stations.
// The articulated glide wings have separate pivots, with the same paint.
function casing(name,title,legend,length,full=false){
  const root=new T.Group();
  root.name=name;
  const matte=new T.MeshStandardMaterial({
    name:title+' paint',roughness:.489,metalness:.243,map:livery(title,legend,full),
    vertexColors:true,side:T.DoubleSide
  });
  const alloy=new T.MeshStandardMaterial({
    name:'Seeker and hinges',roughness:.246,metalness:.634,vertexColors:true,side:T.DoubleSide
  });
  function batch(material,name){
    const p=[],colors=[],uv=[],index=[];
    const tint=new T.Color();
    function grid(n,m,col,point){
      const start=p.length/3;
      for(let j=0;j<=m;j++)for(let i=0;i<=n;i++){
        const [x,y,z,c=col,u=.007,v=.982]=point(i/n,j/m,j,i);
        p.push(x,y,z);tint.set(c);colors.push(tint.r,tint.g,tint.b);uv.push(u,v);
        if(i*j){
          const k=start+j*(n+1)+i;
          index.push(k-n-2,k-1,k-n-1,k-n-1,k-1,k);
        }
      }
    }
    function turn(col,sections,n=24,textured=false,orient=null){
      grid(n,sections.length-1,col,(u,v,j)=>{
        const [z,r,shade=col]=sections[j];
        const x=r*Math.sin(u*tau),y=r*Math.cos(u*tau);
        const pt=orient?orient(x,y,z):[x,y,z];
        pt.push(shade);
        if(textured)pt.push(z/length+.5,u);
        return pt;
      });
    }
    function quad(c,a,b,d,e){
      grid(1,1,c,(u,v)=>[a,b,e,d][v*2+u]);
    }
    function finish(){
      const geo=new T.BufferGeometry();
      geo.setAttribute('position',new T.Float32BufferAttribute(p,3));
      geo.setAttribute('color',new T.Float32BufferAttribute(colors,3));
      geo.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
      geo.setIndex(index);geo.computeVertexNormals();geo.computeBoundingSphere();
      const mesh=new T.Mesh(geo,material);mesh.name=name;
      mesh.castShadow=mesh.receiveShadow=true;root.add(mesh);
      return mesh;
    }
    return {grid,turn,quad,finish};
  }
  const body=batch(matte,title+' body'),metal=batch(alloy,title+' fittings');
  function finish(){
    body.finish();metal.finish();
    return root;
  }
  return {root,body,metal,finish,wing:()=>batch(matte,'Glide wing')};
}

function practiceStore(){
  const {body,metal,finish}=casing('T-47 range store','T-47    RANGE','INERT TRAINING STORE',3.592,true);
  body.turn(0x7e8b7c,[
    [-1.65,.052],[-1.587,.101],[-1.504,.124],[-1.317,.127],
    [-1.249,.117],[-1.11,.116],[-1.044,.129],[-.888,.163],[-.721,.202],[-.58,.219],
    [-.399,.227],[.412,.228],[.588,.221],[.742,.212],[.969,.174],[1.206,.141],
    [1.474,.128],[1.619,.116],[1.711,.094],[1.733,.04]
  ],32,true);
  metal.turn(0x182d38,[[-1.769,.001],[-1.761,.038],[-1.739,.067],[-1.69,.085],[-1.652,.088]]);
  metal.turn(0x657076,[[-1.682,.086],[-1.665,.101],[-1.633,.109],[-1.591,.113],[-1.57,.105]]);
  body.turn(dim,[[-1.588,.111],[-1.54,.124],[-1.32,.135],[-1.306,.128]]);
  body.turn(ochre,[[-1.539,.125],[-1.509,.127]]);
  metal.turn(nickel,[[-1.37,.136],[-1.354,.136],[-1.348,.133]]);
  for(const [z,r,w,c] of [[-1.272,.131,.036,nickel],[-1.175,.119,.041,dim],[-.578,.225,.052,blue],
    [-.439,.23,.033,ochre],[.419,.231,.062,blue],[.589,.223,.027,nickel],[1.162,.153,.037,dim],
    [1.43,.134,.047,blue],[1.619,.119,.041,ochre]]){
    body.turn(c,[[z-.004,r-.007],[z,r],[z+w,r],[z+w+.005,r-.009]],32);
  }
  // The raised fuse cover terminates in a stepped, closed tail plug.
  body.turn(dim,[[1.661,.122],[1.701,.129],[1.738,.109],[1.756,.087],[1.756,.057],[1.75,0]]);
  metal.turn(nickel,[[1.732,.102],[1.742,.105],[1.749,.095]]);
  metal.turn(0x523d2d,[[1.75,.047],[1.768,.043],[1.768,0]],14);
  for(let i=0;i<4;i++){
    const a=(i+.5)*Math.PI/2,s=Math.sin(a),c=Math.cos(a);
    const pt=(z,r,d)=>[r*s+c*d,r*c-s*d,z];
    // Diamond section fins with closed edges and contrasting tips.
    for(const [lead,swept,tip,trail,rootR,tipR,tint] of [
      [-1.329,-1.112,-1.048,-.937,.114,.296,0x66757a],
      [.894,1.32,1.641,1.691,.125,.424,0x596564]
    ]){
      const skin=(u,v,k)=>{
        const t=.5-.5*Math.cos(Math.PI*u),r=mix(rootR,tipR,v);
        const d=mix(.019,.009,v)*(.067+.933*Math.sin(Math.PI*t)**.694);
        return pt(mix(mix(lead,swept,v),mix(trail,tip,v),t),r,k*d);
      };
      for(const k of signs){
        body.grid(8,5,tint,(u,v)=>[...skin(u,v,k),v>.91?light:u===0?nickel:tint]);
        body.grid(2,1,dim,(u,v)=>skin(k>0?1:0,u,v*2-1));
      }
      body.grid(8,1,light,(u,v)=>skin(u,1,v*2-1));
      const z=lead<0?-1.184:1.421;
      metal.grid(10,1,nickel,(u,v)=>pt(z+.032*Math.cos(u*tau),rootR+.027+.032*Math.sin(u*tau),mix(-.021,.021,v)));
      for(const k of signs)metal.grid(10,1,dim,(u,v)=>pt(z+.032*v*Math.cos(u*tau),rootR+.027+.032*v*Math.sin(u*tau),k*.021));
    }
    body.quad(dim,pt(-.752,.196,.006),pt(-.39,.229,.009),pt(-.39,.229,-.009),pt(-.752,.196,-.006));
    body.quad(dim,pt(-.39,.229,.009),pt(.389,.23,.009),pt(.389,.23,-.009),pt(-.39,.229,-.009));
    // Raised service fasteners in the sensor's dark locking collar.
    metal.grid(10,1,nickel,(u,v)=>pt(-1.42+.013*Math.sin(u*tau),.123+.016*v,.013*Math.cos(u*tau)));
    metal.grid(10,1,dim,(u,v)=>pt(-1.42+.013*v*Math.sin(u*tau),.139,.013*v*Math.cos(u*tau)));
  }
  suspension(metal);
  return finish();
}

function suspension(metal,base=.202){
  for(const z of [-.431,.45]){
    for(const s of signs){
      const p=(d,h,w)=>[s*w,h,z+d];
      const a=p(-.079,base,.045),b=p(.082,base,.045),c=p(.053,.278,.034),d=p(-.038,.278,.034);
      metal.quad(nickel,a,b,c,d);
      metal.quad(dim,p(s*.079,base,-.045),p(s*.079,base,.045),p(s*.044,.277,.034),p(s*.044,.277,-.034));
    }
    metal.quad(nickel,[-.034,.278,z-.038],[.034,.278,z-.038],[.034,.278,z+.053],[-.034,.278,z+.053]);
  }
}

// Raised seams and ID bands sit just clear of the paint. The bevels tuck
// under the hull to keep narrow stripes intact at grazing angles.
function bands(body,rows){
  for(const [z,w,r,color] of rows)
    body.turn(color,[[z-.004,r-.008],[z,r],[z+w,r],[z+w+.004,r-.008]],32);
}

// Each section gives span, leading and trailing edges, half thickness and
// panel colour. Build both skins and the exposed cut edges in the same batch.
function foil(body,angle,rows){
  const s=Math.sin(angle),c=Math.cos(angle);
  function point(row,u,k){
    const [r,a,b,h]=row,t=.5-.5*Math.cos(Math.PI*u);
    const d=k*h*(.073+.927*Math.sin(t*Math.PI)**.64);
    return [s*r+c*d,c*r-s*d,mix(a,b,t)];
  }
  for(let i=1;i<rows.length;i++){
    const color=rows[i][4];
    for(const k of signs){
      body.grid(8,1,color,(u,v)=>[...point(rows[i-1+v],u,k),u===0?nickel:color]);
      body.grid(1,1,dim,(u,v)=>point(rows[i-1+u],k>0?1:0,2*v-1));
    }
  }
  for(const row of [rows[0],rows.at(-1)])body.grid(8,1,light,(u,v)=>point(row,u,v*2-1));
}

// The short K-2 has a dark optical dome, an ivory shoulder, swept strakes
// and orange fin tips. Its rails and launched copies share one mesh set.
let swift;
export function swiftMissile(){
  if(!swift){
    const {body,metal,finish}=casing('K-2 Swift','K-2    SWIFT','OPTICAL WINDOW',2.72);
    metal.turn(0x132938,[[-1.348,0],[-1.344,.022,0x527880],[-1.331,.044],[-1.298,.06],[-1.259,.062]]);
    metal.turn(0x606668,[[-1.279,.059],[-1.269,.067],[-1.213,.072]]);
    body.turn(0xe5e8e2,[[-1.226,.07],[-1.142,.078],[-1.057,.078],[-.981,.075]]);
    body.turn(0x9babb7,[[-.997,.075],[-.95,.077],[-.77,.078],[.846,.078],
      [1.171,.076],[1.258,.071]],28,true);
    bands(body,[[-1.2,.015,.076,dim],[-1.057,.095,.08,0xef682d],[-.961,.018,.081,dim],
      [-.773,.017,.081,nickel],[-.679,.036,.081,blue],[.438,.019,.081,dim],
      [.702,.066,.081,0xe67538],[.796,.023,.081,dim],[1.102,.052,.08,light]]);
    metal.turn(dim,[[1.228,.071],[1.253,.078],[1.302,.078,0x71675c],[1.344,.066,nickel],
      [1.347,.059],[1.301,.05],[1.274,.047,0x1d1614],[1.274,0,0x191818]]);
    for(let i=0;i<4;i++){
      const a=(i+.5)*Math.PI/2;
      foil(body,a,[[.072,-.718,.376,.008],[.14,-.304,.172,.005,0x63727b],
        [.161,-.068,.126,.004,light]]);
      foil(body,a,[[.07,.585,1.235,.012],[.211,1.003,1.259,.007,dim],
        [.245,1.103,1.262,.006,0xf47132],[.267,1.163,1.264,.005,0xf47132]]);
    }
    swift=finish();
  }
  return swift.clone();
}

// Two long strakes on each side distinguish the heavy round from the
// compact Swift. Captive and released copies share paint and geometry.
let longreach,rocket;
export function longreachMissile(){
  if(!longreach){
    const {body,metal,finish}=casing('V-6 Longreach','V-6    LONGREACH','ACCESS PANEL',3.62);
    body.turn(0xdcdccf,[[-1.81,0],[-1.77,.021],[-1.54,.069],[-1.32,.092],[-1.19,.096]],32);
    body.turn(0xb7c3c8,[[-1.2,.096],[1.31,.096],[1.58,.094],[1.71,.086]],32,true);
    bands(body,[[-1.18,.041,.099,dim],[-1.02,.077,.099,ochre],[-.74,.027,.099,nickel],
      [.24,.034,.099,dim],[.86,.069,.099,0x925841],[.95,.016,.099,dim],[1.22,.04,.099,nickel]]);
    metal.turn(dim,[[1.658,.085],[1.693,.096],[1.745,.097,nickel],[1.8,.084],[1.8,.068],[1.7,0,0x15191d]]);
    for(let i=0;i<4;i++){
      const a=(i+.5)*tau/4;
      foil(body,a,[[.09,-.57,.92,.012],[.16,-.14,.88,.007,light],[.226,.263,.818,.005,0x758893]]);
      foil(body,a,[[.087,1.03,1.707,.011],[.274,1.395,1.726,.006,light],[.314,1.473,1.725,.005,dim]]);
    }
    longreach=finish();
  }
  return longreach.clone();
}
export function podRocket(){
  if(!rocket){
    const {body,metal,finish}=casing('P-6 rocket','P-6    ROCKET','',1.66);
    body.turn(0x8b9686,[[-.83,0],[-.736,.036],[-.68,.046],[.741,.046]],16,true);
    bands(body,[[-.66,.064,.049,ochre],[.492,.053,.049,dim]]);
    metal.turn(dim,[[.7,.044],[.752,.05],[.828,.044],[.828,.032],[.759,0,0x111417]],14);
    for(let i=0;i<4;i++)foil(body,i*tau/4,[[.044,.445,.772,.008],[.123,.711,.793,.004,nickel]]);
    rocket=finish();
  }
  return rocket.clone();
}
function rocketPod(){
  const {body,metal,finish}=casing('P-6 rocket pod','P-6    SIX TUBE','STAND CLEAR',2.24);
  body.turn(0x76838c,[[-1.036,.196],[-.93,.218],[-.75,.22],[.74,.22],[.92,.216],[1.064,.193]],32,true);
  bands(body,[[-.82,.058,.223,dim],[-.74,.035,.223,ochre],[.741,.075,.222,dim]]);
  const tips=new T.InstancedMesh(new T.ConeGeometry(.042,.123,16).rotateX(-Math.PI/2),
    new T.MeshStandardMaterial({color:0xd6bf84,roughness:.45,metalness:.42}),6);
  tips.name='Loaded tubes';
  tips.castShadow=tips.receiveShadow=true;
  for(const sign of signs){
    const z=sign<0?-1.037:1.065;
    metal.turn(dim,[[z,0],[z,.198],[z+sign*.012,.198,nickel],[z+sign*.012,.185],[z,.185]],32);
    for(let i=0;i<6;i++){
      const x=.119*Math.sin(i*tau/6),y=.119*Math.cos(i*tau/6);
      metal.turn(nickel,[[0,.062],[.027,.062],[.031,.054],[.028,.05,dim],[.007,.048,0x12161a],[.007,0,0x12161a]],
        16,false,(u,v,d)=>[u+x,v+y,z+sign*d]);
      if(sign<0)tips.setMatrixAt(i,new T.Matrix4().makeTranslation(x,y,z-.044));
    }
    metal.turn(nickel,[[z,.032],[z+sign*.016,.032],[z+sign*.016,0]],12);
  }
  suspension(metal);
  tips.computeBoundingSphere();
  const model=finish();model.add(tips);return model;
}

// The lighter casing has a long neck. The larger stores have a broader
// shoulder, a second identification band and progressively larger fins.
function gravityStore(id){
  const small=id==='bombLite',large=id==='bombXL';
  const {name,code,mass}=catalog[id],length=small?2.62:large?4.02:3.51;
  const r=small?.158:large?.263:.234,h=length*.5;
  const {body,metal,finish}=casing(name,code+'    '+mass+' KG','LIFT AT LUGS',length);
  const color=small?0x899683:large?0x536657:0x687761;
  body.turn(color,[[-.944*h,.23*r],[-.886*h,.43*r],[-.77*h,.69*r],
    [small?-.48*h:-.63*h,.92*r],[-.398*h,r],[.32*h,r],[.465*h,.94*r],
    [.71*h,.61*r],[.921*h,.46*r],[.956*h,0]],32,true);
  metal.turn(dim,[[-h,0],[-.995*h,.019],[-.965*h,.028,nickel],[-.941*h,.27*r],[-.89*h,.43*r]]);
  const rows=[[-.359*h,.06,r+.003,ochre],[.295*h,.026,r+.003,dim]];
  if(!small)rows.push([-.285*h,.045,r+.003,ochre]);
  if(large)rows.push([-.228*h,.041,r+.003,ochre]);
  bands(body,rows);
  for(let i=0;i<4;i++){
    const a=(i+.5)*tau/4;
    foil(body,a,[[.41*r,.599*h,.924*h,.015],[.93*r,.71*h,.961*h,.01,color],
      [1.36*r,.83*h,.978*h,.007,small?light:dim]]);
  }
  metal.turn(dim,[[.932*h,.4*r],[.95*h,.4*r],[.975*h,.31*r],[.975*h,0]]);
  suspension(metal,r-.016);
  return finish();
}

function glideStore(){
  const {root,body,metal,finish,wing}=casing('G-8 glide bomb','G-8    GLIDE','KEEP HINGE CLEAR',3.4);
  body.turn(0xc6cecb,[[-1.59,.056],[-1.54,.12],[-1.39,.173],[-1.174,.207],[-.86,.224],
    [-.56,.23],[.595,.23],[.806,.215],[1.045,.186],[1.366,.141],[1.564,.119]],32,true);
  metal.turn(0x2e373e,[[-1.66,0,0x66778b],[-1.649,.051],[-1.624,.078],[-1.569,.103],
    [-1.548,.11,nickel],[-1.535,.119,nickel]]);
  bands(body,[[-1.176,.042,.213,ochre],[-.833,.047,.23,dim],[-.794,.07,.23,blue],
    [-.704,.013,.231,dim],[.524,.053,.234,blue],[.608,.019,.233,nickel],[1.484,.031,.132,ochre]]);
  metal.turn(dim,[[1.523,.127],[1.565,.128],[1.606,.11,nickel],[1.616,.074],
    [1.603,.06],[1.603,0,0x172129]]);
  for(const s of signs){
    // A paired V-tail leaves clearance for the wings to fold along the body.
    for(const angle of [.92,2.51])foil(body,s*angle,[[.119,.921,1.545,.018],
      [.36,1.286,1.615,.009,0x576879],[.411,1.41,1.626,.007,ochre]]);
    metal.turn(dim,[[-.533,.036],[-.526,.061],[-.486,.065,nickel],[-.397,.065],
      [-.372,.052],[-.367,0]],16,false,(x,y,z)=>[x+s*.211,y+.109,z]);
  }
  suspension(metal);
  const panel=wing();
  foil(panel,Math.PI/2,[[0,-.292,.012,.032],[.3,-.295,.011,.029,0x6f7f8c],
    [1.046,-.148,.032,.017,0xa1acb4],[1.119,-.132,.034,.016,blue],
    [1.234,-.111,.037,.013,0x344657],[1.294,-.073,.03,.01,ochre]]);
  const left=panel.finish(),right=left.clone();
  root.add(right);
  for(const [i,mesh] of [left,right].entries()){
    mesh.name=i?'Right glide wing':'Left glide wing';
    mesh.position.set(signs[i]*.218,.104,-.444);mesh.scale.x=signs[i];
  }
  deploy(root,0);
  return finish();
}

// Drive the hinges from recorded age so pausing and scrubbing are exact.
function deploy(model,age){
  const t=T.MathUtils.smoothstep(age,.21,.79),angle=mix(Math.PI/2,.39,t);
  model.getObjectByName('Left glide wing').rotation.y=angle;
  model.getObjectByName('Right glide wing').rotation.y=-angle;
}

function compactTank(){
  const {root,body,metal,finish}=casing('Compact drop tank','310    FUEL','EXTERNAL RESERVOIR',4.52);
  root.position.y=.079;
  body.turn(0xa5b4bf,[[-2.212,0],[-2.199,.041],[-2.149,.093],[-2.038,.142],[-1.786,.21],
    [-1.482,.249],[-.987,.278],[-.591,.284],[.696,.284],[1.035,.268],[1.421,.225],
    [1.832,.143],[2.076,.073],[2.169,.049]],36,true);
  bands(body,[[-1.487,.021,.255,dim],[-.947,.011,.282,nickel],[-.626,.026,.288,dim],
    [-.57,.068,.289,light],[.568,.017,.288,dim],[.607,.067,.289,0x476886],
    [.714,.019,.287,nickel],[1.802,.029,.152,dim]]);
  metal.turn(0x46505b,[[2.13,.06],[2.185,.057],[2.201,.038,nickel],[2.201,0]]);
  for(const s of signs){
    const facing=(x,y,z)=>[s*z,y,-.793+x];
    metal.turn(dim,[[.257,.081],[.28,.079],[.289,.071,nickel],[.29,.058],
      [.291,.047,0xb3ada1],[.292,0]],24,false,facing);
    body.quad(dim,facing(-.035,-.008,.294),facing(.035,-.008,.294),
      facing(.035,.008,.294),facing(-.035,.008,.294));
    foil(body,1.93*s,[[.046,1.44,2.13,.015],[.277,1.821,2.091,.008,0x657689],
      [.344,1.94,2.079,.005,light]]);
  }
  return finish();
}

function surveyPod(){
  const {root,body,metal,finish}=casing('R-3 survey pod','R-3    SURVEY','PRECISION OPTICS',3.19);
  root.position.y=.126;
  body.turn(0x677682,[[-1.296,.181],[-1.212,.206],[-1.075,.23],[-.983,.238],
    [.777,.238],[.926,.229],[1.064,.209],[1.405,.191]],32,true);
  bands(body,[[-.998,.048,.242,dim],[-.921,.084,.243,0x4e91a2],[-.809,.017,.243,light],
    [-.721,.031,.243,nickel],[.622,.028,.243,nickel],[.793,.035,.241,ochre]]);
  // Forward gimbal and a recessed down-looking coated lens with a brass bezel.
  metal.turn(dim,[[-1.588,.001],[-1.568,.098],[-1.501,.17],[-1.425,.208],
    [-1.337,.223],[-1.222,.211],[-1.182,.176]],32);
  const lens=(x,y,z)=>[x,y*.848+z*.53,-1.35+z*.848-y*.53];
  metal.turn(0x101f2b,[[-.269,0,0x276789],[-.263,.053,0x11708e],[-.256,.093,0x09151f],
    [-.256,.105],[-.273,.111,0xa28355],[-.275,.12,0xe3b970],[-.27,.145,0x30353a],
    [-.248,.164,nickel],[-.204,.171],[-.119,.157]],32,false,lens);
  for(const s of signs){
    metal.turn(dim,[[.144,.118],[.215,.114],[.224,.094,nickel],[.225,.073,0x1a252f],
      [.23,.055,0x415864],[.23,0]],20,false,(x,y,z)=>[z*s,y,-1.347+x]);
    // Deep cooling louvres follow the taper of the aft fairing.
    for(let i=0;i<8;i++){
      const z=1.065+.042*i;
      body.grid(6,1,0x17232b,(u,v)=>{
        const a=(u-.5)*1.21,r=.215-.053*(z-1.065)-.005*v;
        return [s*r*Math.cos(a),r*Math.sin(a),z+.032*v,v?0x0f1a21:0x42515b];
      });
    }
  }
  metal.turn(dim,[[1.375,.194],[1.419,.198,nickel],[1.438,.186],[1.47,.166],
    [1.47,.138],[1.445,.127,0x16242a],[1.445,0]]);
  return finish();
}

// The high-capacity shell retains the textured service panels, filler,
// seams and tail fins. Two reinforced bands follow the forward/aft ribs.
// The top of both tanks contacts the same suspension points on the wing.
function extendedTank(source){
  const tank=new T.Group();
  tank.name='High-capacity drop tank';
  tank.scale.set(1.203,1.203,1.12);
  tank.position.y=-.073;
  for(const mesh of source)tank.add(mesh.clone());
  const points=[],normals=[],colors=[],index=[],tint=new T.Color();
  for(const [z,r,tilt] of [[-1.03,.361,.013],[.92,.353,-.031]]){
    const rings=[[-.048,0,dim],[-.043,.0035,nickel],[-.034,.004,0x566571],
      [-.022,.0045,0xbfc6c6],[-.018,.0045,0x465864],[.017,.0045,0x435361],
      [.021,.0045,0xbfc6c6],[.034,.004,0x67727c],[.042,.003,nickel],[.046,0,dim]];
    for(let j=0;j<rings.length;j++){
      const [offset,h,color]=rings[j];
      for(let i=0;i<=48;i++){
        const a=tau*i/48,s=Math.sin(a),c=Math.cos(a),radius=r+h+tilt*offset;
        const k=points.length/3;
        if(i*j)index.push(k-50,k-1,k-49,k-49,k-1,k);
        points.push(s*radius,c*radius,z+offset);normals.push(s,c,-tilt);
        tint.set(color);colors.push(tint.r,tint.g,tint.b);
      }
    }
  }
  const geo=new T.BufferGeometry();
  for(const [name,arr] of [['position',points],['normal',normals],['color',colors]])
    geo.setAttribute(name,new T.Float32BufferAttribute(arr,3));
  geo.setIndex(index);
  const bands=new T.Mesh(geo,new T.MeshStandardMaterial({vertexColors:true,roughness:.43,metalness:.45}));
  bands.castShadow=bands.receiveShadow=true;
  tank.add(bands);
  return tank;
}

// Captive rounds share the full geometric and texture detail of the tips.
// Three recessed sliding shoes retain the body against each underwing rail.
function captiveRounds(templates,id='missile',tip=false){
  const short=id==='missileLite';
  const geo=new T.BoxGeometry(.061,short?.05:.036,.228);
  const mount=new T.InstancedMesh(geo,new T.MeshStandardMaterial({color:0x53616d,metalness:.43,roughness:.53}),3);
  const centers=short?[-.497,.063,.904]:[-.454,.291,1.193];
  for(const [i,z] of centers.entries())mount.setMatrixAt(i,new T.Matrix4().makeTranslation(0,short?.09:.096,z));
  mount.castShadow=mount.receiveShadow=true;
  return templates.map((t,i)=>{
    const obj=t.clone(),shoe=i?mount.clone():mount;
    obj.name=(i?'left':'right')+(tip?' wingtip':' underwing')+' missile'+(id==='missile'?'':' '+catalog[id].name);
    obj.visible=true;
    if(tip)shoe.rotation.z=(i?-1:1)*Math.PI/2;
    obj.add(shoe);
    return obj;
  });
}

export function stores(landscape,planeScene,jet){
  const stations=[{section:5,x:3.51},{section:3,x:-3.51}];
  const tanks=jet.parts.slice(0,2);
  const regular=tanks.map(t=>t.children.slice());
  const innerSets={tank:regular,empty:[[],[]]},outerSets={empty:[null,null]};
  const flying=[],released=[];
  const tipsByType={missile:jet.missiles,empty:[]};
  let attached=regular,mounted=outerSets.empty,activeTips=jet.missiles;
  let event=-1,releaseTime=-1;
  function guidedPair(id,tip){
    const model=id==='missileLite'?swiftMissile():longreachMissile();
    return captiveRounds([model,model],id,tip);
  }
  function outerPair(id){
    if(outerSets[id])return outerSets[id];
    if(id==='missile')return outerSets[id]=captiveRounds(jet.missiles);
    if(id==='missileLite'||id==='missileHeavy')return outerSets[id]=guidedPair(id,false);
    const model=id==='bombGlide'?glideStore():id==='rocketPod'?rocketPod():id==='bomb'?practiceStore():gravityStore(id);
    return outerSets[id]=[model,model.clone()];
  }
  function innerPair(id){
    if(!innerSets[id]){
      if(id==='tankXL')innerSets[id]=regular.map(meshes=>[extendedTank(meshes)]);
      else if(id==='bomb'){
        // Share the released store's geometry but seat the smaller body
        // higher against the inner pylon than the normal drop tank.
        const model=outerPair(id)[0].clone();
        model.position.set(0,.088,0);
        innerSets[id]=[[model],[model.clone()]];
      }
      else{
        const model=id==='recon'?surveyPod():compactTank();
        innerSets[id]=[[model],[model.clone()]];
      }
    }
    const pair=innerSets[id];
    if(pair===attached)return;
    // Only the selected shell travels with a jettison or a broken pylon.
    for(let i=0;i<2;i++){
      for(const obj of attached[i])obj.removeFromParent();
      for(const obj of pair[i])tanks[i].add(obj);
    }
    attached=pair;
  }
  function equip(f,m){
    const config=m?.loadout,shots=m?.shots||0,losses=f?.losses||0;
    const tip=config?.tip??'missile',outer=config?.outer??(m?.id===7?'bomb':m?.id===5?'missile':'empty');
    const inner=config?.inner??'tank',when=config?.droppedAt??-1;
    const drop=when>=0&&f?.time>=when&&catalog[inner].type==='tank';
    if(!tipsByType[tip]){
      const pair=tipsByType[tip]=guidedPair(tip,true);
      for(let i=0;i<2;i++){
        pair[i].position.copy(jet.missiles[i].position);
        jet.parts[2+i].add(pair[i]);
      }
    }
    if(activeTips!==tipsByType[tip]){
      for(const obj of activeTips)obj.visible=false;
      activeTips=tipsByType[tip];
    }
    innerPair(inner);
    const pair=outerPair(outer),missile=catalog[outer].type==='missile';
    const tips=config?remaining(config,'tip'):2-(m?.id===5?shots:0);
    const pending=config?remaining(config,'outer'):m?.id===5?Math.min(2,4-shots):2-shots;
    // Fly the tip pair first, starboard then port. Damage hides each
    // complete wing section but leaves stores on the detached geometry.
    for(let i=0;i<2;i++){
      const loaded=tips+i>=2&&losses<=i+2&&!f?.crashed;
      if(activeTips[i])activeTips[i].visible=loaded;
      const {section,x}=stations[i],wing=jet.parts[section];
      const pod=outer==='rocketPod';
      const show=!f?.crashed&&losses<=section&&wing.visible&&(pod||pending+i>=2);
      const model=show?pair[i]:null;
      if(model&&pod)model.getObjectByName('Loaded tubes').count=Math.floor((pending+i)/2);
      if(model!==mounted[i]&&mounted[i]?.parent)mounted[i].removeFromParent();
      if(model&&model.parent!==wing){
        if(missile&&!pod)model.position.set(x,-.374,1.13);
        else model.position.set(x,-.533,1.241);
        model.position.sub(wing.position);wing.add(model);
      }
      if(!f?.crashed)tanks[i].visible=!drop&&inner!=='empty'&&losses<=i&&
        (inner!=='bomb'||config.bombs+i>=2);
    }
    mounted=pair;
    return drop?when:-1;
  }
  function clearDrop(){
    for(const {obj} of flying)obj.removeFromParent();
    flying.length=0;event=-1;releaseTime=-1;
  }
  function release(f,m,age){
    const pose=m.loadout.dropPose;
    const origin=(pose?.pos??jet.group.position).clone();
    const attitude=pose?pose.rot.clone().multiply(new T.Quaternion().setFromEuler(
      new T.Euler(pose.aoa??0,-.03*(pose.yaw??0),0))):jet.group.quaternion;
    const forward=new T.Vector3(0,0,-1);
    if(pose)forward.applyQuaternion(pose.rot);
    else if(f.forward)forward.copy(f.forward);
    else forward.applyQuaternion(attitude);
    const speed=pose?.speed??f.speed??0;
    if(!pose)origin.addScaledVector(forward,-speed*age);
    for(let i=0;i<2;i++){
      if((pose?.losses??f.losses)>i)continue;
      const tank=tanks[i],obj=tank.clone(true),side=signs[i];
      obj.name=i?'Released right tank':'Released left tank';
      obj.visible=true;obj.traverse(o=>{o.castShadow=false});
      const start=tank.position.clone().applyQuaternion(attitude).add(origin);
      const eject=new T.Vector3(side*.97,-1.99,0).applyQuaternion(attitude);
      const velocity=forward.clone().multiplyScalar(speed).add(eject);
      flying.push({obj,start,velocity,orientation:attitude.clone(),side});
    }
  }
  function place(obj,cam){
    const distance=cam.position.distanceTo(obj.position);
    const scene=distance<Math.max(17,cam.near+5)?planeScene:landscape;
    if(obj.parent!==scene)scene.add(obj);
    return distance;
  }
  function fall(f,m,cam,when){
    const age=f.time-when;
    if(when<0||age>8.4||f.crashed){if(event>=0)clearDrop();return}
    if(event!==when||f.time<releaseTime){
      clearDrop();release(f,m,age);event=when;
    }
    releaseTime=f.time;
    // Analytic drag and gravity. The ejected stores separate before
    // starting to tumble and do not drift when the replay is paused.
    const tumble=Math.max(0,age-.27),travel=(1-Math.exp(-.158*age))/.158;
    for(const {obj,start,velocity,orientation,side} of flying){
      obj.position.copy(start).addScaledVector(velocity,travel);
      obj.position.y-=4.9*age*age;
      obj.quaternion.copy(orientation);
      obj.rotateX(-.071*age-.156*tumble*tumble*(1+.11*side));
      obj.rotateY(-side*.16*Math.sin(tumble*1.54));
      obj.rotateZ(side*(.233*age+.16*tumble*tumble));
      const {x,y,z}=obj.position;
      if(y<Math.max(0,f.ground?.(x,z)??0)){obj.removeFromParent();continue}
      place(obj,cam);
    }
  }
  function airborne(bomb,index,cam,fitted){
    const key=bomb.store??fitted;
    const id=catalog[key]?.type==='bomb'?key:'bomb';
    let model=released[index];
    if(model?.userData.store!==id){
      model?.removeFromParent();
      model=released[index]=outerPair(id)[0].clone();
      model.userData.store=id;
      model.name='Released '+catalog[id].code;
      model.traverse(o=>{o.castShadow=false});
    }
    model.position.copy(bomb.pos);model.quaternion.copy(bomb.rot);
    const distance=place(model,cam);
    const t=Math.min(1,Math.max(0,(distance-90)/1030));
    model.scale.setScalar(1+1.32*t*t*(3-2*t));
    if(id==='bombGlide')deploy(model,bomb.age||0);
    else model.rotateZ(.216*Math.sin((bomb.age||0)*3.79));
  }
  function mounts(f,m,dt,cam,w){
    const when=equip(f,m);
    fall(f,m,cam,when);
    let used=0;
    if(m?.bomb&&!f.crashed)airborne(m.bomb,used++,cam,m.loadout?.outer);
    for(const shot of m?.manualShots||[])if(shot.kind==='bomb')airborne(shot,used++,cam,m.loadout?.outer);
    for(;used<released.length;used++)released[used].removeFromParent();
  }
  mounts.fit=(f,m)=>{
    clearDrop();
    for(const model of released)model.removeFromParent();
    equip(f,m);
  };
  return mounts;
}
