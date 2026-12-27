import * as T from './three.module.js';
import {routes,berths,ferryPose,ferryHull,hullStations,channel,gantries,pierRows,containerTiers,
  lighthouseSites,windSites,rotorAngle} from './vessels.js';
import {breakable} from './shipwreck.js';
import {settlements} from './settlements.js';
import {expressway} from './gateway.js';
import {roads,lanes,roadCurve,belowRunway,tracks,streetPlan} from './roads.js';
export {roads};
import {span} from './landmarks.js';
export {landmarks} from './landmarks.js';

const V=(...a)=>new T.Vector3(...a);
const tau=2*Math.PI;
const up=V(0,1,0);
const white=0xdededa, red=0xbd322c, slate=0x484d50, glass=0x264056, cream=0xc7bca7;

// Bake each group of static parts into one mesh. At low altitude, colour
// changes on the sides of the ferries and piers add a sense of scale.
function parts(){
  const pos=[],rgb=[];
  const cube=new T.BoxGeometry(1,1,1);
  const p=V(),col=new T.Color();
  function add(geometry,x,y,z,c,sx=1,sy=1,sz=1,q=null){
    const {position}=geometry.attributes;
    col.setHex(c);
    for(let i=0;i<geometry.index.count;i++){
      p.fromBufferAttribute(position,geometry.index.getX(i));
      p.set(p.x*sx,p.y*sy,p.z*sz);
      if(q)p.applyQuaternion(q);
      pos.push(p.x+x,p.y+y,p.z+z);
      rgb.push(col.r,col.g,col.b);
    }
  }
  function box(x,y,z,sx,sy,sz,c,angle=0){
    add(cube,x,y,z,c,sx,sy,sz,angle?new T.Quaternion().setFromAxisAngle(up,angle):null);
  }
  function pole(x,y,z,bottom,top,h,c,n=10){
    add(new T.CylinderGeometry(top,bottom,h,n),x,y+h*.5,z,c);
  }
  function beam(a,b,w,d,c){
    const v=b.clone().sub(a),l=v.length();
    const rot=new T.Quaternion().setFromUnitVectors(up,v.normalize());
    add(cube,(a.x+b.x)*.5,(a.y+b.y)*.5,(a.z+b.z)*.5,c,w,l,d,rot);
  }
  function triangle(a,b,c,color){
    col.setHex(color);
    for(const v of [a,b,c]){
      pos.push(...v);
      rgb.push(col.r,col.g,col.b);
    }
  }
  function quad(a,b,c,d,color){
    triangle(a,b,c,color);triangle(a,c,d,color);
  }
  // Flush deck and roof details only need their exposed face.
  function plate(x,y,z,w,d,color){
    const l=x-w/2,r=x+w/2,u=z-d/2,v=z+d/2;
    quad([l,y,u],[l,y,v],[r,y,v],[r,y,u],color);
  }
  function geometry(){
    const g=new T.BufferGeometry();
    g.setAttribute('position',new T.Float32BufferAttribute(pos,3));
    g.setAttribute('color',new T.Float32BufferAttribute(rgb,3));
    g.computeVertexNormals();
    return g;
  }
  return {box,pole,beam,triangle,quad,plate,geometry};
}

