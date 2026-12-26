import {randomBytes} from 'node:crypto';

function reject(status,message){
  throw Object.assign(new Error(message),{status});
}

// Only creators enter the queue. A ticket holds the validated room draft.
// Room codes, PINs, sessions and aircraft are allocated only on admission.
export function createAdmission({pressure,full,open},{
  maxQueue=128,reserveMs=30000,idleMs=45000,retryMs=2500,
  burst=2,spacingMs=2000,clock=()=>performance.now()
}={}){
  const line=new Map();
  let credit=burst,previous=clock();

  function refresh(now){
    for(const [key,t] of line){
      if(now>=(t.reservedUntil||t.seen+idleMs))line.delete(key);
    }
    // Give the sampler time to observe each newly opened room. A small
    // initial burst allows simultaneous arrivals on an otherwise idle VM.
    credit=spacingMs?Math.min(burst,credit+Math.max(0,now-previous)/spacingMs):burst;
    previous=now;
    let reason=null;
    if(full())reason='rooms';
    else if(pressure().blocked)reason='capacity';
    else if(credit<1)reason='line';
    const head=line.values().next().value;
    if(head){
      // Renewed pressure pauses the reservation. The original creator
      // retains first place, and polling never extends a live claim window.
      if(reason)head.reservedUntil=0;
      else if(!head.reservedUntil)head.reservedUntil=now+reserveMs;
    }
    return reason;
  }

  function status(ticket,now,reason){
    const ready=!!ticket.reservedUntil;
    let position=0;
    if(!ready){
      for(const t of line.values()){
        position++;
        if(t===ticket)break;
      }
    }
    return {queue:{token:ticket.key,ready,position,total:line.size,retryMs,
      reason:reason||'line',remainingMs:ready?Math.ceil(ticket.reservedUntil-now):0}};
  }

  function create(draft){
    const now=clock(),reason=refresh(now);
    if(!line.size&&!reason){
      credit--;
      return open(draft);
    }
    if(line.size>=maxQueue)reject(503,'The server queue is full. Please try again later.');
    const key='q_'+randomBytes(24).toString('base64url');
    const ticket={key,draft,seen:now,reservedUntil:0};
    line.set(key,ticket);
    return status(ticket,now,reason);
  }

  function request(action,key){
    const now=clock();
    if(action==='cancel'){
      if(line.delete(key)&&line.size)refresh(now);
      return;
    }
    const reason=refresh(now),ticket=line.get(key);
    if(!ticket)reject(410,'Your place in the queue expired. Create a server to try again.');
    ticket.seen=now;
    if(action==='wait')return status(ticket,now,reason);
    if(!ticket.reservedUntil)reject(409,'Please wait for your turn to create a server.');
    // Consume the reservation and open the room in the same synchronous
    // turn. A second claim cannot create a second room from this ticket.
    line.delete(key);
    credit=0;
    return open(ticket.draft);
  }

  return {create,request,get queued(){return line.size},tick(){if(line.size)refresh(clock())}};
}
