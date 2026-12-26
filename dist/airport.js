// North Coast. Local (0, 0) is the runway midpoint. All distances are metres.
import * as T from './three.module.js';
import {airfieldDamage,bindParts} from './airfield-damage.js';
import {turns,stands,aprons,hangars,crosswind as cw,crossPoint,crossAt,acrossCrosswind,alongCrosswind,
  crossTaxi,crossExits,westTaxi,westAprons,westTurns,terminal,terminalRoof,ticketHall,gates,fireStation,warehouses,freight,
  parkingRows,cars,emergencyVehicles,cargoStacks,baggageTrains} from './field.js';

function sequence() {
  let s = 71432;
  return () => ((s = Math.imul(s, 1664525) + 1013904223 >>> 0) / 4294967296);
}
function sheet(width, height, m, n, cx = 0, cz = 0) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  ctx.setTransform(width/m, 0, 0, height/n, width*(.5-cx/m), height*(.5-cz/n));
  const map = new T.CanvasTexture(canvas);
  map.colorSpace = T.SRGBColorSpace;
  map.anisotropy = 8;
  const rect = (x,z,w,h,c) => {
    ctx.fillStyle = c;
    ctx.fillRect(x-w/2,z-h/2,w,h);
  };
  const stripe = (w,c,...points) => {
    ctx.beginPath();
    ctx.moveTo(...points[0]);
    for (let i=1;i<points.length;i++) {
      if (points[i].length===4) ctx.quadraticCurveTo(...points[i]);
      else ctx.lineTo(...points[i]);
    }
    ctx.lineWidth=w;
    ctx.strokeStyle=c;
    ctx.stroke();
  };
  return {ctx,map,rect,stripe};
}

function strip(cross=false) {
  const half=cross?cw.half:1600,width=cross?cw.width:78,edge=cross?22.5:30;
  const {ctx,map,rect,stripe} = sheet(512,4096,width,2*half);
  const rand=sequence();
  const white='#e5e4da';
  rect(0,0,width,2*half,'#777777');
  rect(0,0,edge*2,2*half,cross?'#595b5c':'#53565a');
  // Paver passes and repairs, including hairline tar seals.
  for (let x=-edge;x<edge;x+=5) {
    rect(x+2.5,0,5,2*half,'rgba(255,243,217,'+(.048*rand())+')');
    rect(x,0,.1,2*half,'#3f4142');
    for(let i=0;i<27;i++){
      const z=(rand()*2-1)*half;
      rect(x+2.5,z,4.85,3+rand()*18,rand()<.45?'#452f1b16':'#151f301b');
      stripe(.15,'#32343777',[x,z],[x+2,z+rand()*2-1],[x+3,z-.22],[x+5,z+.3]);
    }
  }
  for (let i=0;i<140;i++) {
    const x=(rand()*2-1)*edge,z=(rand()*2-1)*half;
    stripe(.14,'#2828298c',[x,z],[x+1,z+2],[x+2,z+9],[x+3,z+11],[x+3,z+13]);
  }
  for (const sign of [-1,1]) {
    rect((edge-.4)*sign,0,.95,2*half,white);
    for(let z=20-half;z<half;z+=60)rect((edge+4.5)*sign,z,8,1.8,'#dbdaae9c');
    if(!cross){
      // Runway 36 retains the centreline through the intersection.
      // Carry the asphalt across its shoulder on the exact oblique cut.
      ctx.beginPath();
      for(const [i,[x,s]] of [[29,-1],[40,-1],[40,1],[29,1]].entries()){
        ctx[i?'lineTo':'moveTo'](sign*x,crossAt(sign*x)+s*cw.width/(2*cw.cos));
      }
      ctx.fillStyle='#54575a';ctx.fill();
    }
  }
  for(let z=130-half;z<=half-130;z+=60)rect(0,z,.96,32,white);
  const exit=(side,z,radius=18.5)=>{
    rect((edge+4.5)*side,z,10,radius*2,'#5a5b59');
    if(Math.abs(z)-half< -100||z>0)stripe(.58,'#dcb441',[side*width/2,z],[0,z,0,z-44]);
    if(Math.abs(z)-half< -100||z<0)stripe(.58,'#dcb441',[side*width/2,z],[0,z,0,z+44]);
  };
  if(cross){
    for(const side of [-1,1]){
      for(const s of crossExits)exit(side,side*s,15);
      // The north/south parallel taxi lanes also tie into this runway.
      const x=116*side;
      for(const k of side===1?[-1,1]:[-1]){
        const s=(x-k*cw.width/2*cw.sin)/cw.cos;
        rect(27*k,s,10,36,'#5a5b59');
        for(const j of [-1,1])stripe(.61,'#dcb441',[k*cw.width/2,s],[0,x/cw.cos,0,x/cw.cos+j*34]);
      }
    }
  }else{
    for(const z of turns)exit(1,z);
    for(const z of westTurns)exit(-1,z);
  }
  // Angular pavement stencil. No font files or runtime font measurement.
  const shapes={
    '2':[[0,2],[2,0],[10,0],[12,2],[12,10],[3,21],[3,23],[12,23],[12,26],[0,26],[0,20],[9,9],[9,3],[3,3],[3,7],[0,7]],
    '9':[[0,2],[2,0],[10,0],[12,2],[12,23],[9,26],[0,26],[0,20],[3,20],[3,23],[8,23],[9,22],[9,15],[2,15],[0,13]],
    '3':[[0,0],[12,0],[12,11],[9,13],[12,15],[12,26],[0,26],[0,20],[3,20],[3,23],[9,23],[9,15],[4,15],[4,12],[9,12],[9,3],[3,3],[3,6],[0,6]],
    '6':[[0,3],[3,0],[12,0],[12,6],[9,6],[9,3],[4,3],[3,4],[3,11],[10,11],[12,13],[12,24],[10,26],[2,26],[0,24]],
    '1':[[1,5],[6,0],[8,0],[8,23],[11,23],[11,26],[1,26],[1,23],[5,23],[5,6],[1,10]],
    '8':[[0,2],[2,0],[10,0],[12,2],[12,11],[10,13],[12,15],[12,24],[10,26],[2,26],[0,24],[0,15],[2,13],[0,11]]
  };
  function number(key,x) {
    ctx.fillStyle=white;
    ctx.beginPath();
    for (const [i,[u,v]] of shapes[key].entries()) ctx[i?'lineTo':'moveTo'](x+u,half-90+v);
    ctx.closePath();
    if (key==='8'||key==='9') ctx.rect(x+3,half-87,6,8);
    if (key==='8'||key==='6') ctx.rect(x+3,half-75,6,8);
    ctx.fill('evenodd');
  }
  for (let end=0; end<2; end++) {
    for(const side of [-1,1]) {
      for(let i=0;i<(cross?6:8);i++)rect((3.1+i*3.32)*side,half-26,1.94,31,white);
      rect(11.5*side,half-280,7.6,46,white);
      for(const [d,n] of [[160,3],[460,2],[605,2],[755,1],[905,1]]) {
        if(cross&&d>755)continue;
        for(let i=0;i<n;i++)rect((9+i*3.25)*side,half-d,1.82,24,white);
      }
    }
    const digits=cross?(end?'11':'29'):(end?'18':'36');
    number(digits[0],-15.5);
    number(digits[1],3.5);
    // Unequal twin tyre tracks, most concentrated in the touchdown zone.
    for(let i=0;i<275;i++) {
      const x=(rand()+rand()+rand()-1.5)*6,z=half-95-495*rand(),length=26+rand()*474;
      const drift=(rand()-.5)*3;
      for(const side of [-1,1]) {
        const u=x+side*2.1;
        stripe(.18+.49*rand(),'rgba(18,20,20,'+(.02+.09*rand())+')',[u,z],[u+drift*.15,z-length*.5,u+drift,z-length]);
      }
    }
    ctx.rotate(Math.PI);
  }
  return map;
}
function taxiPaint({ctx,stripe,rect},paths,width){
  ctx.save();ctx.lineJoin='round';ctx.lineCap='round';
  for(const [w,c] of [[width,'#89867d'],[width-5,'#68676a'],[1.75,'#414144'],[.86,'#ebc152']]){
    for(const path of paths)stripe(w,c,...path);
  }
  ctx.restore();
}
function crossLane(deck){
  const {ctx,rect}=deck;
  taxiPaint(deck,crossTaxi,26);
  for(const side of [-1,1])for(const s of crossExits){
    const [x,z]=crossPoint(side*64,side*(s===1060?1052:s));
    ctx.save();ctx.translate(x,z);ctx.rotate(Math.PI*20/180+(side>0?Math.PI:0));
    for(const i of [-2,0])rect(0,i,21,.85,'#ebbf4d');
    for(let i=-9;i<=9;i+=3)rect(i,2.5,1.63,1.82,'#ebbf4d');
    ctx.restore();
  }
  for(const [x,side] of [[116,1],[116,-1],[-116,-1]]){
    const z=crossAt(x)-side*65/cw.cos;
    for(const d of [0,2])rect(x,z+d*side,25,.9,'#ebbf4d');
    for(let i=-11;i<=11;i+=3)rect(x+i,z-2.5*side,1.68,1.9,'#ebbf4d');
  }
  return deck.map;
}
function ramp() {
  const {ctx,map,rect,stripe}=sheet(1024,4096,490,3200,284);
  const road='#666668', line='#e4b843';
  const standZ=[-682,-590,-497,-405,-314,-220,-128,115,207,299,391,483,575,667,759,851,943,1035];
  // Access roads, parking and taxi network.
  rect(467,0,11,2800,'#676762');
  for(const z of [-1220,-1000,-655,-72,365,1150]) rect(406,z,171,9,'#646464');
  for(const [x,z,w,h] of aprons) {
    rect(x,z,w+4,h+4,'#78766b');
    rect(x,z,w,h,'#92908a');
  }
  for (let z=-1200;z<=1200;z+=26) rect(467,z,.8,12,'#d8d3ba');
  const paths=[];
  paths.push([[38,-1500],[116,-1500,116,-1422],[116,1422],[116,1500,38,1500]]);
  for (const z of turns.slice(1,-1)) {
    paths.push([[38,z],[116,z]]);
    for(const side of [-1,1]) paths.push([[73,z],[116,z,116,z+42*side]]);
  }
  for(const z of stands) {
    paths.push([[116,z],[z===-1120?354:244,z]]);
    for(const side of [-1,1]) paths.push([[156,z],[116,z,116,z+40*side]]);
  }
  for (const [width,c] of [[31,'#85837e'],[25,road],[.92,line]]) {
    for (const path of paths) stripe(width,c,...path);
  }
  for (const z of turns) {
    for(let x=69;x<=72;x+=3) rect(x,z,1,23,line);
    for(let d=-10;d<=10;d+=4) rect(76,z+d,3,1.7,line);
  }
  crossLane({ctx,rect,stripe,map});
  rect(224,212,1,1770,line);
  for (const z of standZ) {
    stripe(.94,line,[224,z-32],[224,z,252,z],[310,z]);
    rect(310,z,.92,13,line);
    rect(289,z+25,121,.9,'#dbd4c6');
    rect(348,z,1.2,51,'#da7564');
    for (let j=0;j<6;j++) rect(260+j*5,z+9,2,.85,'#e6e3d8');
  }
  // Individually weathered concrete slabs, patched spalls and dark grout
  // near the bays. The shader adds finer grain and hairline joints.
  const random=sequence();
  for(const [x,z,w,h] of aprons){
    ctx.save();ctx.beginPath();ctx.rect(x-w/2,z-h/2,w,h);ctx.clip();
    for(let i=7*Math.floor((x-w*.5)/7);i<x+w*.5;i+=7){
      for(let j=7*Math.floor((z-h*.5)/7);j<z+h*.5;j+=7){
        const a=random();
        rect(i+3.5,j+3.5,7,7,a<.05?'#2c29241b':a<.45?'#181c240b':'#eddfc80d');
        if(a<.07){
          stripe(.26,'#312a2a79',[i,j+4],[i+2.5,j+3.8],[i+5,j+2.4],[i+7,j+3.3]);
        }
      }
    }
    ctx.restore();
  }
  // Oblique haul routes and baggage / GPU parking boxes.
  for(const r of [-620,-521,-341,244,429,523,785,922,1008]){
    stripe(.47,'#d6d2bc',[311,r-4],[325,r-4],[325,r+4],[311,r+4],[311,r-4]);
    for(let i=0;i<6;i++)stripe(.39,'#c6b799',[326,r+i*1.6-4],[330,r+i*1.6-5]);
  }
  for(const [i,z] of hangars.entries()){
    const d=i<5?86:104;
    rect(358,z,2.2,d*.93,'#cab59850');
    for(let k=-8;k<=8;k++)stripe(.5,'#dcb55e',[357,z+k*4.4],[360,z+k*4.4-2.6]);
    rect(399,z,80,d+6,'#131c2956');rect(399,z,76,d+3,'#1017225e');
    for(const k of [-1,1]){
      rect(334,z+k*d*.412,56,.55,'#eee8d6');
      rect(352,z+k*d*.38,5,2.1,'#50473d49');
      rect(444,z+k*d*.27,6.2,21,'#313b451c');
      for(let j=0;j<6;j++)rect(445,z+k*(d*.27+j*3.83-9),6.9,.46,'#e1dac4');
    }
  }
  for(const [i,z] of standZ.entries()){
    rect(239,z+12.5,8.8,5.9,'#444543');
    ctx.save();ctx.translate(239,z+12.5);ctx.rotate(-Math.PI/2);
    ctx.fillStyle='#e3bb5b';ctx.font='bold 5px Arial';ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillText(String(i+1).padStart(2,'0'),0,0);
    ctx.restore();
    for(let k=0;k<8;k++){
      const x=277+random()*15;
      stripe(.35+random()*.91,'#2725263e',[x,z+random()*6-3],[x-27,z],[225,z-12]);
    }
    for(let k=0;k<30;k++)rect(270+random()*30,z-4+random()*8,1+random()*3,.32+random()*2.3,'#352c2a26');
  }
  for(const [x,z,w,d] of [[193,937,27,29],[362,17,58,68],[371,-56,51,38],[245,1249,47,42],[394,1190,74,52],[422,1273,78,36],[413,-1029,43,38]]){
    for(let k=1;k<5;k++)rect(x,z,w+k*1.4,d+k*1.4,'#14223329');
  }
  for(const x of [318,377,436])for(const z of [-1193,-1133]){
    rect(x,z,53,53,'#21293252');
    for(let i=0;i<4;i++)stripe(.54,'#d0c3a0',[x-25+i*1.96,z+25],[x-23+i*1.96,z+22]);
  }
  for(const z of [-305,-116,172,632,737,962,1068,1210]){
    const x=z>1100?270:336;
    rect(x,z,4.1,8.9,'#18213352');
    rect(x,z,2.76,7.65,'#1424347b');
  }
  return map;
}