function ferry(index){
  const {box,pole,quad,plate,geometry}=parts();
  const [navy,trim,deck]=[
    [0x1e394a,red,0x747574],[0x234741,0xdf9e38,0x6b7772],[0x5d2924,0x314653,0x78736b]
  ][index];
  const hull=ferryHull;
  for(const side of [-1,1]){
    for(let i=1;i<hull.length;i++){
      const [a,l]=hull[i-1],[b,r]=hull[i];
      const topA=8+Math.max(0,-a-49)*.14,topB=8+Math.max(0,-b-49)*.14;
      for(const [lo,hi,c] of [[-3,.53,0x742b23],[.53,1.12,0x1d262c],
        [1.12,6,navy],[6,7.1,trim],[7.1,8,white]]){
        const p=[l*side,lo,a],q=[r*side,lo,b];
        const s=[l*side,hi===8?topA:hi,a],t=[r*side,hi===8?topB:hi,b];
        if(side>0)quad(p,s,t,q,c);else quad(q,t,s,p,c);
      }
    }
  }
  for(let i=1;i<hull.length;i++){
    const [a,l]=hull[i-1],[b,r]=hull[i];
    const u=8+Math.max(0,-a-49)*.14,v=8+Math.max(0,-b-49)*.14;
    quad([-l,u,a],[-r,v,b],[r,v,b],[l,u,a],deck);
  }
  box(0,4,-69,1.2,13.5,.16,navy);
  box(0,4.6,62.8,16.7,7,.6,navy);
  box(0,11.8,3,19.8,8,87,white);
  // Bow and stern watertight doors at deck level, tinted salons above.
  // A single fascia shades the upper panes underneath the overhang.
  for(const end of [-1,1]){
    const z=3+end*43.5;
    const panel=(x,y,w,h,offset,c)=>{
      const front=z+end*offset,l=x-end*w*.5,r=x+end*w*.5;
      quad([l,y,front],[r,y,front],[r,y+h,front],[l,y+h,front],c);
    };
    panel(0,8,19.78,.54,.06,navy);
    panel(0,12.26,19.79,2.62,.05,0xa4aeb0);
    for(let i=-4;i<=4;i++){
      panel(i*2.1,12.56,1.83,1.85,.11,glass);
      if(Math.abs(i)>2)panel(i*2.1,9.57,1.74,1.32,.12,glass);
    }
    box(0,14.98,z+end*.27,19.83,.21,.66,cream);
    panel(0,8.05,8.2,3.85,.14,0x303b3e);
    for(const s of [-1,1]){
      panel(1.91*s,8.08,3.69,3.59,.19,0x687579);
      panel(1.91*s,10.07,2.72,.63,.24,glass);
      panel(1.91*s,8.35,3.66,.28,.24,0xe0b353);
      box(4.66*s,10.24,z+end*.19,.28,4.44,.43,cream);
    }
    plate(0,8.04,z+end*1.42,9.93,2.8,0x535757);
    plate(0,8.11,z+end*2.79,9.94,.19,0xd4ad58);
  }
  for(const s of [-1,1]){
    for(let i=0;i<22;i++)for(const y of [10,13.6]){
      const x=10*s,z=-36+3.72*i,a=z-1.43*s,b=z+1.43*s;
      quad([x,y-.71,a],[x,y+.71,a],[x,y+.71,b],[x,y-.71,b],glass);
    }
    box(10*s,8.6,3,.2,.6,86,navy);
    // Enclosed rescue launches hang outboard in paired davits. Only
    // model the visible side and lid, as the inner wall is flush.
    for(let i=0;i<4;i++){
      const center=i*14-14;
      const point=(r,y,d)=>[s*(9.91+r),y,center+d];
      const frames=[[-4.48,.15],[-3.2,1.51],[2.89,1.51],[4.36,.58]];
      for(let n=1;n<frames.length;n++){
        const [a,r]=frames[n-1],[b,t]=frames[n];
        const skin=(lo,hi,q,w,c)=>quad(point(r*q,lo,a),point(r*w,hi,a),point(t*w,hi,b),point(t*q,lo,b),c);
        skin(13.49,14.48,.31,1,0xb23916);
        skin(14.48,14.7,1,1,0xecdbb6);
        skin(14.7,15.75,1,.71,0xe96718);
        quad(point(0,15.75,a),point(r*.71,15.75,a),point(t*.71,15.75,b),point(0,15.75,b),0xf4801d);
      }
      for(const d of [-2.44,2.44])box(s*10.47,16.04,center+d,2.38,.28,.31,white);
      plate(10.34*s,15.8,center,.58,2.56,cream);
    }
    for(const x of [2,6.1]){
      box(x*s,18.86,25,3.6,1,10,slate);
      for(let i=0;i<5;i++)plate(x*s,19.42,21+i*2,3,1.25,0x969792);
    }
    // Foredeck windlasses and anchor chains, then the covered promenade.
    pole(s*4.4,8.18,-52,1.42,1.42,1.31,slate,7);
    box(s*4.4,8.22,-47,1.67,.51,9,cream);
    box(s*8.4,18,-13,.31,1.34,26,glass);
    for(let i=0;i<7;i++)box(s*8.59,18,-25+i*4,.22,1.5,.38,white);
    for(let i=0;i<4;i++){
      box(s*4.3,19.64,-22+i*6.2,5.2,.63,4.55,0xb4b7b8);
      plate(s*4.3,20.02,-22+i*6.2,4.3,3.74,glass);
    }
    pole(s*2.14,28,16,1.36,1.36,.81,0x222935,7);
    box(s*8,8.6,54,.42,1.2,13,white);
    box(s*4.5,8.52,54,3.7,1.1,8.8,0x72868c);
    for(let i=0;i<4;i++)plate(s*4.5,9.17,51+i*2.15,3.1,.87,white);
  }
  box(0,16,1,21,.9,84,cream);
  box(0,17.8,-19,16.8,3.1,41,white);
  box(0,19.4,-34,22.2,.8,13,white);
  // Splayed glass panels with chamfered forward corners. Lean the
  // glass outward at its head and carry the brow over the bridge wings.
  const wall=[[-9.86,-28],[-9.86,-37.26],[-7.86,-39.68],[7.86,-39.68],[9.86,-37.26],[9.86,-28]];
  const pane=(i,top)=>[wall[i][0]+(top?.46*Math.sign(wall[i][0]):0),top?22.04:19.78,wall[i][1]-(top?.4:0)];
  for(let j=0;j<wall.length;j++){
    const next=(j+1)%wall.length;
    quad(pane(j,0),pane(j,1),pane(next,1),pane(next,0),j===2?0x1b2b34:glass);
  }
  box(0,22.2,-34,22.5,.35,12.8,white);
  for(let i=-4;i<=4;i++){
    const x=i*1.96;
    quad([x-.082,19.77,-39.73],[x-.082,22.04,-40.14],[x+.082,22.04,-40.14],[x+.082,19.77,-39.73],cream);
  }
  box(0,17.4,24,16,2,26,white);
  // The stern lounge has an outside observation terrace. Keep the
  // working door apron below clear for the vehicle crew.
  plate(0,18.47,33.7,15.82,6.53,0x9d8972);
  box(0,19.38,36.84,15.64,.14,.17,cream);
  for(const x of [-7.7,-3.9,0,3.9,7.7])box(x,18.97,36.84,.16,1.1,.17,cream);
  for(const s of [-1,1]){
    box(7.67*s,19.35,33.53,.18,.16,6.6,cream);
    box(5.36*s,18.84,32.23,3.86,.6,.91,cream);
    box(5.36*s,19.34,31.89,3.86,.41,.26,cream);
    box(5.54*s,19.03,30.36,3.33,1.17,.45,slate);
  }
  box(0,21,16,8,9,9,navy);
  box(0,26,16,8.6,2,9.6,trim);
  box(0,27.5,16,8.8,1.12,9.9,slate);
  pole(0,22.2,-33,.56,.24,9,white);
  box(0,28,-33,6.9,.36,.5,white);
  box(0,31,-33,4.7,.36,.5,white);
  pole(0,8,53,.38,.16,15,slate);
  box(0,20.7,53,4,.28,.36,white);
  return geometry();
}

