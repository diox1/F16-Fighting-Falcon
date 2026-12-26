// Points of interest share the same metric coordinates as the chart, road
// mask and terrain. Public roads and local streets have different widths.
import * as T from './three.module.js';
import {onStrike} from './worldDamage.js';
import {breakableSpan} from './span-damage.js';
import {track} from './ruins.js';
const {hypot,cos,sin,min,max,abs,floor,PI}=Math;
const stone=0x999891,iron=0x434e56,cream=0xe0dccb,glass=0x254156;
const brick=0x9f533c,copper=0x487b71,snow=0xdbdedc,slate=0x3e4a53;
const sides=[-1,1];
export const landmarks=[
  {name:'Old Quay',x:850,z:-1845,type:'city'},
  {name:'Vesterport',x:2210,z:4120,type:'city'},
  {name:'Lindvik',x:-2020,z:6860,type:'marina'},
  {name:'Alder Valley',x:1875,z:-4140,type:'farm'},
  {name:'Skala Bridge',x:1850,z:-7000,type:'bridge'},
  {name:'Haldor Observatory',x:7100,z:850,type:'observatory'}
];
export const span=[[1100,-7550],[2600,-6450]];
export const highways=[
  [[2525,-5950],[2630,-6090],[2710,-6240],[2700,-6350],[2660,-6406],[2600,-6450]],
  [[1100,-7550],[1040,-7594],[1000,-7630],[975,-7718],[1010,-7824],[1080,-7854],
    [1145,-7792],[1215,-7800],[1265,-7870],[1325,-7940],[1380,-7960],[1440,-7934]],
  [[2400,3975],[2364,4100],[2340,4250],[2310,4380],[2280,4510],[2260,4650],[2240,4840],[2240,5020],[2250,5180],[2275,5360],[2260,5530],[2220,5750],[2190,6040],[2210,6260],[2210,6530],[2280,6660]],
  [[2406,3850],[2285,3760],[2120,3760],[2020,3890],[1975,4080],[1970,4235],[2010,4365],[2070,4500],[2180,4570],[2260,4650]],
  [[1500,-3740],[1675,-3850],[1890,-3950],[2055,-4180],[2040,-4400],[1925,-4600],[1750,-4760],[1600,-4949]]
];
export const avenues=[
  [[2439,3700],[2350,3540],[2435,3480],[2515,3550]],
  [[2350,3540],[2285,3760],[2250,3890],[2220,4060],[2190,4230],[2165,4380],[2180,4570]],
  [[2120,3760],[2130,3890],[2110,4060],[2075,4235],[2100,4370],[2070,4500]],
  [[2020,3890],[2130,3890],[2250,3890],[2406,3850],[2510,3820]],
  [[1975,4080],[2110,4060],[2220,4060],[2364,4100],[2470,4090],[2510,3820],[2597,3650],[2515,3550]],
  [[1970,4235],[2075,4235],[2190,4230],[2340,4250],[2440,4250],[2470,4090]],
  [[2010,4365],[2100,4370],[2165,4380],[2310,4380],[2400,4390],[2440,4250]],
  [[2070,4500],[2120,4675],[2120,4840],[2240,4840],[2380,4880],[2410,4700],[2400,4390]],
  [[2120,4675],[2260,4650],[2410,4700]],
  [[2240,5020],[2110,5090],[2040,4980],[2120,4840]],
  [[2240,5020],[2370,5060],[2380,4880]],
  [[2190,6040],[2050,5960],[2010,5800],[2110,5570],[2260,5530]],
  [[1500,-3740],[1475,-4030],[1565,-4235],[1580,-4480],[1600,-4700],[1600,-4949]],
  [[1475,-4030],[1320,-4195],[1275,-4390],[1200,-4616]],
  [[1890,-3950],[2170,-3870],[2280,-3680],[2285,-3430],[2245,-3170],[2196,-2950]],
  [[2280,-3680],[2090,-3620],[1910,-3570],[1740,-3460]],
  [[2040,-4400],[2210,-4430],[2330,-4280],[2290,-4080],[2170,-3870]]
];
export function reserved(x,z){
  return abs(x-850)<53&&abs(z+1845)<52||abs(x-2280)<62&&abs(z-4145)<65||
    abs(x-2170)<54&&abs(z-3980)<63||abs(x+2050)<55&&abs(z-6850)<89||
    farms.some(([u,v])=>abs(x-u)<63&&abs(z-v)<56);
}
export const farms=[
  [1875,-4140,.13],[2230,-3960,-.42],[2150,5685,-.18],[2300,6160,.04],
  [1450,-9400,-.25],[3550,-6950,.08],[2300,6512,.22],[2750,7550,-.26],
  [2700,3850,-.32],[2400,-5080,.17],[3075,-2002,.15],[3400,550,-.21]
];
const croftName=(x,z)=>x>3000?'East foothills':z>6800?'South headland':z>5000?'South crofts':
  z>0?'Vesterport heights':z< -6000?'North channel':'Alder Valley';
