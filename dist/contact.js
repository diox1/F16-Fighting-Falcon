// Swept contact between the playable jet and the range drone. Broad phase
// uses relative motion, so a crossing between two slow frames still counts.
import {position,clamp} from './flight.js';
import {Quaternion} from './three.module.js';
const falcon=[],drone=[];
function hull(parts,a,b,r){
  const count=Math.ceil((b-a)/(r*1.46));
  for(let i=0;i<=count;i++)parts.push([0,0,a+(b-a)*i/count,r,true]);
}
hull(falcon,-7.6,6.25,.92);
hull(drone,-6.76,5.39,1.05);
for(const side of [-1,1]){
  for(let i=1;i<=5;i++)falcon.push([side*i*.9,0,-.46+.32*i,.7]);
  falcon.push([side*1.2,0,5,.75],[side*2.1,0,5.65,.67]);
  for(let i=1;i<=8;i++)drone.push([side*i*.896,.058*i,-.19+.61*i,.78]);
  drone.push([side*2.2,1.42,4.64,.68],[side*2.77,2.52,5.22,.57]);
}
for(const side of [-1,1])falcon.push([side*.76,.62,4.5,.62],[side*1.05,1.32,5.07,.6],[side*1.32,1.98,5.63,.49]);
const here=position(),motion=position(),pair=position(),local=position(),closest=position();
const x=position(1,0,0),rot=new Quaternion();
// The distant target is enlarged for readability. In Glacier Pursuit the
// mesh and its ground probes both use range from the jet, independent of
// camera changes. At midair contact distance the scale is always one.
export function droneScale(distance){
  const t=clamp((distance-166)/(1740-166));
  return 1+.887*t*t*(3-2*t);
}
export function droneImpact(p,rotation,observer,ground){
  const scale=droneScale(observer.distanceTo(p));
  for(const b of drone){
    local.set(b[0],b[1],b[2]).multiplyScalar(scale).applyQuaternion(rotation).add(p);
    const floor=Math.max(0,ground(local.x,local.z));
    if(local.y-b[3]*scale<=floor)return local.clone().setY(floor+1);
  }
  return null;
}
// Shared by glancing drone collisions and hostile missile strikes. Spend
// the impacted side's skin slots once, in the same order used by the jet.
export function strikeAirframe(f,side,severity,core){
  f.damage=clamp(f.damage+severity);
  f.strike=clamp((f.strike||0)+severity);
  f.strikeRoll=side*(.58+.92*severity);
  f.speed*=1-.24*severity;
  const plan=f.fractures.skin;
  for(let i=0;i<(core?3:2)&&f.panels<plan.length;i++){
    const slot=plan[f.panels];
    const site=i*2+(side>0?1:0);
    const match=plan.findIndex((s,index)=>index>=f.panels&&s.site===site);
    if(match>=0)plan[match].site=slot.site;
    if(!(f.skinMask&(1<<site)))slot.site=site;
    f.skinMask|=1<<slot.site;f.skinWear=Math.max(f.skinWear,slot.threshold);
    f.panels++;
  }
}
export function contact(f,m,target,dt,play,toast){
  const p=target.pos||target;
  here.subVectors(p,f.pos);
  const last=m.lastRelative??=position();
  const prev=m.lastDrone??=position();
  if(m.lastContact!==target||dt<=0){
    m.lastContact=target;last.copy(here);prev.copy(p);
  }
  motion.subVectors(here,last);
  last.copy(here);
  const moved=pair.subVectors(p,prev);
  prev.copy(p);
  if(f.grounded||f.crashed||here.lengthSq()>(20+motion.length())**2)return false;
  const distance=motion.lengthSq();
  const speed=Math.sqrt(distance)/Math.max(.001,dt);
  const approach=offset=>{
    const back=distance>1e-8?clamp(offset.dot(motion)/distance):0;
    return closest.copy(offset).addScaledVector(motion,-back).lengthSq();
  };
  if(approach(here)>18*18)return false;
  const rewind=distance>1e-8?clamp(here.dot(motion)/distance):0;
  const impactPoint=closest.copy(p).addScaledVector(moved,-rewind).clone();
  rot.setFromAxisAngle(x,f.aoa).premultiply(f.rot);
  let core=false,hit=false,side=0;
  for(const a of falcon){
    local.set(a[0],a[1],a[2]).applyQuaternion(rot);
    for(const b of drone){
      pair.set(b[0],b[1],b[2]).applyQuaternion(m.rotation).add(here).sub(local);
      if(approach(pair)>(a[3]+b[3])**2)continue;
      hit=true;core=!!(a[4]&&b[4]);side=Math.sign(a[0])||Math.sign(pair.dot(f.right))||1;
      if(core)break;
    }
    if(core)break;
  }
  if(!hit)return false;
  // A wing clip peels metal on the contact side, rolls the airplane and
  // costs speed. A high closure crossing or a direct ram can end the run.
  const severity=clamp((core?.42:.115)+speed*(core?.008:.0033));
  strikeAirframe(f,side,severity,core);
  m.blast=impactPoint;m.blastAge=0;m.groundBlast=false;
  m.ready=m.action=false;m.aim=0;m.button='';m.rockets.length=0;
  m.hit=m.blast;m.code='CONTACT';m.text='Midair collision';
  if(f.damage>=1){
    f.failure='Midair collision. Keep separation from the drone.';
    f.surface='air';f.crashed=true;play('impact');
  }else{
    play('break');play('splashDrone');
    toast('Midair collision  ·  Airframe damaged',3);
  }
  return true;
}