// Share one close-detail mesh across all sailings. Hairline details use
// single faces so the far hull and its fracture meshes stay inexpensive.
function ferryFittings(){
  const {box,beam,pole,plate,quad,geometry}=parts();
  const black=0x283237;
  for(const sign of [-1,1]){
    const S=(x,y,z)=>V(x*sign,y,z);
    // Two rails trace the sheer of the foredeck above the anchor gear.
    for(let i=1;i<=3;i++){
      const [a,l]=ferryHull[i-1],[b,r]=ferryHull[i];
      const u=8+Math.max(0,-a-49)*.14,v=8+Math.max(0,-b-49)*.14;
      for(const h of [.52,1.04])beam(S(l,u+h,a),S(r,v+h,b),.084,.084,cream);
      for(let j=0;j<3;j++){
        const x=l+(r-l)*j/3,y=u+(v-u)*j/3,z=a+(b-a)*j/3;
        box(x*sign,y+.49,z,.08,1.09,.08,cream);
      }
    }
    beam(S(4.4,9.53,-52),S(3.15,9.81,-59),.27,.32,black);
    pole(sign*3.15,9.29,-59,.64,.61,.58,black,7);
    // Life raft canisters, bridge lookouts, side running lights and
    // weather radar under the mast crossbar.
    for(let j=0;j<4;j++){
      const z=-35+j*2;
      pole(sign*5.52,22.38,z,.6,.56,.84,cream,7);
      plate(sign*5.52,23.25,z,.18,1.08,slate);
    }
    pole(sign*2.63,22.38,-33,.88,.88,.83,slate,8);
    pole(sign*2.63,23.21,-33,.98,.55,1.63,white,8);
    box(sign*10.73,22.64,-37,.65,.52,1.52,sign>0?0x36b882:0xe03525);
    for(let j=0;j<4;j++){
      const z=-36+2.5*j;
      beam(S(9.87,19.8,z),S(10.34,22,z-.4),.165,.16,white);
    }
    for(let j=0;j<11;j++){
      const z=-37.7+7.95*j;
      quad([sign*10.01,10.91,z],[sign*10.01,11.38,z],[sign*10.01,11.38,z+6.7],[sign*10.01,10.91,z+6.7],0xacb3b3);
    }
    // Aft loading door, chevrons and parking lines.
    box(3.26*sign,4.42,63.15,6.4,5.82,.18,0x404749);
    for(let j=0;j<6;j++)box(3.26*sign,2.2+j*.86,63.32,6.01,.13,.18,0x757a75);
    for(let j=0;j<5;j++)plate(1.85*sign,8.14,48+j*3,.21,1.8,0xe0bc5a);
    for(let j=0;j<6;j++){
      const x=sign*4.1,y=18.5+j*1.22;
      quad([x,y,12.3],[x,y+.79,12.3],[x,y+.79,19.72],[x,y,19.72],black);
    }
    // Side returns of the bridge brow, rigging and painted aft coamings.
    beam(S(2.81,22.39,-38.53),S(.18,30.88,-33),.078,.078,slate);
    beam(S(3.86,22.38,-28.54),S(.18,30.88,-33),.078,.078,slate);
    beam(S(7.34,8.99,59.84),S(.2,20.75,53),.082,.082,slate);
    for(let j=0;j<4;j++){
      const x=(1.05+j*2.03)*sign;
      quad([x-.83,17.23,-39.56],[x-.83,18.51,-39.56],[x+.83,18.51,-39.56],[x+.83,17.23,-39.56],glass);
    }
    for(let j=0;j<7;j++){
      const z=-21+j*9.15;
      quad([sign*11.74,4,z],[sign*11.74,5.1,z],[sign*11.74,5.1,z+1.57],[sign*11.74,4,z+1.57],0x111e24);
    }
  }
  return geometry();
}

