import {readFileSync} from 'node:fs';
import {performance} from 'node:perf_hooks';

const minute=60000,period=1000;
const events={open:'opens',disconnect:'disconnects',backpressure:'backpressure',timeout:'timeouts'};

// Keep counters per interface internally. A replacement or reset on one
// device must not hide activity on a different one. Never expose the names.
function interfaces(read){
  let text;
  try{text=read('/proc/net/dev','utf8')}catch{return null}
  if(typeof text!=='string')return null;
  const result=new Map();
  for(const line of text.split('\n')){
    const colon=line.lastIndexOf(':');
    if(colon<1)continue;
    const name=line.slice(0,colon).trim();
    if(!name||name==='lo')continue;
    const fields=line.slice(colon+1).trim().split(/\s+/);
    if(fields.length<16||!fields.every(value=>/^\d{1,20}$/.test(value)))continue;
    // Subtract the kernel's 64-bit counts before converting to Number.
    result.set(name,{
      rx:BigInt(fields[0]),rxErrors:BigInt(fields[2]),rxDrops:BigInt(fields[3]),
      tx:BigInt(fields[8]),txErrors:BigInt(fields[10]),txDrops:BigInt(fields[11])
    });
  }
  return result.size?result:null;
}

export function createHealth({proc=process,read=readFileSync,now=()=>performance.now()}={}){
  const totals={rxDrops:0,txDrops:0,rxErrors:0,txErrors:0,disconnects:0,backpressure:0,timeouts:0,opens:0};
  // Aggregate simultaneous writes into millisecond buckets. Storage is
  // bounded by elapsed time even if many streams stall on the same tick.
  const history=new Map();
  function add(time,key,count){
    if(count<=0)return;
    let bucket=history.get(time);
    if(!bucket)history.set(time,bucket={});
    bucket[key]=(bucket[key]||0)+count;
    totals[key]+=count;
  }
  function expire(time){
    for(const [at,bucket] of history){
      if(at>time-minute)break;
      for(const key in bucket)totals[key]-=bucket[key];
      history.delete(at);
    }
  }

  let last=-Infinity,previous=null,rxMbps=0,txMbps=0,closed=false;
  function refresh(time){
    expire(time);
    const elapsed=time-last;
    if(proc.platform!=='linux'||elapsed<period-10)return;
    const current=interfaces(read);
    rxMbps=txMbps=0;
    // Start with a fresh baseline after a read failure or a long sleep.
    if(current&&previous&&elapsed<=minute){
      for(const [name,row] of current){
        const prior=previous.get(name);
        if(!prior)continue;
        const delta=key=>Math.max(0,Number(row[key]-prior[key]));
        for(const key of ['rxDrops','txDrops','rxErrors','txErrors'])add(time,key,delta(key));
        rxMbps+=delta('rx')*8/(elapsed*1000);
        txMbps+=delta('tx')*8/(elapsed*1000);
      }
    }
    last=time;previous=current;
  }
  function event(type){
    if(!closed&&Object.hasOwn(events,type))add(Math.floor(now()),events[type],1);
  }
  function sample(){
    if(!closed)refresh(Math.floor(now()));
    return {networkAvailable:!!previous,rxMbps,txMbps,...totals};
  }
  const tick=()=>refresh(Math.floor(now()));
  tick();
  const timer=setInterval(tick,period);
  timer.unref();
  function close(){
    closed=true;
    clearInterval(timer);
    history.clear();
  }
  return {event,sample,close};
}
