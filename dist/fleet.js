import * as T from './three.module.js';
import {breakable} from './shipwreck.js';
import {airborne} from './airborne.js';

// North Coast's two unmanned signals ships. All dimensions are metres.
// A common hull, a close-detail pass, a rotating antenna and two effects
// batches keep draw calls independent of the number of fittings.
const tau = 2 * Math.PI, { sin, cos, max, min, exp } = Math;
const sides = [-1, 1], V = (...xyz) => new T.Vector3(...xyz), up = V(0, 1, 0);
const dark = 0x1e282d, boot = 0x14191c, hull = 0x485863, steel = 0x6c7e88;
const deck = 0x414c51, plate = 0x95a3a8, silver = 0xb3bfc0, white = 0xece8dd;
const orange = 0xfd631a, yellow = 0xffbf37, glass = 0x122d3b;
const unit = new T.BoxGeometry(), cylinders = new Map();

// One mipmapped coating for every steel surface, generated only on a sortie
// that needs a target. Staggered seams, burnished edges and oxide bleed
// break up the flat plate colour without another material or decal pass.
function coating() {
  const size=256, pixels=new Uint8Array(size*size*4);
  let seed=447;
  const rand=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)>>>8)/16777216;
  for(let x=0;x<size;x++){
    const iron=rand()**4,begin=rand()*size,length=17+rand()*80;
    for(let y=0;y<size;y++){
      const dx=(x+(y>>6)*32)%128,dy=y%64;
      const rust=iron*max(0,1-((y+size-begin)%size)/length)*(9+38*rand());
      const seam=dx===0||dy===0,lip=dx===1||dy===1;
      const stain=6*sin((x*2+y)*tau/size)+3*cos((x*7-y*3)*tau/size);
      const v=min(255,217+stain+rand()*31+(seam?-42:lip?18:0));
      const i=4*(x+size*y);
      pixels[i]=v-rust*.42;pixels[i+1]=v-rust;pixels[i+2]=v-rust*1.43;pixels[i+3]=255;
    }
  }
  const map=new T.DataTexture(pixels,size,size);
  map.wrapS=map.wrapT=T.RepeatWrapping;
  map.generateMipmaps=true;map.minFilter=T.LinearMipmapLinearFilter;
  map.magFilter=T.LinearFilter;map.needsUpdate=true;
  return map;
}

// Project each flat triangle once. The same deck coordinates survive
// fracture, so its seams stay put when the two sections roll apart.
function projectPaint(g){
  if(g.attributes.uv)return g;
  const {position:p,normal:n}=g.attributes,uv=new Float32Array(p.count*2);
  for(let i=0;i<p.count;i+=3){
    const x=Math.abs(n.getX(i)),y=Math.abs(n.getY(i)),z=Math.abs(n.getZ(i));
    const deck=y>max(x,z),broadside=!deck&&x>z;
    for(let k=i;k<i+3;k++){
      uv[2*k]=(broadside?p.getZ(k):p.getX(k))/16+.321;
      uv[2*k+1]=(deck?p.getZ(k):p.getY(k))/10+.12;
    }
  }
  g.setAttribute('uv',new T.BufferAttribute(uv,2));
  return g;
}

function batch() {
  const pos = [], rgb = [], p = V(), col = new T.Color();
  function vertex(point,shade=1) {
    pos.push(...point);
    rgb.push(col.r*shade, col.g*shade, col.b*shade);
  }
  function quad(a,b,c,d,color) {
    col.setHex(color);
    vertex(a); vertex(b); vertex(c);
    if (d) { vertex(c); vertex(d); vertex(a); }
  }
  // Interpolate contact shading across the narrow aprons of the decks.
  function apron(a,b,c,d,light) {
    col.setHex(boot);
    vertex(a); vertex(b);
    col.setHex(light);
    vertex(c); vertex(c); vertex(d);
    col.setHex(boot);
    vertex(a);
  }
  function add(shape, x,y,z, width,height,length, color, rot) {
    const attr = shape.attributes.position;
    col.setHex(color);
    for (let i = 0, n = shape.index?.count ?? attr.count; i < n; i++) {
      p.fromBufferAttribute(attr, shape.index?.getX(i) ?? i);
      p.set(p.x*width, p.y*height, p.z*length);
      if (rot) p.applyQuaternion(rot);
      pos.push(p.x+x,p.y+y,p.z+z);
      rgb.push(col.r, col.g, col.b);
    }
  }
  function box(x,y,z,w,h,d,c,rot) { add(unit,x,y,z,w,h,d,c,rot); }
  function pipe(x,y,z,r,h,c,r2=r,n=10) {
    const ratio = r2/r, key = n+'_'+ratio;
    if (!cylinders.has(key)) cylinders.set(key,new T.CylinderGeometry(ratio,1,1,n));
    add(cylinders.get(key),x,y+h*.5,z,r,h,r,c);
  }
  function beam(a,b,w,c,d=w) {
    const v = V(...b).sub(V(...a)), len = v.length();
    const q = new T.Quaternion().setFromUnitVectors(up,v.normalize());
    box((a[0]+b[0])*.5,(a[1]+b[1])*.5,(a[2]+b[2])*.5,w,len,d,c,q);
  }
  // Chamfered deckhouses are lofted between parallel waterplanes.
  function stack(x,z,layers,cap) {
    let prev;
    for (const [y,w,d,k,c] of layers) {
      const ring = [[-w+k,-d],[w-k,-d],[w,-d+k],[w,d-k],[w-k,d],[-w+k,d],[-w,d-k],[-w,-d+k]]
        .map(([a,b]) => [a+x,y,b+z]);
      if (prev) for (let i=0; i<8; i++) {
        const j=(i+1)%8;
        col.setHex(c);
        const shade=y-prev[i][1]>.65?.67:.91;
        vertex(prev[i],shade);vertex(prev[j],shade);vertex(ring[j]);
        vertex(ring[j]);vertex(ring[i]);vertex(prev[i],shade);
      }
      prev = ring;
    }
    for (let i=1; i<7; ++i) quad(prev[0],prev[i],prev[i+1],null,cap);
  }
  function ring(x,y,z,r,thick,c,n=40) {
    const p = (radius,i) => [x + radius*cos(i*tau/n),y,z + radius*sin(i*tau/n)];
    for (let i=0; i<n; ++i) quad(p(r,i),p(r,i+1),p(r-thick,i+1),p(r-thick,i),c);
  }
  function finish() {
    const g = new T.BufferGeometry();
    g.setAttribute('position',new T.Float32BufferAttribute(pos,3));
    g.setAttribute('color',new T.Float32BufferAttribute(rgb,3));
    g.computeVertexNormals();
    g.computeBoundingSphere();
    return projectPaint(g);
  }
  return { box, add, pipe, beam, quad, apron, stack, ring, finish };
}