function lighthouses(terrain,sites){
  const {box,pole,beam,geometry}=parts();
  for(const [x,z] of sites){
    const y=terrain(x,z)+3;
    pole(x,y-12,z,10,9,13,slate,12);
    for(let i=0;i<4;i++){
      pole(x,y+i*8,z,6-i*.6,5.4-i*.6,8,i%2?white:red,14);
    }
    pole(x,y+31,z,5,5,1.4,slate,14);
    pole(x,y+32,z,3.3,3.3,4,0xf3d897);
    pole(x,y+36,z,4,.4,2.5,red);
    pole(x,y+38,z,.32,.08,4,slate);
    // Lantern framing and the outside gallery project a readable
    // silhouette even when the lamp is turned away.
    for(let j=0;j<10;j++){
      const a=j*tau/10,b=(j+1)*tau/10;
      const rail=t=>V(x+4.75*Math.cos(t),y+33.6,z+4.75*Math.sin(t));
      box(x+3.23*Math.cos(a),y+34,z+3.23*Math.sin(a),.28,4,.28,slate);
      box(x+4.75*Math.cos(a),y+33,z+4.75*Math.sin(a),.15,1.2,.15,slate);
      beam(rail(a),rail(b),.14,.14,slate);
    }
    for(const side of [-1,1])for(let i=1;i<4;i++){
      box(x+side*(5.85-i*.6),y+i*8,z,1.2,2,1.1,glass);
    }
  }
  // Channel markers share the lighthouse draw and flash pass. Red port
  // cans and green starboard cones differ in shape as well as hue.
  for(const [x,z,side] of channel){
    const color=side<0?0xd32e24:0x12814a;
    pole(x,-1.63,z,.83,1.36,1.78,slate,8);
    pole(x,.15,z,1.36,1.36,.72,color,8);
    pole(x,.87,z,1.36,.73,.59,color,8);
    pole(x,1.46,z,.32,.23,2.48,white,6);
    for(const sign of [-1,1]){
      beam(V(x+.99*sign,.87,z),V(x+.2*sign,3.71,z),.13,.13,color);
      beam(V(x,.87,z+.99*sign),V(x,3.71,z+.2*sign),.13,.13,color);
    }
    pole(x,3.63,z,.72,side<0?.72:.11,1.13,color,7);
    pole(x,4.76,z,.21,.21,.32,white,6);
  }
  return geometry();
}

export function streetMap(){
  // Store distance to pavement instead of drawing floating geometry over
  // the terrain. All levels of detail read the same road boundaries.
  const w=2048,h=4096,pixels=new Uint8Array(2*w*h);
  const point=V();
  for(const line of [...roads,...lanes,expressway]){
    if(line===span)continue;
    const local=lanes.includes(line),track=tracks.includes(line);
    const spline=roadCurve(line);
    const n=Math.ceil(spline.getLength()*.5);
    for(let i=0;i<=n;i++){
      spline.getPointAt(i/n,point);
      if(belowRunway(point.x,point.z))continue;
      const x=(point.x+4100)/5-.5,z=(point.z+11800)/5-.5;
      for(let j=Math.floor(z)-4;j<=z+4;j++)for(let k=Math.floor(x)-4;k<=x+4;k++){
        const d=Math.sqrt((j-z)**2+(k-x)**2);
        pixels[2*(j*w+k)]=Math.max(pixels[2*(j*w+k)],255*(track?.62-.38*d:local?.75-.29*d:line===expressway?1-.19*d:1-.25*d));
      }
    }
  }
  const map=new T.DataTexture(pixels,w,h,T.RGFormat);
  map.minFilter=T.LinearMipMapLinearFilter;map.magFilter=T.LinearFilter;
  map.generateMipmaps=map.needsUpdate=true;
  return map;
}