function westRamp(){
  const deck=sheet(1024,3072,511,3200,-294.5);
  const {rect,stripe,ctx}=deck,white='#e0dac9',line='#e6bc53',road='#626364';
  const random=sequence();
  for(const [x,z,w,d] of westAprons){
    rect(x,z,w+4,d+4,'#73736c');rect(x,z,w,d,'#938f83');
    for(let i=x-w/2+5;i<=x+w/2-5;i+=10)for(let j=z-d/2+5;j<=z+d/2-5;j+=10){
      const r=random();
      rect(i,j,9.92,9.92,r<.035?'#362e2228':r<.4?'#24252b0f':'#f7f7f20c');
    }
  }
  // Perimeter service road, baggage loop and drop-off lane.
  rect(-495,256,12,1452,road);
  rect(-508,810,84,9.26,road);
  rect(-467,810,12,203,road);
  for(const side of [-1,1])rect(-481,810+side*96,31,11,road);
  for(let z=-460;z<=980;z+=17)rect(-495,z,.54,8,white);
  for(let k=0;k<8;k++)rect(-467,801+k*2.4,9,1,white);
  for(const [x,z] of parkingRows){
    rect(x,z+21,8.5,47,'#56565a');
    for(let i=0;i<=12;i++)rect(x,z+3.5*i,6.4,.45,white);
  }
  for(const [x,z] of cars)rect(x,z,5.6,2.55,'#131b298c');
  for(const [x,z] of cargoStacks)rect(x,z,8.5,28,'#28292c88');
  for(const [x,z] of emergencyVehicles)rect(x,z,12.2,4.1,'#23233263');
  for(const [x,z] of baggageTrains){
    rect(x,z,3.6,14.5,white);rect(x,z,2.75,13.63,'#393d4889');
  }
  for(const z of [690,931]){
    rect(-399,z,124,7.8,road);
    for(let j=0;j<11;j++)rect(-452+j*10.5,z,5,.51,white);
  }
  for(const z of [-447,-228,-108])rect(-413,z,148,7.8,road);
  taxiPaint(deck,westTaxi,31);
  crossLane(deck);
  for(const z of westTurns){
    for(const x of [-69,-72])rect(x,z,.96,23,line);
    for(let d=-10;d<=10;d+=4)rect(-76,z+d,3,1.7,line);
  }
  const row=(stands,x,z0,z1,prefix)=>{
    rect(-220,(z0+z1)/2,1,z1-z0,line);
    for(const [i,z] of stands.entries()){
      stripe(.92,line,[-220,z-29],[-220,z,-245,z],[x,z]);
      rect(x,z,1.16,11,line);
      rect(x-17,z,1.31,42,'#b4543c');
      for(const k of [-1,1])rect(x+19,z+k*21,72,.61,white);
      for(let j=0;j<13;j++)stripe(.57,'#e4cf94',[x-26,z-16+j*2.8],[x-20,z-19+j*2.8]);
      rect(-241,z+8,9.5,6.3,'#484846');
      ctx.save();ctx.translate(-241,z+8);ctx.rotate(Math.PI/2);
      ctx.fillStyle=line;ctx.font='bold 5px Arial';ctx.textAlign='center';ctx.textBaseline='middle';
      ctx.fillText(prefix+(i+1),0,0);ctx.restore();
      for(let k=0;k<16;k++){
        const d=(random()-.5)*8;
        stripe(.58,'#2625272d',[x+random()*6,z+d],[-229,z+d,-220+d,z-26]);
      }
    }
  };
  row(gates,-289,659,960,'T');
  row(freight,-303,-460,-140,'C');
  for(const [x,z,w,d] of [terminal,ticketHall,fireStation,...warehouses]){
    for(let k=1;k<5;k++)rect(x,z,w+k*1.5,d+k*1.5,'#14223327');
  }
  for(let j=0;j<6;j++){
    const z=79+j*12.8;
    rect(-263,z,31,.79,white);
    for(let k=0;k<7;k++)stripe(.45,line,[-249,z+k*1.6],[-246,z+k*1.6+1.4]);
  }
  return deck.map;
}

// A repeatable aggregate texture. Tile seams disappear in the mip chain.
function aggregate() {
  const n=256, rand=sequence(), data=new Uint8ClampedArray(n*n*4);
  const noise=new Float32Array(n*n);
  for(let k=4;k<=256;k*=2) {
    const grid=Float32Array.from({length:k*k},rand);
    const get=(x,y)=>grid[(x%k)+(y%k)*k];
    for(let i=0;i<n*n;i++) {
      const u=(i%n)*k/n, v=(i>>8)*k/n, x=Math.floor(u), y=Math.floor(v), fx=u-x,fy=v-y;
      noise[i]+=((1-fy)*((1-fx)*get(x,y)+fx*get(x+1,y))+fy*((1-fx)*get(x,y+1)+fx*get(x+1,y+1))-.5)*Math.pow(4/k,.32);
    }
  }
  for(let i=0;i<n*n;i++) {
    data[4*i]=128+noise[i]*155;
    data[4*i+1]=rand()*255;
    data[4*i+2]=128+470*(noise[i]-noise[(i+1)%(n*n)]);
    data[4*i+3]=128+470*(noise[i]-noise[(i+n)%(n*n)]);
  }
  const tex=new T.DataTexture(new Uint8Array(data.buffer),n,n);
  tex.wrapS=tex.wrapT=T.RepeatWrapping;
  tex.generateMipmaps=true;
  tex.minFilter=T.LinearMipMapLinearFilter;
  tex.magFilter=T.LinearFilter;
  tex.needsUpdate=true;
  return tex;
}

const pavementVertex=`
varying vec3 p;
varying vec2 st;
void main(){
  st=uv;
  p=(modelMatrix*vec4(position,1.)).xyz;
  gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
}`;
const pavementFragment=`
varying vec3 p;
varying vec2 st;
uniform sampler2D pattern, grit;
uniform vec3 sun, sunlight, ambient, haze;
uniform float fog, storm, gold, apron, crossRunway;
void main(){
  vec4 base=texture2D(pattern,st);
  if(base.a<.48)discard;
  vec2 point=p.xz-vec2(2000.,0.);
  if(crossRunway>.5){
    point.y+=${(-cw.z).toFixed(1)};
    point=mat2(${cw.sin},${cw.cos},-${cw.cos},${cw.sin})*point;
  }
  vec4 a=texture2D(grit,point/8.5);
  vec4 b=texture2D(grit,point/61.);
  vec4 c=texture2D(grit,point/vec2(3.6,105.));
  float d=length(cameraPosition-p);
  vec3 eye=normalize(cameraPosition-p);
  float wet=smoothstep(.26,.85,b.r+a.r*.25)*storm;
  vec2 rough=(a.ba-.5)*.136+(b.ba-.5)*.047;
  vec3 normal=normalize(vec3(rough.x,1.,rough.y));
  vec3 diffuse=base.rgb*(1.+.27*(a.r-.5)+.38*(a.g-.5)+.33*(b.r-.5)+.16*(c.r-.5));
  // Expansion joints, softened in the distance to hold still while rolling.
  vec2 cell=mix(vec2(5.,28.),vec2(7.,7.),apron);
  vec2 u=point/cell;
  vec2 w=max(fwidth(u),vec2(.0002));
  vec2 line=1.-smoothstep(vec2(.0),w+vec2(.012,.006),abs(fract(u+.5)-.5));
  float joins=max(line.x/(1.+w.x*85.),line.y/(1.+w.y*180.));
  diffuse*=1.-joins*.47;
  // Oil, aggregate and paint wear remain continuous when moving between
  // hand-marked pavement, concrete panels and fresh repair patches.
  float painted=smoothstep(.29,.62,max(base.r,base.g));
  float abrasion=smoothstep(.4,.76,.62*a.g+.21*b.r+.26*c.r);
  diffuse=mix(diffuse,vec3(.108,.109,.109),.58*painted*abrasion);
  vec2 edge=abs(fract(u+.5)-.5);
  float grime=(1.-smoothstep(.0,.11,min(edge.x,edge.y)))/(1.+w.x*14.);
  diffuse*=1.-grime*(.036+.15*a.g)-.091*joins;
  float tracks=1.-smoothstep(.12,.84,abs(abs(abs(point.x)-116.)-2.2));
  diffuse*=1.-.148*tracks*apron*(.66+.67*c.r);
  diffuse*=1.-wet*.4;
  float beam=max(0.,dot(normal,sun));
  vec3 lit=diffuse*(ambient*.78+sunlight*beam*.97);
  float spec=max(0.,dot(normal,normalize(sun+eye)));
  lit+=sunlight*(.027*pow(spec,37.)+.68*wet*pow(spec,240.))*beam;
  float glancing=pow(1.-clamp(dot(eye,normal),0.,1.),5.);
  lit=mix(lit,haze*.83,glancing*(.043+.31*wet));
  float amount=1.-exp(-fog*max(0.,d-140.));
  vec3 mist=mix(vec3(.038,.096,.176),vec3(.083,.105,.162),gold);
  mist=mix(mist,vec3(.144,.193,.242),storm);
  lit=mix(lit,vec3(.064,.086,.069),smoothstep(11600.,15980.,d));
  gl_FragColor=vec4(mix(lit,mist,amount),1.);
  #include <colorspace_fragment>
}`;

