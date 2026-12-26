// Bay 04. All dimensions are metres. Only the hangar's dynamic import
// builds these meshes. Each wall and the roof occupy one static draw.
import * as T from './three.module.js';

const V=(...p)=>new T.Vector3(...p),half=Math.PI/2;
const dark=0x20282e,iron=0x36434b,edge=0x607078,steel=0x819095,
  wall=0x4c555b,black=0x171c20,yellow=0xd99528,red=0xa33526;
const metal=0,concrete=1,siding=2,windowPane=3,light=4,paint=5,stencil=6;
const cube=new T.BoxGeometry(),sheet=new T.PlaneGeometry(),round=new T.CylinderGeometry(1,1,1,9);
const loop=new T.TorusGeometry(1,.066,5,24);
const Y=V(0,1,0);
function build(emitters){
  // Reuse a compact, interleaved staging buffer. A section is at most
  // one wall or one roof, and fits 16-bit indices.
  let vertices=new Float32Array(24576*12),index=new Uint16Array(49152),count=0,used=0;
  const point=V(),n=V(),color=new T.Color(),matrix=new T.Matrix4(),nm=new T.Matrix3();
  let frame=new T.Matrix4();
  function pose(x,y,z,angle,fn){
    const old=frame;
    frame=new T.Matrix4().makeRotationY(angle).setPosition(x,y,z).premultiply(old);
    fn();frame=old;
  }
  function add(g,x,y,z,w,h,d,c,k,q){
    const base=count/12;
    matrix.identity();
    if(q)matrix.makeRotationFromQuaternion(q);
    matrix.scale(point.set(w,h,d)).setPosition(x,y,z).premultiply(frame);
    nm.getNormalMatrix(matrix);color.setHex(c);
    if(k===light&&w<2.5)emitters.push({point:V().setFromMatrixPosition(matrix),width:w});
    const a=g.attributes;
    if(count+a.position.count*12>vertices.length){
      const tmp=new Float32Array(vertices.length*2);tmp.set(vertices);vertices=tmp;
    }
    for(let i=0;i<a.position.count;i++){
      point.fromBufferAttribute(a.position,i).applyMatrix4(matrix);
      n.fromBufferAttribute(a.normal,i).applyNormalMatrix(nm);
      vertices[count++]=point.x;vertices[count++]=point.y;vertices[count++]=point.z;
      vertices[count++]=n.x;vertices[count++]=n.y;vertices[count++]=n.z;
      vertices[count++]=color.r;vertices[count++]=color.g;vertices[count++]=color.b;
      vertices[count++]=k;vertices[count++]=a.uv.getX(i);vertices[count++]=a.uv.getY(i);
    }
    if(used+g.index.count>index.length){
      const tmp=new Uint16Array(index.length*2);tmp.set(index);index=tmp;
    }
    for(const i of g.index.array)index[used++]=base+i;
  }
  const box=(x,y,z,w,h,d,c,k=metal)=>add(cube,x,y,z,w,h,d,c,k);
  function span(g,a,b,w,d,c,k=metal){
    const v=V(...b).sub(V(...a)),l=v.length();
    add(g,(a[0]+b[0])/2,(a[1]+b[1])/2,(a[2]+b[2])/2,w,l,d,c,k,
      new T.Quaternion().setFromUnitVectors(Y,v.multiplyScalar(1/l)));
  }
  const rod=(a,b,r,c,k)=>span(round,a,b,r,r,c,k);
  const bar=(a,b,w,d,c,k)=>span(cube,a,b,w,d,c,k);
  function hose(x,y,z,r,c){add(loop,x,y,z,r,r,r,c,paint)}
  function mark(x,y,z,w,h,c,id=0){add(sheet,x,y,z,w,h,1,c,stencil+id)}
  function mesh(name,material){
    const g=new T.BufferGeometry(),packed=new T.InterleavedBuffer(vertices.slice(0,count),12);
    for(const [i,key] of ['position','normal','baseColor','trait'].entries())
      g.setAttribute(key,new T.InterleavedBufferAttribute(packed,3,i*3));
    g.setIndex(new T.BufferAttribute(index.slice(0,used),1));g.computeBoundingSphere();
    const obj=new T.Mesh(g,material);obj.name=name;return obj;
  }
  return {box,bar,rod,hose,mark,pose,mesh};
}

