import * as T from './three.module.js';
import {carrier} from './airfields.js';

// Deck coordinates in metres. The bow points down -Z and the waterline is -20.
// All fittings are static. Batch by finish, including the lamps and deck paint.
const port = -1, starboard = 1, sides = [port,starboard];
const steel=0x758794, hull=0x596b79, dark=0x26333e, lip=0x99a8ae, soot=0x18232b,
      glass=0x183644, light=0xc4cccd, white=0xe7e4cf, gold=0xf4b439, red=0xe45232;

function batch() {
  const positions=[],colors=[],indices=[],tone=new T.Color();
  function face(a,b,c,d,color) {
    const n=positions.length/3;
    tone.setHex(color);
    positions.push(...a,...b,...c);
    indices.push(n,n+1,n+2);
    if(d) {
      positions.push(...d);
      indices.push(n,n+2,n+3);
    }
    for(let i=0;i<(d?4:3);i++) colors.push(tone.r,tone.g,tone.b);
  }
  function rect(x,z,w,d,color,y=0) {
    const l=x-w/2,r=x+w/2,a=z-d/2,b=z+d/2;
    face([l,y,a],[l,y,b],[r,y,b],[r,y,a],color);
  }
  function line(x,z,x1,z1,w,color) {
    const k=.5*w/Math.hypot(x1-x,z1-z),dx=(z1-z)*k,dz=(x-x1)*k;
    face([x-dx,0,z-dz],[x1-dx,0,z1-dz],[x1+dx,0,z1+dz],[x+dx,0,z+dz],color);
  }
  // Rings run clockwise as seen from below. Each panel has its own vertices
  // for a hard edge without needing a separate material per plate.
  function skin(a,b,color) {
    for(let i=0;i<a.length;i++) {
      const j=(i+1)%a.length;
      face(a[i],b[i],b[j],a[j],color);
    }
  }
  function cap(ring,color) {
    for(let i=1;i<ring.length-1;i++) face(ring[0],ring[i+1],ring[i],null,color);
  }
  function box(x,y,z,w,h,d,color) {
    const l=x-w/2,r=x+w/2,f=z-d/2,a=z+d/2,b=y-h/2,t=y+h/2;
    skin([[l,b,f],[r,b,f],[r,b,a],[l,b,a]],[[l,t,f],[r,t,f],[r,t,a],[l,t,a]],color);
    rect(x,z,w,d,color,t);
    rect(x,z,-w,d,color,b);
  }
  function post(x,y,z,r,h,color,top=r,n=8) {
    const ring=(height,radius)=>Array.from({length:n},(_,i)=>{
      const a=2*Math.PI*i/n;
      return [x+radius*Math.cos(a),height,z+radius*Math.sin(a)];
    });
    const a=ring(y,r),b=ring(y+h,top);
    skin(a,b,color);
    cap(b,color);
  }
  function mesh(name,material) {
    const g=new T.BufferGeometry();
    g.setAttribute('position',new T.Float32BufferAttribute(positions,3));
    g.setAttribute('color',new T.Float32BufferAttribute(colors,3));
    g.setIndex(indices);
    g.computeVertexNormals();
    g.computeBoundingSphere();
    const obj=new T.Mesh(g,material);
    obj.name=name;
    return obj;
  }
  return {face,rect,line,skin,cap,box,post,mesh};
}