// A coaster unloading alongside the gantry and two shorter harbour craft.
// Hull stations run from bow to transom.
function alongside({box,beam,plate,quad,pole},x,z,length,width,height,color){
  const stations=hullStations;
  const point=(i,s,y)=>[x+stations[i][0]*length,y,z+s*stations[i][1]*width*.5];
  for(let i=1;i<stations.length;i++){
    for(const s of [-1,1]){
      const a=s<0?i:i-1,b=s<0?i-1:i;
      for(const [y,h,c] of [[-2,.45,red],[.45,height-.32,color],[height-.32,height,cream]])
        quad(point(a,s,y),point(b,s,y),point(b,s,h),point(a,s,h),c);
    }
    quad(point(i-1,-1,height),point(i-1,1,height),point(i,1,height),point(i,-1,height),0x696d69);
  }
  for(const s of [-1,1]){
    const i=s>0?stations.length-1:0;
    quad(point(i,s,-2),point(i,-s,-2),point(i,-s,height),point(i,s,height),color);
  }
  const large=length>50,b=large?x+length-12:x+length*.39,w=large?11:6;
  const h=height+(large?6:2.4);
  box(b,(height+h)*.5,z,w,h-height,width*.67,white);
  box(b-.37,h+1.08,z,w*.93,2.22,width*.85,glass);
  box(b-.37,h+2.3,z,w*.98,.42,width*.91,white);
  for(const s of [-1,1]){
    box(b,h-1,z+s*width*.338,w*.8,.71,.17,glass);
    box(b-w*.465-.4,h+1,z+s*width*.22,.16,2.15,.28,white);
    beam(V(x+length*.24,height,z+s*width*.47),V(x+length*.24,height+1.1,z+s*width*.47),.43,.43,slate);
    for(let i=-2;i<=2;i++){
      const dx=b+w*.173*i;
      box(dx,h+1.13,z+s*width*.427,.12,2.14,.17,cream);
    }
    pole(b+s*w*.26,h+2.46,z+.19*width,.48,.35,1.04,cream,8);
    box(b,h+2.67,z+s*width*.415,.88,.44,.44,s>0?red:0x009953);
    const start=x+length*.22;
    box(start,height+.31,z+s*width*.2,.94,.6,.98,slate);
    pole(start,height+.6,z+s*width*.2,.52,.51,.41,cream,8);
  }
  box(b,h+5.2,z,.56,5.6,.56,cream);
  box(b,h+7.41,z,.86,.52,4.7,white);
  box(b+w*.73,h-1,z,w*.32,h-height+2,width*.4,color);
  box(b+w*.73,h+1,z,w*.34,1.24,width*.43,slate);
  plate(x+length*.12,height+.08,z,length*.057,width*.44,cream);
  if(!large){
    // Stern towing winch, rubber belting and a safety orange A-frame.
    box(x+length*.72,height+.82,z,2.5,1.64,4.4,slate);
    for(const s of [-1,1]){
      box(x+length*.57,height-.9,z+s*width*.50,length*.59,.62,.64,0x24292d);
      beam(V(x+length*.73,height,z+s*3),V(x+length*.9,height+5,z+s*3),.54,.56,0xd27933);
      // Large cylindrical fenders on the working sides of each tug.
      for(let j=0;j<5;j++)pole(x+length*(.32+j*.12),height-2.1,z+s*width*.48,.58,.58,2.15,0x1d2428,7);
      beam(V(x+length*.72,height+1.6,z+s*1.2),V(x+length*.9,height+4.9,z+s*1.2),.13,.13,slate);
    }
    box(x+length*.9,height+5,z,.62,.61,6.52,0xd27933);
  }else{
    for(const s of [-1,1]){
      box(x+length*.53,height+.99,z+s*7.86,61,.15,.15,cream);
      for(let i=0;i<15;i++)box(x+length*.53+i*4.31-30,height+.52,z+s*7.86,.14,1,.14,cream);
      box(b+7.9,h+1.75,z+s*1.66,2.6,.31,1.68,0x24282c);
      box(b-3.11,height+4.2,z+s*6.36,3.74,.42,1.91,cream);
      box(b-3.11,height+5,z+s*6.36,3.25,1.33,1.49,0xee7129);
    }
  }
}

