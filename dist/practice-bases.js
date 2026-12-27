// Base practice uses the same physical buildings and flight deck as free
// flight. It never creates a multiplayer battle or changes the room score.
import {Vector3} from './three.module.js';
import {airport,carrier} from './airfields.js';
import {fixtures,hangars,disabledFixtures} from './field.js';

const sheds=fixtures.filter(([x,z])=>x===400&&hangars.includes(z));
const distance=(p,x,z)=>Math.hypot(x-p.x,z-p.z);
export function practiceBase(f,m){
  // Keep a fixed objective when it is well beyond normal practice range.
  // A carrier departure should not make a North Coast hangar appear at sea.
  const p=f.pos;
  let best=distance(p,carrier.x,carrier.z),fixture;
  for(const shape of sheds){
    const [x,z]=shape;
    if(disabledFixtures.has(shape)||m.destroyedHangars?.has(z))continue;
    const d=distance(p,airport.x+x,z);
    if(d<best){best=d;fixture=shape}
  }
  if(fixture){
    const [x,z,...bounds]=fixture;
    const pos=new Vector3(airport.x+x,airport.y,z);
    return {base:'blue',pos,bounds,aim:pos.clone().setY(pos.y+bounds[2]),hdg:0,
      disabled:false,hitTime:-90};
  }
  const pos=new Vector3(carrier.x,carrier.y,carrier.z);
  return {base:'red',pos,aim:pos.clone(),hdg:carrier.heading,disabled:false,hitTime:-90};
}

export function disableBase(m,time,impact){
  const site=m.site;
  if(!site?.base||site.disabled)return false;
  site.disabled=true;site.hitTime=time;m.hits=(m.hits||0)+1;
  const team=site.base,deck=team==='red',home=deck?carrier:airport;
  if(!deck)(m.destroyedHangars??=new Set()).add(site.pos.z);
  // Copy on hit so an earlier recorder pose still has the old fire list.
  // Keep only the most recent fires, even on an unlimited practice run.
  const p=deck&&impact||site.pos;
  const fires=m.practiceFires?.[team]?.slice(-6)??[];
  fires.push([p.x-home.x,p.z-home.z,deck?4:11]);
  m.practiceFires={...m.practiceFires,[team]:fires};
  return true;
}