function shipyard() {
  const main = batch(), fine = batch();
  const { box, pipe, beam, quad, stack, ring } = main;
  const frames = [[-91,.09,11.8],[-84,3,11],[-73,7.7,10],[-57,11.8,9.2],[-43,13.1,9.2],
                  [-31,13.6,9.2],[48,13.6,9.2],[70,12.9,9.2],[79,11,9.2],[82,9.5,9.2]];
  const rim = (f,s) => [s*f[1],f[2],f[0]];
  // Flared bow, hard chine, boot stripe, antifouling paint and coaming.
  function section([z,w,y],s) {
    const flare = max(0,(-z-28)/63);
    return [[-7,.68,7,0x722e20],[-.32,.89,4,0x75382c],[.9,.92,3.5,boot],
            [3.3,.973,2.2,0x333f49],[y-.53,1,.11,hull],[y-.31,1,0,silver],[y,1,0,dark]]
      .map(([h,k,r,c]) => [[s*w*k,h,z+r*flare],c]);
  }
  // Broadside plating follows the actual chine, including the flare at the
  // bows. A half plate offsets alternate courses. Keep the small weld beads
  // and rain streaks in the close batch, the steel tones in the common hull.
  function plates(a,b,c,d,s) {
    const point=(t,v,offset=0)=>a.map((n,k)=>{
      const left=n+v*(b[k]-n),right=d[k]+v*(c[k]-d[k]);
      return left+(right-left)*t+(k===0?s*offset:0);
    });
    const length=d[2]-a[2],count=Math.ceil(length/8.8);
    const paint=[0x485863,0x465661,0x4a5964,0x455561,0x4c5c66];
    for(let j=0;j<2;j++){
      const bottom=j*.5,top=bottom+.5;
      for(let k=0;k<count+j;k++){
        const u=max(0,(k-j*.5)/count),v=min(1,(k+1-j*.5)/count);
        const n=Math.floor(a[2]+97)*3+11*k+13*j+s;
        quad(point(u,bottom),point(u,top),point(v,top),point(v,bottom),paint[n%paint.length]);
        if(length<5)continue;
        const end=u+.042/length;
        fine.quad(point(u,bottom,.018),point(u,top,.018),point(end,top,.018),point(end,bottom,.018),0x354652);
        if(j&&n%3===1){
          const t=(u+v)*.5;
          fine.quad(point(t-.11/length,1,.02),point(t+.16/length,1,.02),
            point(t, .64+.14*sin(n),.02),null,0x533f36);
        }
      }
    }
    fine.quad(point(0,.5,.018),point(0,.511,.018),point(1,.511,.018),point(1,.5,.018),0x5d6a70);
  }
  for (const s of sides) {
    for (let i=1; i<frames.length; i++) {
      const a=frames[i-1], b=frames[i], l=section(a,s), r=section(b,s);
      for (let j=1; j<l.length; j++) {
        if(j===4)plates(l[j-1][0],l[j][0],r[j][0],r[j-1][0],s);
        else quad(l[j-1][0],l[j][0],r[j][0],r[j-1][0],r[j][1]);
      }
      quad([0,a[2],a[0]],rim(a,s),rim(b,s),[0,b[2],b[0]],i%3===0?0x444f54:deck);
      // Expose a closed, red keel when a broken section rolls over.
      const keel=l[0][0],next=r[0][0];
      quad(keel,[0,-8.05,keel[2]],[0,-8.05,next[2]],next,0x54251c);
      const at = (d,h) => [(a[1]+(b[1]-a[1])*d)*s,a[2]+(b[2]-a[2])*d+h,a[0]+(b[0]-a[0])*d];
      fine.beam(at(0,.09),at(1,.09),.16,steel);
      fine.beam(at(0,1.08),at(1,1.08),.074,silver);
      const count = Math.ceil((b[0]-a[0])/3.6);
      for (let j=0; j<count; j++) fine.beam(at(j/count,0),at(j/count,1.08),.084,plate);
    }
  }
  for (const f of [frames[0],frames.at(-1)]) {
    const a=section(f,-1), b=section(f,1);
    for (let j=1; j<a.length; j++) quad(a[j-1][0],a[j][0],b[j][0],b[j-1][0],a[j][1]);
  }
  for (const s of sides) {
    // Survey livery on the sloping hull plates.
    const stripe=(start,w,c) => {
      const p=(y,z) => [s*(13.265+.068*(y-3.3)),y,z+start];
      quad(p(3.22,0),p(8.68,-4),p(8.68,w-4),p(3.22,w),c);
    };
    stripe(-26,1,white); stripe(-24.15,5.75,orange); stripe(-17.52,.97,white);
    stripe(38,.95,white); stripe(39.84,2.2,orange);
    for (const z of [-21,-8,0,8,32,44,53,63]) {
      const x = z>48?13.69-(z-48)*.032:13.66;
      fine.box(x*s,7.7,z,.15,.42,1.55,boot);
      fine.box(x*s,7.98,z,.19,.1,1.66,plate);
    }
    for (const z of [-54,-46,44,51,72]) {
      const x = (z===-54 ? 10.1 : z===72 ? 10.8 : 11.4)*s;
      fine.box(x,9.34,z,1.04,.28,1.88,boot);
      for (const a of sides) fine.pipe(x,9.45,z+a*.53,.28,.59,steel,.36,6);
    }
    // Long recessed service bays, with grilles at each end.
    box(13.53*s,5.8,19,.27,3.6,12,boot);
    box(13.68*s,5.7,19,.12,2.78,10.9,0x30404a);
    for (let j=0; j<8; j++) fine.box(13.77*s,4.51+j*.34,19,.14,.11,10.78,steel);
    for (const z of [13.6,17.2,20.8,24.4]) fine.box(13.85*s,5.71,z,.16,2.94,.17,dark);
    for(const [z0,z1,x] of [[-35,-5,12.2],[-2,12,10.6],[17,43,11.8]]) {
      main.apron([s*x,9.24,z0],[s*x,9.24,z1],[s*13.53,9.24,z1],[s*13.53,9.24,z0],deck);
    }
  }
  box(0,5.22,82.04,13.6,5.9,.26,dark);
  box(0,5.18,82.22,12.5,4.7,.16,hull);
  for (let j=0; j<11; j++) fine.box(0,3.18+j*.4,82.3,12.42,.11,.14,dark);
  // Anchor windlass, chains and forward fairlead.
  pipe(0,10.69,-82,.94,1.2,dark);
  for (const s of sides) {
    pipe(s*3.45,9.7,-73,1.33,.31,dark);
    pipe(s*3.45,9.86,-73,.89,1.25,steel,1);
    fine.beam([s*3.45,10.94,-73],[s*.83,11.22,-82],.24,boot);
    fine.beam([s*3.45,11.03,-73],[s*3.4,9.68,-66],.21,boot);
  }
  box(0,10,-61,10,1.35,8,dark);
  for (const s of sides) {
    box(2.42*s,10.75,-61,4.48,.24,7.37,plate);
    for (let i=0; i<5; ++i) fine.box(2.42*s,10.93,-64+i*1.5,4.2,.12,.18,steel);
  }
  const dome = new T.IcosahedronGeometry(1,3);
  function radome(x,y,z,r) {
    const color=y===23?steel:deck;
    const shadow=(i,k)=>[x+k*r*sin(i*tau/18),y+.056,z+k*r*cos(i*tau/18)];
    for(let i=0;i<18;i++) main.apron(shadow(i,1.085),shadow(i+1,1.085),
          shadow(i+1,1.27),shadow(i,1.27),color);
    pipe(x,y,z,1.1*r,.29*r,dark,r,16);
    pipe(x,y+.26*r,z,.97*r,.37*r,silver,.93*r,16);
    main.add(dome,x,y+.99*r,z,r,1.04*r,r,white);
    pipe(x,y+.71*r,z,.994*r,.13*r,steel,1.01*r,18);
    fine.pipe(x,y+r,z,1.019*r,.022*r,silver,1.019*r,24);
    fine.pipe(x,y+.46*r,z,.98*r,.069*r,orange,.98*r,16);
  }
  radome(0,9.2,-48,5.78);
  // Survey launches sit on chocks beside the forward radome. Keep the
  // hulls, orange flotation collars and main davits legible from above.
  for(const s of sides){
    const x=9.08*s,z=-48.6;
    box(x,9.32,z,3.62,.2,9.5,0x232b30);
    for(const t of sides){
      const aft=z+t*2.83;
      box(x,9.59,aft,2.93,.55,.44,steel);
      const heel=[s*7.3,9.36,aft],elbow=[s*7.19,12.88,aft],head=[x,13.45,aft];
      beam(heel,elbow,.27,hull);
      beam(elbow,head,.25,silver);
      fine.beam([s*7.22,12.04,aft],head,.12,steel);
      fine.beam(head,[x,11.87,aft],.056,boot);
      for(const u of sides)fine.beam([x,11.87,aft],[x+1.27*u,11.13,aft],.047,dark);
    }
    stack(x,z,[[9.74,.72,3.46,.46],[10.45,1.49,4.12,.91,boot],
               [10.96,1.55,4.18,.96,0xce4316],[11.13,1.41,4.07,.97,orange]],orange);
    stack(x,z,[[11.13,1.12,3.56,.72],[11.15,1.12,3.56,.72,hull]],dark);
    fine.box(x,11.55,z-.9,1.18,.79,1.44,plate);
    fine.box(x,12.07,z-1.47,1.28,.42,.25,glass);
    fine.box(x,11.53,z+3.97,.94,.91,.92,boot);
    for(let j=0;j<3;j++)fine.box(x,11.3,z+.46+1.02*j,2.11,.26,.42,steel);
  }
  // Bridge, side lookout galleries and a canted glazed strip.
  stack(0,-20,[[9.2,12.3,18,3],[10.1,11.87,17.62,3,dark],[16.34,10,15.5,3,steel],
               [16.72,10.14,15.65,3,plate],[17,9.85,15.37,3,dark]],deck);
  stack(0,-23,[[17,9.6,11.7,2.6],[19.5,9,11,2.6,plate],[19.93,9.1,11.06,2.6,hull],
               [22.46,9.94,11.87,2.6,glass],[23.02,10.38,12.31,2.6,silver]],steel);
  for (let i=-4; i<=4; i++) fine.beam([i*1.51,19.83,-34.1],[i*1.7,22.56,-34.99],.16,steel);
  for (const s of sides) {
    for (let i=-3; i<=3; i++) fine.beam([s*9.12,19.83,-23+i*2.65],[s*10,22.56,-23+i*2.96],.19,steel);
    box(s*10.47,18.18,-27,3.69,1.34,7.85,hull);
    box(s*10.47,18.94,-27,3.78,.23,8.06,silver);
    radome(s*6.3,23,-28.5,2.22);
    fine.pipe(s*8.12,23,-22,.28,1,white);
    fine.pipe(s*8.12,24,-22,.108,7.63,dark,.038,6);
    for (let j=0; j<8; j++) {
      const z=-31.1+j*3.15;
      fine.box(s*10.95,14.09,z,.45,1.35,2.12,glass);
      fine.box(s*10.8,14.86,z,.51,.18,2.28,silver);
    }
    // Access doors and a narrow service ladder to the bridge roof.
    const doorRot=new T.Quaternion().setFromAxisAngle(V(0,0,1),.293*s);
    for(const z of [-28,-10]){
      fine.box(s*11.63,11.72,z,.15,2.79,1.66,dark,doorRot);
      fine.box(s*11.74,11.75,z,.13,2.49,1.39,plate,doorRot);
      fine.box(s*11.71,12.39,z,.12,.5,.79,glass,doorRot);
    }
    for(const a of sides) fine.beam([s*12.47,9.39,-15+a*.51],[s*10.1,17.96,-15+a*.51],.127,silver);
    for(let i=0; i<17; ++i) fine.box(s*(12.31-i*.124),10+i*.455,-15,.12,.11,.99,steel);
    for (const z of [-31,-19,-6,28,40]) {
      const x=s*12.1;
      fine.box(x,9.61,z,1.18,.8,5.05,dark);
      for (let j=0; j<3; j++) fine.box(x,10.41,z+j*1.56-1.56,1.24,.88,1.31,silver);
    }
  }
  // Faceted signal mast, banded array faces, side lobes and aerials.
  stack(0,-18,[[23,5.77,6.5,1.64],[24,5.49,6.2,1.64,dark],[30.8,4.29,5.1,1.64,plate],
               [31.75,4.15,4.94,1.64,orange],[35.2,3.7,4.4,1.64,steel],[35.7,4.03,4.73,1.64,silver]],hull);
  for (const s of sides) {
    const q = new T.Quaternion().setFromAxisAngle(V(0,0,1),s*.17);
    box(s*4.99,27.43,-18,.49,5.18,6.94,dark,q);
    box(s*5.24,27.48,-18,.16,4.58,6.39,0x546a70,q);
    for (let j=0; j<7; j++) fine.box(s*5.33,27.5,-20.75+j*.914,.05,4.45,.084,dark,q);
    beam([s*3,32,-17],[s*9.4,35.27,-17],.25,hull);
    box(s*6.02,35.27,-17,7.62,.54,1.29,plate);
    pipe(s*8.36,35.52,-17,.56,2.3,silver,.39,8);
    fine.pipe(s*8.36,37.82,-17,.11,5.29,boot,.06,6);
    fine.beam([s*9.42,35.6,-17],[s*9.35,18.95,-27],.053,dark);
    fine.beam([s*9.42,35.6,-17],[s*10,15,35],.059,dark);
  }
  const inset=new T.Quaternion().setFromAxisAngle(V(1),.166);
  box(0,27.32,-23.88,5.91,5.09,.53,dark,inset);
  for(let j=0;j<6;j++) fine.box((j-2.5)*.9,27.32,-24.19,.78,4.48,.12,0x46575e,inset);
  pipe(0,35.67,-18,2.4,2.73,dark,1.43);
  pipe(0,37.8,-18,1.23,2.64,plate);
  // Raked engine cowls, recessed louvers and soot-black pipes.
  stack(0,5,[[9.2,10.68,9,2.1],[10.24,10.26,8.65,2.1,boot],
             [15.37,8.96,7.57,2.1,hull],[15.97,9.03,7.6,2.1,plate]],deck);
  for (const s of sides) {
    stack(s*4.4,5,[[15.96,3.58,5.8,.86],[22.03,2.82,4,.8,plate],
                   [23.47,2.71,3.78,.68,orange],[25,2.5,3.58,.68,boot]],dark);
    for (const k of sides) {
      pipe(s*4.4,25,5+k*1.64,1.48,.88,steel);
      pipe(s*4.4,25.84,5+k*1.64,1.27,.09,boot);
    }
    for (let i=0; i<6; ++i) fine.box(s*(9.99-.151*i),11.72+i*.58,5,.27,.36,10.19,dark);
    for (let i=0; i<4; ++i) fine.box(s*(7.89-.083*i),17.02+i*.52,5,.21,.33,6.72,hull);
  }
  // Aft tracking station with twin white geodesic covers.
  stack(0,30,[[9.2,11.91,14.6,2],[12,11,14,2,hull],[15.1,10.62,13.7,2,steel],
              [15.52,10.82,13.88,2,plate]],deck);
  for (const s of sides) {
    radome(s*5.46,15.48,33,4.76);
    stack(s*6.51,21,[[15.49,3,3.35,.5],[18.7,2.68,3.03,.5,hull]],plate);
    for (let i=0; i<5; i++) fine.box(s*6.51,18.79,18.96+i,4.47,.28,.61,steel);
    beam([s*9.47,15.2,40],[s*9.47,23.05,40],.28,plate);
    fine.pipe(s*9.47,23.05,40,.135,6.2,boot,.045,6);
    for (let i=0; i<4; i++) fine.box(s*10.99,13.88,21+i*4,.41,.9,2.65,dark);
  }
  pipe(0,15.41,21,2.1,10.9,plate,.86);
  box(0,24.75,21,7.3,.41,1.25,dark);
  pipe(0,26.3,21,.46,6.65,dark,.25);
  // Roller door and work lights on the recovery-deck bulkhead.
  const tilt=new T.Quaternion().setFromAxisAngle(V(1),-.134);
  box(0,12.08,44.34,13.1,5.56,.5,dark,tilt);
  box(0,11.98,44.63,11.73,4.93,.18,steel,tilt);
  for(let j=0;j<11;j++)fine.box(0,9.81+j*.418,45-j*.057,11.68,.079,.097,hull);
  for(const s of sides) {
    box(s*6.24,12.12,44.63,.27,5.29,.16,orange,tilt);
    fine.box(s*4.71,15.22,44.16,2.87,.42,.72,dark);
    fine.box(s*4.71,15.21,44.58,2.44,.21,.22,white);
  }
  for (const s of sides) {
    fine.pipe(s*3.34,24.91,21,.11,4.4,silver,.07,6);
    fine.beam([s*3.47,24.85,21],[0,30,21],.12,steel);
    for (let i=0; i<3; i++) fine.box(0,29.43+i*1.03,21,4.6-i,.14,.17,silver);
  }
  // Recovery deck, contrasting centreline and hold-down grid.
  box(0,9.28,62.5,22.5,.17,30.6,0x354147);
  ring(0,9.393,62,9.78,.44,white);
  ring(0,9.407,62,6.77,.17,yellow);
  for (const s of sides) {
    box(s*10.75,9.405,62,.28,.07,29,white);
    box(s*7.91,9.414,48.18,5.62,.09,.39,orange);
    box(s*4.13,9.417,77.06,7.8,.09,.39,white);
    for (let i=0; i<6; i++) fine.box(s*9.94,9.418,49+i*5,.29,.11,.31,yellow);
    // Recessed sockets and striped safety zones around the recovery grid.
    for(let row=-3;row<=3;row++)for(let col=0;col<4;col++){
      const x=s*(1.22+col*2.34),z=62+row*3.56;
      if(Math.abs(Math.hypot(x,z-62)-9.6)<.51||Math.abs(Math.hypot(x,z-62)-6.68)<.32||
         (col<2&&row===0))continue;
      fine.ring(x,9.39,z,.155,.08,boot,6);
    }
    for(let j=0;j<6;j++){
      const x=s*(3.34+j*1.2);
      fine.quad([x,9.39,48.58],[x+.52*s,9.39,48.58],[x+1.68*s,9.39,50.26],[x+1.16*s,9.39,50.26],yellow);
    }
  }
  for (let i=0; i<4; i++) box(0,9.4,72.86+i*1.31,.31,.08,.9,yellow);
  return { shape: main.finish(), close: fine.finish() };
}

