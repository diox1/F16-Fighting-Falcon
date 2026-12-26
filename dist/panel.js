// North Coast F-16C. Interior coordinate system: metres, design eye at origin.
// All fixed structures are separate solids merged by finish for efficient drawing.
import * as T from './three.module.js';
import {V,canvas,texture,workshop} from './panel-tools.js';
import {glassOutline,projector} from './combiner.js';
import {drawMFD} from './cockpit.js';
import {nozzlePosition} from './airframe.js';
import {clamp,RAD,FT,NM,headingText} from './flight.js';
const {sin,cos,PI,round,max,min,abs,atan2}=Math;
const tau=2*PI;
const shadow=0x080b0e,black=0x141a1d,seal=0x21282c,iron=0x363e43,
  deckGray=0x525b60,cap=0x3b484e,rim=0x667076,bare=0x9da3a2,pale=0xe1dfc9;
const sides=[-1,1];

function hardware(a){
  const {box,block,ring,disk,link,piece,steel,rubber,mark}=a;
  const sphere=new T.SphereGeometry(1,10,7);
  function bolt(x,y,d,r=2.6){
    disk(x,y,d+.48,r*1.28,.7,shadow,rubber,10);
    disk(x,y,d+1.48,r,1.2,0x7b8180,steel,10,.84);
    const az=Math.sin(7.531*x-3.849*y)*2.5;
    box(x,y,d+1.59,r*1.45,r*.29,.19,shadow,steel,az);
    if(r>2.3)box(x,y,d+1.61,r*.29,r*1.22,.19,shadow,steel,az);
  }
  function plate(x,y,d,w,h,c=iron,bolts=true){
    block(x,y,d-2,w+2,h+2,6,shadow,5,1,rubber);
    block(x,y,d,w,h,4,c,4,.94);
    if(bolts)for(const i of sides)for(const j of sides)
      bolt(x+i*(w/2-6),y+j*(h/2-6),d,2.25);
  }
  function key(x,y,d,w,h,txt='',sub='',c=cap){
    block(x,y,d+.94,w+2.66,h+2.66,1.4,shadow,2,.3);
    block(x,y,d+5.88,w,h,5.8,c,1.5,1.16);
    if(sub)mark(sub,x,y-4.35,d+6.1,3.48,w-2.3);
    if(txt)mark(txt,x,y+(sub?2.68:0),d+6.11,sub?7.2:4.44,w-2);
  }
  function knob(x,y,d,r,angle,legend=''){
    disk(x,y,d+1,r+1.15,2.2,shadow);
    disk(x,y,d+3,r,.8,0x777d7a,steel);
    disk(x,y,d+10,r*.91,8.2,seal,rubber,18);
    for(let i=0;i<15;i++){
      const t=i*tau/15;
      box(x+sin(t)*r*.91,y+cos(t)*r*.91,d+10,1.16,1.19,7.3,iron,a.paint,t);
    }
    disk(x,y,d+10.9,r*.82,1.25,iron,a.paint,18,.88);
    const s=r*.51;
    box(x+sin(angle)*s,y+cos(angle)*s,d+11.17,1.45,r*.58,.44,pale,a.paint,angle);
    if(legend)mark(legend,x,y+r+5,d+.36,3.7,26);
  }
  function toggle(x,y,d,side=1,angle=0){
    disk(x,y,d+2.2,5.4,2.5,rim,steel,6);
    disk(x,y,d+3.45,4.23,1.8,black,steel,12);
    const u=x+angle*7,v=y-7*side;
    link([x,y,d+3],[u,v,d+15],1.53,bare,steel);
    piece(sphere,u,v,d+15,0xb0b4af,steel,2.7,2.7,2.7);
  }
  return {plate,key,knob,bolt,toggle};
}

