import {Vector3,Quaternion} from './three.module.js';
import {combatEvent} from './ga-combat.js';

import {airport,carrier} from './airfields.js';
import {capacity} from './payload.js';
import {clearWaypoint,setWaypoint,waypoint} from './navigation.js';

// The room decides locks, shots, hits and life transitions. The local
// aircraft keeps its normal flight model and supplies display poses.
export function createFormation(net){
  const id=net.id,life=net.frame?.actors.find(a=>a.id===id)?.life??1;
  const target=new Vector3(),delta=new Vector3(),rounds=new Map();
  let latest=life>1?net.frame.events.at(-1)?.id??0:0;
  let pending=-Infinity,countdown=0,refills=0,autoMark;

  function select(f,m,frame,me){
    const opponents=frame.actors.filter(a=>a.team!==me.team&&a.alive);
    if(!opponents.length)return null;
    // Keep the selected contact as formations cross. Cycling follows the
    // roster's stable order, independent of distance and frame rate.
    const current=opponents.findIndex(a=>a.id===m.targetId);
    if(current>=0)return opponents[(current+Number(!!m.switchTarget))%opponents.length];
    const tracked=opponents.find(a=>a.id===me.target);
    if(tracked)return tracked;
    let best=Infinity,chosen;
    for(const a of opponents){
      delta.fromArray(a.pos).sub(f.pos);
      const range=delta.length(),facing=delta.dot(f.forward)/Math.max(1,range);
      const cost=range+5200*(1-facing);
      if(cost<best){best=cost;chosen=a}
    }
    return chosen;
  }

  function missiles(m,frame,dt){
    // Pursuit keys each exhaust trail by the rocket object. Keep that
    // object for its entire flight, even as snapshots change array order.
    const rockets=m.rockets;
    rockets.length=0;
    for(const s of frame.shots){
      let r=rounds.get(s.id);
      if(!r){
        r={id:s.id,serial:s.id,from:s.from,to:s.to,store:'missile',
          pos:new Vector3(),rot:new Quaternion(),age:0};
        rounds.set(s.id,r);
      }else r.age+=dt;
      r.pos.fromArray(s.pos);r.rot.fromArray(s.rot).normalize();
      rockets.push(r);
    }
    for(const [key,r] of rounds)if(!rockets.includes(r))rounds.delete(key);
  }

  function effects(f,m,frame,dt,play,toast){
    const now=f.time+(f.crashTime||0);
    // Mission tick already advances a lingering blast during wreck views.
    if(!f.crashed)m.blastAge+=dt;
    if(m.blastAge>6.15)m.blast=null;
    if(now-m.burstTime>1.3)m.burst=null;
    if(m.impacts)while(m.impacts.length&&now-m.impacts[0].time>6.15)m.impacts.shift();
    // Each event is repeated in multiple network samples. Consume its
    // shared sequence number only once, including on stream reconnect.
    for(const e of frame.events){
      if(e.id<=latest)continue;
      latest=e.id;
      combatEvent(m,e,frame);
      const age=Math.max(0,frame.time-e.time);
      if(e.type==='kill'||e.type==='crash'){
        if(e.to===id)continue; // Our own wreck has a dedicated effect.
        m.blast=new Vector3().fromArray(e.pos);m.blastAge=age;m.groundBlast=false;
        // Preserve simultaneous impacts, even when another contact is lost
        // before the next render. Pursuit de-duplicates its primary blast.
        (m.impacts??=[]).push({time:now-age,pos:m.blast,kind:'air'});
        if(e.type==='kill'&&e.from===id){play('splashDrone');toast('Jet down')}
      }else if(e.type==='miss'){
        m.burst=new Vector3().fromArray(e.pos);m.burstTime=now-age;m.bombMiss=false;
        if(e.from===id){play('airBurst');toast('Missile missed')}
        else if(e.to===id){m.dodges=(m.dodges||0)+1;play('gate');toast('Missile evaded')}
      }else if(e.type==='fire'&&e.from===id){
        m.shots++;play('missile');
      }
    }
  }

  function defend(f,m,frame,play){
    const previous=m.threat,inbound=m.incoming;
    m.incoming=null;
    let nearest=Infinity;
    for(const r of m.rockets)if(r.to===id){
      const d=f.pos.distanceToSquared(r.pos);
      if(d<nearest){m.incoming=r;nearest=d}
    }
    m.threat=0;
    for(const a of frame.actors){
      if(a.alive&&a.team!==m.team&&a.target===id)m.threat=Math.max(m.threat,a.lock);
    }
    if((m.incoming&&!inbound)||(!m.incoming&&previous<.32&&m.threat>=.32))play('alert');
    // The break manoeuvre changes the server's intercept. These flares
    // only depict that manoeuvre once a launch or full lock is confirmed.
    if(!f.grounded&&(m.incoming||m.threat>=1)&&(f.g>=6||f.g<=-2.6)&&
        f.time-(m.flares.at(-1)?.time??-Infinity)>=1.05){
      m.flares=[...m.flares,{time:f.time,pos:f.pos.clone(),vel:f.forward.clone().multiplyScalar(f.speed),
        right:f.right.clone(),up:f.up.clone(),forward:f.forward.clone()}];
    }
  }

  function update(f,m,dt,play,toast){
    const frame=m.networkFrame=net.sample();
    const me=frame?.actors.find(a=>a.id===id);
    // Never upload the old wreck as the first pose of a fresh life.
    if(me&&me.life!==life)return true;
    const active=me?.alive&&!f.failure&&!f.crashed;
    const contact=active?select(f,m,frame,me):null;
    const action=m.action,switched=m.switchTarget,ready=m.ready&&m.targetId===contact?.id;
    m.action=m.switchTarget=m.chooseWeapon=false;
    m.targetId=contact?.id??null;
    m.target=contact?target.fromArray(contact.pos):null;
    m.ready=false;m.button='';m.aim=m.ratio=0;m.sensor=null;
    if(!frame?.won&&(!me||me.alive))net.send(f,m.targetId);
    if(!me){m.code='SYNC';m.text='Joining formation';return}

    m.team=me.team;m.scores=frame.scores;m.cooldown=me.cooldown;
    m.kills=me.kills;m.tags=m.deaths=me.deaths;
    missiles(m,frame,dt);
    effects(f,m,frame,dt,play,toast);
    if(frame.won){
      if(!m.formationWon){
        play('complete');toast('Victory  ·  All interceptors destroyed',7.8);
        m.formationWon=true;
      }
      m.incoming=null;m.threat=0;m.ratio=1;m.code='WON';
      m.text='Airspace clear  ·  Returning to lobby';
      return;
    }
    if(m.flares.length&&f.time-m.flares[0].time>5)m.flares=m.flares.filter(p=>f.time-p.time<=5);
    if(!active){
      m.incoming=null;m.threat=0;m.code='DOWN';
      if(!f.crashed&&!f.failure){f.surface='air';play('impact')}
      f.crashed=true;f.failure||='Shot down';
      const seconds=me.alive?5:Math.ceil(me.respawn);
      m.text='Respawn in '+seconds+' s';
      if(seconds!==countdown){countdown=seconds;toast(m.text,1.2)}
      return;
    }
    defend(f,m,frame,play);
    if(me.ammo!=null&&m.loadout){
      const kit=m.loadout,empty=kit.missiles>0&&!me.ammo;
      kit.missiles=me.ammo;
      if(me.refills>refills){
        refills=me.refills;f.fuel=capacity(kit,f.losses);f.dry=false;
        if(autoMark&&autoMark===waypoint(f))clearWaypoint(f);
        autoMark=null;play('select');toast('Refueled and rearmed  ·  4 missiles',3);
      }
      if(me.service>0){
        m.code='BASE';m.ratio=me.service/5;
        m.text=me.service<5?'Refueling and rearming  ·  '+Math.ceil(5-me.service)+' s':'Ready for takeoff';
        return;
      }
      if(!me.ammo){
        const distance=p=>Math.hypot(p.x-f.pos.x,p.z-f.pos.z);
        const base=distance(carrier)<distance(airport)?carrier:airport;
        if(empty){
          if(!waypoint(f)){setWaypoint(f,base.x,base.z,base.y);autoMark=waypoint(f)}
          toast('Missiles empty  ·  Land and stop for 5 s to rearm',4);
        }
        m.code='RTB';m.text='Rearm  ·  '+(base===carrier?'Carrier':'Airport')+'  '+(distance(base)/1852).toFixed(1)+' NM';
        return;
      }
    }
    if(!contact){m.code='SCAN';m.text='Scanning for jets';return}
    if(switched)toast('Target  ·  '+contact.name,1.35);
    m.aim=m.ratio=me.target===contact.id?me.lock:0;
    if(m.aim>0)m.sensor=m.target;
    const waiting=frame.time-pending<.5;
    m.ready=m.aim>=1&&!m.cooldown&&!waiting;
    m.code=m.cooldown?'COOL':m.ready?'LOCK':'SEEK';
    m.button='Fire';
    const cue=m.cooldown?'Next shot  ·  '+m.cooldown.toFixed(1)+' s':
      m.ready?'Locked  ·  Fire':waiting?'Launching':m.aim?'Hold for lock':
      f.pos.distanceTo(m.target)>5200?'Close in':'Center target';
    m.text=contact.name+'  ·  '+cue;
    if(m.ready&&!ready)play('locked');
    if(!action)return;
    if(!m.ready){toast(cue,1.2);return}
    pending=frame.time;m.ready=false;
    net.fire(contact.id).catch(error=>{
      if(net.id!==id||f.crashed||m.networkFrame?.match!==net.room?.match)return;
      pending=-Infinity;toast(error.message,1.5);
    });
  }
  return {update};
}