function harbor(ground,berth){
  const mesh=parts(),{box,beam,plate,geometry}=mesh;
  const orange=0xe19636;
  const freight=[0x955343,0x38637f,0xb3b2a7,0x9e402f,0x44736b,0xcd8839,0x445169];
  // Stagger the stacks, leaving aisles between bays and a visible roof lip.
  function containers(x,y,z,bays,rows,seed,{box,plate}=mesh){
    for(let i=0;i<bays;i++)for(let j=0;j<rows;j++){
      const a=x+i*12.6,b=z+(j-(rows-1)/2)*2.73,k=seed+11*i+17*j;
      const tiers=containerTiers(i,j,seed);
      for(let n=0;n<tiers;n++)
        box(a,y+1.3+n*2.6,b,12.15,2.6,2.48,freight[(k+2*n+i*j)%freight.length]);
      for(const s of [-1,1])plate(a+s*5.73,y+tiers*2.6+.052,b,.28,2.34,0x8e8f87);
    }
  }
  // The quays meet the shoreline on the west side of the airfield.
  box(1035,1.2,1260,72,4,380,0x78766e);
  box(996,1.12,1230,21,4.27,96,0x64635d);
  for(const x of [991,1011])plate(x,3.56,1230,.86,94,slate);
  for(const z of pierRows){
    box(937,2,z,150,3,22,0x99968b);
    plate(936,3.55,z,144,8.1,0x757570);
    for(const side of [-1,1]){
      plate(937,3.59,z+side*4.21,146,.37,0xd2c397);
      box(871,4,z+side*10,17,1,.86,orange);
    }
    for(let i=0;i<8;i++)for(const side of [-1,1]){
      const x=867+i*18;
      box(x,.05,z+side*10.51,2,8.1,2,slate);
      plate(x,4.14,z+side*10.51,1.75,1.38,orange);
      plate(x+7,3.64,z+side*7.69,.22,5.8,0x686965);
    }
  }
  // Bake each moored hull and its cargo about the keel, independently of
  // the pier. Rotate local -Z to face west when placing it in the harbour.
  for(const [x,z,length,width,height,color] of berths){
    const hull=parts();
    alongside(hull,-length/2,0,length,width,height,color);
    if(length>50)containers(27-length/2,height,0,5,5,7,hull);
    berth(hull.geometry().rotateY(-Math.PI/2),x+length/2,z,length,width,height);
  }
  containers(919,3.5,1093,4,2,3);
  containers(898,3.5,1227,3,2,23);
  containers(954,3.5,1213,2,2,14);
  containers(1020,3.2,1425,4,4,11);
  containers(1024,3.2,1084,3,3,2);
  // Road through the terminal and striped loading bays outside each shed.
  plate(1018,3.26,1259,9,326,0x595d5c);
  for(let i=0;i<29;i++)plate(1018,3.32,1101+11*i,.32,5.3,cream);
  for(const z of [1150,1310,1370]){
    box(1041,9,z,34,12,47,cream);
    box(1041,15.3,z,36,1,49,0x6a6f71);
    for(let j=-1;j<=1;j++){
      const b=z+j*13;
      box(1024,7,b,.9,7,9,slate);
      box(1022.7,10.8,b,3.7,.46,10.7,0x4f5b61);
      for(const s of [-1,1])plate(1013.2,3.34,b+s*5.4,20,.31,cream);
      box(1041,16.03,b,26,.58,3.53,0x9c9c98);
      for(let i=-2;i<=2;i++)plate(1041+4.94*i,16.36,b,4.43,2.8,0x506472);
    }
  }
  for(const z of gantries){
    for(const s of [-1,1]){
      beam(V(991,3,z+8*s),V(1001,33,z+6*s),2,2,orange);
      beam(V(1011,3,z+8*s),V(1001,33,z+6*s),2,2,orange);
    }
    box(988,32,z,79,3,8,orange);
    box(973,29,z,5.6,3.8,4.9,glass);
    box(973,27,z,6,.73,5.46,orange);
    for(const s of [-1,1]){
      box(991,3.98,z+8*s,3.41,1.43,5.93,slate);
      box(1011,3.98,z+8*s,3.41,1.43,5.93,slate);
      box(978,33.6,z+s*3.5,56,.32,.38,slate);
      beam(V(994,12,z+7.4*s),V(1008,12,z+7.4*s),1.21,1.1,orange);
      for(let j=0;j<12;j++){
        const a=950+j*6.4,b=z+s*4.08,dy=j%2?1.36:-1.36;
        beam(V(a,32+dy,b),V(a+6.4,32-dy,b),.28,.33,0x865024);
      }
      beam(V(958,30.51,z+2*s),V(958,16.1,z+.53*s),.13,.13,slate);
      beam(V(962,30.51,z+2*s),V(962,16.1,z+.53*s),.13,.13,slate);
    }
    box(1012,35,z,16,5,9,slate);
    box(997,46,z,3,25,5,orange);
    beam(V(997,56,z),V(950,33,z),1.25,1.25,orange);
    beam(V(997,56,z),V(1025,33,z),1.25,1.25,orange);
    box(960,24,z,.45,15,.45,slate);
    box(960,16,z,5,1.2,1.2,orange);
  }
  // A small service strip overlooking the harbour.
  const frontage=streetPlan();
  frontage.survey(roads[0],roadCurve(roads[0]));
  for(let i=0;i<9;i++){
    const x=1305,z=735-143*i,y=ground(x,z);
    box(x,y+3,z,42,12,74,0xaea796);
    box(x,y+9,z,44,1.2,76,i%2?0x767575:slate);
    for(let j=-1;j<=1;j++)box(x-21.2,y+4,z+j*21,1,7.6,14,0x494b4c);
    for(let j=0;j<4;j++)box(x,y+10,z+(j-1.5)*19,26,1.2,3.1,0x9fa7aa);
    // End the aprons on the east kerb, including the bend at the north
    // sheds. A rectangular slab would cover both traffic lanes here.
    for(const {quad:[,a,b]} of frontage.tiles){
      const lo=Math.max(z-41,b[1]),hi=Math.min(z+41,a[1]);
      if(lo>=hi)continue;
      const verge=v=>{
        const u=a[0]+(b[0]-a[0])*(v-a[1])/(b[1]-a[1]);
        return [u,ground(u,v)+.15,v];
      };
      mesh.quad(verge(lo),verge(hi),[x-19,y+.15,hi],[x-19,y+.15,lo],0x686866);
    }
  }
  return geometry();
}

