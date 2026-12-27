import {configure} from './payload.js';

// Store the deadline on the installed kit. It survives Continue flight
// and pauses with simulation time. A rejected shot never starts the timer.
export function spendWeapon(kit,key,time){
  kit[key]--;
  kit.reloadAt=time+5;
}
const wait=(f,kit)=>Math.max(0,Math.ceil((kit.reloadAt||0)-f.time-1e-6));
const unavailable=(f,m)=>f.crashed||f.failure||m.done||m.failedDrop||!m.loadout;
function targetCounts(f,kit){
  // Reuse the fitted stations, including campaign substitutions. The
  // first two failures affect the inner racks, then the right tip goes.
  const capacity=configure(kit);
  if(f.losses===3&&kit.tip!=='empty')capacity.missiles--;
  return capacity;
}
const full=(kit,capacity)=>kit.missiles>=capacity.missiles&&kit.bombs>=capacity.bombs;

export function reloadWeapons(f,m,play,toast){
  if(unavailable(f,m))return false;
  if(m.strike){toast('Two stores issued  ·  No airborne resupply',2);return false}
  if(m.online){toast('Stop on the carrier or airport runway for 5 s to rearm',3);return false}
  if(f.losses>=4){toast('Wing damaged  ·  Reload unavailable',1.5);return false}
  const kit=m.loadout,capacity=targetCounts(f,kit);
  if(full(kit,capacity)){
    toast(capacity.missiles||capacity.bombs?'Weapons full':'No weapons fitted',1.3);return false;
  }
  const seconds=wait(f,kit);
  if(seconds){toast('Reload in '+seconds+' s',1);return false}
  // Leave shots and all flying projectiles intact. Shot numbers also
  // identify rounds across replay frames and drive the cockpit animation.
  kit.missiles=Math.max(kit.missiles,capacity.missiles);
  kit.bombs=Math.max(kit.bombs,capacity.bombs);
  kit.reloadAt=0;
  play('select');toast('Weapons reloaded',1.5);
  return true;
}

export function showReload(button,f,m){
  const hide=!!(m.online||m.strike||unavailable(f,m)||f.losses>=4||!m.loadout.reloadAt||
    f.losses===3&&full(m.loadout,targetCounts(f,m.loadout)));
  if(button.hidden!==hide)button.hidden=hide;
  if(hide)return;
  const seconds=wait(f,m.loadout);
  const label=seconds?'Reload '+seconds+' s':'Reload';
  if(button.lastElementChild.textContent!==label)button.lastElementChild.textContent=label;
  if(button.disabled!==!!seconds)button.disabled=!!seconds;
}
