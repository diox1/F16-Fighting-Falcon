import {riverWater} from './terrain.js';
import {catalog,damageScale} from './payload.js';

// Only bare surface contacts count. A deck hit or an airburst above the
// coast must never become a splash simply because the seabed is below it.
export function waterContact(p,ground){
  const h=ground?.(p.x,p.z)??0;
  return p.y<=Math.max(0,h)+.05&&(h<=0||riverWater(p.x,p.z,h));
}

// Keep the actual store and release ID. The player can change weapons
// while a round is in flight, and two impacts can share a frame.
export function splash(m,pos,time,store,serial,scale){
  scale??=(catalog[store]?.type==='bomb'?.92:.49)*damageScale(store);
  const event={kind:'water',sea:true,pos,time,store,serial,scale};
  (m.impacts??=[]).push(event);
  return event;
}

export function bombMiss(m,shot,time,ground){
  m.burst=shot.pos.clone();m.burstTime=time;m.burstAge=0;m.bombMiss=true;
  m.burstWater=waterContact(m.burst,ground);
  if(m.burstWater)splash(m,m.burst,time,shot.store??'bomb',shot.serial);
}