// These stencils are the only lettering on the structures. Keep a generous
// bleed between tiles for oblique views and distant mip levels.
const boardRows=10;
function stencils(){
  const c=document.createElement('canvas');
  c.width=1024;c.height=1024;
  const ctx=c.getContext('2d');
  ctx.scale(1,8/boardRows);
  for(let i=0;i<boardRows*4;i++){
    ctx.save();ctx.translate(256*(i%4),128*Math.floor(i/4));
    const fill=(color,x=0,y=0,w=256,h=128)=>{ctx.fillStyle=color;ctx.fillRect(x,y,w,h)};
    const txt=(t,x,y,size,color)=>{
      ctx.font='bold '+size+'px Arial, sans-serif';ctx.textAlign='center';
      ctx.textBaseline='middle';ctx.fillStyle=color;ctx.fillText(t,x,y,235);
    };
    const ink='#232c2e',chalk='#ece8d8',blue='#324751',red='#ae402c',yellow='#edb644';
    if(i<12){
      fill(blue);fill('#adbdbe',6,5,244,118);fill(blue,9,8,238,112);
      txt('BAY',61,62,37, chalk);txt(String(i+1).padStart(2,'0'),169,64,95,chalk);
      fill('#9aada9',10,103,80,3);
    }else if(i<18){
      fill(chalk);fill(red,0,0,256,31);txt('FUEL STORAGE',128,17,25,chalk);
      txt('JP-8',128,66,65,ink);txt('TANK  0'+(i-11),128,108,22,ink);
    }else if(i===18){
      fill(chalk);fill(red,0,0,256,39);txt('DANGER',128,21,32,chalk);
      txt('FLAMMABLE',128,67,32,ink);txt('NO SMOKING',128,103,26,ink);
    }else if(i===19){
      fill(blue);txt('NORTH COAST',128,46,39,chalk);txt('AIR OPERATIONS',128,89,25,'#a4cee1');
    }else if(i===20){
      fill(red);txt('FIRE',128,65,81,chalk);
    }else if(i<28){
      const k=i===21?'A':String.fromCharCode(65+i-21);
      fill(yellow);fill(ink,7,6,111,116);txt(k,60,65,83,yellow);txt('36',185,64,70,ink);
    }else if(i===28){
      fill('#48483d');txt('GSE',128,68,84,chalk);
    }else if(i===29){
      fill(ink);for(let j=-2;j<6;j++){ctx.save();ctx.translate(j*83,0);ctx.rotate(-.48);fill(yellow,0,-40,43,266);ctx.restore()}
    }else if(i===30){
      fill(chalk);txt('NCA',128,63,90,blue);
    }else if(i===31){
      fill('#222527');for(let i=0;i<5;i++)fill('#879598',0,25*i+5,256,8);
    }else if(i===32){
      fill(blue);txt('NORTH COAST',128,45,40,chalk);txt('TERMINAL',128,91,30,'#b7dfec');
    }else if(i===33){
      fill(ink);fill(yellow,0,0,19,128);txt('AIR FREIGHT',137,67,43,chalk);
    }else if(i===34||i===35){
      fill(red);fill(chalk,7,7,242,114);fill(red,11,11,234,106);
      txt(i===34?'11–29':'29–11',128,66,72,chalk);
    }else{
      fill(yellow);txt('T'+(i-35),128,64,93,ink);
    }
    ctx.restore();
  }
  const result=new T.CanvasTexture(c);
  result.anisotropy=4;result.colorSpace=T.SRGBColorSpace;
  return result;
}
const stationVertex=`
attribute float finish;
varying vec3 world, n, paint;
varying vec2 panel;
varying float surface;
uniform float clock,storm;
void main(){
  vec3 local=(instanceMatrix*vec4(position,1.)).xyz;
  n=normalize(mat3(instanceMatrix)*normal);
  if(finish==14.){
    // A striped, tapered sock. Only the free end ripples in the airstream.
    float along=max(0.,local.x+96.);
    float phase=clock*(3.6+storm*2.)-along*1.15;
    local.z+=along*.14*sin(phase);
    local.y+=along*(.061*sin(phase*1.9)-.19+.16*storm);
  }
  if(finish==15.){
    vec2 axis=vec2(193.,937.);
    float t=clock*.82;
    mat2 heading=mat2(cos(t),sin(t),-sin(t),cos(t));
    local.xz=axis+heading*(local.xz-axis);
    n.xz=heading*n.xz;
  }
  world=(modelMatrix*vec4(local,1.)).xyz;
  panel=uv;
  paint=instanceColor;
  surface=finish;
  gl_Position=projectionMatrix*viewMatrix*vec4(world,1.);
}`;
const stationFragment=`
uniform sampler2D grit, boards;
uniform vec3 sun,sunlight,ambient,haze;
uniform float fog,storm,gold,clock;
varying vec3 world,n,paint;
varying vec2 panel;
varying float surface;
float seam(float v,float width){
  float d=abs(fract(v+.5)-.5);
  float w=max(.001,fwidth(v));
  return (1.-smoothstep(width*.4,width+w*.78,d))*min(1.,width*1.85/w);
}
void main(){
  vec3 p=world-vec3(2000.,35.,0.);
  vec3 eye=normalize(cameraPosition-world);
  float d=distance(cameraPosition,world);
  vec3 N=normalize(n);
  float kind=floor(surface+.5);
  bool roof=abs(N.y)>.65;
  vec2 st=roof?p.xz:vec2(abs(N.x)>.67?p.z:p.x,p.y);
  vec4 dust=texture2D(grit,st*.095);
  vec4 grain=texture2D(grit,st*.58);
  vec4 stain=texture2D(grit,st*vec2(.23,.026));
  float shade=1.+(dust.r-.5)*.22+(grain.r-.5)*.16+(grain.g-.5)*.14;
  float finish=.078;
  float cavity=mix(.42,1.,smoothstep(-.44,1.54,p.y));
  vec3 coat=paint;
  float glass=0.;
  if(kind==1.||kind==2.){
    float course=st.x*(kind==1.?3.66:1.68);
    float rib=seam(course,kind==1.?.134:.046);
    float groove=seam(course-.16,.068);
    float join=seam(st.y/2.52,.017);
    vec3 lateral=roof||abs(N.x)<.67?vec3(1.,0.,0.):vec3(0.,0.,1.);
    N=normalize(N+lateral*(groove-rib)*.33);
    shade*=1.-rib*.27+groove*.056-join*.14;
    shade*=.99+.35*(stain.r-.5)-.11*seam(st.x/6.3,.014);
    finish=.118;
    if(kind==1.){
      float edge=min(min(panel.x,1.-panel.x),min(panel.y,1.-panel.y));
      shade*=.83+.17*smoothstep(.0,.041,edge);
    }
  }else if(kind==3.){
    float seamX=seam(st.x/4.63,.012),seamY=seam(st.y/2.65,.019);
    shade*=.91+.31*(dust.r-.5)+.22*(stain.r-.5)-.22*max(seamX,seamY);
    coat=mix(coat,vec3(.096,.087,.078),.31*(1.-smoothstep(.06,2.6,p.y)));
    finish=.017;
  }else if(kind==4.||kind==13.){
    glass=1.;
    if(kind==13.){
      float mullion=max(seam(st.x/2.55,.034),seam(st.y/1.85,.025));
      coat=mix(coat,vec3(.24,.276,.28),mullion);
      glass=1.-mullion;
    }
    finish=.36;
  }else if(kind==5.){
    float weld=seam(p.y/2.74,.014);
    float vertical=seam(panel.x*27.,.009);
    shade*=1.-.16*weld-.12*vertical+.4*(stain.r-.5);
    shade*=.89+.11*smoothstep(.0,.13,min(panel.y,1.-panel.y));
    finish=.15;
  }else if(kind==6.||kind==8.){
    finish=kind==6.?.23:.32;
  }else if(kind==7.){
    shade*=1.-.22*seam(panel.x*31.,.13);
    finish=.023;
  }else if(kind==9.){
    shade*=.38;
    finish=.025;
  }else if(kind==12.){
    shade*=.34+.58*seam(st.y*4.,.15);
    finish=.045;
  }else if(kind>=16.){
    float index=kind-16.;
    vec2 uv=(vec2(mod(index,4.),${boardRows-1}.-floor(index*.25))+.029+.942*panel)/vec2(4.,${boardRows}.);
    coat=texture2D(boards,uv).rgb;
    finish=.04;
  }
  float nx=max(0.,dot(N,sun));
  vec3 halfWay=normalize(eye+sun);
  vec3 spec=sunlight*pow(max(0.,dot(N,halfWay)),14.+102.*finish)*finish*nx;
  vec3 sky=ambient*(.55+.31*N.y);
  vec3 color=coat*shade*(sky+sunlight*nx*.94)*cavity+spec;
  if(glass>.01){
    vec3 reflected=reflect(-eye,N);
    float ridge=.09+.046*sin(19.*reflected.x-12.*reflected.z)+.024*sin(37.*reflected.z);
    float floorY=reflected.y+.066*(stain.r-.5)-ridge;
    vec3 skyColor=mix(haze,vec3(.115,.238,.39),smoothstep(.05,.7,floorY));
    vec3 ground=mix(vec3(.027,.044,.059),vec3(.123,.159,.169),smoothstep(-.62,.06,floorY));
    vec3 env=mix(ground,skyColor,smoothstep(.012,.069,floorY));
    float facing=1.-clamp(dot(eye,N),0.,1.);
    vec3 pane=vec3(.006,.019,.028)+env*(.227+.56*pow(facing,4.))*(1.-.37*storm);
    pane*=.54+.5*panel.y+.28*stain.r;
    pane+=sunlight*pow(max(0.,dot(sun,reflected)),86.)*.93;
    color=mix(color,pane*(.91+.2*stain.r),glass);
  }
  if(kind==10.)color+=paint*(.49+storm*.48+gold*.18);
  vec3 mist=mix(vec3(.038,.096,.176),vec3(.083,.105,.162),gold);
  mist=mix(mist,vec3(.144,.193,.242),storm);
  float amount=1.-exp(-fog*max(0.,d-130.));
  color=mix(color,vec3(.064,.086,.069),smoothstep(11200.,15870.,d));
  gl_FragColor=vec4(mix(color,mist,amount),1.);
  #include <colorspace_fragment>
}`;