// Identification numbers are physical stencils. Local axes are chosen so
// the markings read correctly from either broadside and from astern.
function pennant(id) {
  const g = batch();
  function digits(point) {
    function bar(x1,z1,x2,z2) {
      g.quad(point(x1,z1),point(x2,z1),point(x2,z2),point(x1,z2),white);
    }
    for (const [x,mask] of [[-1.94,'abcdef'],[1.94,id ? 'abdeg' : 'bc']]) {
      const l=x-1.53,r=x+1.53;
      if(mask.includes('a')) bar(l,-3.13,r,-2.46);
      if(mask.includes('d')) bar(l,2.46,r,3.13);
      if(mask.includes('e')) bar(l,-.335,r,.335);
      if(mask.includes('f')) bar(l,-2.45,l+.66,-.34);
      if(mask.includes('b')) bar(r-.66,-2.45,r,-.34);
      if(mask.includes('c')) bar(r-.66,.34,r,2.45);
      if(mask.includes('g')) bar(l,.34,l+.66,2.45);
    }
  }
  digits((x,z)=>[x,9.43,62+z]);
  for (const s of sides) digits((x,z)=>{
    const station=-36-s*x*.8, h=6-.68*z;
    const width=(13.1+(station+43)/24)*(.973+.027*(h-3.3)/5.37);
    return [s*(width+.055),h,station];
  });
  return g.finish();
}