// The HUD sits above the projector barrel. Its bevel follows the ground edge
// of the laminated glass. The two clamp arms taper down to pivoting feet.
function optics(a,h){
  const {solid,link,tube,block,box,disk,ring,steel,amber,glass,rubber,mark}=a;
  const {bolt}=h;
  const outline=glassOutline;
  solid(outline,13,5.1,0x70b9a7,amber,.75);
  const edges=outline.map(([x,y])=>[x,y,12.5]);
  for(let i=1;i<edges.length;i++){
    const p=edges[i-1],q=edges[i];
    link(p,q,1.19,0x315458,steel);
    link([p[0]*.993,p[1]*.993,13.4],[q[0]*.993,q[1]*.993,13.4],.76,0xa3c0af,glass);
  }
  for(const s of sides){
    solid([[171,59],[192,0],[205,-7],[209,45],[198,112],[178,196],[122,204],[133,172],[154,123]].map(([x,y])=>[s*x,y]),
      15,24,0x202931,a.paint,1.64);
    solid([[177,70],[193,30],[203,29],[195,93],[167,174],[144,175]].map(([x,y])=>[s*x,y]),
      19,5,0x414d55,steel,.95);
    link([s*202,14,18],[s*184,108,19],2,0x6c7377,steel);
    link([s*184,108,19],[s*154,175,26],2.15,rim,steel);
    block(197*s,17,22,15,72,18,black,3,1);
    block(197*s,17,25,11,66,4,iron,2,.8);
    for(const y of [-9,16,42])bolt(197*s,y,25,2.5);
    block(147*s,175,32,36,55,30,seal,5,2.2);
    disk(147*s,178,37,12,7,shadow,steel);
    ring(147*s,178,37.9,10.1,1.15,rim);
    disk(147*s,178,39,8.2,2.7,deckGray,steel,6);
    bolt(147*s,178,39,3.9);
    for(const k of sides)bolt(147*s+11*k,155,32,2.7);
    // Optical alignment marks on clamp feet and enclosed AoA / refuel indexers.
    block(s*173,151,24,16,44,22,black,2,1.12);
    for(const y of [139,151,163])disk(173*s,y,26,5.45,2.8,shadow);
    tube([[s*149,182,19],[s*171,184,13],[s*188,192,12],[s*204,204,0]],3,seal);
  }
  block(0,188,43,246,42,85,seal,8,2.5,rubber);
  block(0,185,46,212,25,6,iron,7,1.45);
  block(0,184,47,188,18,3,black,4,.94);
  // Projector aperture, recessed row of vents, and captive fasteners.
  for(let i=-14;i<=14;i++)box(i*6.19,184,48,3.03,12,2,shadow);
  for(const s of sides) {
    bolt(100*s,185,46,3.1);
    bolt(113*s,180,43,2.42);
    mark(s===1?'HUD':'AOA',s*170,188,23,3.65,15);
  }
}

function structure(a,h){
  const {solid,link,tube,box,block,steel,rubber}=a;
  solid([[-417,554],[-417,322],[-393,283],[-295,222],[-138,180],[138,180],[295,222],[393,283],[417,322],[417,554],
    [339,554],[331,508],[96,508],[92,736],[-92,736],[-96,508],[-331,508],[-339,554]],0,151,deckGray,a.paint,3);
  // A continuous rolled coaming over the instrument faces. A shorter rear
  // profile follows its outline back under the windshield.
  const upper=[[0,173,30],[117,173,30],[148,184,27],[222,186,22],[275,192,18],[313,205,16],[348,234,14],
    [390,271,13],[414,310,12],[422,341,11]];
  for(const s of sides){
    const seam=upper.map(([x,y,d])=>[s*x,y,d]);
    const skirt=seam.map(([x,y])=>[x,y]);
    const lip=seam.map(([x,y])=>[x,y+23]).reverse();
    solid([...skirt,...lip],8,94,seal,rubber,2);
    tube(seam,10.3,0x191f22,rubber);
    tube(seam.map(([x,y,d])=>[x,y-4,d+8.8]),1.77,0x555c5e,rubber);
    tube(seam.map(([x,y,d])=>[x,y+7,d+7.1]),2.9,0x0f1419,rubber);
    tube(seam.map(([x,y,d])=>[x,y+15,d*.71]),4.7,0x475053,steel);
    for(let i=2;i<seam.length-1;i++){
      const [x,y,d]=seam[i];
      link([x,y,d-3],[x,y+16,d*.75],3.84,0x2c3438,steel);
      h.bolt(x,y+9,d+8,2.45);
    }
    // Harness trunks with split ferrules at the outboard edges.
    for(let i=0;i<3;i++){
      const q=i*6;
      tube([[s*(305+q),233,3],[s*(326+q),273,6],[s*(339+q),305,7],[s*(356+q),320,7]],2.84,black);
    }
    for(let j=0;j<2;j++)box((326+j*11)*s,263+20*j,11,21,5,7,0x737b78,steel,s*.53);
    block(397*s,533,6,48,39,9,iron);
  }
}

