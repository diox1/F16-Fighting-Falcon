// This is the build that loaded the module graph. A live server response
// must never replace it until the player explicitly loads the new page.
const validId=id=>typeof id==='string'&&/^[a-zA-Z0-9][a-zA-Z0-9._-]{0,63}$/.test(id);
function valid(status){
  return validId(status?.current)&&(status.next===''||validId(status.next))&&
    ['ready','draining','applying'].includes(status.phase)&&
    Number.isSafeInteger(status.matches)&&status.matches>=0;
}

export function updateCopy(state,{flight=false,online=false}={}){
  if(!state)return null;
  const {phase,matches,stale}=state;
  if(phase==='ready'&&!stale)return null;
  if(flight)return {
    title:phase==='ready'?'Update ready':'Update queued',
    detail:online?'Finish this match, then reload when ready.':'Finish your flight, then reload when ready.'
  };
  if(stale&&phase==='ready')return {
    title:'Update ready',detail:'Reload to fly the new version.',reload:true
  };
  if(phase==='applying'||!matches)return {
    title:'Installing update',detail:'Waiting for the server. Reload will be available shortly.'
  };
  return {
    title:'Update queued',
    detail:'New matches paused until '+matches+(matches===1?' match ends.':' matches end.')+' Reload after the update.'
  };
}

// Active rooms receive a push over their existing stream. Light polling
// covers menus, solo players, brief disconnections and the actual restart.
export function watchUpdates(build,onChange,{win=window}={}){
  const doc=win.document;
  let state=null,timer,serial=0,closed=false;
  function schedule(delay){
    win.clearTimeout(timer);
    if(!closed&&!doc.hidden)timer=win.setTimeout(check,delay);
  }
  function receive(data){
    if(closed||!valid(data))return;
    // A stream event can overtake a pending HTTP reply.
    serial++;
    const {current,next,phase,matches}=data;
    const changed=!state||current!==state.current||next!==state.next||phase!==state.phase||matches!==state.matches;
    state={current,next,phase,matches,stale:current!==build};
    schedule(phase==='ready'?15000:3000);
    if(changed)onChange(state);
  }
  async function check(){
    win.clearTimeout(timer);
    if(closed||doc.hidden)return;
    const ticket=++serial;
    try{
      const result=await win.fetch('/multiplayer/update',{cache:'no-store',credentials:'omit',
        referrerPolicy:'no-referrer',redirect:'error',signal:AbortSignal.timeout(4000)});
      if(result.ok){
        const data=await result.json();
        if(ticket===serial&&valid(data))return receive(data);
      }
    }catch{} // An offline flight remains playable through a server restart.
    if(ticket===serial)schedule(state&&state.phase!=='ready'?3000:60000);
  }
  function close(){
    closed=true;serial++;win.clearTimeout(timer);
    for(const [target,event] of events)target.removeEventListener(event,check);
  }
  const events=[[doc,'visibilitychange'],[win,'online'],[win,'pageshow']];
  for(const [target,event] of events)target.addEventListener(event,check);
  check();
  return {check,receive,close,build,
    get blocked(){return !!state&&(state.stale||state.phase!=='ready')},
    get stale(){return !!state?.stale},
    get state(){return state},
    reload(){
      // Never interrupt a session automatically. A user gesture makes a
      // fresh navigation even after a cached page was restored by Back.
      if(!state?.stale||state.phase!=='ready')return;
      const url=new URL(win.location.href);
      url.searchParams.set('build',state.current);
      url.searchParams.set('reload',String(Date.now()));
      win.location.replace(url.href);
    }
  };
}

export function patchNotice(build,{win=window}={}){
  const doc=win.document,$=id=>doc.getElementById(id);
  const notice=doc.createElement('aside');
  notice.id='patchNotice';notice.hidden=true;
  notice.innerHTML='<div role="status" aria-live="polite" aria-atomic="true"><strong></strong><span></span></div>'+
    '<button type="button" hidden>Reload game</button>';
  const title=notice.querySelector('strong'),detail=notice.querySelector('span'),button=notice.querySelector('button');
  const updates=watchUpdates(build,render,{win});
  let view={};
  button.onclick=e=>{e.stopPropagation();updates.reload()};
  function render(){
    const room=!$('shade').hidden&&$('roomPanel');
    // Own only controls disabled here. Full rooms, incomplete teams and
    // other disabled states must still be respected after a cancellation.
    if(room){
      const selector='[data-room],[data-mp="start"],[data-mp="create"],[data-mp="claim"],form .mpPrimary';
      for(const el of room.querySelectorAll(selector)){
        if(updates.blocked&&!el.disabled){el.disabled=true;el.dataset.patching='1'}
        if(!updates.blocked&&el.dataset.patching){el.disabled=false;delete el.dataset.patching}
      }
    }
    const copy=updateCopy(updates.state,view);
    const panel=room||(!$('shade').hidden&&view.result&&$('content'));
    if(!copy||!panel&&!$('shade').hidden){notice.hidden=true;return}
    const mount=panel||doc.body;
    if(notice.parentNode!==mount)mount.prepend(notice);
    notice.className=view.flight?'inFlight':'';
    notice.hidden=false;
    if(title.textContent!==copy.title)title.textContent=copy.title;
    if(detail.textContent!==copy.detail)detail.textContent=copy.detail;
    button.hidden=!copy.reload;
  }
  updates.show=next=>{view=next;render()};
  updates.refresh=render;
  return updates;
}
