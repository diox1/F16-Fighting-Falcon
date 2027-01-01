// What the flights share: lines to fly, places to stand, lamps in the dark.
import {position,clamp} from './flight.js';

export const V=(x=0,y=0,z=0)=>position(x,y,z);
const {max,min,hypot,atan2,sin,cos,PI}=Math;
// A flown line through points, by distance. Bram's way up the fjord.
export function course(points){
  const p=points.map(a=>V(...a)),at=[0];
  for(let i=1;i<p.length;i++)at.push(at[i-1]+p[i].distanceTo(p[i-1]));
  const spline=(a,b,c,d,t)=>.5*(2*b+(c-a)*t+(2*a-5*b+4*c-d)*t*t+(3*b-a-3*c+d)*t*t*t);
  return {length:at.at(-1),at(s,out=V()){
    s=clamp(s,0,at.at(-1));let i=1;while(i<p.length-1&&at[i]<s)i++;
    const a=p[i-1],b=p[i],z=p[max(0,i-2)],y=p[min(p.length-1,i+1)],t=(s-at[i-1])/(at[i]-at[i-1]);
    return out.set(spline(z.x,a.x,b.x,y.x,t),spline(z.y,a.y,b.y,y.y,t),spline(z.z,a.z,b.z,y.z,t));
  }};
}
// Somebody who flies the line just ahead of the pilot, never out of sight.
export function guide(w,line,gap=330,start=0){
  let s=start;const ahead=V(),here=V();
  return (u,dt)=>{
    const r=here.subVectors(u.pos,w.f.pos).dot(w.f.forward);
    const pace=clamp(w.f.speed+(gap-r)*.42,95,330);
    s=min(line.length,s+pace*dt);u.along=s;
    line.at(s,here);line.at(s+60,ahead);
    u.vel.subVectors(here,u.pos).divideScalar(max(.001,dt)).clampLength(0,400);
    u.pos.copy(here);u.dir.subVectors(ahead,here).normalize();
    const h=atan2(u.dir.x,-u.dir.z),turn=Math.atan2(Math.sin(h-(u.was??h)),Math.cos(h-(u.was??h)))/max(.001,dt);u.was=h;
    u.bank+=(clamp(turn*pace/9.81*1.1,-1.3,1.3)-u.bank)*(1-Math.exp(-3*dt));u.pace=pace;
    w.pose(u,Math.asin(clamp(u.dir.y,-1,1)),h,u.bank);
  };
}
export const fjord=course([[-250,175,3900],[-260,165,2400],[-480,150,900],[-900,140,-1300],[-800,135,-3100],[40,130,-4700],[1000,130,-6200],[2250,140,-7900],[3120,150,-9500],[3250,160,-11000],[2700,190,-12400],[1100,230,-13500],[-700,260,-14300],[-2600,300,-15600],[-4200,340,-17600]]);
export const count=(w,f)=>w.foes(f).length;

// The flattest dry spot near a point, so nothing stands on a slope.
export function level(w,x,z,R=500,{low=3,high=90,from=[],gap=0}={}){
  let best=null,score=Infinity;
  for(let dx=-R;dx<=R;dx+=40)for(let dz=-R;dz<=R;dz+=40){
    const X=x+dx,Z=z+dz,h=w.ground(X,Z);
    if(h<low||h>high||from.some(p=>hypot(p[0]-X,p[2]-Z)<gap))continue;
    const s=(Math.abs(w.ground(X+22,Z)-h)+Math.abs(w.ground(X,Z+22)-h)+Math.abs(w.ground(X-22,Z)-h)+Math.abs(w.ground(X,Z-22)-h))*26+hypot(dx,dz);
    if(s<score){score=s;best=[X,0,Z]}
  }
  return best??[x,0,z];
}
export const warm=[2.3,1.25,.5],fire=[2.4,.62,.2],cold=[1.1,1.7,2.3],signal=[2.9,.3,.16];
export const lamp=(w,o)=>{const l={size:3,color:warm,...o};w.lights.push(l);return l};
// Two small exhausts are all one sees of them at night.
export const dark=(w,u,spots)=>{u.hidden=true;for(const at of spots)lamp(w,{u,at,color:fire,size:1.6,least:.0017})};
// Turns with its wings, along points, one after the other.
export const route=(points,done)=>(u,dt,w)=>{
  u.leg??=0;const p=V(...points[u.leg]);
  if(hypot(p.x-u.pos.x,p.z-u.pos.z)<max(260,u.speed*4)){if(++u.leg>=points.length){u.leg=points.length-1;done?.(w,u);return}}
  w.steer(u,p,dt,u.speed,u.floor??220);
};
const names={wick:'Wick',ferry:'Ferry',tinder:'Tinder',moth:'Moth'};
// Whoever is awake and not in this seat flies along, if anybody is.
export function wing(w,not=[]){
  const who=(w.story.crew??[]).find(p=>p!==w.story.pilot&&!not.includes(p)&&!(w.story.hurt?.[p]>w.story.day));
  if(!who)return null;
  const p=w.f.pos.clone().addScaledVector(w.f.right,70).addScaledVector(w.f.forward,-60);
  return w.add('jet',{side:'blue',name:names[who],who,pos:p.toArray(),hdg:w.f.heading,lamp:true,speed:215,hp:160,turn:.3});
}
export const clock=s=>{s=max(0,Math.ceil(s));return Math.floor(s/60)+':'+String(s%60).padStart(2,'0')};
export const flatDistance=(a,b)=>hypot(a.x-b.x,a.z-b.z);
export {clamp,PI,sin,cos,atan2,hypot,max,min};
