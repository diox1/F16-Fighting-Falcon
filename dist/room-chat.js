// The same composer moves between the room and the aircraft. No chat or
// draft survives leaving the room. All names and messages are plain text.
export function roomChat(net){
  const box=document.createElement('section');
  box.className='mpChat';box.setAttribute('aria-label','Room chat');
  box.innerHTML='<button class="chatOpen" type="button" aria-controls="chatPanel" aria-expanded="false"><kbd>T</kbd> Chat</button>'+
    '<div class="chatFeed" role="log" aria-label="Recent messages" aria-live="polite"></div>'+
    '<div id="chatPanel"><div class="chatHead"><strong>Room chat</strong>'+
    '<div class="channels" role="group" aria-label="Send to"><button type="button" aria-pressed="true">Global</button>'+
    '<button type="button" aria-pressed="false">Team</button></div>'+
    '<button type="button" class="chatClose" aria-label="Close chat">×</button></div>'+
    '<div class="chatLog" role="log" aria-label="Room messages" aria-live="polite" tabindex="0"></div>'+
    '<form><input maxlength="240" autocomplete="off" enterkeyhint="send" placeholder="Message everyone" aria-label="Message everyone">'+
    '<button type="submit">Send</button></form><div class="chatStatus" role="status"></div></div>';
  const el=selector=>box.querySelector(selector);
  const open=el('.chatOpen'),close=el('.chatClose'),panel=el('#chatPanel'),input=el('input'),form=el('form');
  const log=el('.chatLog'),feed=el('.chatFeed'),status=el('.chatStatus'),send=el('[type=submit]');
  const [global,team]=box.querySelectorAll('.channels button');
  let flying=false,channel='global',side;
  function choose(value){
    channel=value;
    global.setAttribute('aria-pressed',String(value==='global'));
    team.setAttribute('aria-pressed',String(value==='team'));
    input.placeholder=value==='team'?'Message your team':'Message everyone';
    input.setAttribute('aria-label',input.placeholder);
  }
  function visible(show){
    panel.hidden=!show;open.hidden=show;feed.hidden=show;
    open.setAttribute('aria-expanded',String(show));
    if(show){feed.replaceChildren();log.scrollTop=log.scrollHeight}
  }
  function dismiss(){
    if(!box.isConnected||!box.contains(document.activeElement)&&(!flying||panel.hidden))return false;
    document.activeElement?.blur();
    if(flying)visible(false);
    return true;
  }
  function compose(){
    visible(true);
    input.focus({preventScroll:true});
  }
  open.onclick=compose;close.onclick=dismiss;
  global.onclick=()=>{choose('global');compose()};
  team.onclick=()=>{choose('team');compose()};
  box.onkeydown=e=>{
    if(panel.hidden)return;
    if(e.code==='Escape'&&!e.isComposing){e.preventDefault();dismiss()}
    if(e.code!=='Tab')e.stopPropagation();
  };
  function key(e){
    if(box.contains(document.activeElement)&&!panel.hidden)return;
    if(e.code!=='KeyT'||e.ctrlKey||e.metaKey||e.altKey||e.isComposing||
       !box.isConnected||box.parentElement?.hidden||box.parentElement?.inert||e.target.matches?.('input,select,textarea,[contenteditable]'))return;
    e.preventDefault();e.stopImmediatePropagation();
    if(!e.repeat)compose();
  }
  function outside(e){if(flying&&!panel.hidden&&!box.contains(e.target))dismiss()}
  window.addEventListener('keydown',key,true);
  window.addEventListener('pointerdown',outside,true);
  form.onsubmit=async e=>{
    e.preventDefault();e.stopPropagation();
    const value=input.value;
    if(send.disabled||!value.trim())return;
    status.textContent='';send.disabled=true;
    try{
      await net.chat(value,channel);
      if(box.isConnected&&input.value===value){
        input.value='';
        if(flying)dismiss();
        else input.focus({preventScroll:true});
      }
    }catch(error){status.textContent=error.message}
    finally{send.disabled=false}
  };
  function line(m){
    const row=document.createElement('div'),label=document.createElement('b'),body=document.createElement('span');
    row.className=m.pilot==='moderator'?'moderator':m.channel;
    const name=m.pilot==='moderator'?'Moderator':m.pilot===net.id?'You':m.name;
    label.textContent=(m.channel==='team'?'Team':'Global')+' · '+name;
    body.textContent=m.text;row.append(label,' ',body);return row;
  }
  function update(messages=net.messages,newest=null){
    const current=net.room?.players.find(p=>p.id===net.id)?.team;
    if(side!==current){
      if(channel==='team')input.value='';
      feed.replaceChildren();side=current;
    }
    const bottom=log.scrollHeight-log.scrollTop-log.clientHeight<24;
    if(!newest)log.replaceChildren(...messages.map(line));
    else{
      log.append(line(newest));
      while(log.childElementCount>60)log.firstElementChild.remove();
      if(flying&&panel.hidden){
        const row=line(newest);
        feed.append(row);
        while(feed.childElementCount>3)feed.firstElementChild.remove();
        // Also expire while the flight layer is hidden during a replay
        // or camera transition, when CSS animations are suspended.
        setTimeout(()=>row.remove(),11000);
      }
    }
    if(bottom||newest?.pilot===net.id)log.scrollTop=log.scrollHeight;
  }
  function mount(parent,inFlight,refocus){
    flying=inFlight;box.classList.toggle('flightChat',flying);close.hidden=!flying;
    parent.append(box);update();visible(!flying);
    if(!flying&&refocus)compose();
  }
  function destroy(){
    window.removeEventListener('keydown',key,true);
    window.removeEventListener('pointerdown',outside,true);
    box.remove();input.value='';log.replaceChildren();feed.replaceChildren();
  }
  return {mount,update,destroy,dismiss,editing:()=>document.activeElement===input};
}