const frame=(x,y,z,c=1,s=0)=>(a,b,d)=>[x+a*c-d*s,y+b,z+a*s+d*c];
function drum(g,P,x,y,z,r,h,tint,top=r,n=10){
  const pt=(i,v,radius)=>P(x+radius*cos(i*2*PI/n),v,z+radius*sin(i*2*PI/n));
  for(let i=0;i<n;i++){
    const a=pt(i,y,r),b=pt(i+1,y,r);
    if(top>0){
      const u=pt(i,y+h,top),v=pt(i+1,y+h,top);
      g.face(tint,[a,b,v,u]);g.face(tint,[u,v,P(x,y+h,z)]);
    }else g.face(tint,[a,b,P(x,y+h,z)]);
  }
}
function gable(g,P,x,y,z,w,h,d,r,paint,roof,wall=1,base=0){
  g.solid(P,x,y,z,w,h,d,paint,wall,slate,base);
  const u=w*.5+.55,v=d*.5+.6;
  for(const k of sides){
    g.face(roof,[P(x-u,y+h-.17,z+v*k),P(x+u,y+h-.17,z+v*k),
      P(x+u,y+h+r,z),P(x-u,y+h+r,z)],3,w/3,0,d/4);
    const i=x+k*w*.5;
    g.face(paint,[P(i,y+h,z-d/2),P(i,y+h,z+d/2),P(i,y+h+r,z)]);
  }
}
// Fixed gable profiles keep the visible ridge and damage envelope together.
const barns=[[34,15,7,4.7],[28,16,5.9,4.1],[37,14,6.3,3.5],[24,13,5.4,3.1],[31,17,7.6,5.2]];
function barnFront(yard,P,w,d,h,r,i){
  const z=-d/2-.14,doors=w<30?2:3,step=w/doors;
  for(const side of sides){
    const u=side*(w/2+.03),sill=h-1.9;
    yard.face(glass,[P(u,sill,-1.35),P(u,sill,1.35),P(u,h,1.35),P(u,h,-1.35)],8);
    yard.solid(P,u,sill,0,.17,1.95,.16,cream);
    yard.solid(P,u,sill+.84,0,.17,.16,2.77,cream);
    for(let j=0;j<=doors;j++){
      const a=j*step-w/2;
      yard.face(cream,[P(a-.12,-2,side*z),P(a+.12,-2,side*z),
        P(a+.12,h,side*z),P(a-.12,h,side*z)]);
    }
  }
  for(let j=0;j<doors;j++){
    const u=(j+.5)*step-w/2,top=min(h-.64,4.65),v=z-.08;
    yard.face(i%2?0x413732:0x642d25,[P(u-3,-2,z),P(u+3,-2,z),P(u+3,top,z),P(u-3,top,z)]);
    for(const a of [-3,0,3])yard.face(cream,[P(u+a-.09,-2,v),P(u+a+.09,-2,v),
      P(u+a+.09,top,v),P(u+a-.09,top,v)]);
    yard.solid(P,u,top-.03,z,6.3,.24,.29,cream);
    for(const s of sides)for(const k of sides){
      const a=u+s*1.5,b=a-k*1.44;
      yard.face(0xc9b997,[P(b-.13,-.65,v),P(b+.13,-.65,v),
        P(a+k*1.44+.13,top,v),P(a+k*1.44-.13,top,v)]);
    }
  }
  const ridge=h+r;
  yard.solid(P,0,ridge-.08,0,w+1,.18,.45,slate);
  if(i%4!==1)for(const u of i%2?[0]:[-w*.29,w*.29]){
    yard.solid(P,u,ridge-.51,0,1.89,1.59,1.64,cream);
    yard.solid(P,u,ridge+.45,0,1.94,.55,1.7,iron,0,slate);
    yard.solid(P,u,ridge+1.04,0,2.34,.21,2,slate);
  }
}
function glasshouse(g,yard,P,x,y,z){
  // Low stone base, the glazed roof in two slopes and narrow aluminium ribs.
  g.solid(P,x,y-3,z,18,3.56,7,stone);
  g.solid(P,x,y+.56,z,18,2.14,7,0x648081,8,glass);
  for(const k of sides){
    const a=x+k*9;
    g.face(0x7e9797,[P(a,y+2.7,z-3.5),P(a,y+2.7,z+3.5),P(a,y+4,z)]);
    const pane=(u,w,h)=>[P(u,y+2.7+h,z+k*3.55),P(u+w,y+2.7+h,z+k*3.55),
      P(u+w,y+4+h,z),P(u,y+4+h,z)];
    g.face(0x799395,pane(x-9,18,0),8);
    for(let u=x-9;u<=x+9;u+=2.25){
      yard.face(cream,pane(u-.065,.13,.053));
      yard.face(cream,[P(u-.065,y+.49,z+k*3.54),P(u+.065,y+.49,z+k*3.54),
        P(u+.065,y+2.75,z+k*3.54),P(u-.065,y+2.75,z+k*3.54)]);
    }
  }
  yard.solid(P,x,y+3.96,z,18.12,.16,.23,cream);
}
// The yard and each fence follow the same survey and final approach as
// the track. Keep gate openings along the full bend into the farmyard.
function farmBoundary(P,ground,yard,trees,curve,i,w,d){
  const length=curve.getLength(),approach=[];
  for(let m=0;m<=min(100,length);m+=3)approach.push(curve.getPointAt(1-m/length));
  const corner=(u,v)=>{
    const [x,,z]=P(u,0,v);
    return [x,z,u,v];
  };
  const edge=w/2+1;
  yard.pavement((x,z)=>ground(x,z)-.038,[corner(-edge,-d/2+.2),corner(edge,-d/2+.2),
    corner(edge+1,-21),corner(-edge-1,-21)],4.75);
  for(const k of sides){
    let prev;
    for(let u=-38;u<=37;u+=5){
      const [a,,b]=P(u,0,k*34),h=ground(a,b);
      if(approach.some(p=>(p.x-a)**2+(p.z-b)**2<31)){prev=null;continue}
      const post=frame(a,h,b);
      yard.solid(post,0,-.46,0,.21,1.94,.21,0x80644b);
      if(prev)for(const y of [.54,1.06])yard.face(0xa48b69,
        [prev(0,y,0),post(0,y,0),post(0,y+.21,0),prev(0,y+.21,0)]);
      prev=post;
      if((k<0&&u<-12)||(k>0&&(u+i)%4===0)){
        const size=(k<0?5.2:8.6)+2.5*sin(u*.32+i);
        trees.push([a,h,b,size,size*.57,(u+38)/76]);
      }
    }
  }
}
function crofts({ground,zone,register,gardenTrees,stamp,tracks,roadCurve}){
  for(const [i,[x,z,r]] of farms.entries()){
    const c=cos(r),s=sin(r),y=ground(x,z)+.7,P=frame(x,y,z,c,s);
    const [g,yard]=zone(croftName(x,z));
    for(let u=-32;u<=32;u+=8)for(let v=-28;v<=28;v+=8){
      const [a,,b]=P(u,0,v);stamp(a,b,9.2,109);
    }
    const [w,d,h,rise]=barns[i%barns.length];
    farmBoundary(P,ground,yard,gardenTrees,roadCurve(tracks[i]),i,w,d);
    const barn=track(register(x,z,w,d,y+h,rise,c,s),y-5,'barn',[g,yard]);
    gable(g,P,0,-5,0,w,h+5,d,rise,[brick,0x934031,0xc8c3ac,0x916537,0x78342c][i%5],
      [0x434845,0x586363,0x7a3932,0x57534c][i%4],0);
    barnFront(yard,P,w,d,h,rise,i);
    barn();
    for(const v of i%3===2?[]:i%3===1?[0]:[-4,4]){
      const [a,,b]=P(24,0,v);
      const height=[16,11,14,12.6][i%4]+(v>0&&i!==0?2.1:0);
      const silo=track(register(a,b,7.6,7.6,y+height+2.4),y-5,'silo',[g,yard]);
      drum(g,P,24,-5,v,3.72,height+5,i%2?0x9b9d95:0xb9b7b0);
      drum(g,P,24,height,v,3.85,2.4,slate,0);
      for(let k=1;k<height;k+=3.47)drum(yard,P,24,k,v,3.81,.18,iron,3.81,10);
      silo();
    }
    const q=P(-28,0,-21),j=ground(q[0],q[2])-y+.35;
    const width=12+i%4,eaves=i%3===1?3.5:6,peak=2.65+i%3*.36;
    const cottage=track(register(q[0],q[2],width,11,y+j+eaves,peak,c,s),y+j-4,'house',[g,yard]);
    gable(g,P,-28,j-4,-21,width,eaves+4,11,peak,[cream,0x984b41,0xb19972,0xd1ccb8][i%4],
      i%3===0?brick:slate,1,j);
    yard.solid(P,-28+width*.29,j+eaves+peak-1,-20.35,.78,2.14,.89,0x725444,0,slate);
    yard.solid(P,-28,j-1.4,-27,2.63,1.44,1.16,stone);
    yard.solid(P,-28,j+2.17,-27,3.02,.19,1.59,slate);
    cottage();
    if(i%2){
      const [a,,b]=P(-23,0,22),level=ground(a,b)-y+.2;
      const shed=track(register(a,b,19,10,y+level+4.1,2.2,c,s),y+level-4,'barn',[g,yard]);
      gable(g,P,-23,level-4,22,19,8.1,10,2.2,0x807058,slate,0);
      for(let u=-29;u<=-17;u+=6)yard.solid(P,u,level-1.12,16.94,4.6,4.45,.19,0x45433b,-4);
      shed();
    }
    if(i%3===2||i===4){
      const [a,,b]=P(17,0,23),level=ground(a,b)-y+.34;
      const nursery=track(register(a,b,18,7,y+level+2.7,1.3,c,s),y+level-3,'barn',[g,yard]);
      glasshouse(g,yard,P,17,level,23);
      nursery();
    }
    // Keep harvested bales in pairs, with the headland behind them clear.
    for(let j=0;j<4+(i%3)*2;j++){
      const [a,,b]=P(9+j%4*2.5,0,12+floor(j/4)*2.4);
      drum(yard,frame(a,ground(a,b),b),0,-.19,0,.94,1.82,i%2?0xd3cfc0:0xdfbe70,.94,8);
    }
  }
}