// Parts share instances by cross-section and visibility range. Only coarse
// objects cast the sun-projected ground shadows, keeping near detail cheap.
function station(group, points, uniforms, damage) {
  // Each logical object owns ranges in the existing detail and shadow batches.
  let target;
  const mark=(...args)=>{target=damage.add(...args)};
  const lights=(x,y,z,c,power,kind=0)=>points.push([x,y,z,c,power,kind,null,target]);
  const body=[], detail=[], drums=[], globes=[], beams=[], fine=[], tapered=[];
  const unit=new T.Object3D(),up=new T.Vector3(0,1,0),line=new T.Vector3();
  function part(batch,x,y,z,w,h,d,c,kind=0,rx=0,ry=0,rz=0) {
    unit.position.set(x,y,z);unit.scale.set(w,h,d);
    unit.rotation.set(rx,ry,rz);unit.updateMatrix();
    batch.push([unit.matrix.clone(),c,kind,target]);
  }
  const slab=(...a)=>part(body,...a);
  const trim=(...a)=>part(detail,...a);
  const tiny=(...a)=>part(fine,...a);
  const drum=(x,y,z,r,h,c,k=5)=>part(drums,x,y,z,r,h,r,c,k);
  const pipe=(x,y,z,r,h,c,k=8,rx=0,ry=0,rz=0)=>part(beams,x,y,z,r,h,r,c,k,rx,ry,rz);
  const ball=(x,y,z,r,c)=>part(globes,x,y,z,r,r,r,c);
  function bar(a,b,width,color,kind=8,round=false){
    line.set(b[0]-a[0],b[1]-a[1],b[2]-a[2]);
    unit.position.set((a[0]+b[0])*.5,(a[1]+b[1])*.5,(a[2]+b[2])*.5);
    unit.scale.set(width,line.length(),width);
    unit.quaternion.setFromUnitVectors(up,line.normalize());unit.updateMatrix();
    (round?beams:fine).push([unit.matrix.clone(),color,kind,target]);
  }
  const dark=0x293338,zinc=0x9aa0a0,sand=0xb6ad98,grey=0x747c7e;
  const blue=0x253d49,white=0xdad9cf,red=0xb9432b,iron=0x555b5a;
  const yellow=0xe3a836,teal=0x435a61,rubber=0x242527;
  const rand=sequence();
  function ac(x,y,z,w=5,d=4){
    trim(x,y+.24,z,w+.32,.44,d+.35,iron);
    trim(x,y+1.22,z,w,1.8,d,0x909690,1);
    trim(x,y+2.14,z,w+.18,.22,d+.22,0xb0b0a6);
    tiny(x-w*.5-.02,y+1.24,z,.12,1.3,d*.77,0x55585a,12);
    for(const s of [-1,1]){
      pipe(x,y+2.31,z+s*.22*d,.182*d,.16,iron);
      pipe(x,y+2.4,z+s*.22*d,.158*d,.1,dark);
      pipe(x,y+2.48,z+s*.22*d,.045*d,.15,zinc);
    }
  }
  function personnel(x,z,y=0){
    trim(x-.04,y+1.38,z,.12,2.76,1.56,0x292d2c,9);
    tiny(x-.13,y+1.24,z,.13,2.43,1.22,0x626f6f);
    tiny(x-.211,y+1.85,z,.07,.78,.74,blue,4);
    tiny(x-.254,y+1.16,z-.41,.11,.057,.33,zinc,8);
    tiny(x-.49,y+2.87,z,1.46,.16,2.36,zinc);
    tiny(x-.46,y+.12,z,1.35,.26,2.1,grey,3);
  }
  function hangar(x,z,w,d,h,shade,open,index){
    mark(x,z,'hangar');
    const face=x-w/2,rear=x+w/2,span=d*.84,bay=span/6;
    const crown=h+d*.042,angle=.0838;
    // Set the back of an open bay in shadow. Three sides and a separate
    // floor preserve real parallax across the open doorway.
    const recess=open?15:1.1;
    slab(x+recess*.5,h*.5,z,w-recess,h,d,shade,1);
    trim(face+recess-.08,h*.403,z,.21,h*.8,span+.3,0x1e2529,9);
    if(open){
      trim(face+7.8,.14,z,16,.12,bay*2.24,0x5f625f,9);
      for(const s of [-1,1]){
        trim(face+7.6,h*.4,z+s*bay,15.2,h*.8,.33,0x434949,9);
        for(let i=0;i<4;i++){
          tiny(face+2.7+3.26*i,h*.39,z+s*(bay-.32),.27,h*.78,.32,grey);
          tiny(face+2.7+3.26*i,h*.74,z+s*bay*.6,1.4,.13,2.6,0xbebca0,10);
        }
      }
      // Rear shelving, stocked bins, gantry and the safety cordon across
      // the open maintenance bay.
      trim(face+14.4,h*.477,z,.27,h*.62,bay*1.96,0x585e60,12);
      trim(face+6.1,h*.705,z,.59,.61,bay*2,0x916d32);
      trim(face+6.1,h*.655,z,.92,.16,bay*2,iron);
      for(const s of [-1,1])for(let j=0;j<4;j++){
        const v=z+s*(bay*.18+bay*j*.233);
        for(let i=0;i<3;i++){
          const y=.34+i*1.52;
          tiny(face+13.2,y,v,2.69,.21,bay*.225,0x6e6754);
          tiny(face+13.2,y+.68,v,2.36,1.15,bay*.167,i===1?0x665a47:0x585b52,9);
          tiny(face+11.94,y+.97,v,.2,.13,.96,0xa89153);
        }
        tiny(face+11.86,2.1,v-bay*.111,.21,4.12,.17,0x696f69);
      }
      for(let j=0;j<=6;j++){
        const v=z-bay+j*bay/3;
        pipe(face+.11,.95,v,.115,1.75,0xc78e30);
        tiny(face+.1,.215,v,.6,.21,.6,dark);
        if(j<6)tiny(face+.07,1.49,v+bay/6,.093,.23,bay*.331,yellow,45);
      }
    }
    // Roof skin, gutters, ventilation strips and raised translucent lights.
    for(const s of [-1,1]){
      const depth=.5*d+1.2,cap=z+s*(d*.5+.34);
      trim(x,h+.12+.021*d,z+s*d*.25,w+1.9,.52,depth,zinc,2,angle*s);
      trim(x,h-.02,cap,w+2,.43,.62,0x576063,8);
      trim(x,1.37,cap-s*.21,w+.3,2.7,.31,0x6e716d,3);
      trim(x,h*.735,cap-s*.2,w-.95,1.68,.31,blue,13);
      tiny(x,h*.735-.92,cap-s*.12,w,.22,.41,0x808784);
      for(let i=0;i<6;i++){
        const q=x+w*(i-2.5)*.154;
        trim(q,h+.48+.021*d,z+s*d*.253,2.12,.18,depth*.53,0x697c81,4,angle*s);
        for(let k=-1;k<=1;k++)tiny(q,h+.62+.021*d-k*depth*.015,z+s*(d*.253+k*depth*.178),2.2,.14,.15,zinc);
        tiny(q,h*.51,cap,.34,h-.26,.25,grey,8);
      }
      for(const q of [face+1,x,rear-1]){
        pipe(q,h*.51,cap+s*.28,.135,h,0x757c7a);
        pipe(q,1.12,cap+s*.28,.22,2.2,iron);
      }
      // Corner buttress, inset service door, high-visibility sacrificial poles.
      trim(face+recess*.5,h*.5,z+s*(d*.46),recess+.06,h,d*.08,shade,1);
      personnel(face,z+s*d*.458);
      trim(face-.13,h*.41,z+s*(span*.5+.41),.83,.82*h,.85,iron);
      tiny(face-.62,h*.41,z+s*(span*.5+.41),.24,.82*h,.18,zinc);
      for(const k of [1.68,4.71]){
        const f=face-k,q=z+s*(span*.5+.44);
        pipe(f,.83,q,.19,1.48,yellow);
        pipe(f,1.27,q,.197,.19,blackColor);
        pipe(f,.45,q,.197,.14,blackColor);
      }
      const lightZ=z+s*d*.265;
      bar([face,h*.896,lightZ],[face-1.55,h*.932,lightZ],.15,grey);
      trim(face-1.69,h*.945,lightZ,.84,.43,2.06,0x4b5050);
      tiny(face-1.73,h*.763,lightZ,.88,.15,2.19,dark);
      trim(face-1.79,h*.921,lightZ,.82,.14,1.91,0xf3e9c7,10);
      lights(face-2.25,h*.911,lightZ,0xffeba4,1.2);
    }
    trim(x,crown+.29,z,w+2,.47,1.1,0x707778);
    trim(face+recess*.5,h*.888,z,recess+.3,h*.224,span+.5,shade,1);
    trim(face-.53,h*.801,z,.99,.77,d*.91,teal);
    tiny(face-.79,h*.775,z,.66,.1,d*.907,dark);
    for(const k of [face,rear]){
      // Overlapping courses fill the shallow roof gables.
      for(let j=0;j<7;j++)trim(k,h+.31+.006*d*j,z,.62,.006*d+.26,d*(1-j/7),0x808986,1);
      for(const s of [-1,1])trim(k-.52,h+.16+.021*d,z+s*d*.25,.61,.55,d*.509,iron,8,angle*s);
    }
    for(let i=0;i<6;i++){
      const v=z+(i-2.5)*bay;
      if(open&&(i===2||i===3))continue;
      const q=face-.07-(i%2)*.17;
      trim(q,h*.395,v,.25,h*.78,bay-.114,shade===sand?0x919995:0xabaeaa,1);
      trim(q-.15,h*.60,v,.1,h*.141,bay-.58,0x363e42);
      trim(q-.217,h*.60,v,.071,h*.116,bay-.94,blue,13);
      trim(q-.15,h*.138,v,.12,h*.227,bay-.21,teal,1);
      trim(q-.17,.39,v,.11,.48,bay-.13,0x4b5356);
      for(const k of [.262,.516,.68]){
        tiny(q-.19,h*k,v,.14,.135,bay-.32,zinc,8);
      }
      for(const s of [-1,1])tiny(q-.22,h*.397,v+s*(bay*.5-.19),.16,h*.76,.16,iron,8);
      for(const y of [1.2,1.65])tiny(q-.31,y,v-bay*.37,.13,.11,.89,0xc2bc9e);
      if(i===0||i===5)tiny(q-.245,h*.375,v,.08,.88,1.67,white,34);
      if(open&&(i===1||i===4))tiny(q-.36,h*.383,v,.17,.93,bay-.65,yellow,45);
    }
    // Individual unit plates and a narrow access gangway above each bay.
    trim(face-.59,h*.911,z,.67,2.76,5.23,dark);
    trim(face-.973,h*.911,z,.102,2.52,4.96,white,index+16);
    trim(face-.96,h*.815,z,.76,.18,5.65,iron);
    for(const v of [-.17,.17])trim(face-.22,h*.901,z+d*v,.12,1.35,5.15,iron,12);
    ac(x-4,crown+.28,z,9,5.4);
    ac(rear-11,h+d*.026,z-d*.18,5,4.6);
  }
  const blackColor=0x242727;
  for(const [i,z] of hangars.entries()){
    hangar(400,z,74,i<5?86:104,i<5?12.5:16,i%3===0?sand:i%3===1?0x8c9088:0x808b8d,i%3===1,i);
  }
  function office(x,z,w,d,h,floors,main=false){
    mark(x,z,'office');
    const face=x-w*.5;
    slab(x,h*.5,z,w,h,d,sand,3);
    slab(x,h+.21,z,w+1.21,.54,d+1.21,0x686e6f,3);
    trim(x,.84,z,w+.34,1.62,d+.34,grey,3);
    for(let i=0;i<floors;i++){
      const y=h*(i+.591)/floors;
      trim(x,y,z,w+.46,1.82,d+.46,blue,13);
      trim(x,y-.99,z,w+.64,.21,d+.64,zinc);
      trim(x,y+1.09,z,w+1.06,.26,d+1.06,iron);
    }
    for(const s of [-1,1]){
      const edge=z+s*(d*.5-.16);
      trim(x,h+.67,edge,w+1.11,.55,.46,zinc);
      trim(x+s*(w*.5+.18),h+.67,z,.5,.55,d+1.1,zinc);
      pipe(face-.39,h*.54,edge-s*.29,.16,h,iron);
      for(let i=-3;i<=3;i++){
        trim(x+s*w*.5,h*.488,z+i*d*.163,.84,h,.98,0xaaa79b,3);
        trim(x+i*w*.163,h*.488,edge,.93,h,1.16,0xaaa79b,3);
      }
    }
    trim(face-.52,1.94,z,1.36,3.94,9.65,teal);
    trim(face-1.31,1.64,z,.26,3.23,7.7,blue,13);
    trim(face-2.53,3.84,z,6,.46,11.87,zinc,8);
    trim(face-2.6,.24,z,6,.34,11.98,grey,3);
    for(const k of [-1,1]){
      trim(face-4.59,1.96,z+k*5.5,.35,3.5,.35,grey);
      trim(face-1.51,1.6,z+k*.76,.23,2.98,.14,white);
    }
    if(main)trim(face-1.35,h*.73,z,.46,3.4,7.23,white,35);
    ac(x-w*.2,h+.5,z+d*.19,6,5);
    ac(x+w*.28,h+.5,z-d*.25,5,4.7);
    trim(x,h+.72,z,w*.68,.47,1.07,zinc);
  }
  office(362,17,58,68,13.5,3,true);office(371,-56,51,38,9,2);
  office(245,1249,47,42,7,1);office(394,1190,74,52,10,2);
  office(422,1273,78,36,7,1);office(413,-1029,43,38,7,1);

  // West passenger concourse. The shallow barrel roof, glazed departure
  // level and taller landside hall stay visible beyond the detail cutoff.
  {
    const [x,z,w,d,h]=terminal,face=x+w/2;
    mark(x,z,'terminal');
    slab(x,h/2,z,w,h,d,0xa9aba5,3);
    slab(x,7.78,z,w+.52,6.96,d+.52,blue,13);
    trim(x,4.13,z,w+1.1,.67,d+1.1,teal);
    trim(x,h-.58,z,w+2.5,.73,d+2.5,iron);
    for(let i=-9;i<=9;i++){
      const q=z+i*11.82;
      trim(face+.59,5.65,q,1.36,11.27,.8,zinc,8,0,0,-.12);
      tiny(face+1.2,11.2,q,4.85,.33,.34,white);
    }
    for(let i=-5;i<5;i++){
      const u=7.7*(i+.5),top=terminalRoof(u),a=Math.atan(-.006*u);
      // Infill to the eaves beneath each curved section.
      const infill=terminalRoof(Math.abs(u)+3.85)-.2;
      slab(x+u,(h+infill)/2,z,7.7,infill-h,d+.12,grey,1);
      trim(x+u,top,z,7.93,.68,d+3.35,i===0||i===-1?0x607b81:0xb8bdbb,2,0,0,a);
      for(const k of [-1,1])trim(x+u,top-.24,z+k*(d/2+1.71),7.96,1.11,.44,white,8,0,0,a);
    }
    for(const k of [-1,1]){
      for(let j=-3;j<=3;j++){
        trim(x+5*k,16.94,z+j*29,7.3,.37,23.82,blue,13,0,0,-.03*k);
      }
      trim(x+32*k,6,z+109.41,5.6,11.97,.76,white,1);
    }
    const [hx,hz,hw,hd,hh]=ticketHall;
    mark(hx,hz,'terminal');
    slab(hx,hh/2,hz,hw,hh,hd,0x858e90,2);
    slab(hx-.43,10.86,hz,hw,11.57,hd+.34,blue,13);
    slab(hx,hh+.44,hz,hw+3.8,.92,hd+4.3,white,2);
    trim(hx-17.21,12,hz,.89,5.99,17.96,white,48);
    for(const side of [-1,1]){
      trim(-457.61,2.35,hz+side*20,.91,4.4,26,blue,13);
      trim(-462,4.84,hz+side*20,11.53,.65,37.72,teal);
      for(const k of [-1,1])trim(-464.26,2.39,hz+side*20+k*13.55,.46,4.7,.46,zinc);
      ac(hx,hh+.89,hz+side*23,7,9);
      lights(-464,4.42,hz+side*20,0xffe7b1,1.27);
    }
    // Telescoping jet bridges. The rotunda is at the building, the dark
    // accordion seal and steering bogie at the aircraft end.
    for(const [i,q] of gates.entries()){
      mark(-330,q,'gate');
      slab(-348,4.71,q,10.7,9.36,11.83,0x879492,1);
      trim(-348,6.43,q,11.26,3.24,12.32,blue,13);
      trim(-348,9.53,q,11.46,.52,12.41,zinc);
      trim(-342.11,8.41,q,.51,2.68,5.44,yellow,52+i);
      pipe(-341,3.73,q,2.58,7.38,zinc,1);
      slab(-331,5.19,q,21.86,3.55,4.5,0xb0b6b2,1,0,0,-.037);
      trim(-331,5.55,q,21.73,1.49,4.58,blue,13,0,0,-.037);
      trim(-331,3.45,q,22.37,.45,4.7,iron,8,0,0,-.037);
      slab(-315,4.63,q,12.93,3.19,4.04,white,1,0,0,-.037);
      trim(-307.18,4.56,q,4.05,3.57,4.38,dark,12);
      for(const k of [-1,1]){
        tiny(-319.43,1.91,q+1.39*k,.43,3.16,.41,iron);
        pipe(-319.43,.71,q+1.39*k,.64,.59,rubber,7,Math.PI/2);
        tiny(-308.81,4.53,q+2.26*k,2.72,3.6,.42,grey);
      }
      lights(-342,8.5,q+4.42,0xffe8bc,1.1);
    }
  }

  // The cargo sheds have separate airside shutters and landside loading
  // docks. Clerestories and roof lights distinguish them from the hangars.
  for(const [index,[x,z,w,d,h]] of warehouses.entries()){
    mark(x,z,'warehouse');
    const face=x+w/2;
    slab(x,h/2,z,w,h,d,index?0x9facae:0x73858a,1);
    slab(x,h+.43,z,w+2.43,.88,d+2.43,index?0x898883:0x9ba39e,2);
    trim(x,h*.71,z,w+.54,1.82,d+.57,blue,13);
    trim(x,h*.57,z,w+.68,1.24,d+.68,index?teal:0xb77235);
    trim(face+.59,h-.82,z,.78,3.16,11.4,white,49);
    const count=index?5:10;
    for(let i=0;i<count;i++){
      const q=z+d*((i+.5)/count-.5);
      trim(x,h+.99,q,w*.78,.37,3.47,0x748287,4);
      for(const k of [-1,1]){
        const u=x+k*w/2;
        trim(u+.19*k,3.27,q,.57,6.46,10.23,dark);
        trim(u+.49*k,3.16,q,.23,6.09,9.48,index?zinc:0xafb0a5,2);
        trim(u+.66*k,3.97,q,.17,1.16,8.83,blue,13);
        trim(u+k*2.49,6.59,q,5.33,.45,11.53,teal);
        if(k<0)trim(u-2,.55,q,4,1.08,10.37,grey,3);
        else for(const s of [-1,1])tiny(u+1.66,.86,q+s*5.42,.41,1.51,.41,yellow);
      }
      if(i%2===0)lights(face+4.61,6.27,q,0xffd795,1.12);
    }
  }
  const containerTints=[0x994937,0x516877,0x9a9c91,0x646b51,0xb37b38];
  for(const [i,[x,z]] of cargoStacks.entries())for(let k=0;k<6;k++){
    if(!k)mark(x,z,'cargo');
    const q=z+(k-2.5)*4.53;
    trim(x,1.37,q,7.01,2.61,3.1,containerTints[(i+k)%5],1);
    if((i+k)%3)trim(x,4.01,q,7.01,2.6,3.1,containerTints[(i+2*k)%5],1);
  }
  {
    const [x,z,w,d,h]=fireStation;
    mark(x,z,'station');
    slab(x,h/2,z,w,h,d,0xb65138,1);
    slab(x,h+.23,z,w+1.83,.68,d+1.96,grey,2);
    trim(x,7.22,z,w+.51,.92,d+.51,white);
    trim(x,5.34,z,w+.41,1.7,d+.4,blue,13);
    trim(-277.83,7.94,z,.92,2.33,5.21,white,36);
    for(let i=-2;i<=2;i++){
      const q=z+i*12.8;
      trim(-278.01,3.17,q,.39,6.2,10.71,iron);
      trim(-277.78,3.03,q,.24,5.64,10.14,white,2);
      trim(-277.61,3.81,q,.16,1.66,9.72,blue,13);
      trim(-277.54,.64,q,.34,.94,10.19,red);
      lights(-277.49,6.45,q,0xffd591,1.25);
    }
    ac(x,h+.62,z-20,7,5);
  }

  // Approach control. The outward-sloped glass cab sits on a walk-around
  // service balcony. The azimuth antenna is animated by the vertex shader.
  const x=193,z=937;
  mark(x,z,'tower');
  slab(x,3.5,z,27,7,29,sand,3);
  trim(x,4.6,z,27.5,2.1,29.41,blue,13);
  trim(x,7,z,28,.53,30,iron);
  personnel(x-13.5,z+2);
  slab(x,20,z,11,34,12,0xc3c3b7,3);
  trim(x-5.56,20,z,.16,31,4,teal,1);
  trim(x,21,z+6.1,3.6,30,.24,iron,1);
  for(let i=0;i<7;i++){
    trim(x-5.68,9.22+i*3.61,z,.19,1.27,2.45,blue,4);
    trim(x,9.22+i*3.61,z+6.23,1.99,1.39,.13,blue,4);
  }
  for(const y of [31,34,37])trim(x,y,z,12.3,.72,13.1,grey);
  slab(x,39,z,17,3.1,18,zinc,1);
  slab(x,41,z,23,1.15,24,iron,8);
  trim(x,41.81,z,19,.56,20,dark);
  trim(x,44.3,z,17.47,5.7,18.42,dark,9);
  slab(x,47.4,z,22,1.06,23,white);
  trim(x,47.84,z,20.18,.34,21.1,teal);
  for(const s of [-1,1]){
    trim(x,44.34,z+s*9.74,19.28,5.43,.23,blue,4,.22*s);
    trim(x+s*9.24,44.34,z,.23,5.43,19.43,blue,4,0,0,-.22*s);
    for(let i=-3;i<=3;i++){
      tiny(x+i*3.12,44.31,z+s*9.8,.24,5.53,.36,zinc,8,.22*s);
      tiny(x+s*9.29,44.31,z+i*3.24,.4,5.56,.24,zinc,8,0,0,-.22*s);
      tiny(x+s*11.21,42.21,z+i*3.87,.094,1.6,.094,zinc);
      tiny(x+i*3.74,42.21,z+s*11.69,.094,1.6,.094,zinc);
    }
    for(const y of [42.26,42.94]){
      tiny(x+s*11.22,y,z,.1,.105,23.4,zinc);
      tiny(x,y,z+s*11.69,22.47,.105,.1,zinc);
    }
    pipe(x+s*7,50.5,z+3,.16,6,dark);
    pipe(x+s*6,50.1,z-5,.12,5.4,white);
    lights(x+10*s,48.3,z+10,0xff3716,2.1,4);
    for(const k of [-1,1]){
      bar([x+s*5.4,36,z+k*5.6],[x+s*10.8,40.7,z+k*11.13],.68,iron);
      bar([x+s*8.73,41.67,z+k*9.21],[x+s*9.91,46.95,z+k*10.41],.42,teal);
    }
  }
  drum(x,49,z,4.6,2.7,grey);
  drum(x,53,z,.39,7.4,white);
  pipe(x,55.07,z,1.21,1.64,grey);
  for(let i=-2;i<=2;i++)trim(x+i*1.46,57,z,1.44,1.42,.48,0xa2a19b,15,0,-i*.13);
  trim(x,56.18,z,7.53,.18,.92,iron,15);
  lights(x,58,z,0xff6a34,2.5,4);
  ac(x+9,7.34,z+8.3,4.3,4.1);

  // Bulk fuel installation. Each bund has a ladder and safety cage, top
  // catwalk, product manifold, fill and return lines and an isolation valve.
  let tank=0;
  for(const q of [318,377,436])for(const r of [-1193,-1133]){
    mark(q,r,'fuel tank');
    slab(q,.41,r,50,.73,50,0x787970,3);
    drum(q,8.3,r,19,15,0xb7b7ae);
    drum(q,3.4,r,19.16,1.5,0x985341);
    drum(q,15.95,r,19.4,.45,0x858582);
    drum(q,16.45,r,2,.74,sand);
    trim(q-19.08,9.76,r,.33,3.12,5.87,white,28+tank++);
    trim(q-18.87,6.1,r+3.17,.16,1.38,2.7,white,34,0,.17);
    trim(q,16.21,r,35.8,.2,1.57,zinc);
    for(const s of [-1,1]){
      trim(q+24.3*s,.91,r,.54,1.24,49,0x858781,3);
      trim(q,.91,r+24.3*s,49,1.24,.54,0x858781,3);
      pipe(q-19.48,9.08,r-3.68+s*.57,.094,16.6,zinc);
      pipe(q,16.87,r+s*3.4,.31,1.28,grey);
      pipe(q,17.54,r+s*3.4,.48,.19,dark);
      pipe(q-20.09,2.57,r+7.34+s*.59,.24,33.96,grey,8,Math.PI*.5);
      pipe(q-20.09,2.57,r+7.34+s*.59,.42,.56,red,8,Math.PI*.5);
      pipe(q-20.09,3.02,r+7.34+s*.59,.13,.72,dark);
      pipe(q-20.09,3.44,r+7.34+s*.59,.38,.09,red);
    }
    for(let k=0;k<34;k++)tiny(q-19.5,1.63+k*.448,r-3.68,.115,.09,1.32,grey);
    const r0=Math.PI*2/24;
    for(let i=0;i<24;i++){
      const a=i*r0,u=q+18.46*Math.sin(a),v=r+18.46*Math.cos(a);
      tiny(u,16.72,v,.082,1.21,.082,iron);
      for(const y of [16.68,17.27])bar([u,y,v],[q+18.46*Math.sin(a+r0),y,r+18.46*Math.cos(a+r0)],.094,iron);
    }
    for(let j=0;j<7;j++){
      const y=5.42+j*1.66;
      tiny(q-20.55,y,r-3.68,.09,.12,1.38,iron);
      for(const s of [-1,1])tiny(q-20,y,r-3.68+s*.67,1.21,.11,.09,iron);
    }
    pipe(q-20.55,10.4,r-3.68,.062,10.1,grey);
    for(const y of [5.1,11.9])pipe(q-19.44,y,r-5.03,.24,6.47,zinc,8,Math.PI/2);
  }
  for(let i=0;i<5;i++){
    mark(334+i*12,-1058,'cargo',[10,19,4.2]);
    trim(334+i*12,2,-1058,10,4,19,i%2?0x52585a:0x975d44,1);
    trim(334+i*12,4.07,-1058,10.1,.18,19.2,zinc,2);
  }

  // West-side weather dome, triangulated lattice mast and workshops.
  mark(-238,364,'radar');
  slab(-238,4,364,26,8,36,0x747567,1);
  trim(-238,6.13,364,26.43,1.63,36.34,blue,13);
  trim(-238,8.32,364,27.4,.65,37.6,zinc,2);
  drum(-238,16,364,6.4,19,0x737a7a);
  drum(-238,25,364,12.4,1.47,grey);
  ball(-238,33,364,12,white);
  mark(-192,407,'mast');
  for(let j=0;j<12;j++){
    const y=2.5+j*5,h=1.26-j*.072,c=j%2?red:white;
    trim(-192,y,407,.42,5,.42,c);
    for(const s of [-1,1])for(const v of [-1,1]){
      tiny(-192+s*h,y,407+v*h,.16,5.05,.16,c);
      tiny(-192+s*h,y+2.45,407,.145,.14,2*h,c);
      bar([-192+s*h,y-2.4,407+v*h],[-192-s*h,y+2.4,407+v*h],.113,c);
    }
  }
  lights(-192,60.5,407,0xff3d18,2.5,4);
  for(const q of [-173,-235]){
    mark(q,-1260,'workshop');
    slab(q,3.25,-1260,26,6.5,45,grey,1);
    trim(q,7,-1260,28,.62,47,0x626966,2);
    for(let i=0;i<4;i++){
      trim(q+13.1,3,-1275+10*i,.3,4.6,8,blue,1);
      trim(q+13.31,4,-1275+10*i,.14,.97,7.1,blue,13);
    }
    ac(q,7.3,-1260);
  }

  function truck(q,r,fuel,rescue=false){
    mark(q,r,'truck',[2.8,8.1,3.6]);
    const bodyColor=rescue?0xb5412b:fuel?0xb4ae93:0xd8b360;
    const nose=r+2.53;
    slab(q,1.08,r,2.39,.51,7.41,iron,6);
    trim(q,1.39,nose,2.55,1.12,2.18,bodyColor,6);
    trim(q,2.26,nose-.16,2.45,1.34,1.63,bodyColor,6);
    trim(q,2.44,nose-.04,2.47,.77,1.63,blue,4);
    trim(q,2.46,nose+.91,2.41,.87,.15,blue,4,-.241);
    trim(q,2.95,nose-.075,2.53,.16,1.98,bodyColor,6);
    tiny(q,2.92,nose+.98,2.42,.085,.27,iron,8,-.12);
    tiny(q,2.45,nose+.984,.074,.81,.06,iron,8,-.241);
    tiny(q,1.99,nose+1.05,2.46,.14,.13,dark);
    tiny(q,1.75,nose+1.19,1.42,.089,.073,zinc,8);
    tiny(q,1.04,nose+1.407,.68,.19,.044,white);
    tiny(q,1.49,nose+1.13,1.56,.76,.14,0x373e3e,12);
    tiny(q,1.02,nose+1.25,2.64,.3,.26,zinc,8);
    tiny(q,1.14,r-3.78,2.49,.16,.21,white,45);
    tiny(q,3.15,nose,1.62,.24,.38,dark);
    for(const s of [-1,1]){
      tiny(q+s*.53,3.24,nose,.56,.33,.31,0xf28021,10);
      tiny(q+s*.98,1.51,nose+1.1,.39,.38,.19,0xe3e3c9,10);
      tiny(q+s*1.21,2.39,nose+.91,.12,.96,.15,bodyColor,6,-.241);
      tiny(q+s*1.23,2.39,nose-.65,.09,.95,.13,bodyColor);
      tiny(q+s*1.33,1.02,nose-.69,.41,.13,.9,iron);
      tiny(q+s*1.44,2.33,nose+.46,.45,.076,.083,iron);
      tiny(q+s*1.63,2.43,nose+.46,.13,.48,.27,iron);
      tiny(q+s*1.29,1.79,nose-.54,.054,.099,.31,dark);
      tiny(q+s*1.304,1.58,nose,.094,.37,.67,white,rescue?36:44);
      tiny(q+s*1.33,1.89,nose-.07,.054,.056,1.86,iron);
      tiny(q+s*1.318,1.67,nose-.81,.05,.65,.031,dark);
      tiny(q+s*1.318,1.67,nose+.82,.05,.65,.031,dark);
      tiny(q+s*1.356,1.08,r-.12,.21,.56,1.28,grey,12);
      tiny(q+s*1.377,.83,r-.09,.16,.065,1.34,zinc,8);
      bar([q+s*.22,2.02,nose+1.133],[q+s*.98,2.24,nose+1.079],.038,dark);
      tiny(q+s*1.09,1.29,r-3.73,.21,.19,.21,red,10);
      for(const a of [-2.83,-1.53,2.29]){
        pipe(q+s*1.12,.686,r+a,.571,.48,rubber,7,0,0,Math.PI/2);
        pipe(q+s*1.37,.686,r+a,.32,.095,grey,8,0,0,Math.PI/2);
        pipe(q+s*1.417,.686,r+a,.209,.09,dark,8,0,0,Math.PI/2);
        tiny(q+s*1.14,1.32,r+a,.62,.11,1.32,iron);
        tiny(q+s*1.14,.73,r+a-.62,.54,.65,.078,0x313636);
        for(let i=0;i<6;i++){
          const angle=i*Math.PI/3;
          tiny(q+s*1.467,.686+.154*Math.sin(angle),r+a+.154*Math.cos(angle),.041,.061,.061,zinc,8);
        }
      }
    }
    if(fuel){
      pipe(q,2.41,r-1.19,1.21,4.74,0xbebcae,6,Math.PI*.5);
      for(const a of [-3.5,-2.14,-.61,1.07]){
        pipe(q,2.41,r+a,1.24,.13,grey,8,Math.PI*.5);
      }
      trim(q,3.62,r-1.2,.71,.17,4.83,grey,8);
      for(const s of [-1,1]){
        tiny(q+s*1.184,2.63,r-1.22,.092,.107,4.52,0xb27533);
        trim(q+s*1.203,2.37,r-1.23,.05,.54,1.03,white,34);
        tiny(q+s*.44,2.41,r-3.68,.06,2.87,.07,iron);
        pipe(q+s*1.17,1.58,r-1.19,.115,4.48,grey,8,Math.PI*.5);
        for(let j=0;j<3;j++){
          const v=r-1.65+j*.85;
          pipe(q+s*1.17,1.58,v,.152,.09,0x464745,8,Math.PI*.5);
          tiny(q+s*1.17,1.51,v,.15,.32,.091,iron);
        }
        pipe(q,3.77,r-1.3+s*.87,.42,.17,iron);
      }
      for(let i=0;i<8;i++)tiny(q,1.2+i*.34,r-3.68,.95,.05,.05,iron);
    }else{
      trim(q,2.02,r-1.19,2.43,1.59,4.81,bodyColor,6);
      trim(q,2.86,r-1.19,2.5,.22,4.84,grey,8);
      for(const s of [-1,1]){
        tiny(q+s*1.234,2.04,r-1.17,.1,.83,4.31,0x7c8684,12);
        for(let i=0;i<4;i++)tiny(q+s*1.313,2.03,r-3.18+1.36*i,.1,1.11,.071,iron);
        tiny(q+s*1.26,2.65,r-1.2,.101,.15,4.82,white);
        tiny(q+s*.88,3.05,r-1.24,.094,.12,4.56,zinc);
      }
      tiny(q,2.07,r-3.61,1.96,1.09,.09,white,45);
      if(rescue){
        pipe(q,3.2,r-.25,.32,.7,dark);
        pipe(q,3.53,r+.16,.19,1.31,zinc,8,Math.PI/2);
      }
    }
  }
  for(const r of [-305,-116,172,632,737,962,1068,1210])truck(r>1100?270:336,r,r===-305||r===172||r===737,r>900);
  truck(296,-1089,true);truck(327,-1082,true);truck(208,1225,false,true);
  // Three-axle crash tenders facing the apron. Keep small fittings in
  // the close batch and use a single wheel cylinder through each axle.
  for(const [x,z] of emergencyVehicles){
    mark(x,z,'truck');
    trim(x,1.08,z,10.32,.84,2.78,iron);
    trim(x-1.73,2.12,z,6.96,1.98,3.04,0xbc3f2a,6);
    trim(x-1.73,2.16,z,6.18,1.26,3.09,zinc,12);
    trim(x-1.73,2.94,z,6.97,.22,3.17,yellow);
    trim(x+3.49,1.68,z,3.52,1.26,3.08,red,6);
    trim(x+3.34,2.74,z,3.12,1.19,3.02,blue,4,0,0,.145);
    trim(x+3.14,3.41,z,3.45,.24,3.13,red);
    for(const k of [-1,1]){
      tiny(x+5.3,1.79,z+k*1.22,.13,.34,.49,0xffdeac,10);
      tiny(x+4.17,3.72,z+k*1.04,.63,.4,.58,0xff6c2d,10);
      tiny(x-.43,3.25,z+k*.75,3.54,.2,.13,zinc);
    }
    for(const j of [-3.67,-1.3,3.49])pipe(x+j,.86,z,.76,3.17,rubber,7,Math.PI/2);
    pipe(x+1,3.45,z,.38,.85,iron);
    tiny(x+2.17,3.84,z,2.54,.26,.27,zinc);
  }
  for(const [x,z] of baggageTrains){
    mark(x,z,'tractor');
    trim(x,.85,z+4.69,2.05,1.31,2.75,yellow,6);
    trim(x,1.84,z+4.48,1.95,1.04,1.66,blue,4);
    trim(x,2.41,z+4.48,2.03,.16,1.81,white);
    tiny(x,.56,z-.88,.16,.16,9.22,iron);
    for(let i=0;i<3;i++){
      const q=z+1.58-3.1*i;
      trim(x,.68,q,2.04,.41,2.67,iron);
      trim(x,1.43,q,1.86,1.18,2.48,i===0?sand:zinc,1);
      tiny(x,.4,q,2.18,.47,1.21,dark);
    }
  }
  const carTints=[0x832b22,0x4a5f6e,0x948e80,0xd0d5d7,0x434541,0xcac5bc,0x202931];
  for(const [i,[x,z]] of cars.entries()){
    mark(x,z,'car');
    const c=carTints[i%carTints.length],van=i%5===0;
    trim(x,.72,z,4.53,.89,1.95,c,6);
    trim(x+.14,1.33,z,van?3.51:2.64,van?.75:.52,1.83,blue,4);
    tiny(x+.13,van?1.73:1.63,z,van?3.63:2.69,.13,1.91,c,6);
    for(const k of [-1,1])tiny(x+1.45*k,.44,z,.69,.61,2.02,rubber);
  }
  for(const r of [-620,-521,-341,244,429,523,785,922,1008]){
    const q=314+rand()*7;
    mark(q,r,'cart',[2.8,5.4,1.5]);
    // Compressed-air and power carts, tow bars and line cones.
    trim(q,.78,r,1.65,1.06,2.87,0xb0a750,6);
    trim(q,1.36,r,1.74,.12,2.95,zinc,8);
    for(const s of [-1,1]){
      tiny(q+s*.82,.87,r,.14,.57,1.76,iron,12);
      for(const k of [-1,1])pipe(q+s*.79,.41,r+k,.31,.26,rubber,7,0,0,Math.PI/2);
      bar([q+s*.64,.39,r+1.29],[q,.25,r+2.41],.13,iron);
      const a=r+s*2.6;
      tiny(q-1.48,.17,a,.55,.12,.55,rubber);
      part(tapered,q-1.48,.55,a,.24,.81,.24,0xdc5819,6);
      pipe(q-1.48,.56,a,.151,.159,white);
    }
  }
  for(let i=0;i<9;i++){
    const q=184,r=-652+i*194;
    mark(q,r,'mast',[1.3,1.3,20]);
    trim(q,.77,r,1.31,1.53,1.31,grey,3);
    pipe(q,10,r,.21,20,iron);
    trim(q,19.71,r,.36,.32,6.45,grey);
    for(let j=-2;j<=2;j++){
      tiny(q,20,r+1.24*j,1.13,.82,1.09,grey);
      tiny(q+.61,19.93,r+1.24*j,.15,.66,.89,white,10,0,0,-.36);
    }
    lights(q,20,r,0xffde98,2);
  }
  for(const [x,z] of [[-326,-449],[-326,-231],[-326,-106],[-341,675],[-341,944],
    [-310,704],[-310,812],[-310,917],[-528,680],[-528,911]]){
    const h=x< -500?8:14;
    mark(x,z,'mast',[1,1,14]);
    trim(x,h/2,z,.31,h,.31,iron);
    trim(x,h,z,1.02,.74,3.63,grey);
    tiny(x+.51,h-.21,z,.24,.59,3.44,white,10,0,0,-.53);
    lights(x+.72,h-.24,z,0xffe2ad,1.45);
  }
  // Runway holding-position signs either side of the two outer exits.
  // Sign order changes with the pilot's direction of travel.
  for(const side of [-1,1])for(const s of crossExits)for(const k of [-1,1]){
    const [x,z]=crossPoint(65*side,side*((s===1060?1052:s)+18*k));
    mark(x,z,'sign',[4,1.8,1.7]);
    const angle=-Math.PI/9;
    trim(x,.88,z,4.18,1.56,.42,dark,0,0,angle);
    trim(x+cw.sin*side*.24,1,z-cw.cos*side*.24,3.81,1.22,.11,white,side<0?50:51,0,angle);
    for(const a of [-1,1])tiny(x+1.56*cw.cos*a,.29,z+1.56*cw.sin*a,.17,.57,.54,zinc,0,0,angle);
  }
  for(const k of [-1,1])for(let i=0;i<7;i++){
    const q=k*48,r=-1200+i*400+(i===3?53:0);
    mark(q,r,'sign',[3.5,.6,1.7]);
    trim(q,.87,r,3.5,1.5,.24,dark);
    trim(q,1.1,r+.14,2.94,.97,.08,white,37+i);
    trim(q,1.1,r-.14,2.94,.97,.08,white,37+i);
    for(const s of [-1,1])tiny(q+s*1.44,.39,r,.17,.7,.43,grey);
  }
  // Precision approach lights stay operational along with the runway.
  target=null;
  for(let i=0;i<4;i++){
    const q=-83+i*8.5;
    trim(q,.6,1320,1.7,.93,1.7,white);
    trim(q,.86,1321,1.52,.48,.43,dark);
    for(const end of [-1,1]){
      const [x,z]=crossPoint(end*q,end*(cw.half-280));
      trim(x,.54,z,1.7,.84,1.7,white,0,0,Math.PI*70/180);
      trim(x+cw.cos*end,.79,z+cw.sin*end,1.54,.43,.43,dark,0,0,Math.PI*70/180);
    }
  }
  for(const r of [-885,1125]){
    mark(-96,r,'windsock',[2.5,2.5,9.6]);
    trim(-96,.28,r,2.3,.44,2.3,grey,3);
    pipe(-96,4.52,r,.14,8.59,white,8);
    for(let i=0;i<4;i++)pipe(-96,2.3+1.71*i,r,.15,.75,red,8);
    for(let i=0;i<7;i++)pipe(-95.68+i*.62,8.55,r,.77-i*.08,.676,i%2?white:0xe95322,14,0,0,Math.PI/2);
    lights(-96,9.56,r,0xff4526,1.64,4);
  }
  const shadows=new T.ShaderMaterial({
    uniforms, transparent:true, depthWrite:false, polygonOffset:true, polygonOffsetUnits:-4,
    vertexShader:`uniform vec3 sun;
    void main(){
      vec3 p=(instanceMatrix*vec4(position,1.)).xyz;
      p.xz-=sun.xz*max(p.y,0.)/max(.128,sun.y);
      p.y=.115;
      gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
    }`,
    fragmentShader:`uniform float storm;
    void main(){gl_FragColor=vec4(.014,.025,.043,.46-.3*storm);}`
  });
  const material=new T.ShaderMaterial({
    uniforms:{...uniforms,boards:{value:stencils()}},vertexShader:stationVertex,fragmentShader:stationFragment
  });
  function instance(name,geometry,items,mat){
    const batch=new T.InstancedMesh(geometry,mat,items.length);
    batch.name=name;
    const color=new T.Color(),types=new Float32Array(items.length);
    for(let i=0;i<items.length;i++){
      const [matrix,tint,kind]=items[i];
      batch.setMatrixAt(i,matrix);
      if(mat===material){
        batch.setColorAt(i,color.setHex(tint));
        types[i]=kind;
      }
    }
    if(mat===material)geometry.setAttribute('finish',new T.InstancedBufferAttribute(types,1));
    bindParts(batch,items);
    batch.computeBoundingSphere();group.add(batch);return batch;
  }
  const box=()=>new T.BoxGeometry(1,1,1);
  const cylinder=new T.CylinderGeometry(1,1,1,36);
  const base=box();
  instance('Building shells',base,body,material);
  instance('Fuel tanks',cylinder,drums,material);
  instance('Weather dome',new T.SphereGeometry(1,24,14),globes,material);
  const medium=instance('Siding',box(),detail,material);
  const close=instance('Service equipment',box(),fine,material);
  const tubes=instance('Pipes and vehicles',new T.CylinderGeometry(1,1,1,12),beams,material);
  const cones=instance('Cones',new T.CylinderGeometry(.123,1,1,8),tapered,material);
  const shadowA=instance('Roof shadow',base,body,shadows);
  const shadowB=instance('Tank shadow',cylinder,drums,shadows);
  return d=>{
    close.visible=cones.visible=d<2490;
    tubes.visible=d<3280;
    medium.visible=d<6300;
    shadowA.visible=shadowB.visible=d<7600;
  };
}