function antenna() {
  const g=batch();
  g.box(0,0,0,16.45,3.93,1.14,steel);
  for (const s of sides) {
    g.box(s*8.08,0,0,.41,4.1,1.36,orange);
    g.box(0,0,s*.62,15.4,3.53,.15,dark);
    for (let j=0; j<9; j++) g.box((j-4)*1.68,0,s*.74,1.53,3.08,.15,0x47575c);
    g.box(0,-1.75,s*.72,15.31,.18,.15,silver);
  }
  g.pipe(0,1.96,0,.32,4.21,silver,.17,6);
  g.box(0,5.05,0,3.38,.14,.32,dark);
  // The return face carries the drive, two spars and an open truss.
  g.box(0,.06,1.01,2.4,2.69,.65,hull);
  for (const s of sides){
    g.beam([0,-1.62,1.72],[s*7.98,-1.62,.92],.19,plate);
    g.beam([0,1.52,1.72],[s*7.98,1.52,.92],.19,plate);
    for(let j=0;j<4;j++){
      const y=j%2?1.5:-1.5;
      g.beam([2*j*s,y,1.72-.2*j],[2*(j+1)*s,-y,1.52-.2*j],.16,steel);
    }
    g.beam([s*1.7,1.93,0],[0,4.82,0],.076,steel);
  }
  return g.finish();
}

