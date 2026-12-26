// node tools/room-smoke.mjs [https://game.example/]
// Uses one transient private room and the same streaming client as the game.
import {readFile} from 'node:fs/promises';
import {setTimeout as wait} from 'node:timers/promises';
import {randomBytes} from 'node:crypto';

const source=await readFile(new URL('../dist/multiplayer-client.js',import.meta.url));
const {createMultiplayer}=await import('data:text/javascript;base64,'+source.toString('base64'));
const check=(ok,message)=>{if(!ok)throw new Error(message)};

async function smoke(){
  const url=new URL(process.argv[2]||'http://127.0.0.1:8787/');
  const local=['localhost','127.0.0.1','[::1]'].includes(url.hostname);
  check((url.protocol==='https:'||local&&url.protocol==='http:')&&
    !url.username&&!url.password&&!url.search&&!url.hash&&['/','/multiplayer/','/multiplayer'].includes(url.pathname),
    'Pass the HTTPS game origin or local loopback URL');
  const base=new URL('/multiplayer/',url).href;
  // Node does not add the browser's Origin automatically. Exercise the
  // deployment's same-origin check and never forward a ticket on a redirect.
  const request=globalThis.fetch;
  globalThis.fetch=(path,options)=>request(path,{...options,redirect:'error',
    headers:{...options.headers,Origin:url.origin}});
  let fault;
  const pilot=()=>createMultiplayer({base,onError:error=>{fault=error}});
  const lead=pilot(),wing=pilot();
  async function until(ready,label){
    const end=Date.now()+8500;
    while(!ready()){
      if(fault)throw fault;
      check(Date.now()<end,'Timed out waiting for '+label);
      await wait(35);
    }
  }
  let code;
  try{
    console.log('Checking '+base);
    await lead.create('Lead',{title:'Flight check '+randomBytes(3).toString('hex'),
      private:true,mode:'teams',scenario:'sea',separation:4000});
    const deadline=Date.now()+20000;
    while(lead.queue){
      check(Date.now()<deadline,'Room creation is queued. Retry when capacity is available.');
      await wait(lead.queue.retryMs);
      if((await lead.wait()).ready)await lead.claim();
    }
    code=lead.room.code;
    const pin=lead.pin;
    check(lead.room.private&&/^\d{4}$/.test(pin),'Missing private-room PIN');
    const entry=(await wing.list()).find(r=>r.code===code);
    check(entry?.private&&entry.count===1&&!('pin' in entry)&&!('players' in entry),'Invalid private listing');
    await wing.join('Wing',code,pin);
    await until(()=>lead.room?.players.length===2,'both pilots in the lobby');
    check(!wing.pin&&wing.room.admin===lead.id,'Unexpected guest permissions');
    console.log('PASS  Private admission, redacted listing and lobby stream');

    await lead.start();
    await until(()=>lead.frame&&wing.frame,'flight streams');
    check(lead.room.mode==='teams'&&wing.room.phase==='playing'&&
      wing.frame.actors.length===2&&new Set(wing.frame.actors.map(a=>a.team)).size===2,'Team launch failed');
    const pilots=[lead,wing];
    for(const advance of [22,44]){
      const expected=pilots.map(p=>{
        const {pos:[x,y,z],hdg,speed}=p.spawn();
        const next=z+(hdg?advance:-advance);
        p.send({pos:{x,y,z:next},rot:{x:0,y:hdg?-1:0,z:0,w:hdg?0:1},speed});
        return {id:p.id,z:next};
      });
      await until(()=>pilots.every(p=>expected.every(({id,z})=>
        p.frame?.actors.find(a=>a.id===id)?.pos[2]===z)),'motion on both flight streams');
      await wait(100);
    }
    console.log('PASS  Red vs Blue launch and two-way aircraft motion');
    await lead.leave();
    await until(()=>wing.room?.admin===wing.id&&wing.room.phase==='lobby','admin handoff');
    check(wing.pin===pin&&wing.room.players.length===1,'Private room handoff failed');
    await wing.configure({scenario:'high'});
    check(wing.room.scenario==='high','New admin cannot change settings');
    console.log('PASS  Host disconnect, lobby recovery and new admin controls');
    await wing.leave();
    const [empty]=(await lead.list()).filter(r=>r.code===code);
    check(empty?.count===0&&empty.phase==='lobby','Empty lobby unavailable');
    await wait(30050);
    await lead.join('Return',code,pin);
    check(lead.room.admin===lead.id&&lead.pin===pin,'Could not take over vacant lobby');
    console.log('PASS  Private takeover after 30 seconds');
    if(fault)throw fault;
  }finally{
    await Promise.all([lead.leave(),wing.leave()]);
    if(code){
      check(!(await wing.list()).some(r=>r.code===code&&r.count),'Test room still occupied');
      console.log('PASS  Both clients disconnected, empty room queued for expiry');
    }
  }
}
smoke().catch(error=>{
  console.error('FAIL  '+error.message+(error.cause?.code?' ('+error.cause.code+')':''));
  process.exitCode=1;
});