function airfieldLights(group,uniforms,points) {
  const gold=0xffbe4a, white=0xfff3d8;
  const add=(x,y,z,c,size,type=0)=>points.push([x,y,z,c,size,type]);
  const crossLamp=(u,y,s,c,size,type=0)=>{
    const [x,z]=crossPoint(u,s);
    if(Math.abs(x)>39)points.push([x,y,z,c,size,type,s]);
  };
  const taxiLamp=(x,y,z,c,size)=>{
    if(Math.abs(acrossCrosswind(x+cw.x,z))>cw.width/2)add(x,y,z,c,size);
  };
  for(const side of [-1,1]) {
    // The last 600 m of each runway show amber in the outbound direction.
    for(let i=-26;i<=26;i++){
      const x=side*30.4,z=i*60;
      if(Math.abs(acrossCrosswind(x+cw.x,z))>cw.width/2)add(x,.45,z,white,1.13,1);
    }
    for(let i=-28;i<=28;i++)taxiLamp(116+side*13,.33,i*50,0x248aff,.79);
    for(let i=-19;i<=19;i++)taxiLamp(-116+side*13,.33,i*50,0x248aff,.79);
    for(let i=1;i<=4;i++) add(116+side*13,.33,1400+i*16,0x248aff,.79);
    for(let i=-12;i<=12;i++) add(i*2.5,.47,1596*side,0x25ff86,1.2,2);
    const pad=side*1600;
    for(let j=1;j<=10;j++) {
      const z=pad+j*30*side;
      for(let lamp=-1;lamp<=1;lamp++) add(lamp*2.18,.42,z,white,1.14);
      if(j===6||j===10)for(let lamp=2;lamp<=8;lamp++)add(lamp*2.18,.42,z,white,1.18);
      if(j===6||j===10)for(let lamp=-8;lamp<=-2;lamp++)add(lamp*2.18,.42,z,white,1.18);
      add(0,.55,z,0xffffff,3,10+j);
    }
    for(const z of turns) for(let j=0;j<4;j++) add(47+j*16,.31,z+side*12,0x248aff,.74);
    for(const z of westTurns)for(let j=0;j<4;j++)add(-47-j*16,.31,z+side*12,0x248aff,.74);
    for(let i=-9;i<=9;i++)crossLamp(i*2.5,.43,side*(cw.half-4),0x25ff86,1.2,2);
    for(let j=1;j<=8;j++){
      const s=side*(cw.half+30*j),count=j===5?7:1;
      for(let k=-count;k<=count;k++)crossLamp(k*2.2,.45,s,white,1.12);
      crossLamp(0,.57,s,0xffffff,2.8,13+j);
    }
    for(let i=0;i<4;i++)crossLamp(side*(-83+i*8.5),.9,side*(cw.half-278.6),0xffffff,2.13,5+i);
    for(let i=-18;i<=18;i++)crossLamp(23*side,.38,i*60,white,1.13,1);
    for(let s=130;s<990;s+=45){
      for(const k of [-1,1])crossLamp(side*(100+k*11.5),.33,side*s,0x248aff,.76);
      crossLamp(side*100,.14,side*s,0x36ffa8,.62);
    }
    for(const s of crossExits)for(let i=1;i<=3;i++){
      const a=.39*i;
      const u=s===1060?32+68*Math.sin(a):32+i*17,v=s===1060?992+68*Math.cos(a):s;
      crossLamp(u*side,.14,v*side,0x36ffa8,.68);
      for(const k of [-1,1])crossLamp(u*side,.33,(v+11*k)*side,0x248aff,.74);
    }
  }
  for(let i=-37;i<=37;i++)crossLamp(0,.14,i*30,white,.75,3);
  for(let i=-52;i<=52;i++) {
    add(0,.14,i*30,white,.75,3);
    if(Math.abs(i)<49)taxiLamp(116,.17,i*30,0x36ffa8,.64);
    if(Math.abs(i)<=32)taxiLamp(-116,.17,i*30,0x36ffa8,.64);
  }
  for(let i=0;i<4;i++)add(-83+i*8.5,.9,1321.4,0xffffff,2.13,5+i);
  for(let k=0;k<4;k++)add(-180+k*12,.51,-1392,gold,.92);
  const positions=[],colors=[],metadata=[];
  for(const [x,y,z,hex,power,kind=0,s] of points) {
    positions.push(x,y,z);
    const c=new T.Color(hex);
    colors.push(c.r,c.g,c.b);
    metadata.push(power,kind,s??z,s==null?1600:cw.half);
  }
  const geometry=new T.BufferGeometry();
  geometry.setAttribute('position',new T.Float32BufferAttribute(positions,3));
  geometry.setAttribute('tint',new T.Float32BufferAttribute(colors,3));
  geometry.setAttribute('params',new T.Float32BufferAttribute(metadata,4));
  for(let i=0;i<points.length;i++)points[i][7]?.lights.push([geometry.attributes.params,i,points[i][4]]);
  const material=new T.ShaderMaterial({
    uniforms,transparent:true,depthWrite:false,blending:T.AdditiveBlending,
    vertexShader:`
      attribute vec3 tint;
      attribute vec4 params;
      varying vec3 glow;
      varying float brightness;
      uniform float clock,fog,storm,gold,glide,direction,crossDirection,crossGlide,station;
      void main(){
        vec4 mv=modelViewMatrix*vec4(position,1.);
        float d=length(mv.xyz);
        bool secondary=params.w<1600.;
        float toward=(secondary?crossDirection:direction)*params.z;
        float remaining=params.w+toward;
        float kind=params.y;
        float gain=params.x;
        vec3 shade=tint;
        if(kind==1. && remaining<600.)shade=vec3(1.,.56,.05);
        if(kind==2. && toward<0.)shade=vec3(1.,.035,.01);
        if(kind==3. && (remaining<300. || (remaining<900. && mod(abs(params.z/30.),2.)==0.)))shade=vec3(1.,.05,.015);
        if(kind==4.)gain*=smoothstep(.78,.96,sin(clock*4.5));
        if(kind>=5. && kind<=8.){
          float target=2.5+(kind-5.)/3.;
          float slope=secondary?crossGlide:glide;
          shade=mix(vec3(1.,.012,.002),vec3(1.,1.,.88),smoothstep(target-.03,target+.03,slope));
          gain*=secondary?smoothstep(params.w-380.,params.w-210.,sign(params.z)*station):smoothstep(1220.,1390.,cameraPosition.z);
        }
        if(kind>10.){
          float flash=abs(fract(clock*1.92)+(kind-21.)*.086);
          gain*=(1.-smoothstep(.012,.098,flash))*step(0.,toward);
        }
        glow=shade;
        brightness=(1.+storm*.54+gold*.25)*exp(-fog*d)*(1.-smoothstep(6700.,11350.,d));
        brightness*=min(1.,gain)*min(1.,1900./max(d,1.));
        gl_Position=projectionMatrix*mv;
        gl_Position.z-=.00000028*gl_Position.w;
        gl_PointSize=clamp((4.5+920./max(25.,d))*gain,1.,29.);
      }`,
    fragmentShader:`
      varying vec3 glow;
      varying float brightness;
      void main(){
        vec2 p=gl_PointCoord*2.-1.;
        float r=dot(p,p);
        float amount=(1.84*exp(-r*24.)+.28*exp(-r*5.))*brightness;
        gl_FragColor=vec4(glow*amount,1.);
        #include <colorspace_fragment>
      }`
  });
  const lamps=new T.Points(geometry,material);
  lamps.name='Airfield lights';
  lamps.renderOrder=2;
  group.add(lamps);
}