function keypad(a,h){
  const {mark,block,box,disk,steel,rubber}=a;
  const {key,knob,bolt,toggle,plate}=h;
  block(0,269,25,243,144,35,seal,8,2.4,rubber);
  plate(0,268,32,235,141,0x343d41);
  // The integrated control panel sits proud of the main dashboard.
  for(const [i,text] of ['COM 1','COM 2','IFF','LIST','A-A','A-G'].entries()){
    key((i-2.5)*24,214,32,20.9,14.7,text,'',i<4?0x4b575a:0x565c5e);
  }
  for(const [i,sub] of ['T-ILS','ALOW','STPT','CRUS','TIME','MARK','FIX','ACAL','F-PL'].entries()){
    key((i%3-1)*23,239+Math.floor(i/3)*22,32,19.6,18.42,String(i+1),sub,0x485152);
  }
  key(0,305,32,19.6,18.42,'0','M-SEL',0x485152);
  for(const [i,text] of ['RCL','ENTR'].entries())key(-57,239+i*22,32,23,17,text);
  for(const [i,text] of ['WX','WARN','RST'].entries())key(57,239+i*22,32,23,17,text);
  toggle(-57,297,32,1);
  mark('DRIFT',-57,282,32.3,3.94,26);
  mark('NORM',-57,311,32.3,3.6,23);
  toggle(57,310,32,-1);
  mark('FLIR',57,296,32.3,3.9,20);
  mark('AUTO',57,323,32.3,3.74,22);
  toggle(29,310,32,.55,.5);
  mark('SEQ',29,297,32.3,3.74,19);
  mark('RTN',29,323,32.3,3.74,20);
  toggle(-29,310,32,1);
  mark('DCS',-29,324,32.3,3.74,20);
  mark('DATA  CONTROL',0,328,32.3,4.03,43);
  for(const side of sides){
    const x=side*93.5;
    for(let i=0;i<2;i++){
      const y=233+i*45;
      block(x,y,33.77,20,34,3,shadow,3,.73);
      // Deeply fluted thumbwheels, rolled over a curved backing.
      for(let q=-5;q<=5;q++){
        const height=5.8*Math.sqrt(1-(q/5.31)**2);
        box(x,y+2.67*q,33.7+height,14.3,2.24,height+.7,q===0?pale:0x4b5356,steel);
      }
      mark((side===1?['CONT','DEPR']:['SYM','BRT'])[i],x,y-20.9,32.32,4.1,26);
      for(let k=0;k<7;k++)box(x+side*12,y+4*(k-3),32.5,k%3===0?2.8:1.66,.76,.7,0xb5b4a9);
    }
    knob(x,314,32,9.45,-side*2.48);
    for(let k=0;k<11;k++){
      const angle=(k-5)*.421;
      box(x+12.2*sin(angle),314-12.2*cos(angle),32.5,.8,2,.8,pale,steel,-angle);
    }
    mark(side===1?'DEPR':'HUD',x,330,32.32,3.66,21);
    for(const y of [211,329])bolt(side*77,y,32,2.16);
    disk(side*14,328,32.7,.81,.84,pale);
  }
}