function buildHull(b,lights) {
  // Loft the flared hull from station widths. The fine bow recedes below
  // the foredeck, while the near-vertical transom has a recessed boat bay.
  const stations=[[-158,.45],[-149,5],[-130,11],[-100,17],[-77,19],[96,19],[124,18],[152,15.5]];
  const bands=[[-25,.68],[-20.35,.89,0x743c35],[-18.7,.94,soot],[-16.3,.97,0x3c4c58],
               [-9,1,hull],[-7.8,1.05,steel],[-4,1.12,0x3d515e],[-1.6,1.19,dark]];
  let prev;
  for(const [y,k,c] of bands) {
    const frame=(s,[z,w])=>[s*w*k,y,z+Math.max(0,(-z-66)/92)*(-y)*.65];
    const ring=[...stations.map(f=>frame(starboard,f)),...stations.map(f=>frame(port,f)).reverse()];
    if(prev) b.skin(prev,ring,c);
    prev=ring;
  }
  for(const s of sides) {
    // Sponsons, boat recesses and triangular knees under the overhangs.
    for(let i=0;i<6;i++) {
      const z=-65+30*i;
      b.box(s*20,-6.05,z,2.5,4.1,26,soot);
      b.box(s*21.7,-8.1,z,5.8,.55,28,steel);
      b.box(s*23.7,-7.68,z,.28,.45,27,lip);
      b.box(s*21.4,-4,z,3.4,.5,27,hull);
      for(let j=-1;j<=1;j++) {
        const a=z+j*8.5;
        if((i+j)%3===0) {
          b.box(s*22.4,-6.8,a,1.85,1.05,7.3,red);
          b.box(s*22.2,-5.94,a,1.5,.74,4.6,lip);
          b.box(s*23,-5.88,a,.05,.4,3.7,glass);
        } else {
          b.box(s*21.32,-6.4,a,.18,2.9,7.2,0x445864);
          for(let t=-1;t<=1;t++) b.box(s*21.49,-6.2+t*.54,a,.25,.18,6.7,steel);
        }
      }
    }
    for(let z=-78;z<=102;z+=15) {
      const l=s===port?31:36;
      b.face([s*19,-12,z-1],[s*l,-1.48,z-1],[s*19,-1.48,z-1],null,hull);
      b.face([s*19,-12,z+1],[s*19,-1.48,z+1],[s*l,-1.48,z+1],null,hull);
      b.face([s*19,-12,z-1],[s*19,-12,z+1],[s*l,-1.48,z+1],[s*l,-1.48,z-1],0x465762);
    }
    for(let z=-70;z<90;z+=8)
      b.box(s*19.02,-10.15,z,.15,.64,2.35,dark);
  }
  b.box(0,-8.85,152.1,23,8,.3,soot);
  b.box(0,-12.58,153,26,.7,6,steel);
  b.box(0,-7.2,152.45,17,4.4,.3,0x344451);
  for(let i=0;i<5;i++) b.box(0,-8.9+i*.78,152.68,16,.2,.25,hull);
  b.box(0,-4.9,153,32,.6,5,hull);
  b.box(0,-3.1,154,30,3.2,2,steel);
  for(let i=-8;i<=8;i++) b.box(i*1.7,-3.18,155.03,1.34,.94,.15,glass);
  for(const s of sides) {
    b.box(14*s,-8.7,152.3,2,7,.9,steel);
    for(let j=0;j<4;j++) b.box(14*s,-10.68+j*1.4,152.8,2,.46,.22,white);
    b.box(s*18.5,-3.8,153.3,5.5,3.8,5.4,hull);
    b.box(s*18.5,-2.6,156.07,5,.72,.2,dark);
    lights.box(s*18.5,-2.6,156.2,3.4,.23,.14,0xffc663);
  }
}

