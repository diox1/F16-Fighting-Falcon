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
  const workshop=i%3===2||i===4;
  for(const side of sides){
    const u=side*(w/2+.03),sill=h-1.9;
    const panel=(a,b,y,t,col,type=0)=>yard.face(col,
      [P(u,y,a),P(u,y,b),P(u,t,b),P(u,t,a)],type);
    if(workshop){
      panel(-1.6,1.6,h+.23,h+1.37,iron);
      for(let n=0;n<4;n++){
        const v=h+.38+.24*n;
        yard.face(stone,[P(u,v,-1.6),P(u,v,1.6),P(u+side*.14,v-.12,1.6),P(u+side*.14,v-.12,-1.6)]);
      }
    }else{
      panel(-1.35,1.35,sill,h,glass,8);
      const a=u+side*.07;
      yard.face(cream,[P(a,sill,-.08),P(a,sill,.08),P(a,h,.08),P(a,h,-.08)]);
      yard.face(cream,[P(a,sill+.84,-1.35),P(a,sill+.84,1.35),P(a,sill+1,1.35),P(a,sill+1,-1.35)]);
    }
    for(let j=0;j<=doors;j++){
      const a=j*step-w/2;
      yard.face(cream,[P(a-.12,-2,side*z),P(a+.12,-2,side*z),
        P(a+.12,h,side*z),P(a-.12,h,side*z)]);
    }
  }
  for(let j=0;j<doors;j++){
    const u=(j+.5)*step-w/2,top=min(h-.64,4.65),v=z-.08;
    const light=top+.27,lens=z-(workshop?.22:.13);
    yard.face(0xf7ce93,[P(u-.32,light,lens),P(u+.32,light,lens),
      P(u+.32,light+.14,lens),P(u-.32,light+.14,lens)],9);
    if(workshop){
      // Recessed steel shutters with a clerestory and an outward sloping drip cap.
      yard.face(iron,[P(u-3.25,-2,z),P(u+3.25,-2,z),P(u+3.25,top,z),P(u-3.25,top,z)]);
      yard.face(i%2?0x88867c:0x838d8f,[P(u-3,-.8,v),P(u+3,-.8,v),P(u+3,top-.16,v),P(u-3,top-.16,v)],-4);
      yard.face(slate,[P(u-3.4,top,z),P(u+3.4,top,z),P(u+3.4,top-.23,z-.9),P(u-3.4,top-.23,z-.9)]);
      continue;
    }
    yard.face(i%2?0x413732:0x642d25,[P(u-3,-2,z),P(u+3,-2,z),P(u+3,top,z),P(u-3,top,z)]);
    for(const a of [-3,0,3])yard.face(cream,[P(u+a-.09,-2,v),P(u+a+.09,-2,v),
      P(u+a+.09,top,v),P(u+a-.09,top,v)]);
    yard.face(cream,[P(u-3.15,top,v),P(u+3.15,top,v),P(u+3.15,top+.22,v),P(u-3.15,top+.22,v)]);
    for(const s of sides)for(const k of sides){
      const a=u+s*1.5,b=a-k*1.44;
      yard.face(0xc9b997,[P(b-.13,-.65,v),P(b+.13,-.65,v),
        P(a+k*1.44+.13,top,v),P(a+k*1.44-.13,top,v)]);
    }
  }
  const ridge=h+r;
  yard.solid(P,0,ridge-.08,0,w+1,.18,.45,slate);
  if(!workshop&&i%4!==1)for(const u of i%2?[0]:[-w*.29,w*.29]){
    yard.solid(P,u,ridge-.51,0,1.89,1.59,1.64,cream);
    yard.solid(P,u,ridge+.45,0,1.94,.55,1.7,iron,0,slate);
    yard.solid(P,u,ridge+1.04,0,2.34,.21,2,slate);
  }
}
// Follow the gable's actual overhang. The dark panel blocks and glazed
// rooflights stay legible from the air after the yard details drop away.
function barnRoof(g,P,w,d,h,r,i){
  const roof=(a,b,side,t0,t1,col,kind)=>{
    const point=(x,t)=>P(x,h+r+.094-t*(r+.17),side*t*(d/2+.6));
    g.face(col,[point(a,t0),point(b,t0),point(b,t1),point(a,t1)],kind);
  };
  if(i%3===2||i===4){
    const n=floor(w/6);
    for(let j=0;j<n;j++){
      const u=((j+.5)/n-.5)*w*.88;
      roof(u-2.1,u+2.1,1,.15,.83,0x1d3546,-1);
      if(j%2)roof(u-1.65,u+1.65,-1,.29,.64,0x81959c,8);
    }
  }else if(i%3===1){
    for(const k of sides)roof(-w*.41,w*.41,k,.33,.52,0x698489,8);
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
function farmBoundary(P,ground,yard,trees,curve,i,w,d,gate){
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
    // Fence runs follow the parcel edge. Leave room for tractors to
    // reach the rear field, including where there is no public lane.
    const step=4.75+i%4*.43;
    for(let u=-38,j=0;u<=38;u+=step,j++){
      const v=k*(35+1.6*sin(i*.83+u*.056)),[a,,b]=P(u,0,v),h=ground(a,b);
      if((k>0&&abs(u-gate)<3.5)||approach.some(p=>(p.x-a)**2+(p.z-b)**2<36)){prev=null;continue}
      const post=frame(a,h,b);
      // Crossed post faces preserve the thin silhouette at grazing angles.
      for(const t of sides)yard.face(0x80644b,[post(-.13,-.46,t*.13),post(.13,-.46,-t*.13),
        post(.13,1.48,-t*.13),post(-.13,1.48,t*.13)]);
      if(prev)for(const y of [.54,1.06])yard.face(0xa48b69,
        [prev(0,y,0),post(0,y,0),post(0,y+.21,0),prev(0,y+.21,0)]);
      prev=post;
      if((k<0&&u<-12&&(j+i)%4!==1)||(k>0&&(j+i)%3===0)){
        const size=(k<0?5.2:8.6)+2.5*sin(u*.32+i);
        const [x,,z]=P(u+1.16*cos(i+j),0,v+k*(2+.8*sin(u+i)));
        if(approach.every(p=>(p.x-x)**2+(p.z-z)**2>41))
          trees.push([x,ground(x,z),z,size,size*.57,(u+38)/76]);
      }
    }
  }
  // Continuous ribbons round the tight bends. Pass lateral
  // metres to the shared dirt shader so the wheel ruts follow each turn.
  let depth=.044;
  return (width,...points)=>{
    // Give joining tracks separate depths at the forks.
    depth+=.017;
    let prev;
    for(const [j,[u,v]] of points.entries()){
      const [a,b]=points[max(0,j-1)],[c,e]=points[min(j+1,points.length-1)];
      const s=width/hypot(c-a,e-b),dx=(e-b)*s,dz=(a-c)*s;
      const pair=sides.map(k=>{
        const [x,z]=corner(u+k*dx,v+k*dz);
        return [x,z,width*k,j*5];
      });
      if(prev)yard.pavement((x,z)=>ground(x,z)-depth,[...prev,pair[1],pair[0]],4.75);
      prev=pair;
    }
  };
}
// A parked tractor shares the farm batch and the normal vehicle damage
// index. Seat all four tyres on the local grade rather than the barn floor.
function tractor(yard,ground,register,x,z,r,paint){
  const c=cos(r),s=sin(r),h=ground(x,z);
  const grade=(u,v)=>ground(x+c*u-s*v,z+s*u+c*v);
  const roll=(grade(1,0)-grade(-1,0))*.5,pitch=(grade(0,2)-grade(0,-2))*.25;
  const local=frame(x,h,z,c,s),P=(u,y,v)=>local(u,y+roll*u+pitch*v,v);
  const finish=track(register(x,z,2.7,4.7,h+3.1,0,c,s),h-.25,'car',[yard]);
  const shadow=(u,v)=>local(u,grade(u,v)-h+.034,v);
  yard.face(0x35332c,[shadow(-1.1,-1.78),shadow(1.1,-1.78),shadow(1.26,1.82),shadow(-1.26,1.82)]);
  yard.solid(P,0,.46,.28,1.61,.83,3.71,iron);
  yard.solid(P,0,1.15,-1.25,1.33,.54,2.19,paint,7);
  yard.face(0x1c2326,[P(-.42,1.16,-2.36),P(.42,1.16,-2.36),P(.42,1.55,-2.36),P(-.42,1.55,-2.36)]);
  yard.solid(P,0,1.33,.73,1.68,1.53,1.83,0x334652,8);
  yard.solid(P,0,2.84,.73,1.96,.2,2.02,paint,7);
  yard.solid(P,.54,1.65,-.51,.13,1.05,.13,iron);
  for(const side of sides){
    yard.solid(P,side*1.08,1.77,1.19,.59,.093,1.3,paint,7);
    yard.face(cream,[P(side*.46,1.39,-2.36),P(side*.63,1.39,-2.36),
      P(side*.63,1.56,-2.36),P(side*.46,1.56,-2.36)],7);
    for(const rear of [false,true]){
      const radius=rear?.89:.61,v=rear?1.19:-1.38,outer=side*(rear?1.35:1.18);
      const wheel=(u,a,t=1)=>P(u,radius-.05+radius*t*cos(a),v+radius*t*sin(a));
      const hub=P(outer,radius-.05,v),inner=side*(rear?.845:.77);
      const rim=[],back=[];
      for(let j=0;j<8;j++){
        const a=j*PI/4,b=a+PI/4,left=wheel(outer,a),right=wheel(outer,b);
        yard.face(0x212326,[left,right,wheel(inner,b),wheel(inner,a)]);
        yard.face(0x292a2a,[left,right,hub]);
        rim.push(wheel(outer+side*.024,a,.48));
        back.push(wheel(inner,a));
      }
      for(let j=1;j<7;j+=2){
        yard.face(0xb5914a,[rim[0],rim[j],rim[j+1],rim[j+2]]);
        yard.face(0x212326,[back[0],back[j],back[j+1],back[j+2]]);
      }
    }
  }
  finish();
}
function crofts({ground,zone,register,gardenTrees,stamp,tracks,roadCurve}){
  for(const [i,[x,z,r]] of farms.entries()){
    const c=cos(r),s=sin(r),y=ground(x,z)+.7,P=frame(x,y,z,c,s);
    const [g,yard]=zone(croftName(x,z));
    for(let u=-32;u<=32;u+=8)for(let v=-28;v<=28;v+=8){
      const [a,,b]=P(u,0,v);stamp(a,b,9.2,109);
    }
    const [w,d,h,rise]=barns[i%barns.length];
    const west=-w*.5-3.8,gate=4*sin(2.3*i);
    const lane=farmBoundary(P,ground,yard,gardenTrees,roadCurve(tracks[i]),i,w,d,gate);
    lane(1.41,[-w*.5,-12],[west,-10],[west,-5],[west,8],[west+3,12],
      [-6,12],[gate,16],[gate,36]);
    const barn=track(register(x,z,w,d,y+h,rise,c,s),y-5,'barn',[g,yard]);
    gable(g,P,0,-5,0,w,h+5,d,rise,[brick,0x934031,0xc8c3ac,0x916537,0x78342c][i%5],
      [0x434845,0x586363,0x7a3932,0x57534c][i%4],0);
    barnRoof(g,P,w,d,h,rise,i);
    barnFront(yard,P,w,d,h,rise,i);
    barn();
    for(const row of i%3===2?[]:i%3===1?[0]:[-1,1]){
      const u=i===0?24:w/2+8+i%4,v=row*4.3+3.72*sin(i*2.4);
      const [a,,b]=P(u,0,v),base=ground(a,b),bin=frame(a,base,b,c,s);
      const height=[16,11,14,12.6][i%4]+(row>0&&i!==0?2.1:0);
      const silo=track(register(a,b,7.6,7.6,base+height+2.4,0,c,s),base-5,'silo',[g,yard]);
      drum(g,bin,0,-5,0,3.72,height+5,i%2?0x9b9d95:0xb9b7b0);
      drum(g,bin,0,height,0,3.85,2.4,slate,0);
      // Open hoops avoid rendering hidden discs through the grain bin.
      const band=(n,t)=>bin(3.81*cos(n*PI/5),t,3.81*sin(n*PI/5));
      for(let k=1;k<height-.2;k+=3.47)for(let n=0;n<10;n++)
        yard.face(iron,[band(n,k),band(n+1,k),band(n+1,k+.18),band(n,k+.18)]);
      const ladder=(du,t)=>bin(-3.95,t,du);
      for(const k of sides)yard.face(iron,[ladder(k*.37,0),ladder(k*.44,0),
        ladder(k*.44,height+.4),ladder(k*.37,height+.4)]);
      for(const t of [1,height*.5,height-.3])yard.face(iron,
        [ladder(-.44,t),ladder(.44,t),bin(-3.45,t,.44),bin(-3.45,t,-.44)]);
      for(let t=.6;t<height;t+=.54)yard.face(slate,[ladder(-.37,t),ladder(.37,t),
        ladder(.37,t+.06),ladder(-.37,t+.06)]);
      silo();
    }
    // Some porches face the forecourt and others open onto the lane
    // beside the barn. Rotate the damage envelope with the building.
    const cx=-29.5-1.5*cos(i*2.1),cz=-21+1.45*sin(i*3.7),inward=i%3!==1;
    const [qx,,qz]=P(cx,0,cz),dx=inward?-s:-c,dz=inward?c:-s;
    const doorX=inward?cx+6:cx,doorZ=inward?cz:cz+6;
    const [tx,,tz]=P(doorX,0,doorZ);
    const j=ground(tx,tz)+.25,H=frame(qx,j,qz,dx,dz);
    const width=12+i%4,eaves=i%3===1?3.5:6,peak=2.65+i%3*.36;
    const cottage=track(register(qx,qz,width,11,j+eaves,peak,dx,dz),j-4,'house',[g,yard]);
    gable(g,H,0,-4,0,width,eaves+4,11,peak,[cream,0x984b41,0xb19972,0xd1ccb8][i%4],
      i%3===0?brick:slate,1);
    yard.solid(H,width*.29,eaves+peak-1,.65,.78,2.14,.89,0x725444,0,slate);
    yard.solid(H,0,-1.4,-6.15,2.63,1.44,1.38,stone);
    yard.solid(H,0,2.43,-6.23,3.02,.19,1.64,slate);
    for(const k of sides)yard.solid(H,k*1.14,0,-6.65,.13,2.44,.13,cream);
    cottage();
    lane(.91,[doorX,doorZ],inward?[doorX+2,doorZ+1]:[doorX+1,doorZ+2],[west,-10]);
    if(i%2){
      const turn=i%4===1,u=turn?-30:-19-i%5,v=turn?20:24+sin(i)*2;
      const [a,,b]=P(u,0,v),level=ground(a,b)+.2,dx=turn?-s:c,dz=turn?c:s;
      const Q=frame(a,level,b,dx,dz),bays=turn?2:3,length=bays*6+1;
      const shed=track(register(a,b,length,10,level+4.1,2.2,dx,dz),level-4,'barn',[g,yard]);
      gable(g,Q,0,-4,0,length,8.1,10,2.2,turn?0x807058:0x9c9787,turn?slate:0x704636,0);
      for(let k=0;k<bays;k++){
        const axis=(k-(bays-1)*.5)*6;
        yard.face(0x635f52,[Q(axis-2.3,-1.1,-5.08),Q(axis+2.3,-1.1,-5.08),
          Q(axis+2.3,3.35,-5.08),Q(axis-2.3,3.35,-5.08)],-4);
      }
      shed();
      lane(1.36,[west,8],turn?[west,v-3]:[u,15],turn?[u+5,v-3]:[u,v-5]);
    }
    const grower=i%3===2||i===4;
    if(grower){
      const u=17+i%2*4,v=23+1.75*sin((i-2)*1.8);
      const [a,,b]=P(u,0,v),level=ground(a,b)-y+.34;
      const nursery=track(register(a,b,18,7,y+level+2.7,1.3,c,s),y+level-3,'barn',[g,yard]);
      glasshouse(g,yard,P,u,level,v);
      const entrance=(v0,k)=>P(u-9.08,level+k,v+v0);
      yard.face(iron,[entrance(-.9,-1),entrance(.9,-1),entrance(.9,2.45),entrance(-.9,2.45)],-4);
      nursery();
      lane(1.12,[gate,v],[u-9,v]);
    }
    if(i%2===0||grower){
      const [a,,b]=P(i%3===2?24:-28,0,4*sin(i*1.6));
      tractor(yard,ground,register,a,b,r+.32*sin(i)+(i%3===2?PI:0),[0x7d9a42,0xb24026,0xb88a32][i%3]);
    }
    // Produce crates at the glasshouses. Hay and silage at the dairies.
    const n=grower?3:3+i%3;
    for(let j=0;j<n*2;j++){
      const [a,,b]=P(10+i%4+j%n*2.18,0,(grower?12:19+i%6)+floor(j/n)*2.14);
      const bale=frame(a,ground(a,b),b,c,s);
      if(grower)yard.solid(bale,0,-.22,0,1.69,j%3===0?1.86:1.14,1.23,0xa48258,0,0x6e7143);
      else drum(yard,bale,0,-.19,0,.94,1.82,i%2?0xd3cfc0:0xdfbe70,.94,8);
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
  const layers=zone('West ridge'),[g,detail,near]=layers;
  const y=ground(850,-1845)+2.67,P=frame(850,y,-1845);
  stamp(850,-1845,42,164);
  // A deep retaining wall on the downhill side, a level loading court
  // uphill. The carriage entrance meets the lane between 785 and 960.
  g.solid(P,0,-7,0,64,7,55,0x736f66,13,0xa39e92,0,13);
  const drive=(a,v)=>{
    const p=P(2+a,0,-v);
    p[1]=v===27.5?y+.05:ground(p[0],p[2])+.13;
    return p;
  };
  for(let v=27.5;v<49.5;v+=4){
    const end=min(49.5,v+4),w=end===49.5?5.7:3.8;
    detail.face(0x8c887e,[drive(-3.8,v),drive(3.8,v),drive(w,end),drive(-w,end)],13,2);
    for(const side of sides){
      const a=drive(side*3.8,v),b=drive(side*w,end);
      detail.face(0x797568,[a,b,[b[0],b[1]-1,b[2]],[a[0],a[1]-1,a[2]]],13);
    }
    stamp(852,-1845-v,7,164);
  }
  // On the steep side, three stair flights connect the public entrance
  // to the lower pavement. Match the last landing to the oblique curb.
  const rise=(y-ground(852,-1793.1)-.2)/39;
  for(let i=0;i<3;i++){
    const start=27.5+8*i,top=-13*i*rise;
    stamp(852,-1845+start+4,9,157);
    for(let j=0;j<13;j++)
      detail.solid(P,2,-8,start+.45*(j+.5),7.8,8+top-(j+1)*rise,.45,stone,13,0xb5afa0);
    for(const side of sides){
      const u=2+side*3.73;
      const rail=(j,h)=>P(u,top+h-j*rise,start+.45*j);
      detail.face(iron,[rail(0,.94),rail(13,.94),rail(13,1.1),rail(0,1.1)]);
      for(const j of [0,6,13])near.solid(P,u,top-j*rise-.21,start+.45*j,.11,1.25,.11,iron);
    }
    if(i<2)detail.solid(P,2,-8,start+6.925,7.8,8+top-13*rise,2.15,stone,13,0xaba698);
  }
  const foot=(a,d)=>{
    const p=P(2+a,0,d?51.95+.21*a:49.35);
    p[1]=d?ground(p[0],p[2])+.12:y-39*rise;
    return p;
  };
  detail.face(0xaba698,[foot(-3.9,0),foot(3.9,0),foot(3.9,1),foot(-3.9,1)],13,2);
  // A converted goods hall. Divide the transverse range at the hall
  // walls so its ridges run north-south and no roof penetrates another.
  const hall=track(register(844,-1845,36,19,y+18,8.7),y,'commercial',layers);
  gable(g,P,-6,0,0,36,18,19,8.7,brick,copper,0);
  g.solid(P,-6,25.38,0,25,2.1,3.6,glass,11,slate,25.38);
  g.solid(P,-6,27.42,0,26,.42,4.3,0x396f65);
  for(const i of sides){
    for(let a=-21;a<12;a+=6){
      // Glazed roof lights follow the slope, with exposed metal edges.
      const pane=(u,d,h=0)=>P(a+u,26.8+h-d*.878,i*d);
      detail.face(0x365764,[pane(-1.65,7.9),pane(1.65,7.9),pane(1.65,3),pane(-1.65,3)],8);
      near.face(iron,[pane(-.06,7.9,.045),pane(.06,7.9,.045),pane(.06,3,.045),pane(-.06,3,.045)]);
      if(a>-6&&a<10)continue;
      detail.solid(P,a-2.58,0,i*9.87,.84,17.7,1.36,0x8b4935);
      const arch=(u,v)=>P(a+u,v,i*9.6);
      detail.face(glass,[arch(-1.84,2),arch(1.84,2),arch(1.84,13),arch(-1.84,13)],8);
      for(let j=0;j<6;j++){
        const arc=(k,r)=>arch(cos(k*PI/6)*r,13+sin(k*PI/6)*r);
        detail.face(glass,[arch(0,13),arc(j,1.84),arc(j+1,1.84)]);
        near.face(0xd4ad80,[arc(j,1.84),arc(j+1,1.84),arc(j+1,2.21),arc(j,2.21)]);
      }
      near.solid(P,a,2,i*9.72,.16,12.9,.15,iron);
      for(const h of [2,6,10,13])near.solid(P,a,h,i*9.71,3.85,.19,.16,h===2?cream:iron);
    }
    for(const h of [15.34,17.64])detail.solid(P,-6,h,i*9.58,36.4,.46,.86,cream);
    detail.solid(P,-24.12,3,i*4.33,.29,10.4,5.86,glass,11,slate,3);
  }
  hall();
  for(const i of sides){
    const wing=track(register(852,-1845+14.25*i,9.5,15,y+12,5.6,0,1),y,'commercial',layers);
    gable(g,(u,v,w)=>P(2-w,v,u),14.25*i,0,0,9.5,12,15,5.6,0x98503b,copper,12);
    for(const k of sides)detail.solid(P,2+k*6.89,0,i*18.95,.76,12.1,.92,0x763e31);
    detail.solid(P,2,0,i*19.21,9.46,5.25,.49,iron);
    if(i<0){
      for(const k of sides)detail.solid(P,2+k*2.27,.16,i*19.54,4.17,4.76,.24,0x777874,-4);
    }else{
      for(let j=-2;j<=2;j++)detail.solid(P,2+j*1.81,0,19.54,1.69,4.98,.24,glass,8);
      near.solid(P,2,2.6,19.72,9.22,.21,.2,cream);
    }
    detail.solid(P,2,5.19,i*20.75,12.13,.29,3.73,0x3a635f);
    for(const k of sides)near.solid(P,2+k*5.4,0,i*22.23,.23,5.25,.23,iron);
    wing();
  }
  // Boiler room with a tapered, banded brick flue.
  const boiler=track(register(831,-1827,15,10,y+7.4),y,'commercial',layers);
  g.solid(P,-19,0,18,15,7.4,10,0x874836,12,slate,0,-2);
  for(let j=-1;j<=1;j++)detail.solid(P,-19+4.9*j,7.35,18,2.63,.63,8,iron,0,glass,0,-1);
  boiler();
  const stack=track(register(837,-1833.55,3.1,3.1,y+33.9),y,'commercial',layers);
  drum(g,P,-13,0,11.45,1.55,33,0x8b4c39,1.04,8);
  drum(g,P,-13,33,11.45,1.23,.84,0x60413a,1.23,8);
  drum(detail,P,-13,33.84,11.45,.87,.05,0x282723,.87,8);
  for(let h=9;h<33;h+=6)drum(near,P,-13,h,11.45,1.62-.015*h,.17,iron,1.62-.015*h,8);
  stack();
  const x=19;
  const clock=track(register(869,-1845,13,13,y+40,25.68),y,'commercial',layers);
  g.solid(P,x,0,0,13,31,13,brick,12,cream);
  g.solid(P,x,24.25,0,14.2,.86,14.2,cream);
  g.solid(P,x,30.5,0,14.4,1.32,14.4,cream);
  g.solid(P,x,31.8,0,10,5,10,glass);
  drum(g,P,x,36.5,0,8.8,8,copper,3.35,8);
  drum(g,P,x,44.5,0,3.35,3.38,0x31584f,4.9,8);
  drum(g,P,x,47.88,0,4.9,17.8,copper,0,8);
  for(const i of sides)for(const j of sides){
    detail.solid(P,x+4.93*i,31.6,j*4.93,.91,5.1,.91,cream);
    const dial=(a,b)=>i===1?P(x+a,27.8+b,j*6.61):P(x+j*6.61,27.8+b,a);
    for(let n=0;n<16;n++){
      const pt=k=>dial(2.32*cos(k*PI/8),2.32*sin(k*PI/8));
      detail.face(cream,[dial(0,0),pt(n),pt(n+1)]);
    }
    const hands=(a,b)=>i===1?P(x+a,27.8+b,j*6.74):P(x+j*6.74,27.8+b,a);
    for(let n=0;n<12;n++){
      const a=n*PI/6,c=cos(a),s=sin(a),r=n%3?1.97:1.74;
      const tick=(d,w)=>hands(d*c-s*w,d*s+c*w);
      near.face(iron,[tick(r,-.071),tick(2.21,-.071),tick(2.21,.071),tick(r,.071)]);
    }
    near.face(iron,[hands(-.13,-.08),hands(.13,.08),hands(-.6,1.95),hands(-.85,1.81)]);
    near.face(iron,[hands(-.12,.12),hands(.12,-.12),hands(1.36,.41),hands(1.25,.63)]);
  }
  clock();
  for(const i of sides)for(let j=0;j<9;j++){
    const z=-1870+j*6,x=850+i*35;
    gardenTrees.push([x,ground(x,z),z,7.1+j%3,6.24,.109*j]);
  }
}
function city({zone,ground,register,stamp,poles}){
  const layers=zone('Vesterport'),[g,d,near]=layers;
  // The east offices face the arterial. The lower residential terraces
  // turn west to the local street. Both rise above the high corner of
  // their lot, with the full depth of the plinth on the downhill side.
  for(const [x,z,r,east] of [[2280,4145,.162,true],[2170,3980,.108,false]]){
    const c=cos(r),s=sin(r),y=ground(x,z)+(east?4:2.55),P=frame(x,y,z,c,s);
    const sign=east?1:-1,entry=east?-15:0,base=east?9:6;
    const trim=east?0xa8b7b9:0xd6c09e;
    stamp(x,z,44,151);
    register(x,z,62,56,y+base,0,c,s);
    g.solid(P,0,-8,0,62,8,56,0x726e68,13,0xa59e90,0,13);
    g.solid(P,0,0,0,56,base-.7,48,east?0x3d535c:0x955a45,east?11:12,0x666564);
    g.solid(P,0,base-.71,0,57,.71,49,trim,0,0x81807a,0,-2);
    // Street-facing portico, glazed vestibule and weather cover, all
    // aligned with the approach instead of dropping cars at a blank wall.
    d.solid(P,sign*28.24,0,entry,.8,3.43,9,glass,11);
    d.solid(P,sign*29.46,3.42,entry,4.47,.34,13.6,trim,0,slate);
    for(const k of sides){
      near.solid(P,sign*30.57,0,entry+k*5.81,.37,3.51,.37,iron);
      near.solid(P,sign*28.73,0,entry+k*.83,.2,2.69,1.55,0x30404b,8);
    }
    // The ends stop at the shoulders of the road ribbons, at 75 and
    // 47.5 metres from the site centres. Fill below each ramp to grade.
    const curb=east?66:43.5,start=east?31:36.5;
    if(!east)for(let i=0;i<11;i++)
      d.solid(P,-31.25-.5*i,-3.4,entry,.5,3.24-.154*i,10.6,stone,13,0xb3ada0);
    const apron=(u,v)=>{
      const t=(u-start)/(curb-start),w=(east?4:3.55)+2*max(0,4*t-3);
      const p=P(sign*u,0,entry+w*v),h=ground(p[0],p[2]);
      p[1]=max(h+.12,(y-(east?0:1.88))*(1-t)+(h+.12)*t);
      return p;
    };
    for(let u=start;u<curb;u+=4){
      const v=min(curb,u+4);
      const a=apron(u,-1),b=apron(u,1),c=apron(v,1),e=apron(v,-1);
      d.face(east?0x737577:0xa39f96,[a,b,c,e],13,2);
      for(const [p,q] of [[a,e],[b,c]])
        d.face(0x817b71,[p,q,[q[0],q[1]-4,q[2]],[p[0],p[1]-4,p[2]]],13);
      stamp(a[0],a[2],8,123);stamp(b[0],b[2],8,123);
    }
    for(const k of sides){
      // Setbacks, lift cores and the plant decks give each tower its
      // own silhouette from the air. One damage range includes all LODs.
      const [u,v,w,depth,height,paint]=east
        ?k>0?[11.6,5.4,21.5,29,75,0x597789]:[-13,-5.5,20,32,45,0xa5b0a9]
        :k>0?[14,-2,17,38,51,0xd4c6b1]:[-10,6,24,26,30,0xa46351];
      const [a,,b]=P(u,0,v);
      const owner=register(a,b,w,depth,y+height+4,0,c,s);
      const tower=track(owner,y+base,'tower',layers);
      const step=height-(east?12:9),setback=east?4:6;
      const center=v-k*setback/2,span=depth-setback;
      g.solid(P,u,base,v,w,step-base,depth,paint,east?11:12,slate,base);
      g.solid(P,u,step-.27,v,w+.7,.46,depth+.8,trim,0,0x847f74,0,-2);
      g.solid(P,u,step+.17,center,w-1.8,height-step-.17,span,east?0x52696d:paint,11,slate,step);
      g.solid(P,u,height-.41,center,w-.63,.66,span+.9,trim,0,0x686b6a,0,-2);
      const core=u+k*.17*w;
      g.solid(P,core,height+.22,center,w*.4,3.63,span*.47,east?iron:stone,13,trim,0,-2);
      if(east){
        // Fins on the exposed ends and bronze spandrels across the lobby.
        for(const side of sides)for(let j=-2;j<=2;j++)
          d.solid(P,u+j*w*.21,base,v+side*depth*.5,.32,step-base,.91,trim);
        g.solid(P,u,base+5.3,v,w+.37,.6,depth+.4,0xb39069);
      }else{
        // Projecting balconies, interrupted at the stairs.
        for(let h=base+3;h<step-.5;h+=3){
          const a=u+k*w*.5,z=v+k*depth*.18;
          d.solid(P,a+k*.72,h,z,1.78,.24,depth*.51,cream);
          const rail=(l,t,x=1.57)=>P(a+k*x,h+t,z+depth*l);
          near.face(0x527077,[rail(-.25,.24),rail(.25,.24),rail(.25,1.3),rail(-.25,1.3)],-6);
          for(const j of [-.25,0,.25])near.face(j?0x527077:trim,[
            rail(j,.24,0),rail(j,.24),rail(j,1.3),rail(j,1.3,0)],j?-6:0);
        }
        g.solid(P,u+k*w*.48,base,v-k*depth*.32,1.51,step-base+1.13,4.17,0x764f41);
      }
      for(let j=-1;j<=1;j++){
        d.solid(P,u-k*w*.24,height+.24,center+j*3.46,3.12,1.32,2.87,iron,0,0xb3b8b0,0,-3);
        d.solid(P,u+j*3.42,height+.25,center-k*span*.34,2.98,.38,3.53,iron,0,0x34546a,0,-1);
      }
      for(const side of sides){
        near.solid(P,u,height+.24,center+side*(span*.5+.33),w-.81,.65,.19,trim);
        near.solid(P,u+side*(w*.5-.43),height+.24,center,.19,.65,span+.59,trim);
      }
      // The setback is a usable terrace. A narrow planted edge breaks
      // up the horizontal slab from above without hiding upper windows.
      const lip=v+k*depth*.5;
      d.solid(P,u,step+.17,lip,w+.47,.77,.37,trim);
      for(const side of sides){
        const offset=u+side*w*.29;
        near.solid(P,offset,step+.18,lip-k*.95,w*.28,.51,1.18,stone,0,0x475830);
        near.solid(P,offset,step+.68,lip-k*.95,w*.26,.59,1.07,side>0?0x495c34:0x5b6d39);
      }
      if(k>0){
        const top=height+(east?15:10);
        g.solid(P,core,height+3.8,center,.68,top-height-3.8,.68,iron);
        d.solid(P,core,top,center,.96,.53,.96,0xff5845,9);
        owner.light=P(core,top+.53,center);
        poles.push(owner.light);
      }
      tower();
    }
    for(let i=-2;i<=2;i++){
      const [u,,v]=P(i*11,0,-30);stamp(u,v,8,136);
      d.solid(P,i*11,-.6,-27,8,1,1.78,stone,0,0x596c32);
      near.solid(P,i*11,.39,-27,7.63,i%2?.71:1.1,1.48,i%2?0x485535:0x62713a);
      if(i%2)near.solid(P,i*11,0,-25.82,5,.48,.53,0x755447);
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
