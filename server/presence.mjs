// These short-lived anonymous leases are independent of rooms and accounts.
// The client renews every 14.5 s. Allow a little jitter before dropping a tab.
const ttl=16000;
const modes=new Set(['menu','single','multi','away']);

export function createPresenceTracker({now=()=>performance.now(),max=8192}={}){
  const tabs=new Map(),active={menu:0,single:0,multi:0};
  function remove(id,tab){
    if(tab.mode!=='away')active[tab.mode]--;
    tabs.delete(id);
  }
  function expire(time){
    // Refreshes move to the end so only expired entries need to be visited.
    for(const [id,tab] of tabs){
      if(time<tab.until)break;
      remove(id,tab);
    }
  }
  function update(data){
    const {id,mode,seq}=data;
    if(typeof id!=='string'||!/^[0-9a-f]{32}$/.test(id)||!modes.has(mode)||
       !Number.isSafeInteger(seq)||seq<1||Object.keys(data).length!==3)return false;
    const time=now();
    expire(time);
    const old=tabs.get(id);
    if(old&&seq<=old.seq)return true;
    if(old)remove(id,old);
    if(tabs.size>=max)throw Object.assign(new Error('Presence unavailable'),{status:429});
    // Remember departures briefly so delayed heartbeats cannot revive a tab.
    tabs.set(id,{seq,mode,until:time+ttl});
    if(mode!=='away')active[mode]++;
    return true;
  }
  function counts(){
    expire(now());
    return {...active,total:active.menu+active.single+active.multi};
  }
  return {update,counts};
}
