// The close pass shares depth with the aircraft. While the jet and chair
// overlap, inherit the same velocity and axes as the rails. Recover an
// upright harness and the simulated foot position before line stretch.
import * as T from './three.module.js';
import {ignitionSeconds,seatSeconds} from './rescue-limits.js';

const v=()=>new T.Vector3(),x=v().set(1,0,0),y=v().set(0,1,0),q=new T.Quaternion();
const velocity=v(),origin=v(),motion=v(),attitude=new T.Quaternion();
const {max,min}=Math;
const clamp=(n,a,b)=>max(a,min(b,n));
const ramp=n=>{n=clamp(n,0,1);return n*n*(3-2*n)};
const breakTime=.61;
function frame(f,t){
  velocity.copy(f.forward).multiplyScalar(min(85,f.speed));
  velocity.y=clamp(velocity.y,-48,16);
  origin.copy(f.pos).addScaledVector(velocity,t);
  attitude.copy(f.rot).multiply(q.setFromAxisAngle(x,f.aoa||0)).multiply(q.setFromAxisAngle(y,-.03*(f.yaw||0)));
}
export function placeHarness(rig,r,f){
  rig.position.copy(r.pos);
  rig.rotation.set(0,-r.heading,0);
  if(!f?.rot||r.time>=seatSeconds)return;
  frame(f,r.time);
  // A very low exit can terminate before the seat clears the rail. Keep
  // the camera's pose continuous while settling onto the contact point.
  const align=max(ramp((r.time-ignitionSeconds-.08)/.44),ramp((r.elapsed||0)/.23));
  // Reference point at ejection is near the head, not the feet. Extract
  // the actual upward displacement so replay and live launches agree.
  const rise=max(0,r.pos.y-origin.y-f.up.y*.8-f.forward.y*3.3);
  motion.set(0,rise-.86,-3.994).applyQuaternion(attitude).add(origin);
  rig.position.lerp(motion,1-align);
  rig.quaternion.slerp(attitude,1-align);
}

// Split only the original index runs on the first ejection. The flight
// mesh, parked aircraft and hangar all retain the intact geometry, and
// both new surfaces share the existing GPU position/normal/UV buffers.
function surface(source,index){
  const geo=new T.BufferGeometry();
  for(const [key,attr] of Object.entries(source.attributes))geo.setAttribute(key,attr);
  geo.setIndex(index);
  geo.boundingSphere=source.boundingSphere.clone();
  return geo;
}
function separate(jet,scene){
  const hood=new T.Group(),hinge=v().set(0,.66,-2.125),panels=[];
  hood.name='Released canopy';scene.add(hood);
  for(const {mesh,spans} of jet.releaseParts){
    const full=mesh.geometry,source=full.index.array;
    const n=source.length-spans.reduce((s,p)=>s+p.end-p.start,0);
    const keep=new source.constructor(n);
    let write=0,read=0;
    for(const {name,start,end} of spans){
      keep.set(source.subarray(read,start),write);
      write+=start-read;read=end;
      if(name==='hood'){
        const geo=surface(full,full.index);geo.setDrawRange(start,end-start);
        // Rotation exposes the inside of the shell. Keep the aircraft
        // glass single-sided on every frame outside the release shot.
        let material=mesh.material;
        if(material.transparent){
          material=mesh.material.clone();
          material.onBeforeCompile=mesh.material.onBeforeCompile;
          material.customProgramCacheKey=mesh.material.customProgramCacheKey;
          material.side=T.DoubleSide;material.forceSinglePass=true;
        }
        const piece=new T.Mesh(geo,material);
        piece.name='Departing '+mesh.material.name;
        piece.renderOrder=mesh.renderOrder;
        piece.position.copy(mesh.position).sub(hinge);
        hood.add(piece);
      }
    }
    keep.set(source.subarray(read),write);
    panels.push({mesh,full,empty:n?surface(full,new T.BufferAttribute(keep,1)):null});
  }
  const crew=['pilot body','pilot head'].map(name=>jet.group.getObjectByName(name));
  function open(active){
    for(const part of crew)part.visible=!active;
    for(const {mesh,full,empty} of panels){
      mesh.visible=!active||!!empty;
      mesh.geometry=active&&empty?empty:full;
    }
    jet.group.visible=true;
    hood.visible=active;
  }
  function tumble(t){
    hood.visible=t<2.85;
    if(!hood.visible)return;
    // The bow pivots around the aft hinge first, then catches the wind.
    const a=ramp(t/.205),d=max(0,t-.052);
    hood.position.copy(hinge);
    hood.position.x-=8*d*d/(.56+d);
    hood.position.y+=.11*ramp(t/.07)+14*d*ramp(d/.11)-4.9*d*d;
    hood.position.z+=(1.72*d+21*d*d)/(1+.52*d);
    hood.position.applyQuaternion(attitude).add(origin);
    hood.rotation.set(1.27*a+3.37*d,-.89*d,2.81*d*d/(d+.24));
    hood.quaternion.premultiply(attitude);
  }
  return {open,tumble};
}

export function createSeatRelease(scene,jet){
  const body=jet.group;
  let assembly,open=false;
  return (f,r)=>{
    if(!r){
      if(open)assembly.open(false);
      open=false;
      return;
    }
    if(!open){
      assembly??=separate(jet,scene);
      assembly.open(true);open=true;
    }
    const age=r.time+(r.elapsed||0);
    frame(f,age);
    assembly.tumble(age);
    // Preserve the departure of the intact jet on a voluntary exit.
    // After a hit the fuselage breaks apart only once the pilot is clear.
    const wreck=!r.voluntary&&age>=breakTime;
    const t=wreck?breakTime:age;
    if(wreck)frame(f,t);
    const d=max(0,t-ignitionSeconds);
    const drift=d-.22*(1-Math.exp(-d/.22));
    body.position.copy(origin).addScaledVector(f.forward,drift*f.speed).addScaledVector(velocity,-drift);
    body.position.y-=4.9*d*d;
    body.quaternion.copy(attitude);
    body.rotateX(-Math.atan2(9.8*d,max(40,f.speed)));
    body.rotateZ(-(f.roll||0)*d*.21);
    body.visible=t<9&&body.position.y>max(0,f.ground(body.position.x,body.position.z));
    return wreck?age-breakTime:-1;
  };
}