function navigation() {
  const xyz=[], rgb=[], spec=[];
  function light(x,y,z,r,g,b,radius,flashes=0) {
    xyz.push(x,y,z); rgb.push(r,g,b); spec.push(radius,flashes);
  }
  light(-12.25,19.34,-27,1,.018,.008,1.06);
  light(12.25,19.34,-27,.018,1,.31,1.06);
  light(0,46.86,-18,1,.027,.01,1.43,1);
  light(0,33.39,21,1,.038,.015,.97,1);
  light(0,10.69,82,1,.87,.69,.82);
  light(0,12.03,-90,1,.87,.69,.75);
  for(const s of sides) for(let i=0;i<6;i++)light(s*10.69,9.61,49+i*5,.15,.64,1,.39);
  const g = new T.BufferGeometry();
  g.setAttribute('position',new T.Float32BufferAttribute(xyz,3));
  g.setAttribute('tint',new T.Float32BufferAttribute(rgb,3));
  g.setAttribute('sizeBlink',new T.Float32BufferAttribute(spec,2));
  const uniforms = {flash:{value:0},brightness:{value:1},fog:{value:0}};
  const mat = new T.ShaderMaterial({uniforms,transparent:true,depthWrite:false,blending:T.AdditiveBlending,
    vertexShader:`
      uniform float flash,brightness,fog;
      attribute vec3 tint;
      attribute vec2 sizeBlink;
      varying vec3 hue;
      void main(){
        vec4 mv=modelViewMatrix*vec4(position,1.);
        float d=length(mv.xyz);
        float strength=mix(1.,flash,sizeBlink.y)*brightness;
        hue=tint*strength*exp(-d*d*fog*fog)*min(1.,sizeBlink.x*1450./d);
        gl_PointSize=clamp(sizeBlink.x*1650./max(1.,-mv.z),3.8,37.);
        gl_Position=projectionMatrix*mv;
      }`,
    fragmentShader:`
      varying vec3 hue;
      void main(){
        float r=distance(gl_PointCoord,vec2(.5));
        gl_FragColor=vec4(hue*(1.33*exp(-170.*r*r)+.44*exp(-18.*r*r)),1.);
        #include <colorspace_fragment>
      }`});
  return new T.Points(g,mat);
}

