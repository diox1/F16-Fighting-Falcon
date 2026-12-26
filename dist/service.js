import {serviceAt} from './airfields.js';
import {capacity} from './payload.js';
import {reloadWeapons} from './reload.js';

const duration=5,silent=()=>{};

// One service per continuous stop. Keep the original kit object, shot
// numbers, live projectiles and score. Multiplayer is serviced by the host.
export function serviceFreeFlight(f,m,dt,play,toast){
  if(m.id!==0||m.online||!m.loadout||m.done||f.failure)return;
  const base=f.grounded&&serviceAt(f);
  if(!base){m.parking=null;return}
  const kit=m.loadout;
  if(m.parking?.base!==base){
    // The parked start has already been serviced. Preserve the takeoff cue.
    const fresh=f.time===0&&!kit.reloadAt&&kit.droppedAt<0&&f.fuel>=capacity(kit,f.losses);
    m.parking={base,elapsed:fresh?duration:0};
  }
  const stop=m.parking;
  if(stop.elapsed>=duration)return;
  stop.elapsed+=dt;
  if(stop.elapsed<duration-1e-6){
    const seconds=Math.ceil(duration-stop.elapsed-1e-6);
    if(stop.seconds!==seconds){
      stop.seconds=seconds;
      toast('Refueling and rearming  ·  '+seconds+' s',1.1);
    }
    return;
  }
  stop.elapsed=duration;
  if(kit.extra&&kit.droppedAt>=0&&f.losses<2){
    kit.droppedAt=-1;delete kit.dropPose;
  }
  // Reuse the manual reload's station and wing damage checks.
  reloadWeapons(f,m,silent,silent);
  f.fuel=capacity(kit,f.losses);f.dry=false;
  play('select');
  toast(kit.missiles||kit.bombs?'Refueled and rearmed':'Refueled',3);
}