function guard({rod,box},x,z,length){
  for(let i=0;i<=4;i++){
    const u=x+length*(i/4-.5);
    rod([u,.04,z],[u,1.13,z],.036,yellow,paint);
    box(u,.04,z,.18,.08,.16,iron);
  }
  for(const y of [.56,1.1])rod([x-length/2,y,z],[x+length/2,y,z],.033,yellow,paint);
}
function bollard({rod},x,z){
  rod([x,0,z],[x,.125,z],.147,dark);
  rod([x,.12,z],[x,1.36,z],.091,yellow,paint);
  for(const y of [.84,1.07])rod([x,y,z],[x,y+.115,z],.094,black);
}
function lamp({box},x,y,z,w){
  box(x,y,z,w+.15,.143,.37,dark);
  box(x,y-.066,z+.104,w,.115,.222,0xffd397,light);
}
function door(b,x){
  const {box,rod,mark}=b;
  box(x,1.32,.13,1.63,2.64,.19,dark);
  box(x,1.28,.25,1.41,2.54,.072,0x40494c);
  box(x,1.82,.31,.58,.53,.064,black);
  box(x,1.82,.35,.51,.46,.031,0x7696a1);
  box(x,1.02,.34,.93,.061,.132,steel);
  for(const k of [-1,1])box(x+.7*k,1.28,.32,.05,2.56,.05,edge);
  for(let i=0;i<6;i++)box(x,.38+i*.053,.31,.85,.022,.043,iron);
  rod([x-.63,.94,.31],[x-.63,1.09,.31],.027,steel);
  box(x,2.91,.19,.62,.28,.16,0x1f6652);
  mark(x,2.91,.282,.55,.19,0xe0ffef,1);lamp(b,x,3.56,.32,.87);
}
function equipment(b,x,variant=0){
  const {box,rod,mark,hose}=b;
  const side=variant%2?1:-1;
  // Wall-mounted disconnects, conduit, a wheeled tool chest and hose reels.
  for(let k=0;k<3;k++){
    const u=x-1.02*side+k*.132;
    rod([u,1.3,.14],[u,4.02,.14],.028,k===1?dark:edge);
    box(u,3.56,.14,.115,.045,.095,steel);
  }
  box(x-side,1.16,.30,.93,2.28,.48,iron);
  box(x-side,1.17,.56,.82,2.09,.076,edge);
  box(x-side,1.65,.602,.29,.22,.018,yellow,paint);
  mark(x-side,1.65,.617,.255,.13,black,2);
  box(x-.77*side,1.1,.63,.055,.24,.057,black);
  for(let j=0;j<7;j++)box(x-side,.39+j*.045,.606,.52,.019,.031,dark);
  for(let i=0;i<2;i++){
    const u=x+side*(.14+i*1.06),h=i?1.17:.98;
    box(u,.14+h/2,.67,1.02,h,.69,i?red:0x383e43,paint);
    box(u,.192+h,.67,1.045,.095,.724,black);
    for(let j=0;j<6;j++){
      const y=.25+h*.145*j;
      box(u,y,1.03,.911,h*.115,.056,i?0x942620:dark);
      box(u,y+.047,1.074,.806,.022,.04,steel);
    }
    for(const s of [-1,1]){
      rod([u+s*.386,.109,.93],[u+s*.386,.109,1.016],.1,black);
      box(u+s*.46,h*.51+.13,1.031,.034,h-.056,.064,edge);
    }
    const tone=i?black:0x9f3d2f;
    box(u,h+.412,.56,.608,.32,.436,tone);
    box(u,h+.508,.56,.611,.016,.45,edge);
    box(u,h+.58,.56,.21,.047,.081,black);
    if(i||variant%3!==0){
      const r=.362+.038*i;
      box(u,2.75,.33,.123,.39,.428,iron);
      for(let j=0;j<4;j++)hose(u+.028*Math.sin(j),2.56,.28+.059*j,r-.019*j,j===2?black:i?yellow:0xae7924);
      rod([u+r,2.52,.42],[u+r,1.56,.42],.022,black);
    }
  }
}
function vertical({box,rod},x,h=11.92){
  box(x,h/2,.34,.107,h,.58,dark);
  for(const z of [.08,.632])box(x,h/2,z,.454,h,.066,iron);
  box(x,.083,.391,.74,.166,.982,edge);
  box(x,1.01,.672,.44,1.68,.056,0xb58125,paint);
  for(const y of [2.39,6.00,10.28]){
    box(x,y,.678,.426,.54,.052,edge);
    for(const s of [-1,1])for(const t of [-1,1])rod([x+s*.14,y+t*.184,.684],[x+s*.14,y+t*.184,.731],.035,dark);
  }
}
function endWall(b,reverse){
  const {box,bar,rod,mark}=b;
  // Six individual sliding panels, corrugated leaves and crossed steel ties.
  box(0,6.26,-.166,38.12,12.6,.32,wall,siding);
  for(let i=0;i<6;i++){
    const x=(i-2.5)*3.85,z=i%2?.29:.115;
    box(x,4.665,z,3.83,9.22,.174,i%2?0x56636b:0x515e65,siding);
    for(let j=0;j<19;j++)box(x-1.8+j*.20,4.7,z+.099,.049,9.12,.042,0x49535d);
    for(let j=0;j<=6;j++)box(x,.152+j*1.505,z+.15,3.84,j%3?.062:.153,.12,j%3?iron:dark);
    for(const k of [-1,1])box(x+k*1.87,4.63,z+.145,.1,9.13,.165,iron);
    const y=i%2?9.12:.18;
    bar([x-1.79,y,z+.19],[x+1.79,4.67,z+.19],.097,.095,dark);
    bar([x-1.79,4.67,z+.19],[x+1.79,9.32-y,z+.19],.097,.095,dark);
    box(x,.057,z,3.8,.044,.07,0x928669,light);
    box(x-1.65,1.25,z+.218,.23,.4,.044,iron);
    box(x-1.65,1.25,z+.26,.048,.27,.07,steel);
  }
  for(const y of [9.47,10.90,11.79])box(0,y,.33,37.9,.24,.61,iron);
  for(let x=-10;x<=10;x+=2){
    box(x,10.22,.096,1.94,1.14,.043,reverse?0x556a73:0x2f414b,metal);
    for(const k of [-1,0,1])box(x+k*.91,10.2,.15,.065,1.21,.08,iron);
    box(x,10.22,.148,1.95,.062,.097,iron);
  }
  for(const side of [-1,1]){
    const x=side*15.32;
    box(x,5.64,.105,6.45,11.23,.22,side<0?0x686965:0x525b61,concrete);
    for(const u of [11.84,18.66])vertical(b,side*u);
    for(let j=0;j<3;j++){
      const u=side*(12.33+.178*j);
      rod([u,0,.41],[u,11.18,.41],j===2?.053:.084,j===2?0x9a6037:iron);
      for(const h of [1.02,3.25,7.47,10.67])box(u,h,.401,.211,.065,.226,edge);
    }
    if(side===(reverse?1:-1)){
      mark(x,6.62,.224,4.58,4.19,0xd9d4bd);
      door(b,x);bollard(b,x-1.25,.96);bollard(b,x+1.25,.96);
    }else{
      equipment(b,x,2);
      for(let i=0;i<2;i++){
        const u=x+(i-.5)*2.32;
        box(u,6.18,.355,2.24,2.56,.26,iron);
        for(let j=0;j<19;j++)box(u,5.04+j*.126,.554,2.17,.056,.207,dark);
      }
      lamp(b,x,3.56,.49,1.21);
    }
    guard(b,8.97*side,1.14,4.63);
  }
}
function sideWall(b,right){
  const {box,rod,bar}=b;
  box(0,5.97,-.144,52,11.94,.275,wall,concrete);
  for(let i=0;i<8;i++){
    const x=(i-3.5)*6.5;
    box(x,4.97,.043,6.35,2.57,.076,0x414a52,siding);
    if(right||i<2||i>5){
      box(x,8.46,.042,6.02,3.46,.091,black);
      box(x,8.46,.111,5.82,3.18,.061,right?0xffecd6:0x8197a9,right?windowPane:metal);
      for(let j=-4;j<=4;j++)box(x+j*.72,8.45,.178,j%4?.049:.116,3.32,.101,iron);
      for(let j=-2;j<=2;j++)box(x,8.45+j*.8,.182,5.87,j%2?.061:.092,.145,iron);
      box(x,6.71,.22,6.12,.117,.38,edge);
    }else{
      for(const k of [-1,1])bar([x-k*3,4.14,.11],[x+k*3,10.62,.11],.19,.21,iron);
    }
    for(const y of [3.71,6.34,10.48,11.79])box(x,y,.19,6.5,.144,.235,iron);
    for(const y of [3.36,3.5,5.96])rod([x-3.25,y,.22],[x+3.25,y,.22],.042,y>5?0xa56437:dark);
    if((i+(right?0:1))%3===0)equipment(b,x,i);
    else if(i===1||i===6)door(b,x);
    else if(i%2)guard(b,x,1.08,4.78);
    else{
      box(x,1.38,.21,.68,1.21,.36,red,paint);
      box(x,1.48,.408,.52,.67,.044,black);
      box(x,1.48,.428,.248,.54,.108,red,paint);
    }
    if(i!==1&&i!==6)lamp(b,x,3.24,.4,.86);
    if(i%2)bollard(b,x-2.59,1.12);
  }
  for(let i=-4;i<=4;i++){
    const x=i*6.5;vertical(b,x);
    bar([x,8.95,.60],[x,11.69,3.48],.26,.267,iron);
    rod([x+.44,.09,.33],[x+.44,11.57,.33],.046,dark);
  }
}
function roof(b){
  const {box,bar,rod}=b;
  box(0,14.89,0,39,.15,53,black,siding);
  for(const side of [-1,1]){
    // A shallow pitched roof. The girts and purlins are independently lit.
    for(let j=0;j<27;j++){
      const z=(j-13)*1.98;
      bar([0,14.47,z],[side*19.37,11.97,z],.185,1.998,dark,siding);
    }
    for(let x=side>0?0:1.5;x<=18;x+=1.5)box(x*side,14.17-.131*x,0,.143,.237,52.1,iron);
    for(const x of [6,13,17]){
      box(x*side,11.14,0,.22,.34,52.1,dark);
      box(x*side,10.95,0,.41,.061,52.1,edge);
    }
  }
  for(let i=-4;i<=4;i++){
    const z=i*6.5;
    box(0,11.5,z,38,.285,.16,iron);
    for(const y of [11.325,11.67])box(0,y,z,38,.052,.46,edge);
    for(let j=-7;j<=7;j++){
      const x=j*2.5,h=14.18-.131*Math.abs(x);
      box(x,(11.5+h)/2,z,.157,h-11.49,.153,iron);
      box(x,11.61,z,.575,.57,.218,iron);
      if(j<7)bar([x,11.61,z],[x+2.5,14.12-.131*Math.abs(x+2.5),z],.132,.138,edge);
    }
    if(i===4)continue;
    for(const x of [-12,-6,0,6,12]){
      const v=z+3.25;
      for(const k of [-1,1])rod([x+k*.56,10.77,v],[x+k*.56,13.98-.131*Math.abs(x),v],.018,iron);
      box(x,10.7,v,1.88,.16,.69,iron);
      box(x,10.59,v,1.75,.091,.552,0xffe2b3,light);
    }
  }
  // Opposed crane rails and a bridge parked clear of the fighter.
  for(const y of [10.07,10.64])box(0,y,18.65,36.8,.13,.89,0x9d6b29,paint);
  box(0,10.36,18.65,36.5,.57,.27,0x8a5b21,paint);
  box(10.9,9.94,18.65,2.15,.86,1.39,iron);
  for(const k of [-1,1])rod([10.9+k*.19,9.5,18.65],[10.9+k*.08,6.57,18.65],.037,black);
  box(10.9,6.48,18.65,.38,.53,.3,yellow,paint);
  b.hose(10.9,6.06,18.65,.235,steel);
}
export function shell(scene,material){
  const emitters=[];
  function section(name,x,z,a,model){
    const b=build(emitters);b.pose(x,0,z,a,()=>model(b));scene.add(b.mesh(name,material));
  }
  section('Sliding doors',0,-26,0,b=>endWall(b,false));
  section('Crane end',0,26,Math.PI,b=>endWall(b,true));
  section('Service aisle',-19,0,half,b=>sideWall(b,false));
  section('Clerestory',19,0,-half,b=>sideWall(b,true));
  section('Trusses and lamps',0,0,0,roof);
  return emitters;
}