// Station widths of the flight deck. Even the ends carry a full 50 m lane.
const {rim}=carrier;
function buildDeck(b,p,l) {
  for(const s of sides) {
    for(let i=1;i<rim.length;i++) {
      const [a,la,ra]=rim[i-1],[z,lz,rz]=rim[i];
      const x=s*(s<0?la:ra),u=s*(s<0?lz:rz);
      const layer=(y,h,c)=>b.face([x,y,a],[u,y,z],[u,y+h,z],[x,y+h,a],c);
      layer(-1.8,1.18,0x384957);
      layer(-.62,.4,steel);
      layer(-.22,.22,lip);
      b.face([x,-1.8,a],[u,-1.8,z],[0,-1.8,z],[0,-1.8,a],dark);
      const e=s*25;
      if(x!==e && u!==e) b.face([e,0,a],[e,0,z],[u,0,z],[x,0,a],0x50575a);
      else if(x!==u) b.face([e,0,a],[e,0,z],x!==e?[x,0,a]:[u,0,z],null,0x50575a);
      if(x!==e||u!==e) p.line(x-s*.5,a,u-s*.5,z,.28,gold);
    }
    // Flush edge lights leave the whole approach clear.
    for(let z=-155;z<160;z+=10) {
      l.rect(s*24.65,z,.48,1.35,0xdaf6ff);
      if(Math.abs(z)>145) l.box(s*25.08,-.25,z,.2,.44,1,0x7abfff);
    }
    const end=160*s;
    b.face([-25,0,end],[25,0,end],[25,-1.8,end],[-25,-1.8,end],hull);
    b.box(0,-.71,end,50,.58,.16,dark);
    for(let x=-24;x<=24;x+=3)
      l.box(x,-.71,end+s*.13,1.76,.34,.24,s===starboard?0x42ff9b:0xff4333);
  }

  // Deck plates share exact boundaries. Keep the centre band continuous
  // so the fine paint can use polygon offset instead of floating surfaces.
  const lanes=[-25,-21,-13,-6,-.54,.54,6,13,21,25];
  const slate=[0x444b50,0x464d51,0x454c51,0x474e52,0x42494e];
  for(let i=1;i<lanes.length;i++) for(let j=0;j<20;j++) {
    const c=i===5?0x222b30:slate[(i*3+j*7+j*i)%slate.length];
    b.rect((lanes[i-1]+lanes[i])/2,-152+16*j,lanes[i]-lanes[i-1],16,c);
  }
  for(const s of sides) {
    // Recessed tie downs, outer guide rails, paired touchdown-zone bars.
    for(let j=0;j<38;j++) for(const x of [9,15,23])
      p.rect(x*s,-148+j*8,.26,.27,0x283138);
    p.rect(24*s,0,.24,318,white);
    p.rect(20*s,0,.51,319,white);
    p.rect(19.3*s,0,.18,319,gold);
    for(let z=-150;z<=150;z+=12) p.rect(s*17.9,z,.5,5.9,white);
    for(const z of [138,114,41,15,-11,-37,-63,-89]) {
      p.rect(11.72*s,z,4.65,1.08,white);
      p.rect(11.72*s,z-2.2,4.65,.47,white);
    }
    for(let i=0;i<8;i++) {
      p.rect(s*(2.6+1.75*i),153,1.1,9.6,white);
      p.rect(s*(2.6+1.75*i),-153,1.1,9.6,white);
    }
    // Scuffing at the touchdown end. Break the streaks at the wire covers.
    for(let j=0;j<4;j++) for(let k=0;k<7;k++)
      p.rect(s*(1.5+k*.29),57+j*12+Math.sin(k)*.8,.12+(k%2)*.11,
             5+3*Math.sin(17*k+j),k%2?0x303639:0x393f42);
    for(let z=124;z>=-98;z-=9) {
      if(z<52||z>106) p.rect(s*.86,z,.22,4.5,white);
    }
    for(const z of [-108,126]) p.line(s*1.55,z,s*6,z+5,.72,white);
  }
  // Flush, high-contrast arresting wire covers, 12 m spacing.
  for(const z of carrier.wires) {
    p.rect(0,z,33,.68,soot);
    p.rect(0,z-.45,33,.17,lip);
    for(const s of sides) {
      p.rect(17*s,z,.85,2.5,gold);
      p.rect(12.4*s,z-3,5.5,1.75,white);
    }
  }
  for(const [z,a] of [[-159,-142],[-114,63.35],[64.4,75.35],[76.4,87.35],[88.4,99.35],[100.4,159]])
    p.rect(0,(z+a)/2,.6,a-z,gold);

  // Large stencil on the foredeck, read from the approach.
  p.rect(-5.5,-135.5,9,2.5,white);
  p.line(-2.35,-134.25,-8,-118.4,2.5,white);
  for(const z of [-135.5,-127.6,-119.7]) p.rect(5.5,z,9,2.5,white);
  p.rect(8.75,-131.55,2.5,5.4,white);
  p.rect(2.25,-123.65,2.5,5.4,white);
}