// Spray, exhaust and the burning wreck share one instanced call. Advection
// is evaluated from mission time so a seek cannot leave a stale trail.
function exhaust(volume) {
  const n=34, spray=32, g = new T.InstancedBufferGeometry(), quad = new T.PlaneGeometry(2,2);
  g.index = quad.index;
  g.setAttribute('position',quad.attributes.position);
  g.setAttribute('phase',new T.InstancedBufferAttribute(Float32Array.from({length:n+spray},(_,i)=>i<n?i/n:n-i-1),1));
  g.instanceCount=n+spray;
  const uniforms = {
    clock:{value:0}, age:{value:-1}, submerged:{value:0}, wind:{value:0}, fog:{value:0},
    smoke:{value:volume}, sunlight:{value:new T.Color()}, haze:{value:new T.Color()},
    sun:{value:V()}, origin:{value:V()}, aft:{value:V()},center:{value:V()},speed:{value:0}
  };
  const material=new T.ShaderMaterial({uniforms,transparent:true,depthWrite:false,
    vertexShader:`
      attribute float phase;
      uniform float clock,age,wind,submerged,speed;
      uniform vec3 origin,aft,sun,center;
      varying vec3 local,light;
      varying float density,drift,range,heat;
      void main(){
        light=mat3(viewMatrix)*sun;
        vec3 side=vec3(aft.z,0.,-aft.x);
        if(phase<0.){
          // Staggered sheets curl away from the bow and churn the twin
          // screw streams. They stay at sea level while the hull rolls.
          float k=-phase-1.;
          bool bow=k<20.;
          float s=mod(k,2.)*2.-1.;
          float seed=k*7.761;
          float power=clamp(speed/6.,0.,1.5)*(1.-smoothstep(.02,.29,submerged));
          float leap=power*(.83+.28*sin(seed+clock*2.4)+.52*wind);
          float u=fract(clock*(bow?.54:.41)*(1.+.15*cos(seed))+k*.386);
          float height=u*(1.-u)*4.;
          float port=bow?3.4+u*(5.7+2.1*leap):5.+sin(seed)*(2.1+3.*u);
          float trail=bow?-84.+u*12.:81.+u*19.;
          vec3 p=center+side*(s*port)+aft*trail;
          p.y+=(bow?1.12:.67)*leap*height-.08;
          vec4 v=viewMatrix*vec4(p,1.);
          range=length(v.xyz);
          v.xy+=position.xy*(bow?vec2(2.38,1.64):vec2(3.2,1.25))*(.47+u)*(.55+.5*leap);
          local=vec3(position.xy,-1.);
          density=.58*power*height;
          drift=seed*.51+u*.34;
          heat=0.;
          gl_Position=projectionMatrix*v;
          return;
        }
        bool fire=age>=0.;
        float life=fire?11.2:5.1;
        float now=fire?age:clock;
        float u=fract(now/life+phase);
        float seconds=u*life;
        float seed=phase*211.;
        vec3 flow=vec3(-6.1,0.,-2.46)*(1.+wind*.78);
        vec3 p=origin+flow*seconds;
        // Integrate the same five-and-a-half-second coast as the hull.
        float end=min(5.5,age),start=clamp(age-seconds,0.,5.5);
        p+=aft*speed*(fire?(end-start)*(1.-(end+start)/11.):seconds);
        p.y+=(fire?10.3:3.4)*seconds;
        p+=vec3(sin(seed),sin(seed*3.1),cos(seed*2.3))*seconds*(fire?1.62:.82);
        if(!fire) p+=side*(sin(seed)>0.?4.3:-4.3);
        float radius=fire?(5.1+33.*pow(u,.83)):(2.3+11.6*u);
        vec4 v=viewMatrix*vec4(p,1.);
        range=length(v.xyz);
        v.xy+=position.xy*radius;
        float spin=sin(seed)*1.9+seconds*.37;
        local=vec3(mat2(cos(spin),sin(spin),-sin(spin),cos(spin))*position.xy,phase);
        density=(fire?.68:.129)*(1.-smoothstep(.4,1.,u))*smoothstep(0.,.04,u);
        if(fire&&seconds>age)density=0.;
        if(fire)density*=smoothstep(0.,.44,age)*(1.-smoothstep(.52,1.,submerged));
        heat=fire?(1.-smoothstep(.14,1.64,seconds))*(1.-smoothstep(.15,.58,submerged)):0.;
        drift=seconds*.049+phase*4.31;
        gl_Position=projectionMatrix*v;
      }`,
    fragmentShader:`
      precision highp sampler3D;
      uniform sampler3D smoke;
      uniform vec3 sunlight,haze;
      uniform float fog,age;
      varying vec3 local,light;
      varying float density,drift,range,heat;
      void main(){
        float r=dot(local.xy,local.xy);
        if(r>=1.||density<.001)discard;
        vec3 uvw=vec3(local.xy*.27,drift);
        vec3 e=texture(smoke,uvw).rgb;
        vec3 q=texture(smoke,uvw*2.84+.12*e).rgb;
        float lump=.66*e.r+.32*q.g+.21*e.b;
        bool spray=local.z<0.;
        float alpha=density*smoothstep(.12,.72,lump-r*.65)*(1.-smoothstep(.61,1.,r));
        if(alpha<.002)discard;
        float lit=.5+.5*dot(light,vec3(local.xy,sqrt(max(0.,1.-r))));
        vec3 base=age>=0.?vec3(.029,.027,.025):vec3(.092,.108,.121);
        vec3 color=base+sunlight*(.014+.19*r+.052*q.g)*lit;
        if(spray) color=haze*.27+sunlight*(.36+.31*lit+.12*q.g);
        else color+=vec3(4.,.64,.056)*heat*smoothstep(.21,.86,lump+.15*q.r-.38*r);
        float vis=exp(-range*range*fog*fog);
        gl_FragColor=vec4(mix(haze,color,vis),alpha*vis);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`});
  const effect=new T.Mesh(g,material);
  effect.frustumCulled=false;
  effect.name='Funnel exhaust';
  effect.userData.smokeCount=n;
  return effect;
}

