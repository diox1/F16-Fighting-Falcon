// Each page has its own ephemeral ID. Never reuse a room ID, browser cookie,
// invitation URL or authenticated network client to report activity.
export function createPresence(onCounts=()=>{},{win=window,now=Date.now}={}){
  const doc=win.document;
  const id=Array.from(win.crypto.getRandomValues(new Uint8Array(16)),n=>n.toString(16).padStart(2,'0')).join('');
  let mode='menu',flying=false,reported='away',closed=false,suspended=false;
  let lastInput=-Infinity,nextBeat=0,nextRead=0,serial=0;
  let x,y,padState=[];
  const visible=()=>!suspended&&!doc.hidden&&doc.hasFocus();
  async function request(state){
    const seq=++serial;
    try{
      const options={method:state?'POST':'GET',credentials:'omit',cache:'no-store',redirect:'error',
        referrerPolicy:'no-referrer',signal:AbortSignal.timeout(4000)};
      if(state){
        options.headers={'Content-Type':'application/json'};
        options.body=JSON.stringify({id,mode:state,seq});
        options.keepalive=state==='away';
      }
      const res=await win.fetch('/multiplayer/presence',options);
      if(!res.ok)return;
      const data=await res.json();
      if(closed||seq!==serial||!visible())return;
      const {single,multi,menu,total}=data;
      if([single,multi,menu,total].every(n=>Number.isSafeInteger(n)&&n>=0)&&total===single+multi+menu)
        onCounts({single,multi,menu,total});
    }catch{} // Offline and static builds must still fly.
  }
  function sync(){
    if(closed)return;
    const t=now(),show=visible();
    const state=show&&(flying||t-lastInput<45000)?mode:'away';
    if(state!==reported||state!=='away'&&t>=nextBeat){
      reported=state;
      nextBeat=t+14500;
      nextRead=t+7250;
      request(state);
    }else if(show&&!flying&&t>=nextRead){
      nextRead=t+7250;
      request();
    }
  }
  function activity(){
    if(closed||!visible())return;
    lastInput=now();
    if(reported==='away')sync();
  }
  function input(e){
    if(!e.isTrusted||e.repeat)return;
    if(e.type==='pointermove'){
      // Ignore the synthetic hover position on page load and tiny jitter.
      if(x===undefined){x=e.clientX;y=e.clientY;return}
      if(Math.abs(x-e.clientX)+Math.abs(y-e.clientY)<8)return;
      x=e.clientX;y=e.clientY;
    }
    activity();
  }
  function poll(){
    if(!flying&&visible()&&win.navigator.getGamepads){
      let pads;
      try{pads=win.navigator.getGamepads()}catch{}
      const next=[];
      for(const pad of pads||[]){
        if(!pad?.connected||pad.mapping!=='standard')continue;
        for(const axis of pad.axes)next.push(Math.abs(axis)>.2?axis:0);
        for(const button of pad.buttons)next.push(button.pressed?1:0);
      }
      // A resting stick, drift or stuck button must not extend the idle limit.
      if(next.some((value,i)=>Math.abs(value-(padState[i]||0))>.15))activity();
      padState=next;
    }
    sync();
  }
  function setMode(name,piloting=false){
    if(!['menu','single','multi'].includes(name))return;
    mode=name;
    // Piloting includes steady flight, phone tilt and gamepad input. There is
    // no need for a second sensor subscription or a motion permission prompt.
    flying=!!piloting&&mode!=='menu';
    sync();
  }
  function hide(){suspended=true;sync()}
  function show(){suspended=false;nextRead=0;sync()}
  const listeners=[
    ...['pointerdown','pointermove','keydown','wheel','touchstart'].map(type=>[win,type,input,true]),
    [win,'blur',hide],[win,'pagehide',hide],[win,'focus',show],[win,'pageshow',show],
    [doc,'visibilitychange',sync]
  ];
  for(const [target,type,fn,capture=false] of listeners)target.addEventListener(type,fn,{capture,passive:true});
  const timer=win.setInterval(poll,250);
  sync();
  function close(){
    hide();
    closed=true;
    win.clearInterval(timer);
    for(const [target,type,fn,capture=false] of listeners)target.removeEventListener(type,fn,capture);
  }
  return {activity,setMode,close};
}