export function createAirport(scene) {
  const group=new T.Group();
  group.name='North Coast Airfield';
  group.position.set(2000,35,0);
  scene.add(group);
  const uniforms={
    sun:{value:new T.Vector3(-.82,.52,-.4).normalize()},
    sunlight:{value:new T.Color(1,1,1)},ambient:{value:new T.Color(.38,.47,.59)},
    haze:{value:new T.Color(0xc6dded)},fog:{value:.00004},gold:{value:0},storm:{value:0},
    clock:{value:0},glide:{value:3},direction:{value:1},
    station:{value:0},crossGlide:{value:3},crossDirection:{value:1}
  };
  const grit=aggregate();
  uniforms.grit={value:grit};
  // Partition the pavement in plan view. Every face shares the same deck
  // elevation and the same cut vertices as its neighbours. No coplanar
  // layers, polygon bias tricks at the crossing, or physical height steps.
  function surface(name,texture,quads,uv,apron=0,crossRunway=0) {
    const mat=new T.ShaderMaterial({
      uniforms:{...uniforms,pattern:{value:texture},apron:{value:apron},crossRunway:{value:crossRunway}},
      vertexShader:pavementVertex,fragmentShader:pavementFragment,
      polygonOffset:true,polygonOffsetFactor:0,polygonOffsetUnits:-2
    });
    const geom=new T.BufferGeometry(),points=[],coords=[],triangles=[];
    for(const quad of quads){
      const i=points.length/3;
      for(const [x,z] of quad){points.push(x,0,z);coords.push(...uv(x,z))}
      triangles.push(i,i+1,i+2,i,i+2,i+3);
    }
    geom.setAttribute('position',new T.Float32BufferAttribute(points,3));
    geom.setAttribute('uv',new T.Float32BufferAttribute(coords,2));
    geom.setIndex(triangles);
    geom.computeVertexNormals();
    const mesh=new T.Mesh(geom,mat);
    mesh.name=name;
    mesh.position.y=.07;
    group.add(mesh);
  }
  const north=x=>[x,crossAt(x)-cw.width/(2*cw.cos)];
  const south=x=>[x,crossAt(x)+cw.width/(2*cw.cos)];
  function taxi(name,x0,x1,z0,z1,map){
    surface(name,map,[
      [[x0,z0],north(x0),north(x1),[x1,z0]],
      [south(x0),[x0,z1],[x1,z1],south(x1)]
    ],(x,z)=>[(x-x0)/(x1-x0),(z1-z)/(z1-z0)],1);
  }
  surface('Runway 36 / 18',strip(),[
    [[-39,-1600],north(-39),north(39),[39,-1600]],
    [north(-39),south(-39),south(39),north(39)],
    [south(-39),[-39,1600],[39,1600],south(39)]
  ],(x,z)=>[x/78+.5,.5-z/3200]);
  const end=side=>[crossPoint(cw.width/2,side*cw.half),crossPoint(-cw.width/2,side*cw.half)];
  const cut=x=>[north(x),south(x)];
  const span=(...edges)=>edges.slice(1).map(([n,s],i)=>[...edges[i],s,n]);
  surface('Runway 11 / 29',strip(true),[
    ...span(end(-1),cut(-1040),cut(-550),cut(-39)),
    ...span(cut(39),cut(529),cut(1040),end(1))
  ],(x,z)=>[.5+acrossCrosswind(x+cw.x,z)/cw.width,.5-alongCrosswind(x+cw.x,z)/(2*cw.half)],0,1);
  taxi('Apron',39,529,-1600,1600,ramp());
  taxi('Terminal and cargo apron',-550,-39,-1600,1600,westRamp());
  // Keep the long, narrow returns separate so the two large apron maps
  // retain their texel density without allocating space for empty grass.
  taxi('11 return',-1040,-550,-1420,-920,crossLane(sheet(1024,1024,490,500,-795,-1170)));
  taxi('29 return',529,1040,-1000,-480,crossLane(sheet(1024,1024,511,520,784.5,-740)));
  const points=[];
  const damage=airfieldDamage();
  const detail=station(group,points,uniforms,damage);
  airfieldLights(group,uniforms,points);
  return {
    dispose:damage.dispose,
    update(camera,time,weather,f) {
      damage.update(time);
      const d=camera.position.distanceTo(group.position);
      group.visible=d<16000;
      if (!group.visible)return;
      detail(d);
      for(const k of ['sun','sunlight','ambient','haze','fog','gold','storm'])uniforms[k].value=weather[k];
      uniforms.clock.value=time;
      const eye=f?.pos||camera.position;
      uniforms.direction.value=eye.z>1600?1:eye.z< -1600?-1:f?.forward?.z>0?-1:1;
      uniforms.glide.value=Math.atan2(eye.y-36.92,Math.max(.01,eye.z-1320))*180/Math.PI;
      const s=alongCrosswind(eye.x,eye.z),axis=f?.forward;
      uniforms.station.value=s;
      uniforms.crossDirection.value=Math.abs(s)>cw.half?Math.sign(s):axis&&axis.x*cw.cos+axis.z*cw.sin>0?-1:1;
      uniforms.crossGlide.value=Math.atan2(eye.y-36.92,Math.max(.01,Math.abs(s)-cw.half+280))*180/Math.PI;
    }
  };
}