// An uncrewed inland radar target. The concrete foundation extends below the
// terrain and supports a trussed mast, orange range markings and rotating array.
function practiceRadar(map){
  const g=batch(),{box,beam,pipe,ring}=g;
  pipe(0,-14,0,14,24,steel,13,12);
  for(const [y,r,h,c] of [[10,13.2,.7,dark],[10.7,12.9,.9,plate],[11.6,11.6,.5,deck],[12.1,4.6,.7,steel],
    [22.9,3.6,.6,dark],[23.5,3.1,.8,orange],[24.3,1.15,2.6,plate]])pipe(0,y,0,r,h,c,r,16);
  for(const s of sides){
    for(const t of sides){
      beam([s*3.2,12.6,t*3.2],[s*2,23,t*2],.49,white);
      beam([s*3.2,12.6,t*3.2],[-s*2,23,t*2],.28,orange);
      beam([s*3.2,12.6,t*3.2],[s*2,23,-t*2],.28,orange);
    }
    box(0,14,s*7.85,9.3,3.81,3.35,hull);
    box(0,15.94,s*7.85,9.5,.32,3.54,white);
    for(let n=-3;n<=3;n++)box(n*1.15,14,s*9.58,.9,2.83,.24,dark);
    // Junction cabinets, cable trays and a banded cooling grille make
    // the antenna site recognizable in the steep, high-contrast feed.
    box(s*7.4,13.35,0,3.17,2.5,5.45,steel);
    box(s*7.4,14.68,0,3.36,.24,5.7,dark);
    for(let k=-3;k<=3;k++)box(s*7.4,14.85,.72*k,2.84,.18,.36,plate);
    for(const t of sides){
      box(s*4.94,12.29,1.49*t,3.41,.29,.43,dark);
      beam([s*5.8,12.19,t*1.49],[s*4.12,12.19,t*6.42],.34,dark);
    }
    for(let k=-1;k<=1;k++){
      box(k*2.78,16.22,s*7.85,2.16,.3,2.19,dark);
      pipe(k*2.78,16.34,s*7.85,.88,.27,steel,.99,8);
      pipe(k*2.78,16.61,s*7.85,.54,.08,boot,.54,8);
    }
  }
  for(let i=0;i<20;i++){
    const a=tau*i/20,x=12.34*sin(a),z=12.34*cos(a);
    pipe(x,11.6,z,.07,1.35,white);
    if(i%2===0)box(x,7.6,z,2.55,4.55,2.55,orange);
  }
  ring(0,12.92,0,12.42,.14,white);
  ring(0,12.14,0,10.9,1.2,orange);
  for(let i=0;i<10;i++){
    const a=i*tau/10;
    const radial=(r,angle)=>[r*cos(angle),12.2,r*sin(angle)];
    g.quad(radial(9.64,a),radial(10.9,a),radial(10.9,a+.16),radial(9.64,a+.16),white);
  }
  const paint=new T.MeshStandardMaterial({map,vertexColors:true,roughness:.6,metalness:.16,side:T.DoubleSide});
  const base=new T.Mesh(g.finish(),paint),sweep=new T.Mesh(antenna(),paint);
  base.name='Practice radar';sweep.position.y=28;sweep.scale.setScalar(1.42);base.add(sweep);
  return {base,sweep,paint};
}

