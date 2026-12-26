// Let the browser keep Escape until it grants keyboard lock. Leaving
// fullscreen never attempts to restore it or asks for a second lock.
const hintDelay=300,holdTime=1200;
export function installEscape(onBack){
  const hint=document.getElementById('holdExit');
  let session=null,start=null,showTimer,exitTimer,frame,picker;
  function cancel(){
    start=null;
    clearTimeout(showTimer);clearTimeout(exitTimer);
    if(frame!=null)cancelAnimationFrame(frame);
    frame=null;
    if(hint&&!hint.hidden){hint.hidden=true;hint.style.removeProperty('--progress')}
  }
  function unlock(keyboard){
    try{keyboard.unlock()}catch{}
  }
  function leave(){
    cancel();picker=null;
    const prior=session;
    session=null;
    if(prior)unlock(prior.keyboard);
  }
  async function sync(){
    const element=document.fullscreenElement;
    if(session&&session.element===element)return;
    leave();
    if(!element)return;
    let request;
    try{
      const keyboard=navigator.keyboard;
      if(!keyboard?.lock||!keyboard.unlock)return;
      request=session={keyboard,element,locked:false};
      await keyboard.lock(['Escape']);
      if(session===request&&document.fullscreenElement===element)request.locked=true;
      // A grant may arrive after an exit or teardown. Do not release a
      // newer session's lock if the player has since entered fullscreen.
      else if(!session||session===request)unlock(keyboard);
    }catch{
      if(request&&session===request)session=null;
    }
  }
  const active=()=>session?.locked&&document.fullscreenElement===session.element&&!document.hidden;
  function progress(){
    if(start===null||!hint||!active())return;
    hint.hidden=false;
    hint.style.setProperty('--progress',String(Math.min(1,(performance.now()-start)/holdTime)));
    frame=requestAnimationFrame(progress);
  }
  async function exit(){
    if(start===null||!active()){cancel();return}
    // Give Escape back even if the browser refuses programmatic exit.
    leave();
    try{await document.exitFullscreen()}catch{}
  }
  function selectAt(target){
    const select=target?.closest?.('select');
    return select&&!select.multiple&&!(select.size>1)?select:null;
  }
  function selecting(select){
    if(!select)return false;
    try{return select.matches(':open')}
    catch{return picker===select}
  }
  function pointer(e){
    cancel();picker=selectAt(e.target);
  }
  function changed(){picker=null}
  function key(e){
    const down=e.type==='keydown';
    if(e.key!=='Escape'&&e.code!=='Escape'){
      if(down&&(['Enter',' ','F4'].includes(e.key)||e.altKey&&e.key?.startsWith('Arrow')))
        picker=selectAt(e.target);
      return;
    }
    if(down&&selecting(selectAt(e.target)||selectAt(document.activeElement))){
      // Allow the native picker to dismiss itself without also backing
      // out of the whole settings dialog, even without keyboard lock.
      e.stopImmediatePropagation();cancel();picker=null;return;
    }
    if(!active()||e.isComposing||e.defaultPrevented)return;
    e.stopImmediatePropagation();e.preventDefault();
    if(down){
      if(e.repeat||start!==null)return;
      start=performance.now();
      showTimer=setTimeout(progress,hintDelay);
      exitTimer=setTimeout(exit,holdTime);
    }else if(start!==null){
      if(performance.now()-start>=holdTime){exit();return}
      cancel();onBack();
    }
  }
  const events=[
    [document,'fullscreenchange',sync],[document,'visibilitychange',cancel],
    [window,'blur',cancel],[window,'pagehide',leave],
    [window,'keydown',key,true],[window,'keyup',key,true],
    [window,'pointerdown',pointer,true],[window,'change',changed,true]
  ];
  for(const [el,type,fn,capture] of events)el.addEventListener(type,fn,capture);
  sync();
  return ()=>{
    for(const [el,type,fn,capture] of events)el.removeEventListener(type,fn,capture);
    leave();
  };
}
