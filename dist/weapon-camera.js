import {Vector3,Quaternion} from './three.module.js';

const {abs,atan2,cos,exp,max,min,sin,sqrt}=Math;
const up=new Vector3(0,1,0);
const ease=t=>{t=min(1,max(0,t));return t*t*(3-2*t)};
const holdTime=.16,returnTime=.74;

// Sample the actual round before and after the mission tick. Never put
// camera state on a projectile, the replay tape or a network snapshot.
export function createWeaponCamera(ground){
  let phase='idle',held=false,elapsed=0,age=0;
  let shot=null,serial=0,manual=false,online=false,bomb=false,side=1;
  let oldBlast,oldBurst,oldShots,started,gap=0,impact=false,scale=1,duration=5;
  const point=new Vector3(),direction=new Vector3(),right=new Vector3(),lift=new Vector3();
  const rotation=new Quaternion(),aim=new Vector3(),offset=new Vector3();
  const eye=new Vector3(),orientation=new Quaternion();
  let lens=46,azimuth=0,elevation=0,painted=false;
  const active=()=>phase==='flight'||phase==='impact'||phase==='return';
  function clear(){
    phase='idle';age=elapsed=gap=0;
    shot=oldShots=oldBlast=oldBurst=null;
    impact=painted=false;
  }
  function reset(){clear();held=false}
  function cancel(){
    if(phase==='return')return;
    if(!painted){clear();return}
    phase='return';age=0;shot=null;
  }
  function before(f,m,input,dt){
    if(f.crashed||f.failure||input.replay||input.seek){reset();return}
    const down=!!input.fireHeld;
    if(down&&!held&&!m.done&&!active()){
      clear();
      phase='arming';
      serial=m.shots||0;
      direction.copy(f.forward);side=1;
      oldBlast=m.blast;oldBurst=m.burst;
      online=m.playerId!=null;
      if(online){
        oldShots=new Set(m.networkFrame?.shots?.map(s=>s.id));
        started=m.networkFrame?.time??-Infinity;
      }
    }else if(!down&&held)cancel();
    held=down;
    if(phase==='idle')return;
    elapsed+=dt;age+=dt;
    if(phase==='return'&&age>=returnTime)clear();
    if(phase==='impact'&&age+1e-8>=duration)cancel();
  }

  function localPose(){
    point.copy(shot.pos);
    if(shot.dir)direction.copy(shot.dir);
    else if(shot.velocity)direction.copy(shot.velocity);
    else direction.set(0,0,-1).applyQuaternion(shot.rot);
    direction.normalize();
  }
  function detonate(at,size,seconds=5){
    if(at?.isVector3)point.copy(at);
    else if(at)point.fromArray(at);
    impact=true;
    scale=size;duration=seconds;
    // Begin on the same side of the plume as the last trailing shot.
    if(painted)offset.subVectors(eye,point);
    else offset.copy(direction).negate();
    azimuth=atan2(offset.x,offset.z);
    elevation=min(.94,max(.18,atan2(offset.y,Math.hypot(offset.x,offset.z))));
    if(phase==='flight'){phase='impact';age=0}
  }
  function local(m){
    if(!shot){
      // A refused lock, arming press or observation button never starts
      // a camera, even when another projectile is already airborne.
      if(!(m.shots>serial)){clear();return}
      const free=m.manualShots?.find(b=>b.serial===m.shots);
      manual=!!free;
      shot=free||m.bomb||m.rockets?.find(b=>b.serial===m.shots);
      if(!shot){
        // A point-blank guided hit can resolve on the launch tick.
        if(m.blast&&m.blast!==oldBlast)detonate(m.blast,1);
        else clear();
        return;
      }
      bomb=shot===m.bomb||shot.kind==='bomb';
      side=shot.side||1;
    }
    localPose();
    if(manual){
      if(m.manualShots?.includes(shot))return;
      // A free round's final, swept contact position is copied into the
      // matching impact record. Other rounds may land in the same frame.
      const hit=m.impacts?.findLast(h=>h.pos.equals(point));
      if(hit)detonate(hit.pos,hit.scale??(bomb?1:.5));
      else cancel(); // motor timeout in open air
    }else if(shot.result==='hit'&&m.blast&&m.blast!==oldBlast){
      detonate(m.blast,1);
    }else if(shot.result==='miss'&&m.burst&&m.burst!==oldBurst){
      detonate(m.burst,bomb?.49:.29,bomb?3:1.15);
    }else if(m.bomb!==shot&&!m.rockets?.includes(shot))cancel();
  }
  function network(m,dt){
    const frame=m.networkFrame;
    if(!shot){
      shot=frame?.shots?.find(s=>s.from===m.playerId&&!oldShots.has(s.id));
      if(!shot){if(elapsed>2.25)clear();return}
      bomb=false;side=1;
    }
    const current=frame?.shots?.find(s=>s.id===shot.id&&s.from===m.playerId);
    if(current){
      gap=0;
      point.fromArray(current.pos);
      rotation.fromArray(current.rot).normalize();
      direction.set(0,0,-1).applyQuaternion(rotation);
      return;
    }
    // Events and projectiles use a shared, increasing server sequence.
    const event=frame?.events?.find(e=>e.id>shot.id&&e.time>=started&&
      e.from===shot.from&&e.to===shot.to&&(e.type==='kill'||e.type==='miss'));
    if(event)detonate(event.pos,event.type==='kill'?1:.32,event.type==='kill'?5:1.15);
    else if((gap+=dt)>.36)cancel();
  }
  function after(f,m,dt){
    if(f.crashed||f.failure){reset();return}
    if(phase!=='arming'&&phase!=='flight')return;
    if(!impact){
      if(online)network(m,dt);
      else local(m);
    }
    if(phase==='arming'&&(shot||impact)&&elapsed>=holdTime){
      phase=impact?'impact':'flight';age=0;
    }
  }

  // Clear terrain and water along the actual sightline. Raising the eye
  // preserves the projectile's screen position against a steep valley wall.
  function clearSight(camera,steps){
    const p=camera.position;
    for(let i=1;i<=steps;i++){
      const t=i/steps;
      const x=aim.x+(p.x-aim.x)*t,z=aim.z+(p.z-aim.z)*t;
      const floor=max(0,ground(x,z))+1.45*t;
      p.y=max(p.y,aim.y+(floor-aim.y)/t);
    }
  }
  function apply(camera){
    if(!active())return false;
    const p=camera.position,portrait=1/sqrt(min(1,max(.36,camera.aspect)));
    if(phase==='return'){
      const t=ease(age/returnTime),arc=4*t*(1-t);
      const rise=min(360,eye.distanceTo(p)*.11);
      p.lerpVectors(eye,p,t);
      p.y=max(max(0,ground(p.x,p.z))+1.05,p.y+arc*rise);
      rotation.copy(camera.quaternion);
      camera.quaternion.slerpQuaternions(orientation,rotation,t);
      camera.fov=lens+(camera.fov-lens)*t+arc*8;
    }else{
      camera.up.copy(up);
      if(phase==='flight'){
        // Keep the horizon steady when the store spins. Fall lines use
        // the last horizontal bearing at the vertical pole.
        if(abs(direction.y)<.99998){
          offset.crossVectors(direction,up).normalize();
          if(painted&&offset.dot(right)<0)offset.negate();
          right.copy(offset);
        }else if(!painted)right.set(1,0,0);
        lift.crossVectors(right,direction).normalize();
        const k=portrait*(1+.35*exp(-age*10));
        p.copy(point).addScaledVector(direction,-(bomb?6.9:8.4)*k)
          .addScaledVector(right,side*(bomb?3.15:4.3)*k).addScaledVector(lift,2.48*k);
        aim.copy(point).addScaledVector(direction,bomb?1.46:2.12).addScaledVector(lift,.42);
        camera.fov=bomb?41:43;
        clearSight(camera,3);
      }else{
        // Open up quickly with the pressure wave, then coast around the
        // rising column. Frame the damage at the base as well as the cap.
        const t=min(1,age/duration),expand=1-exp(-age*4.3);
        const angle=azimuth+side*1.92*t*(2-t);
        const tilt=elevation+(.47-elevation)*ease(age/1.5);
        const radius=portrait*(30+scale*(55+168*expand+70*t));
        aim.copy(point);
        aim.y+=scale*(5+37*expand+36*t);
        p.set(sin(angle)*cos(tilt),sin(tilt),cos(angle)*cos(tilt)).multiplyScalar(radius).add(aim);
        camera.fov=47+9*expand;
        clearSight(camera,16);
      }
      camera.lookAt(aim);
      eye.copy(p);orientation.copy(camera.quaternion);lens=camera.fov;
      painted=true;
    }
    camera.userData.speedRush=0;
    camera.userData.motionBlur=0;
    camera.updateProjectionMatrix();camera.updateMatrixWorld();
    return true;
  }
  return {before,after,apply,reset,cancel,get active(){return active()},get phase(){return phase}};
}