// Dense strips of hawthorn run along selected field margins. Grade the
// two flanks independently, leaving open headlands and road crossings.
function hedge(yard,ground,previous,x,z,height,width){
  const top=[x,ground(x,z)+height,z];
  const lo=[x-width,ground(x-width,z)-.28,z],hi=[x+width,ground(x+width,z)-.28,z];
  if(previous&&previous.top[2]===z-5){
    yard.face(0x59673a,[previous.lo,lo,top,previous.top],4);
    yard.face(0x505e33,[previous.hi,hi,top,previous.top],4);
  }
  return {lo,hi,top};
}
// Farm strips are draped by the landscape shader itself. Leave small
// unploughed gaps where parcels meet and keep crops off rock faces.
export function plantCrops(data,width,ground,trees,zone){
  let seed=328131;
  const rand=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
  const parcels=[[685,-4930,2425,-2975,.96,-.28],[1840,5190,2460,6710,.991,.134]];
  for(const [x,z,r] of farms.slice(4)){
    const w=x>3000&&z<0&&z>-4000?230:320;
    parcels.push([x-w,z-w,x+w,z+w,cos(r),sin(r)]);
  }
  for(const [field,[x0,z0,x1,z1,c,s]] of parcels.entries()){
    const remote=field>1,cx=(x0+x1)*.5,cz=(z0+z1)*.5;
    const yard=zone(croftName(cx,cz))[1],edges=new Map(),orchard=new Map();
    const w=remote?117+field%3*23:193,depth=remote?99+field%4*17:157;
    for(let z=z0+2.5;z<z1;z+=5)for(let x=x0+2.5;x<x1;x+=5){
      const n=2*(floor((z+11800)*.2)*width+floor((x+4100)*.2));
      if(data[n]>14||remote&&hypot(x-cx,z-cz)>(x1-x0)*(.44+.04*sin(x*.024+z*.016)))continue;
      const y=ground(x,z);
      if(y<19||y>(remote?270:154)||hypot(y-ground(x+18,z),y-ground(x,z+18))>(remote?4.3:3.65))continue;
      const a=c*x+s*z+13*sin(z*.012),b=c*z-s*x+22*sin(x*.009);
      const i=floor(a/w),d=depth*(.84+.061*((i*i+3*field)%7)),v=b+i*85;
      const j=floor(v/d),u=a-i*w,t=v-j*d;
      const crop=((i*7+j*13+i*j*19)%11+11)%11;
      if(crop===10||u<5||t<5)continue;
      const value=[27,51,39,63,39,27,63,51,27,51][crop];
      data[n]=value;
      if(u<5+5*c&&crop%3!==1&&t>16&&t<d-9){
        const px=x+(7.5-u)/c+.68*(rand()-.5),size=1.64+rand()*.75;
        edges.set(i,hedge(yard,ground,edges.get(i),px,z,size,1.22+rand()*.54));
      }
      if(crop===5&&u>12&&t>11&&t<d-6&&u<w-6&&u%14<6&&t%12<6){
        // Orchard rows follow the parcel axes instead of the map grid.
        const cell=[i,j,floor(u/14),floor(t/12)].join('/');
        if(orchard.has(cell))continue;
        const du=3-u%14,dv=3-t%12,px=x+c*du-s*dv,pz=z+s*du+c*dv;
        const h=4.12+rand()*1.32;
        orchard.set(cell,[px,ground(px,pz),pz,h,h*.93,rand()]);
      }else if(u<10&&t>11&&rand()<.25){
        const h=5.8+rand()*6.1;
        trees.push([x,y,z,h,h*.6,rand()]);
      }else if(value===39&&t>11&&rand()<.0052){
        const P=frame(x,y,z,c,s);
        drum(yard,P,0,-.13,0,.86,1.7,0xd3b877,.86,7);
      }
    }
    // Cropping can stop partway through a row on rocky slopes. Require
    // a full crown's clearance from the woodland and tracks next door.
    for(const tree of orchard.values()){
      const [x,,z]=tree;
      if(sides.every(i=>sides.every(j=>data[2*(floor((z+11800+3*j)*.2)*width+
          floor((x+4100+3*i)*.2))]===27)))trees.push(tree);
    }
  }
}
// The deck gently arches out of the two abutments. Geometry, vehicles and
// collision all use the same local distance and height along this axis.
const length=hypot(1500,1100),c=1500/length,s=1100/length,gate=length*.225;
const bridge=frame(1100,0,-7550,c,s);
const deck=u=>119.22+5*u/length+68*u*(length-u)/(length*length);
let skala,detachBridge;
export function openBridge(u,time){
  const part=skala?.at(u);
  return !part||part.at===Infinity||(time===undefined?!part.down:time<part.at);
}
function cable(u){
  const q=min(u,length-u);
  return deck(u)+(q<gate?3+181*(q/gate)**1.54:16+168*((q-length*.5)/(gate-length*.5))**2);
}
function strikes(x,y,z,r){
  const a=x-1100,b=z+7550;
  const u=c*a+s*b,v=abs(c*b-s*a);
  if(u<-r||u>length+r||v>20+r||!openBridge(u))return false;
  const h=y-deck(u),q=min(u,length-u);
  if(v<12.6+r&&h>=-5.3-r&&h<=1.26+r)return true;
  if(abs(q-gate)<5.4+r&&h<190+r){
    if(h<4+r||abs(h-67)<3.2+r||abs(h-174)<4+r||abs(v-14.5)<3.66+r)return true;
  }
  if(h<0&&v<12+r&&(q<14||abs(q-151)<4.5+r||abs(q-286)<4.5+r))return true;
  if(abs(v-13.62)<1.51+r&&h>0&&y<cable(u)+r+1.5){
    return y>cable(u)-2.5-r||abs(u-Math.round(u*96/length)*length/96)<.45+r;
  }
  return false;
}
export function crossingHit(f){
  const {x,y,z}=f.pos;
  if(y>332)return false;
  if(strikes(x,y,z,1.85))return true;
  for(const sign of sides){
    const d=sign>0?7.2:-5.8,k=sign*4.8,a=f.forward,b=f.right;
    if(strikes(x+d*a.x,y+d*a.y,z+d*a.z,.8)||strikes(x+k*b.x,y+k*b.y,z+k*b.z,.62))return true;
  }
  return false;
}
// Clip to the span before sweeping the narrow cable and hanger profiles.
function traceSkala(a,b){
  const x=b.x-a.x,y=b.y-a.y,z=b.z-a.z;
  let near=0,far=1;
  function clip(start,rate,lo,hi){
    if(abs(rate)<1e-9)return start>=lo&&start<=hi;
    const p=(lo-start)/rate,q=(hi-start)/rate;
    near=max(near,min(p,q));far=min(far,max(p,q));
    return near<=far;
  }
  const u=a.x-1100,v=a.z+7550;
  if(!clip(c*u+s*v,c*x+s*z,-1,length+1)||!clip(c*v-s*u,c*z-s*x,-25,25)||
     !clip(a.y,y,0,334))return null;
  const n=max(1,Math.ceil((far-near)*hypot(x,y,z)/.48));
  const test=t=>strikes(a.x+x*t,a.y+y*t,a.z+z*t,.18);
  for(let j=0;j<=n;j++){
    let hi=near+(far-near)*j/n;
    if(!test(hi))continue;
    let lo=max(near,hi-(far-near)/n);
    for(let i=0;i<7;i++){
      const t=(lo+hi)/2;
      if(test(t))hi=t;else lo=t;
    }
    const p=new T.Vector3().lerpVectors(a,b,hi);
    p.kind='bridge';return p;
  }
  return null;
}
function crossing({zone,poles}){
  const [g,rail,local]=zone('Skala Bridge');
  const rust=0xb24e33,steel=0x646966,P=bridge;
  const beam=(layer,x,z,w,y,d,h,tint)=>layer.solid(P,x,y,z,w,h,d,tint);
  detachBridge?.();
  skala?.reset();
  skala=breakableSpan(0,length,96,deck,0,[1100,-7550,c,s]);
  const layers=[g,rail,local];
  function begin(u,pier=false){
    const marks=layers.map(layer=>layer.cursor),light=poles.length;
    return ()=>{
      const piece=skala.at(u),first=piece.parts.length;
      layers.forEach((layer,i)=>layer.mark(piece,marks[i]));
      for(let i=first;i<piece.parts.length;i++)Object.assign(piece.parts[i],{span:true,pier});
      for(let i=light;i<poles.length;i++)piece.lamps.push([poles[i],poles[i][1]]);
    };
  }
  for(const end of sides){
    const u=end<0?gate:length-gate,b=deck(u);
    const point=q=>end<0?q:length-q;
    for(const n of [0,151,286]){
      const x=point(n),a=deck(x),finish=begin(x,true);
      for(const k of sides){
        beam(g,x,k*7,9,-13,5.8,a+9.4,stone);
        beam(g,x,k*7,11,-10,7.1,18,steel);
        beam(g,x,k*7,12,a-16,6.1,7,stone);
      }
      if(n)beam(g,x,0,9,a*.47,15,3.58,stone);
      beam(g,x,0,13,a-10,25,5.25,stone);
      finish();
    }
    const finish=begin(u,true);
    beam(g,u,0,26,-31,49,39,steel);
    beam(g,u,0,22,7,45,4,stone);
    for(const k of sides){
      const z=k*14.5;
      beam(g,u,z,11,9,7.3,b+179,rust);
      beam(g,u,z,13,9,10,b-10,stone);
      beam(g,u,z,12,b+186,8,4,cream);
      for(const i of sides){
        beam(rail,u+i*5.6,z,1.33,b,5,185,0x973824);
        for(const j of sides)beam(g,u+i*5.45,z+j*3.62,1.14,b,1.23,186,0x9d3d25);
        beam(g,u+i*6.6,z, .86,13,5.07,b-14,0x737671);
      }
      for(let j=0;j<7;j++)beam(rail,u,z,13.31,b+j*26,8.61,1.16,0x8a3423);
      beam(rail,u,z,1.3,b+190,1.3,2,0xff3212);
      poles.push(P(u,b+192,z));
    }
    for(const [offset,h,tint] of [[-6,9,steel],[64,6,rust],[170,8,rust]]){
      beam(g,u,0,10,b+offset,29,h,tint);
      beam(rail,u,0,11,b+h+offset-.22,31,.54,cream);
      for(const k of sides)for(const j of sides){
        g.face(tint,[P(u+j*4.65,b+offset,k*11.5),P(u+j*4.65,b+offset,k*4.3),P(u+j*4.65,b+offset-8.67,k*11.5)]);
      }
    }
    finish();
  }
  // Vertical suspenders are narrow crossed ribbons. Main cables have a
  // full cross-section, keeping their darker undersides in the silhouette.
  for(let i=0;i<96;i++){
    const u=i*length/96,v=(i+1)*length/96,h=deck(u),j=deck(v);
    const finish=begin((u+v)/2);
    const band=(layer,y,z,w,l,tint)=>{
      const a=P(u,h+y,z-w),b=P(v,j+y,z-w),d=P(v,j+y,z+w),e=P(u,h+y,z+w);
      const A=P(u,h+y-l,z-w),B=P(v,j+y-l,z-w),D=P(v,j+y-l,z+w),E=P(u,h+y-l,z+w);
      layer.face(tint,[a,b,d,e]);layer.face(tint,[a,b,B,A]);layer.face(tint,[e,d,D,E]);
      if(l>1)layer.face(iron,[A,B,D,E]);
    };
    band(g,0,0,12.45,5.3,0x474a4d);
    band(g,.78,0,.46,1,0xb4aea3);
    for(const k of sides){
      band(g,1.05,k*12.15,.45,1.42,cream);
      band(rail,-4.62,k*12.65,.36,.59,steel);
      band(rail,.09,k*10.35,.14,.05,cream);
      const z=k*13.62,a=cable(u),b=cable(v);
      const p=(q,y,s)=>P(q,y,z+s);
      const ribbon=(y0,r0,y1,r1,col)=>g.face(col,[p(u,a+y0,r0),p(v,b+y0,r0),p(v,b+y1,r1),p(u,a+y1,r1)]);
      ribbon(.85,0,0,.89,rust);ribbon(.85,0,0,-.89,rust);
      ribbon(-.82,0,0,.89,0x903721);ribbon(-.82,0,0,-.89,0x903721);
      g.face(iron,[p(u-.29,h,0),p(u+.29,h,0),p(u+.29,a,0),p(u-.29,a,0)]);
      g.face(steel,[p(u,h,-.29),p(u,h,.29),p(u,a,.29),p(u,a,-.29)]);
      beam(rail,u,12.94*k,.64,h-3.2,2.36,1.5,steel);
      rail.face(0x788287,[P(u,h-4.5,k*12.72),P(u,h-3.69,k*12.72),P(v,j-.26,k*12.72),P(v,j-.96,k*12.72)]);
      beam(local,u,k*5.32,6,h+.12,.2,.043,cream);
      beam(rail,u,k*12.42,.35,h+.76,.35,1.08,steel);
      beam(rail,u,k*12.42,.42,h+1.78,.36,.14,cream);
      if(i%2===0){
        beam(local,u,k*11.09,.52,h,1.4,.18,0x676961);
        beam(rail,u,k*9.3,1.36,h-5.81,5.5,.78,steel);
      }
      if(i%3===1){
        beam(rail,u,k*11.84,.28,h, .28,9.5,steel);
        beam(rail,u,k*10.8,.4,h+9.35,2.56,.26,stone);
        poles.push(P(u,h+9.32,9.7*k));
      }
    }
    finish();
  }
  detachBridge=onStrike({
    trace:traceSkala,reset:skala.reset,
    strike(p,radius,time,store,report){
      if(!strikes(p.x,p.y,p.z,radius))return 0;
      const u=(p.x-1100)*c+(p.z+7550)*s;
      const tower=abs(min(u,length-u)-gate)<radius+6;
      return skala.strike(u,radius*(tower?2.9:1.57),time,report,'bridge');
    }
  });
}
export function bridgeTraffic(scene,batch,mat,chassis,damage){
  const mesh=new T.InstancedMesh(chassis(batch),mat,36);
  mesh.name='Skala traffic';mesh.frustumCulled=false;
  mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
  const surface=(p,time)=>openBridge((p.x-1100)*c+(p.z+7550)*s,time)?p.y:null;
  const cars=Array.from({length:36},(_,i)=>({
    body:damage.body('car',1.82,1.52,4.42,surface),
    color:new T.Color([cream,0x2e393c,0xb6513a,iron,0xa9b6c3,0x637765,slate][i%7])
  }));
  scene.add(mesh);
  const m=new T.Object3D();
  return (camera,time)=>{
    skala.update(time);
    const {x,y,z}=camera.position;
    mesh.visible=hypot(x-1850,y-137,z+7000)<(mat.uniforms.quality.value?3650:2310);
    mesh.count=0;
    for(let i=0;i<36;i++){
      const {body,color}=cars[i];
      const k=i%2?1:-1,inner=i%4<2;
      const u=((k*(inner?22:16)*time/length+i/36+.067*sin(i*47))%1+1)%1*length;
      body.ready=time<body.hit&&openBridge(u,time);
      if(!body.ready)continue;
      const v=k*(inner?3:7.9);
      m.position.set(1100+u*c-v*s,deck(u)+.07,-7550+u*s+v*c);
      m.rotation.set(k*(5+68*(1-2*u/length))/length,Math.atan2(-c*k,-s*k),0,'YXZ');
      m.scale.set(1,i%7?1:1.47,i%7?1:1.42);
      m.updateMatrix();body.matrix.copy(m.matrix);
      if(mesh.visible){
        mesh.setMatrixAt(mesh.count,m.matrix);
        mesh.setColorAt(mesh.count++,color);
      }
    }
    if(mesh.visible&&mesh.count)mesh.instanceMatrix.needsUpdate=mesh.instanceColor.needsUpdate=true;
  };
}
function oldQuay({zone,register,ground,stamp,gardenTrees}){
  const [g,detail,near]=zone('West ridge');
  const y=ground(850,-1845)+2,P=frame(850,y,-1845);
  stamp(850,-1845,42,164);
  g.solid(P,0,-5,0,64,5,55,stone);
  gable(g,P,-4,0,0,40,18,19,8.7,brick,copper);
  gable(g,P,2,0,0,15,13,37,5.6,brick,copper);
  register(846,-1845,40,19,y+18,8.7);
  register(852,-1845,15,37,y+13,5.6);
  for(const i of sides){
    for(let a=-20;a<14;a+=5.5){
      detail.solid(P,a,.12,i*10.13,1.23,16.5,2.11,0x98533d);
      detail.solid(P,a,16.55,i*10.13,1.61,.72,2.62,cream);
    }
    detail.solid(P,0,15.34,i*9.58,42,.66,.7,cream);
    detail.solid(P,0,17.64,i*9.58,42,.66,.86,cream);
    for(let a=-5;a<5;a+=2.68)near.solid(P,a,1.34,i*18.55,1.79,8.6,.27,glass);
  }
  const x=19;
  g.solid(P,x,0,0,13,31,13,brick,12,cream);
  g.solid(P,x,24.25,0,14.2,.86,14.2,cream);
  g.solid(P,x,30.5,0,14.4,1.32,14.4,cream);
  g.solid(P,x,31.8,0,10,5,10,glass);
  drum(g,P,x,36.5,0,8.8,8,copper,3.35,8);
  drum(g,P,x,44.5,0,3.35,3.38,0x31584f,4.9,8);
  drum(g,P,x,47.88,0,4.9,17.8,copper,0,8);
  register(869,-1845,13,13,y+40,23);
  for(const i of sides)for(const j of sides){
    detail.solid(P,x+4.93*i,31.6,j*4.93,.91,5.1,.91,cream);
    const dial=(a,b)=>i===1?P(x+a,27.8+b,j*6.61):P(x+j*6.61,27.8+b,a);
    for(let n=0;n<16;n++){
      const pt=k=>dial(2.32*cos(k*PI/8),2.32*sin(k*PI/8));
      detail.face(cream,[dial(0,0),pt(n),pt(n+1)]);
    }
    const hands=(a,b)=>i===1?P(x+a,27.8+b,j*6.74):P(x+j*6.74,27.8+b,a);
    near.face(iron,[hands(-.13,-.08),hands(.13,.08),hands(-.6,1.95),hands(-.85,1.81)]);
    near.face(iron,[hands(-.12,.12),hands(.12,-.12),hands(1.36,.41),hands(1.25,.63)]);
  }
  for(const i of sides)for(let j=0;j<9;j++){
    const z=-1870+j*6,x=850+i*35;
    gardenTrees.push([x,ground(x,z),z,7.1+j%3,6.24,.109*j]);
  }
}
function city({zone,ground,register,stamp,poles}){
  const [g,d,near]=zone('Vesterport');
  // The terraced waterfront skyline steps down towards the runway
  // approach. Broad lower volumes anchor each tower to its city block.
  for(const [x,z,h,r] of [[2280,4145,75,.162],[2170,3980,52,.108]]){
    const c=cos(r),s=sin(r),y=ground(x,z)+2,P=frame(x,y,z,c,s);
    stamp(x,z,44,151);
    register(x,z,62,56,y+9,0,c,s);
    g.solid(P,0,-8,0,62,8,56,0x726e68);
    g.solid(P,0,.01,0,58,9,49,cream,12,0x666564);
    g.solid(P,0,8.78,0,59,1.03,50,cream);
    for(const k of sides){
      const u=k*11.56,v=k*5.48,height=k>0?h:h*.64;
      const [a,,b]=P(u,0,v);
      const owner=register(a,b,21.5,29,y+height+5,0,c,s);
      const tower=track(owner,y+9.81,'tower',[g,d]);
      g.solid(P,u,9.6,v,21.5,height-9.6,29,k>0?0x657d80:0xb9ad9f,11,slate);
      g.solid(P,u,height-.51,v,22.7,1.16,30.3,cream);
      g.solid(P,u-2,height+.5,v,14,4.42,18,0x8d9797,11,stone);
      for(const i of sides){
        g.solid(P,u+i*10.53,9.52,v+k*13,1.8,height-5.31,4.25,cream);
        for(const j of sides){
          const cx=u+i*10.92,cz=v+j*9.44;
          d.solid(P,cx,9.7,cz,.55,height-9.7,.83,0xbac2c1);
        }
      }
      for(let j=0;j<4;j++)d.solid(P,u+5.92,height+.62,v+j*3.37-5,3.12,1.37,2.8,stone);
      if(k>0){
        g.solid(P,u-4,height+4.84,v,1,12,1,0x6a6b6e);
        d.solid(P,u-4,height+16.84,v,1.13,.6,1.13,0xff5845,9);
        owner.light=P(u-4,height+17.5,v);
        poles.push(owner.light);
      }
      tower();
      near.solid(P,0,2.53,25.5*k,32,.43,3.7,0x214453);
      for(let j=-4;j<=4;j++)near.solid(P,j*3.8,0,k*26.95,.45,2.72,.45,stone);
    }
    for(let i=-2;i<=2;i++){
      const [u,,v]=P(i*11,0,-30);stamp(u,v,8,136);
      d.solid(P,i*11,-.6,-27,8,1,1.78,0x596c32);
    }
  }
}
function marina({zone,ground,register,stamp}){
  const [g,yard,near]=zone('Lindvik');
  const P=frame(-2020,3.54,6860),timber=0x9b8063;
  const strip=(layer,x,y,z,w,d,c)=>layer.face(c,[P(x-w/2,y,z-d/2),P(x+w/2,y,z-d/2),
    P(x+w/2,y,z+d/2),P(x-w/2,y,z+d/2)]);
  // Cut-stone apron and a short causeway have real depth below the waves.
  g.solid(P,3,-12,0,86,12,197,0x706e65,13,0x969489,0,13);
  g.solid(P,-64,-9,0,66,9.6,16,stone);
  strip(yard,0,.05,0,9,173,0x64635f);
  strip(yard,4,.06,0,86,10,0x64635f);
  strip(yard,44,.07,0,1.22,196,cream);
  for(let j=-7;j<=7;j++)if(j)strip(near,0,.11,j*11,.23,4.2,cream);
  // A small boatyard by the slipways. Keep the warehouse doors clear.
  for(const z of [-76,-19,38]){
    strip(yard,22,.09,z,23,13,0x7d7a70);
    for(let i=0;i<4;i++){
      const x=14+i*5.3;
      strip(near,x,.14,z,.21,11.9,cream);
      if((i+z)%3){
        yard.solid(P,x+2.56,.08,z,3.27,1.32,8.1,iron);
        yard.solid(P,x+2.56,1.4,z,3.09,.72,7.44,i%2?0x466982:cream);
      }
    }
  }
  for(let x=-2118;x<=-2020;x+=6)stamp(x,6860,10,210);
  for(let j=0;j<9;j++){
    const z=j*19-76;
    for(const k of sides){
      const x=k*22,h=(j+3)%4===0?8.2:5.8;
      if(j===4||k===1&&j%3===0)continue;
      const color=[brick,0x873832,0xa66933,cream,0xa74435][(j+k+1)%5];
      const shed=track(register(-2020+x,6860+z,24,13,3.54+h,4.1),3.54,'boathouse',[g,yard]);
      gable(g,P,x,0,z,24,h,13,4.1,color,slate);
      yard.solid(P,x+k*12,0,z,.29,h*.74,6.48,0x585652,-4);
      yard.solid(P,x+k*12,h*.74,z,.67,.52,7.35,cream);
      shed();
    }
    for(const k of sides)yard.solid(P,46,-8,z+k*5,1.7,8.81,1.7,iron);
  }
  // Fixed local sequence so neighbouring settlement edits never reshuffle
  // the berths. Hulls scale about the stern, keeping the swim step by the dock.
  let seed=1393;
  const rand=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
  const paints=[cream,snow,0x923a34,0x303f58,0x356069,snow];
  for(let j=0;j<4;j++){
    const z=j*49-74;
    g.solid(P,95,-2.2,z,102,1.1,6,timber,0,timber,0,13);
    yard.face(0x736f65,[P(45,.13,z-1.9),P(53,-1,z-1.9),P(53,-1,z+1.9),P(45,.13,z+1.9)]);
    for(const k of sides){
      strip(yard,96,-1.02,z+k*2.74,99,.38,0x614c3a);
      for(let i=0;i<=8;i+=2){
        const x=50+i*12;
        yard.solid(P,x,-2.04,z+k*7.3,1.15,.86,8.64,0x645447,0,timber);
        near.solid(P,x,-4.68,z+k*11.4,.83,4.05,.88,iron,0,cream);
      }
    }
    for(let i=0;i<8;i++){
      near.solid(P,56+i*12,-4.3,z,.86,3.73,1.15,iron,0,stone);
      for(const k of sides){
        if(rand()<.23)continue;
        const kind=rand(),sail=kind<.49,skiff=kind>.80;
        const length=(skiff?.48:sail?.88:.71)+rand()*.29;
        const beam=(skiff?.6:sail?.75:.93)+rand()*.21;
        const h=skiff?.77:sail?1.35:1.87;
        const x=56+i*12+rand()*1.4-.7,stern=3.94+rand()*.65;
        const hull=(a,b,q)=>P(x+a*beam,b-3.54,z+k*(stern+(q+6)*length));
        // The hull and its mooring lines share one damage record. Keep
        // the narrow mast out of the collision box above the cabin.
        const [cx,,cz]=hull(0,0,.65);
        const boat=track(register(cx,cz,5.14*beam,13.3*length,h+(skiff?.38:sail?.8:1.84)),-1,'ship',[yard,near]);
        const col=paints[floor(rand()*paints.length)];
        const cover=rand()<.5?0x506579:0x8c4e3e;
        // A flared bow and the coloured boot stripe under the topsides.
        const outline=[[-2,-6],[-2.57,-1],[-2.27,3.25],[0,7.3],[2.27,3.25],[2.57,-1],[2,-6]];
        const mid=hull(0,h,0);
        for(let a=0;a<outline.length;a++){
          const [u,r]=outline[a],[w,t]=outline[(a+1)%outline.length];
          const A=hull(u,h,r),B=hull(w,h,t);
          const C=hull(w*.93,.32,t*.94),D=hull(u*.93,.32,r*.94);
          yard.face(col,[A,B,C,D]);
          yard.face(iron,[D,C,hull(w*.8,-1,t*.88),hull(u*.8,-1,r*.88)]);
          yard.face(skiff?timber:snow,[A,B,mid]);
        }
        for(const sign of sides){
          const a=sign*1.64,b=sign*3.2;
          near.face(cream,[hull(a,h,-6),hull(a+.11,h,-6),
            P(x+b+.11,-1,z+k*2.68),P(x+b,-1,z+k*2.68)]);
        }
        if(skiff){
          yard.solid(hull,0,h,-1.05,3.48,.13,8.35,iron);
          for(const q of [-3.59,.68])near.solid(hull,0,h+.1,q,4.08,.32,1.04,cream);
          yard.solid(hull,0,.36,-6.24,1.31,1.12,1.21,iron);
        }else{
          const roof=h+(sail?.8:1.61);
          yard.solid(hull,0,h,.57,3.56,roof-h,5.29,glass,0,cream);
          yard.solid(hull,0,h,-3.88,3.33,.26,2.89,timber,0,sail?timber:cover);
          near.solid(hull,0,roof,-.42,2.21,.1,1.74,glass);
          if(sail){
            const mast=11.2+length*5;
            yard.solid(hull,0,roof,1.44,.21,mast,.18,cream);
            near.solid(hull,0,roof+.45,-1.36,.47,.52,5.79,cover);
            for(const s of sides)near.face(cream,[hull(0,roof+mast,1.44),
              hull(.084,roof+mast,1.44),hull(2.29*s,h,-.74),hull(2.29*s-.085,h,-.74)]);
          }else{
            yard.solid(hull,0,roof-.04,.56,3.83,.23,5.58,snow);
            near.solid(hull,0,roof+.19,-.36,2.67,.37,2.06,cover);
          }
        }
        boat();
      }
    }
  }
  g.solid(P,171,-8,8,9,10,235,stone,13,stone,0,13);
  g.solid(P,116.25,-8,121,100.5,10,9,stone,13,stone,0,13);
  yard.solid(P,174,2,8,1.46,.96,235,cream);
  yard.solid(P,119,2,124,106,.96,1.46,cream);
  for(let i=0;i<15;i++){
    const z=-102+15.3*i;
    strip(near,170,2.07,z,6.64,.25,iron);
    yard.solid(P,166.48,-5,z,1.48,7.51,1.49,iron,0,cream);
  }
  drum(g,P,171,2,-103,2.83,7.3,snow,2);
  drum(g,P,171,9.3,-103,2.4,2.6,0xdd4939,2.4);
}
function observatory({zone,ground,register}){
  const [g,d]=zone('Haldor Observatory');
  const y=3100,P=frame(7100,y,850);
  // The retaining wall follows a cut summit. Rock and snow aprons bridge
  // from its base to the steep local elevation field along every edge.
  const rim=[[-46,-33],[-28,-38],[30,-38],[46,-26],[46,21],[37,32],[10,34],[-31,34],[-46,23]];
  for(let i=0;i<rim.length;i++){
    const [x,z]=rim[i],[u,v]=rim[(i+1)%rim.length];
    g.face(0x8d9295,[P(x,0,z),P(u,0,v),P(0,0,0)],13);
    g.face(0x686c72,[P(x,-59,z),P(u,-59,v),P(u,0,v),P(x,0,z)],13);
    const n=Math.ceil(hypot(u-x,v-z)/7);
    for(let j=0;j<n;j++){
      const edge=(k,r)=>{
        const a=x+(u-x)*k/n,b=z+(v-z)*k/n;
        if(!r)return P(a,-1.5-2.8*abs(sin(1.23*a+b)),b);
        const t=1.45+.15*sin(12*a+b);
        const p=P(a*t,0,b*t);
        p[1]=ground(p[0],p[2])-7;return p;
      };
      const a=edge(j),b=edge(j+1),c=edge(j,1),e=edge(j+1,1);
      g.face(0xd7dce1,[a,b,c],14);
      g.face(0xd7dce1,[b,c,e],14);
    }
    const ax=u-x,az=v-z,l=hypot(ax,az);
    const F=frame(7100+x,y,850+z,ax/l,az/l);
    g.solid(F,l*.5,0,0,l,.52,.68,stone);
    d.solid(F,l*.5,1.4,0,l,.1,.14,iron);
    for(let u=0;u<l;u+=4.25)d.solid(F,u,0,0,.13,1.52,.13,iron);
  }
  register(7100,850,94,73,y);
  g.solid(P,-9,0,-13,63,8,19,cream,12,iron);
  g.solid(P,21,0,7,13,6,29,cream,11,slate);
  for(const [x,z,r] of [[-21,11,17.3],[25,16,10.1],[29,-19,8.7]]){
    const base=r*.97;
    drum(g,P,x,.04,z,r*1.12,.41,slate,r*1.12,20);
    drum(g,P,x,.44,z,r*.94,base-.44,stone,r*.94,20);
    for(let k=0;k<16;k++){
      const a=PI*k/8;
      d.solid(P,x+r*.93*cos(a),.24,z+r*.93*sin(a),.89,base-3,.89,0x73797b);
    }
    drum(g,P,x,base-3.72,z,r*.98,3,glass,r*.98,20);
    drum(g,P,x,base-.84,z,r+1.11,1.82,slate,r+1.11,20);
    register(7100+x,850+z,r*2,r*2,y+base+r*.67,r*.31);
    const globe=(i,j)=>{
      const a=i*PI/12,b=j*PI/16;
      return P(x+r*cos(a)*cos(b),base+.91+r*sin(b),z+r*sin(a)*cos(b));
    };
    for(let i=0;i<24;i++)for(let j=0;j<8;j++){
      const aperture=(i===10||i===11)&&j>0;
      g.face(aperture?0x26303c:i%3===0?0xc9d1d3:snow,[globe(i,j),globe(i+1,j),globe(i+1,j+1),globe(i,j+1)]);
    }
    for(const k of sides)d.solid(P,x+k*.53*r,0,z-r*.9,1.2,base,1.35,cream);
    drum(d,P,x,base-4.2,z,r*1.031,.66,iron,r*1.031,24);
    drum(d,P,x,base-.6,z,r*1.09,.33,0x9e4f37,r*1.09,24);
  }
  g.solid(P,-37,0,-29,3.1,44,3.1,cream);
  for(let i=0;i<4;i++){
    g.solid(P,-37,8+i*10,-29,3.21,4,3.21,0xbf4132);
    d.solid(P,-37,16+i*9,-29,9,.64,1.76,slate);
  }
  register(7063,821,3.2,3.2,y+44);
  for(let i=0;i<4;i++)d.solid(P,-19+i*9,8,-12,6.14,1.8,7.2,0x32465a);
  const helipad=frame(7110,y+8.1,836);
  drum(g,helipad,0,0,0,9.6,.42,slate,9.6,20);
  drum(g,helipad,0,.42,0,8.16,.08,0xd5a346,8.16,20);
  drum(g,helipad,0,.51,0,7.64,.08,slate,7.64,20);
  for(const k of sides)g.solid(helipad,k*2.1,.59,0,1.19,.08,7.61,snow);
  g.solid(helipad,0,.59,0,3.16,.08,1.37,snow);
}
export function buildLandmarks(world){
  crofts(world);crossing(world);oldQuay(world);city(world);marina(world);observatory(world);
}