function buildIsland(b,p,l) {
  // Chamfered deckhouse with stacked, overhanging bridge galleries.
  const ring=(x,y,z,w,d,k=.8)=>[[x-w+k,y,z-d],[x+w-k,y,z-d],[x+w,y,z-d+k],[x+w,y,z+d-k],
      [x+w-k,y,z+d],[x-w+k,y,z+d],[x-w,y,z+d-k],[x-w,y,z-d+k]];
  function house(x,z,levels) {
    let prev;
    for(const [y,w,d,c] of levels) {
      const r=ring(x,y,z,w,d);
      if(prev) b.skin(prev,r,c);
      prev=r;
    }
    b.cap(prev,steel);
  }
  house(34.6,-2,[[0,6,23],[.7,6,23,dark],[2.5,5.8,22,hull],[7.7,5.6,21,steel],[8,5.6,21,lip]]);
  house(34.7,-4,[[8,5,19],[12.2,4.9,17.9,steel],[12.45,5.2,18.2,dark]]);
  for(const [y,z,d,w] of [[12.45,-5,18.6,6.5],[16.7,-11,11,5.9]]) {
    house(34.7,z,[[y,w,d],[y+.5,w,d,lip],[y+.84,w-1,d-1,steel],
        [y+2.8,w-.4,d-.4,glass],[y+3,w,d,soot],[y+3.35,w,d,lip],[y+4.25,w-1,d-1,steel]]);
    for(const s of sides) {
      const x=34.7+s*(w-.4);
      for(let i=-d+2.5;i<d-2;i+=2.55)
        b.face([x,y+2.8,z+i],[x,y+2.8,z+i+.18],[x-.58*s,y+.84,z+i+.18],[x-.58*s,y+.84,z+i],lip);
      for(let i=-2;i<=2;i++) {
        const x=34.7+i*1.84,a=z+s*(d-.4);
        b.face([x,y+2.8,a],[x+.18,y+2.8,a],[x+.18,y+.84,a-s*.58],[x,y+.84,a-s*.58],light);
      }
    }
  }
  for(const s of sides) {
    for(let j=0;j<4;j++) b.box(34.6+5.78*s,4.7+j*.45,9,.24,.19,11,dark);
    for(let j=0;j<6;j++) b.box(34.6+5.79*s,4,-19+2.76*j,.32,2.6,1.48,hull);
    b.box(34.6+5.8*s,7.6,-3,.74,.33,38,lip);
    b.box(34.6+5*s,10.23,-11,.33,1.5,13.5,glass);
    for(let j=0;j<5;j++) b.box(34.6+5*s,10.23,-17+3*j,.46,1.57,.2,lip);
    for(const z of [-23,12]) l.box(34.7+6.56*s,13,z,.24,.32,.7,s===port?0xff4830:0x4fffa3);
  }
  // Aft-facing island number and the separated exhaust uptake.
  b.box(34.65,4.9,20.43,8.7,5.15,.7,hull);
  for(const y of [3.25,4.9,6.55]) b.box(36.42,y,20.82,2.8,.52,.1,white);
  b.box(37.56,5.72,20.82,.52,1.18,.1,white);
  b.box(35.28,4.08,20.82,.52,1.18,.1,white);
  b.box(32.9,6.55,20.82,2.8,.52,.1,white);
  b.face([33.78,6.29,20.88],[34.3,6.29,20.88],[32.5,3,20.88],[31.98,3,20.88],white);
  house(35,7,[[16.7,3.75,4.25],[22,3.28,3.5,hull],[23.8,3.4,3.5,dark]]);
  for(const s of sides) b.post(35+s*1.62,23.8,7,1.3,1,soot);
  house(35,-12,[[20.95,3.3,4.5],[27.6,2.45,3.35,steel],[28,2.6,3.5,lip]]);
  for(const s of sides) {
    b.box(35,26,-12+s*4,4,.1,.15,dark);
    b.face([33,22.7,-12+s*4.28],[37,22.7,-12+s*4.28],[37,26.5,-12+s*3.61],[33,26.5,-12+s*3.61],0x40515b);
    b.face([35+s*3.1,22.7,-14],[35+s*3.1,22.7,-10],[35+s*2.64,26.5,-10],[35+s*2.64,26.5,-14],0x40515b);
    const x=34.7+s*3.62;
    b.post(x,20.9,-4.1,1.04,1.55,hull);
    b.post(x,22.45,-4.1,1.33,1.12,light,1.56,10);
    b.post(x,23.57,-4.1,1.56,.92,light,1.22,10);
    b.post(x,24.49,-4.1,1.22,.68,light,.38,10);
    b.post(x,20.9,-18.5,.12,8,lip,.06,5);
  }
  b.post(35,28,-12,1.15,12,hull,.43);
  for(const [y,w] of [[29,11],[34,7.6],[38.4,5]]) {
    b.box(35,y,-12,w,.41,.72,steel);
    for(const s of sides) b.post(35+s*w*.47,y,-12,.14,3,light,.09,5);
  }
  b.box(35,31,-12,8,2.2,.74,dark);
  b.box(35,31,-11.55,7.65,1.8,.19,lip);
  b.post(35,40,-12,.21,5.6,steel,.1);
  l.post(35,45.6,-12,.25,.4,0xff3928);
  for(const s of sides) {
    const x=34.6+s*6.46;
    p.rect(x,-2,.5,46,soot);
    for(let i=0;i<16;i++) p.rect(x,-24+i*2.94,.34,1.62,gold);
  }
}

