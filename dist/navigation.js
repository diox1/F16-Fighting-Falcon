import {NM,headingText,position} from './flight.js';

// A pilot's local mark belongs to this aircraft, never the mission or its
// weapons computer. Keep true world coordinates even across survey repeats.
const marks=new WeakMap();
export const waypoint=f=>marks.get(f);
export const clearWaypoint=f=>marks.delete(f);
export function setWaypoint(f,x,z,elevation){
  marks.set(f,position(x,Math.max(0,elevation),z));
}

export function guidance(f){
  const point=waypoint(f);
  if(!point)return null;
  const dx=point.x-f.pos.x,dz=point.z-f.pos.z;
  const range=Math.hypot(dx,dz),bearing=Math.atan2(dx,-dz);
  const delta=bearing-f.heading,turn=Math.atan2(Math.sin(delta),Math.cos(delta));
  // Use horizontal closing speed so climbing or flying away doesn't give
  // a false countdown. A high pass still counts as reaching the location.
  const closing=f.speed*(dx*f.forward.x+dz*f.forward.z)/Math.max(1,range);
  const arrived=range<=.1*NM;
  const seconds=closing>5&&!arrived?Math.round(range/closing):0;
  const ete=seconds>0&&seconds<6000?Math.floor(seconds/60)+':'+String(seconds%60).padStart(2,'0'):'';
  return {point,turn,arrived,course:headingText(bearing),nm:(range/NM).toFixed(1),ete};
}

// The chase camera and the glass use different focal lengths. Keep a point
// in view conformal, then run the cue along the edge. A point behind the
// pilot calls for a turn, even if it is far below the aircraft.
export function waypointCue(ray,turn,focal,halfWidth,halfHeight){
  if(ray.z>=0){
    const side=Math.sign(Math.abs(ray.x)>.01?ray.x:turn)||1;
    return {x:side*halfWidth,y:0,angle:side===1?0:Math.PI};
  }
  const k=focal/Math.max(.001,-ray.z),x=ray.x*k,y=-ray.y*k;
  const edge=Math.max(Math.abs(x)/halfWidth,Math.abs(y)/halfHeight);
  return edge>1?{x:x/edge,y:y/edge,angle:Math.atan2(y,x)}:{x,y,angle:null};
}