function windFarm(){
  const mast=parts(),rotor=parts();
  const locations=[];
  for(const [x,z] of windSites){
    mast.pole(x,-4,z,8.7,7.7,14,0xc99530,8);
    mast.pole(x,10,z,6,3.6,125,white,8);
    mast.box(x,135,z,9,9,18,white);
    mast.box(x,136,z-11,4,4,5,slate);
    locations.push([x,135,z-14]);
  }
  for(let i=0;i<3;i++){
    const a=tau*i/3;
    const x=Math.sin(a),y=Math.cos(a);
    const blade=(r,w,z)=>[r*x+w*y,r*y-w*x,z];
    const spine=blade(2,0,0),tip=blade(73,3,0),thick=blade(15,4,.3),edge=blade(17,-2,-.5);
    rotor.triangle(spine,thick,edge,white);rotor.triangle(thick,tip,edge,white);
    rotor.beam(V(...spine),V(...blade(16,1,0)),2,2,white);
  }
  rotor.box(0,0,0,5,5,6,white);
  return {masts:mast.geometry(),rotor:rotor.geometry(),locations};
}

export function coast(scene,ground,uniforms,common){
  const mat=new T.ShaderMaterial({
    uniforms,vertexColors:true,side:T.DoubleSide,
    vertexShader:common+`
      varying vec3 tint;
      void main(){
        mat4 transform=modelMatrix;
        #ifdef USE_INSTANCING
          transform=modelMatrix*instanceMatrix;
        #endif
        vec3 p=(transform*vec4(position,1.)).xyz;
        vec3 n=normalize(mat3(transform)*normal);
        vec3 diffuse=ambient*(.7+.25*n.y)+sunlight*(.14+.77*max(0.,dot(n,sun)));
        vec3 lit=color*diffuse;
        // Blue glazing picks up the sky and a narrow moving glint. Bake
        // at the vertices so a close pass costs no extra texture samples.
        float glazing=smoothstep(.048,.073,color.b-color.r);
        if(glazing>0.){
          vec3 eye=normalize(cameraPosition-p);
          vec3 ray=reflect(-eye,n);
          float rim=1.-abs(dot(eye,n));
          float flash=pow(max(0.,dot(sun,ray)),37.);
          lit+=glazing*(ambient*(.066+.27*rim*rim)+sunlight*.72*flash);
        }
        tint=atmosphere(lit,p);
        gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
      }`,
    fragmentShader:`
      varying vec3 tint;
      void main(){
        gl_FragColor=vec4(tint,1.);
        #include <colorspace_fragment>
      }`
  });
  const shore=new T.Group(),turbines=new T.Group();
  shore.name='Lighthouse Point';turbines.name='Wind farms';
  scene.add(shore,turbines);
  const add=(parent,g,name)=>{
    const obj=new T.Mesh(g,mat);
    obj.name=name;
    parent.add(obj);
    return obj;
  };
  const points=lighthouseSites;
  add(shore,lighthouses(ground,points),'Lighthouses');
  const moored=[];
  add(shore,harbor(ground,(geometry,x,z,length,width,height)=>{
    const root=new T.Group();
    root.name=length>50?'Moored freighter':'Harbour tug';
    root.position.set(x,0,z);root.rotation.y=Math.PI/2;
    shore.add(root);
    const sink=breakable(root,add(root,geometry,'Hull'),length,width,height);
    moored.push({root,sink,duration:length>50?13:7});
  }),'Port and warehouses');
  const updateSettlements=settlements(scene,ground,uniforms,common,roads);
  const beacons=new T.BufferGeometry();
  const lamps=points.flatMap(([x,z])=>[x,ground(x,z)+37,z]);
  const codes=points.map(()=>0);
  for(const [x,z,side] of channel){
    lamps.push(x,5.11,z);codes.push(side);
  }
  beacons.setAttribute('position',new T.Float32BufferAttribute(lamps,3));
  beacons.setAttribute('code',new T.Float32BufferAttribute(codes,1));
  const glows=new T.Points(beacons,new T.ShaderMaterial({
    uniforms,transparent:true,depthWrite:false,blending:T.AdditiveBlending,
    vertexShader:`
      uniform float clock,fog;
      attribute float code;
      varying vec4 lamp;
      void main(){
        float d=distance(cameraPosition,position);
        bool beacon=code==0.;
        float phase=beacon?clock*1.7+position.x*.5:clock*2.55+code*.29;
        float pulse=exp(-d*fog)*(.09+.91*pow(max(.0,cos(phase)),beacon?19.:7.));
        lamp=vec4(beacon?vec3(1.,.7,.32):code<0.?vec3(1.,.08,.02):vec3(.06,1.,.35),pulse);
        // Bring the lamp in front of the glass but still depth-test it
        // against nearby docks, hills and the moving airframe.
        vec3 p=position+(cameraPosition-position)*(beacon?3.46:.24)/max(4.,d);
        gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
        gl_PointSize=clamp((beacon?34000.:6100.)/max(d,1.),1.,beacon?32.:19.);
      }`,
    fragmentShader:`
      varying vec4 lamp;
      void main(){
        float r=length(gl_PointCoord-.5);
        gl_FragColor=vec4(lamp.rgb,lamp.a*(exp(-14.*r)+.4*exp(-6.*r)));
        #include <colorspace_fragment>
      }`
  }));
  shore.add(glows);

  const {masts,rotor,locations}=windFarm();
  add(turbines,masts,'Offshore towers');
  const blades=new T.InstancedMesh(rotor,mat,locations.length);
  blades.name='Wind turbines';
  blades.frustumCulled=false;
  turbines.add(blades);
  const dummy=new T.Object3D();
  const fittings=ferryFittings();
  const boats=routes.map((route,i)=>{
    const mesh=new T.Group();
    mesh.name='Passenger ferry';scene.add(mesh);
    const sink=breakable(mesh,add(mesh,ferry(i),'Hull'),132,23.4,8,i%2?1:-1);
    const near=add(mesh,fittings,'Ferry deck equipment');
    return {mesh,near,sink,route,pose:{}};
  });
  return (camera,time,weather)=>{
    const pos=camera.position;
    updateSettlements(camera,time,weather.startTime||0);
    shore.visible=Math.hypot(pos.x,pos.z+4200)<17500;
    turbines.visible=Math.min(Math.hypot(pos.x+20200,pos.z+12800),Math.hypot(pos.x+3400,pos.z-10500))<23000;
    if(turbines.visible){
      for(let i=0;i<locations.length;i++){
        dummy.position.set(...locations[i]);
        dummy.rotation.set(0,0,rotorAngle(time,i));
        dummy.updateMatrix();
        blades.setMatrixAt(i,dummy.matrix);
      }
      blades.instanceMatrix.needsUpdate=true;
    }
    const hits=scene.userData.wrecks,flightTime=time-(weather.startTime||0);
    for(let i=0;i<moored.length;i++){
      const {root,sink,duration}=moored[i];
      const age=flightTime-(hits?.[i+boats.length]??Infinity);
      uniforms.mooredShadow.value.setComponent(i,25*Math.min(1,Math.max(0,age/duration-.24)*1.7));
      root.visible=age<duration;
      if(root.visible)sink(age,duration);
    }
    for(let i=0;i<boats.length;i++){
      const {mesh,near,sink,route,pose}=boats[i];
      const age=flightTime-(hits?.[i]??Infinity);
      // An unpowered ferry coasts to rest over five seconds. Stop
      // emitting the open-water wake as soon as the engines fail.
      const drift=Math.min(5,age);
      const clock=age<0?time:time-age+drift-drift*drift/10;
      const {x,z,dx,dz,curve,speed}=ferryPose(route,clock,pose);
      mesh.position.set(x,.3*Math.sin(1.2*time+i),z);
      mesh.rotation.set(.009*Math.cos(time+.4*i),Math.atan2(-dx,-dz),.016*Math.sin(time*.86+i)*(1+(weather.storm||0)),'YXZ');
      const distance=mesh.position.distanceToSquared(pos);
      mesh.visible=age<15&&distance<14000**2;
      near.visible=age<0&&distance<1650**2;
      if(mesh.visible)sink(age,15);
      if(age>=0)uniforms.ferries.value[i].set(1e6,1e6,0,-1);
      else uniforms.ferries.value[i].set(x,z,dx,dz);
      uniforms.curve.value.setComponent(i,curve);
      uniforms.ferryPower.value.setComponent(i,age>=0?0:Math.min(1.1,speed/12));
    }
  };
}