function displays(a,h){
  const {block,box,mark,panelUV,disk,ring,glass,steel,rubber}=a;
  const {plate,key,knob,bolt}=h;
  for(const s of sides){
    const x=s*235,y=391;
    block(x,y,4,185,189,15,black,7,1.7,rubber);
    block(x,y,10,181,183,9,iron,6,1.4);
    block(x,y,12,175,177,4,0x303b40,5,.83);
    block(x,y,13,145,145,4,shadow,3,.81);
    panelUV(x,y,13.25,135,135,[s<0?8:520,8,480,480]);
    // Raised four-sided bezels, recessed glass, OSBs and display gain controls.
    block(x,y,15.4,136,136,1.2,0x82928f,2,.36,glass);
    for(const side of sides) {
      block(x+side*70,y,17,3.9,144,6,0x1a2329,1,.53);
      block(x,y+side*70,17,140,3.9,6,0x263136,1,.53);
      for(let j=-2;j<=2;j++){
        const u=x+j*22.1,v=y+j*22.1;
        key(u,y+side*79.5,12,15.5,9.6,'','',0x515b60);
        key(x+side*79.5,v,12,9.6,15.5,'','',0x515b60);
        box(u,y+side*79.5,18.03,.95,4.3,.32,0x252c30);
        box(x+side*79.5,v,18.03,4.3,.95,.32,0x252c30);
      }
      for(const k of sides){
        const u=x+side*80.4,v=y+k*80.4;
        bolt(u,v,12,3.46);
        knob(x+side*63.7,v,12,6.35,k*side*2.4);
        mark(k>0?'BRT':'SYM',u,y+k*61,12.36,3.76,14.1);
        box(u,y+k*65,12.5,9.3,.63,.7,0x969d98);
      }
      for(const k of sides) {
        const u=x+side*90,v=y+k*58;
        box(u,v,9,3.8,8.1,6,0x84867e,steel);
      }
    }
  }
  // Right data-entry display, recessed behind blackened rails.
  plate(230,254,9,188,75,0x253035);
  block(230,254,10.7,166,62,4,black,4,.97);
  panelUV(230,254,11,163,58,[8,512,500,174]);
  block(230,254,13,163,58,1.32,0x638583,3,.2,glass);
  for(const s of sides)box(230,254+s*31,17,168,4,7,0x21282c);
  // Circular threat receiver and master caution stack.
  plate(-236,251,8,128,88,0x293237);
  disk(-235,251,13,44,7,shadow);
  disk(-235,251,15,42.55,4,iron,steel,48);
  disk(-235,251,16.3,39.8,4,shadow);
  ring(-235,251,18,38.2,2.1,0x5d676b,steel,48);
  panelUV(-235,251,17.1,73,73,[526,512,288,288],a.phosphor,true);
  disk(-235,251,19.8,36.5,1,0x80a9a2,glass,48);
  for (const i of sides){
    knob(-235+51*i,264,8,7.25,2.32*i,i<0?'VOL':'DIM');
    mark(i<0?'THRT':'RWR',-235+51*i,230,8.36,3.9,17);
    bolt(-235+51*i,241,8,2.8);
  }
  plate(-147,253,13,42,82,seal,false);
  for(const i of sides)bolt(-147,253+i*35,13,2.5);
  block(-147,253,16,36,60,4,black);
  panelUV(-147,253,16.3,33,57,[842,512,148,242]);
  for(const y of [244,257,270])box(-147,y,18,35,1.55,3,shadow);
}

// The attitude ball rotates under a fixed aircraft symbol and bank scale.
// The flattened window projects the curved face through the bezel.
function attitude(deck,a,h) {
  const x=0,y=392;
  h.plate(x,y,8,91,91,0x272f36);
  a.disk(x,y,10,42,3,shadow,a.rubber,56);
  const face=canvas(1024,512);
  face.fillStyle='#357aa9';face.fillRect(0,0,1024,256);
  face.fillStyle='#885638';face.fillRect(0,256,1024,256);
  face.fillStyle='#fff8e6';face.fillRect(0,254,1024,4);
  face.font='700 21px Cond, Arial, sans-serif';face.textAlign='center';face.textBaseline='middle';
  for(let i=-17;i<=17;i++){
    if(!i)continue;
    const w=i%2?12:33,v=256-i*512/36;
    for(const u of [256,768]){
      face.fillRect(u-w,v-1.3,2*w,2.6);
      if(i%2===0)for(const s of sides)face.fillText(abs(i)*5,u+s*51,v);
    }
  }
  const map=texture(face),lens=new T.Group();
  lens.scale.z=.224;lens.position.copy(V(x,y,9.5));
  deck.add(lens);
  const ball=new T.Mesh(new T.SphereGeometry(35.1,48,30),new T.MeshStandardMaterial({
    map,roughness:.61,emissive:0xffffff,emissiveMap:map,emissiveIntensity:.49
  }));
  ball.name='Attitude sphere';lens.add(ball);
  a.ring(x,y,14,38.2,4.2,0x20272b,a.paint,64);
  a.ring(x,y,17,40.7,1.25,0x6a7174,a.steel,64);
  for(let i=-6;i<=6;i++){
    const u=i*10*RAD;
    a.box(x+39*sin(u),y-39*cos(u),18.99,i%3?1.1:2.11,i%3?2.8:5.55,2,pale,a.paint,-u);
  }
  const orange=0xffb35d;
  for(const s of sides){
    const pts=[[31,0],[13,0],[8,4],[0,0]].map(([u,v])=>[x+u*s,y+v-2,20.5]);
    for(let i=1;i<pts.length;i++)a.link(pts[i],pts[i-1],1.18,orange,a.unlit);
  }
  a.disk(x,y,23.4,35,1.2,0x8dafa7,a.glass,48);
  h.knob(x+32.5,y+32.5,9,5.3,.45);
  return f=>ball.rotation.set(f.elevation,0,f.bank,'ZXY');
}