function outfitting(b,p,l) {
  // Edge lifts, striped safety boxes and deck tugs.
  for(const [x,z] of [[-30,-29],[-29,68],[32.4,-59],[32.2,54]]) {
    const w=x>0?11:6;
    p.rect(x+.51,z,w-1.02,23,0x394449);
    for(const s of sides) {
      p.rect(x+s*(w/2+.25),z,.28,23.6,white);
      p.rect(x,z+s*11.7,w,.28,white);
    }
    for(let j=0;j<11;j++) p.line(x-w/2+.12,z-10+j*2,x-w/2+.84,z-11+j*2,.4,gold);
  }
  for(const [x,z] of [[-29,-2],[-30,7],[31,-82],[33,82]]) {
    b.box(x,.4,z,2.45,.76,4.75,soot);
    b.box(x,.87,z,2.6,.59,4.53,gold);
    b.box(x,.65,z+2.3,2.1,.25,.41,lip);
    b.box(x,1.52,z-.84,2,.88,1.57,glass);
    b.box(x,2,z-.84,2.27,.19,1.86,gold);
    for(const s of sides) for(const t of sides) b.box(x+1.24*s,.43,z+t*1.48,.33,.85,.93,dark);
  }
  // Optical landing lights in a port-side recess. The amber lens and
  // green datum lights are fixed references, not a live glide-slope signal.
  b.box(-28.8,1.25,120,.55,2.5,.54,steel);
  b.box(-28.8,2.55,120,5.5,1.55,.66,soot);
  for(const s of sides) for(let i=0;i<3;i++)
    l.box(-28.8+s*(.9+i*.68),2.56,120.4,.49,.35,.19,0x3dff83);
  l.box(-28.8,2.55,120.42,.49,1.12,.24,0xffb526);
  for(const x of [-32.9,39.85]) for(let j=0;j<5;j++)
    b.box(x,-2.04,-48+j*18,2,.84,12.5,hull);
}

// No moving parts, per-frame updates, DOM dependencies or texture requests.
export function makeCarrier() {
  const b=batch(), p=batch(), l=batch(), group=new T.Group();
  group.name='Carrier 72';
  buildHull(b,l);
  buildDeck(b,p,l);
  buildIsland(b,p,l);
  outfitting(b,p,l);
  const surface={vertexColors:true,side:T.DoubleSide};
  const decal={...surface,polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-2};
  group.add(b.mesh('Hull and island',new T.MeshStandardMaterial({...surface,roughness:.73,metalness:.14})),
    p.mesh('Flight deck markings',new T.MeshLambertMaterial(decal)),
    l.mesh('Approach lights',new T.MeshBasicMaterial({...decal,toneMapped:false})));
  return group;
}