export function fleet(landscape) {
  const sea=landscape.getObjectByName('Open water')?.material.uniforms;
  let ships,radarPost,map;
  function assemble() {
    const {shape,close}=shipyard(), sweep=antenna();
    const volume=sea?.cloudMap?.value ?? new T.Data3DTexture(new Uint8Array([144,112,93,0]),1,1,1);
    if(!sea?.cloudMap?.value) volume.needsUpdate=true;
    return [0,1].map(id=>{
      const vessel=new T.Group();
      vessel.name='North Coast signals ship 9'+(id+1);
      const paint=new T.MeshStandardMaterial({map:map??=coating(),vertexColors:true,roughness:.54,metalness:.19,side:T.DoubleSide});
      const shell=new T.Mesh(shape,paint), fittings=new T.Mesh(close,paint), radar=new T.Mesh(sweep,paint);
      const nav=navigation(), stack=exhaust(volume), number=new T.Mesh(pennant(id),paint);
      radar.position.set(0,40.57,-18);
      vessel.add(shell,fittings,number,radar,nav);
      landscape.add(vessel,stack);
      airborne(stack);
      const split=breakable(vessel,shell,173,27.2,9.2,id?1:-1);
      let coated=false;
      function sink(age,duration){
        split(age,duration);
        if(age>=0&&!coated){
          for(const part of vessel.children)if(part.material===paint)projectPaint(part.geometry);
          coated=true;
        }
      }
      return {vessel,fittings,number,paint,radar,nav,stack,sink};
    });
  }
  return (f,m,dt,cam,w)=>{
    // Terrain updates the ferry routes after this layer, including replays.
    landscape.userData.wrecks=m.wrecks;
    if(m.tower&&!radarPost){radarPost=practiceRadar(map??=coating());landscape.add(radarPost.base)}
    if(radarPost){
      const {base,sweep,paint}=radarPost;
      base.visible=!!m.tower;
      if(m.tower){
        const {pos,hdg,disabled,hitTime}=m.tower;
        base.position.copy(pos);base.rotation.y=hdg??0;
        const age=disabled?max(0,f.time-(hitTime??0)):0;
        const collapse=min(1,age/1.24),fall=collapse*collapse;
        // The trunnion shears. The array coasts and falls on the service
        // roof, leaving a recognizable wreck when the blast clears.
        const azimuth=1.17*(f.time-age+.32*(1-exp(-3.12*age)));
        sweep.position.set(7.9*collapse*sin(azimuth),28-11.58*fall,7.9*collapse*cos(azimuth));
        sweep.rotation.set(1.52*fall,azimuth,.08*fall,'YXZ');
        paint.color.setScalar(disabled?.28+.72*exp(-age*3.2):1);
      }
    }
    const active=(m.id===7||m.id===10||m.sandbox)&&m.ships?.length;
    if(!active&&!ships)return;
    ships??=assemble();
    // The sensor can resolve a single deck marking from many kilometres.
    const optics=m.strike?.optics&&!m.strike.pilotView;
    for(let i=0;i<2;i++){
      const {vessel,fittings,number,paint,radar,nav,stack,sink}=ships[i];
      if(!active||!m.ships[i]) {
        vessel.visible=stack.visible=false;
        sea?.patrol?.value[i].set(1e6,1e6,0,-1);
        sea?.patrolPower?.value.setComponent(i,0);
        continue;
      }
      const ship=m.ships[i], {hdg,pos,disabled}=ship;
      const distance=cam.position.distanceTo(pos), t=f.time;
      const age=disabled ? max(0,t-(ship.hitTime??0)) : -1;
      // The free-flight range replaces its target after six seconds.
      const duration=m.sandbox?5.98:14;
      const speed=max(0,ship.speed??6);
      const power=min(1,speed/6)*(disabled?max(0,1-age/5.5):1);
      vessel.visible=distance<25000&&age<duration;
      const path=sea?.patrol?.value[i];
      if(vessel.visible&&age<duration*.74)path?.set(pos.x,pos.z,sin(hdg),-cos(hdg));
      else path?.set(1e6,1e6,0,-1);
      sea?.patrolPower?.value.setComponent(i,vessel.visible?power:0);
      stack.visible=vessel.visible&&(optics||distance<(disabled?14500:3400));
      if(!vessel.visible)continue;
      sink(age,duration);
      number.visible=!disabled&&(optics||distance<2750);
      fittings.visible=!disabled&&(optics||distance<1750);
      const phase=t*.82+i*4.2;
      const storm=w.storm||0, swell=.64+storm;
      vessel.position.copy(pos);
      vessel.position.y+=swell*(.32*sin(phase)+.14*cos(phase*1.79));
      vessel.rotation.set(.0054*swell*sin(.82*phase),-hdg,.018*swell*sin(.77*phase),'YXZ');
      paint.color.setScalar(disabled?.61+.39*exp(-age*2):1);
      radar.visible=!disabled;
      radar.rotation.y=1.12*(t-max(0,age))+i*1.93;
      nav.visible=!disabled&&distance<5850;
      const lights=nav.material.uniforms;
      lights.flash.value=(phase%1.16+1.16)%1.16<.105?1:0;
      lights.brightness.value=.72+.76*(w.gold||0)+.52*storm;
      lights.fog.value=w.fog||0;
      if(!stack.visible)continue;
      const u=stack.material.uniforms;
      stack.geometry.instanceCount=power>0&&age<duration*.29?
        stack.geometry.attributes.phase.count:stack.userData.smokeCount;
      u.clock.value=t+i*7.17;
      u.center.value.copy(pos);
      u.speed.value=speed;
      u.age.value=age;
      u.submerged.value=max(0,age/duration);
      u.wind.value=storm;
      u.fog.value=w.fog||0;
      u.sunlight.value.copy(w.sunlight);
      u.sun.value.copy(w.sun);
      u.haze.value.copy(w.haze);
      u.aft.value.set(-sin(hdg),0,cos(hdg));
      u.origin.value.set(0,disabled?max(1,15-31*(age/duration)**2):25.66,5).applyQuaternion(vessel.quaternion).add(vessel.position);
    }
  };
}