function instruments(deck,a,h) {
  const {disk,ring,block,box,mark,panelUV,paint,steel,glass,rubber}=a;
  const {plate,knob,toggle,key,bolt}=h;
  const atlas=canvas(1024),map=texture(atlas),dialMat=new T.MeshStandardMaterial({
    map,emissive:0xeaffeb,emissiveMap:map,emissiveIntensity:.38,roughness:.75
  });
  const pointers=new T.MeshStandardMaterial({color:0xfff1ce,emissive:0xc7d3aa,emissiveIntensity:.53});
  const amberNeedle=new T.MeshStandardMaterial({color:0xffb455,emissive:0xff7b25,emissiveIntensity:.45});
  const motions=[attitude(deck,a,h)];
  function moving(name,g,mat,x,y,d) {
    const m=new T.Mesh(g,mat);
    m.name=name;m.position.copy(V(x,y,d));
    deck.add(m);return m;
  }
  // Clockwise pointer layouts with minor ticks, red lines, witness marks and
  // sapphire windows. A common atlas carries all markings beneath the hands.
  let nFace=0;
  function dial(x,y,r,title,unit,div,step,value,opt={}) {
    const {zero=-145,sweep=290,red=1,minVal=0,alt=false,hdg=false}=opt;
    const c=atlas,u=(nFace%4)*256,v=Math.floor(nFace/4)*256;
    nFace++;
    c.save();c.translate(u+128,v+128);
    c.fillStyle='#0e1317';c.fillRect(-128,-128,256,256);
    c.textAlign='center';c.textBaseline='middle';
    for(let i=0;i<=div*5;i++){
      if(i===div*5&&sweep===360)break;
      const t=i/(div*5),theta=(zero+t*sweep)*RAD;
      const major=i%5===0;
      c.save();c.rotate(theta);
      c.fillStyle=t>=red&&red<1?'#ff7952':'#ebe9d6';
      c.fillRect(major?-2.16:-1.25,-119,major?4.32:2.5,major?19:9);
      c.restore();
      if(major) {
        const k=i/5,num=round((k*step+minVal)*10)/10;
        c.fillStyle='#faf7df';c.font='700 '+(div>10?18:22)+'px Cond, Arial, sans-serif';
        c.fillText(hdg?(['N','E','S','W'][k/3]||String(num)):num,83*sin(theta),-83*cos(theta),37);
      }
    }
    if(red<1) {
      c.strokeStyle='#ed623d';c.lineWidth=6;c.beginPath();
      c.arc(0,0,121,(zero+red*sweep-90)*RAD,(zero+sweep-90)*RAD);c.stroke();
    }
    c.fillStyle='#c6cec9';c.font='700 20px Cond, Arial, sans-serif';c.fillText(title,0,-38,93);
    c.font='700 16px Cond, Arial, sans-serif';c.fillText(unit,0,alt?36:46,100);
    c.restore();
    plate(x,y,7,r*2+6,r*2+6,0x293235);
    disk(x,y,9.2,r+1,3,shadow,rubber,36);
    disk(x,y,11,r-1.2,3,iron,steel,40,.95);
    disk(x,y,11.6,r-3.2,2,shadow,paint,40);
    ring(x,y,13.1,r-3,2.3,0x24292c,paint,44);
    ring(x,y,14.5,r-5,.86,0x778080,steel,44);
    const rf=r-5.55;
    panelUV(x,y,12,rf*2,rf*2,[u,v,256,256],dialMat,true);
    if(alt)panelUV(x,y-10.85,12.45,28,8.55,[12,828,175,48]);
    if(hdg)panelUV(x,y-10.1,12.45,21,6.5,[195,828,125,48]);
    const pointer=moving((title||unit)+' pointer',a.shape([
      [-1.64,5.8],[-1.17,3-rf],[0,.86-rf],[1.17,3-rf],[1.64,5.8]
    ],.94),pointers,x,y,15.05);
    motions.push((f,m)=>pointer.rotation.z=-(zero+sweep*clamp((value(f,m)-minVal)/(div*step)))*RAD);
    if(alt||hdg){
      const hand=moving((title||unit)+' secondary',a.shape([[-1.8,6],[-1.8,-rf*.44],[0,-rf*.62],[1.8,-rf*.44],[1.8,6]],1),amberNeedle,x,y,16.4);
      motions.push((f,m)=>{
        const t=m.target||{x:2000,z:0};
        hand.rotation.z=alt?-tau*f.alt*FT/10000:-atan2(t.x-f.pos.x,f.pos.z-t.z);
      });
    }
    disk(x,y,17,3.54,4.6,iron,steel,16,.86);
    disk(x,y,17.6,1.85,1,bare,steel,12);
    disk(x,y,18.94,rf,1.05,0x759396,glass,40);
  }
  dial(-94,392,41.5,'AIRSPEED','KNOTS × 100',8,1,f=>f.ias/100,{red:.966});
  dial(94,392,41.5,'ALT','FEET',10,1,f=>((f.alt*FT)%1000)/100,{zero:0,sweep:360,alt:true});
  dial(-90,474,31,'VSI','FT/M × 1000',8,2,f=>f.climb*.06*FT,{minVal:-8});
  dial(0,482,38,'','HDG',12,3,f=>((f.heading/RAD+360)%360)/10,{hdg:true,zero:0,sweep:360});
  dial(90,474,31,'LOAD','G',6,2,f=>f.g,{minVal:-3,red:.944});
  for(const s of sides){
    knob(s*125,421,10,5.32,2.4);
    for(const y of [455,483])bolt(129*s,y,1,3);
    for(const y of [449,467,487])box(s*47,y,5,6.54,9,6.2,iron);
  }
  // Engine cluster responds independently to RPM, augmentor, windmilling
  // during flameout and the return of nozzle pressure on automatic relight.
  dial(369,316,30,'OIL','PSI',6,20,f=>f.engine*(34+43*f.throttle),{red:.87});
  dial(369,383,30,'NOZ','POS %',5,20,f=>100*nozzlePosition(f.throttle,f.burner));
  dial(369,450,30,'RPM','PERCENT',11,10,f=>f.engine*(61+39*f.throttle)+(1-f.engine)*min(20,f.ias*.06),{red:.943});
  dial(369,517,30,'FTIT','°C × 100',10,1,f=>f.engine*(4.1+4.18*f.throttle+.81*f.burner),{red:.92});

  // Recessed gear lever, three down-lock lights and mechanical safety catch.
  plate(-369,344,8,67,104,0x2d3438);
  mark('LANDING',-369,303,8.36,4.9,34);
  mark('GEAR',-369,311,8.36,4.9,26);
  for(const [x,y] of [[-369,322],[-388,336],[-350,336]]){
    disk(x,y,11,6.3,3.2,black,steel,14);
    panelUV(x,y,11.26,9.8,9.8,[334,828,48,48],a.phosphor,true);
    disk(x,y,12.4,4.9,.94,0x9bba97,glass,12,.86);
  }
  block(-369,364,10,9,47,4,shadow);
  mark('UP',-351,352,8.3,4.6);mark('DN',-351,381,8.3,4.6);
  box(-386,360,10.5,8.8,19,2.3,0xb9ad75);
  for(const p of [-6,0,6])box(-386,360+p,10.89,9.5,2.5,.5,black,paint,-.4);
  const lever=new T.Group();
  lever.position.copy(V(-369,364,10));deck.add(lever);
  const bar=new T.Mesh(new T.BoxGeometry(5.5,5.5,28),new T.MeshStandardMaterial({color:bare,metalness:.68,roughness:.37}));
  bar.name='Gear lever';bar.position.z=14;lever.add(bar);
  const handle=new T.Mesh(new T.CylinderGeometry(9.1,9.1,10,20).rotateZ(PI*.5),
    new T.MeshStandardMaterial({color:0x972813,roughness:.31,emissive:0xff2504}));
  handle.name='Gear handle';handle.position.z=28;lever.add(handle);
  motions.push(f=>{
    lever.rotation.x=(f.gear-.5)*1.48;
    handle.material.emissiveIntensity=f.gear>0&&f.gear<1?1:.025;
  });
  plate(-369,435,7,66,69);
  for(const j of sides){
    const x=-369+j*15;
    toggle(x,429,7,j);
    mark(j<0?'HOOK':'ALT',x,414,7.3,4.15,22);
    mark(j<0?'UP':'RESET',x,443,7.3,3.6,23);
  }
  mark('BRAKES',-369,454,7.3,4.48,27);
  plate(-369,510,7,66,72,seal);
  knob(-369,504,7,13,1.8,'LIGHTS');
  mark('LDG',-369,482,7.3,4.6,25);
  for(const s of sides)key(-369+s*12,533,7,17,9,s<0?'ON':'OFF');

  // Lower pedestal seen looking down between the rudder-pedal cutouts.
  plate(0,580,6,175,112,0x2f383a);
  mark('FUEL QTY SEL',-46,536,6.35,4.8,53);
  knob(-46,569,6,16.6,2.83,'NORM');
  for(const [i,t] of ['TEST','RSVR','INT','EXT','CTR'].entries()){
    const u=(i-2)*.78;
    mark(t,-46+28*sin(u),570-23*cos(u),6.35,3.66,14);
  }
  for(const [i,t] of ['UHF','BOTH','MAIN'].entries()){
    const x=15+26*i;
    mark(t,x,537,6.35,4.43,21);
    toggle(x,550,6,i===1?-1:1);
    key(x,581,6,17,16,['A','B','C'][i]);
    key(x,604,6,17,16,['1','2','3'][i]);
  }
  toggle(-52,618,6);toggle(-24,618,6,-1);
  mark('NORM',-52,604,6.35,3.95,24);mark('TEST',-24,604,6.35,3.95,21);
  plate(0,686,8,175,92,0x252e32);
  mark('AVIONICS',0,650,8.35,5.66,53);
  for(let j=0;j<11;j++)for(let k=0;k<4;k++){
    const x=(j-5)*13.33,y=663+17*k;
    disk(x,y,9.55,5.33,1.91,black,rubber,12);
    disk(x,y,13.8,4.29,4.5,j===7&&k===2?0x96472a:iron,paint,10,.83);
  }
  // Hooded, three-lamp indexers on either side of the HUD combiner.
  for(const s of sides)for(let i=0;i<3;i++){
    const x=173*s,y=139+i*12;
    panelUV(x,y,26.4,9.6,9.6,[400+52*(i+(s>0?3:0)),828,48,48],a.phosphor,true);
    disk(x,y,27.5,4.8,.94,0x96aa98,glass,16,.88);
  }
  return (f,m)=>{for(const move of motions)move(f,m)};
}

// The MFDs, DED, warning receiver, digital drums and indicator lamps all use
// one dynamic texture. Keep the instruments legible across weather and exposure.
function screens(a,f,m){
  const c=a.scopes;
  const home={x:2000,z:0},t=m.target||home;
  const x=t.x-f.pos.x,z=f.pos.z-t.z;
  const range=Math.hypot(x,z)/NM,bearing=atan2(x,z);
  const lit='#9bff93',dim='#3d936e';
  const text=(s,x,y,size,col=lit,align='center')=>{
    c.font='500 '+size+'px Mono, Menlo, monospace';c.fillStyle=col;
    c.textAlign=align;c.textBaseline='middle';c.fillText(s,x,y);
  };
  const bg=(x,y,w,h,c1='#041811')=>{c.fillStyle=c1;c.fillRect(x,y,w,h)};
  const circ=(x,y,r,col,w=3)=>{
    c.beginPath();c.arc(x,y,r,0,tau);c.strokeStyle=col;c.lineWidth=w;c.stroke();
  };
  const pad=v=>String(Math.floor(v)).padStart(2,'0');
  const time=pad(f.time/3600)+':'+pad(f.time/60%60)+':'+pad(f.time%60);
  drawMFD(c,f,m,-1,8,8,480);drawMFD(c,f,m,1,520,8,480);
  bg(7,511,502,176);
  text('UHF  305.00',22,539,34,lit,'left');
  text(m.target?'STPT '+pad(m.index+1):'HOME',477,539,34,lit,'right');
  text('VHF  127.10',22,582,34,lit,'left');
  text(time,493,582,33,lit,'right');
  text(Number.isFinite(f.fuel)?'FUEL '+Math.ceil(f.fuel)+'KG':'M1   73X',22,622,30,f.fuel<400?'#ffd382':lit,'left');
  text('BRG  '+headingText(bearing),493,622,30,lit,'right');
  text('INS  NAV',22,661,30,lit,'left');
  text(range.toFixed(1)+' NM',493,661,30,lit,'right');
  for(let p=512;p<686;p+=5)bg(8,p,500,1,'#030f1034');

  c.save();c.translate(670,656);
  bg(-146,-146,292,292,'#041613');
  for(const r of [30,86,133])circ(0,0,r,r===30?lit:dim,r===133?4:2);
  for(let i=0;i<36;i++){
    c.save();c.rotate(i*10*RAD);
    bg(-1.7,-133,3.4,i%9===0?28:i%3===0?18:8,i%3===0?lit:dim);
    c.restore();
  }
  bg(-14,-2,28,4,lit);bg(-2,-14,4,23,lit);bg(-7,9,14,3,lit);
  if(m.id===3&&m.target){
    const u=bearing-f.heading,d=clamp(range/8)*70+44;
    const xx=d*sin(u),yy=-d*cos(u);
    text('16',xx,yy,25,lit);
    if(m.lock)c.strokeRect(xx-21,yy-17,42,34);
  }
  c.restore();

  const warn=!!(m.warning||f.losses),blink=f.time%1<.69;
  const lights=[
    [512,82,'MASTER','CAUTION',warn&&blink,'#ffba35'],
    [594,56,'ENGINE','',f.flameout||f.dry,'#ff5534'],
    [650,56,'STALL','',f.stall>.23,'#ff7d3a'],
    [706,48,'PULL UP','',m.warning==='PULL UP','#ff5953']
  ];
  for(const [y,h,t,sub,on,col] of lights){
    bg(841,y,150,h,on?col:'#131919');
    text(t,916,y+h*(sub?.315:.5),h<50?24:28,on?'#2a1811':'#989885');
    if(sub)text(sub,916,y+h*.69,28,on?'#2a1811':'#999985');
  }
  bg(10,826,310,52,'#081011');
  text(String(round(max(0,f.alt*FT))).padStart(5,'0'),99,852,43,'#f2e6cc');
  text(headingText(f.heading),257,852,43,'#f2e6cc');
  bg(333,827,50,50,f.gear>.999?'#52fb97':'#0c1e17');
  circ(358,852,15,f.gear>.999?'#c9ff94':'#1d462d',3);
  for(let i=0;i<6;i++){
    const u=400+i*52;
    const active=i<3&&f.gear>.5&&!f.grounded&&i===(f.ias<148?0:f.ias>176?2:1);
    bg(u-1,827,50,50,'#07130f');
    const col=active?['#ff4c34','#7dff8b','#ffcb51'][i]:'#345040';
    if(i===1)circ(u+24,852,16,col,7);
    else if(i<3){
      const p=i===0?-1:1;
      c.strokeStyle=col;c.lineWidth=8;c.beginPath();
      c.moveTo(u+6,852+p*9);c.lineTo(u+24,852-p*10);c.lineTo(u+42,852+p*9);c.stroke();
    }else text(['R','N','D'][i-3],u+24,852,37,col);
  }
  a.phosphor.map.needsUpdate=true;
}

export function createPanel(){
  const group=new T.Group(),deck=new T.Group();
  group.name='F-16C front instrument panel';group.scale.setScalar(.001);
  deck.position.z=-737;deck.rotation.x=-.19;group.add(deck);
  const a=workshop(deck),h=hardware(a);
  structure(a,h);optics(a,h);keypad(a,h);displays(a,h);
  const move=instruments(deck,a,h),display=projector(deck);
  a.finish();
  const sensor=new T.Mesh(new T.PlaneGeometry(135,135),a.phosphor);
  sensor.position.set(-235,-391,13.52);sensor.visible=false;deck.add(sensor);
  let last=-1,flight=null;
  function update(dt,f,m={},w={},camera){
    move(f,m);display(f,m,w,camera);
    sensor.visible=!!m.scope;
    if(sensor.visible)sensor.material=m.scope;
    a.print.emissiveIntensity=.18+.12*(w.storm||0)+.045*(w.gold||0);
    if(f!==flight||f.time<last||f.time-last>=1/20){
      screens(a,f,m);last=f.time;flight=f;
    }
  }
  return {group,update};
}
