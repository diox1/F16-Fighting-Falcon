// Synthetic human pilots for one disposable loopback-only multiplayer server.
// No URL, port, remote-host, proxy or existing session inputs.
import {fork} from 'node:child_process';
import {readFile} from 'node:fs/promises';
import {Agent,request} from 'node:http';
import {freemem} from 'node:os';
import {performance,monitorEventLoopDelay} from 'node:perf_hooks';
import {fileURLToPath} from 'node:url';
import {resolve} from 'node:path';
import {setTimeout as wait} from 'node:timers/promises';

const here=fileURLToPath(import.meta.url),host='127.0.0.1',MiB=2**20,now=()=>performance.now();
const round=x=>Math.round(x*100)/100;
export function options(args){
  const o={stages:[1,4,8],seats:10,seconds:5,mode:'coop',format:'compact'};
  for(const arg of args){
    const [,name,value]=/^--(stages|seats|seconds|mode|format|profile)=([a-z0-9,]+)$/.exec(arg)||[];
    if(!name)throw Error('Use only --stages=1,4,8 --seats=10 --seconds=5 --mode=coop --format=compact');
    o[name]=name==='stages'?value.split(',').map(Number):['mode','format','profile'].includes(name)?value:Number(value);
  }
  const {stages,seats,seconds,mode}=o;
  if(o.profile!==undefined&&o.profile!=='service')throw Error('Unknown load profile');
  if(!['compact','legacy'].includes(o.format))throw Error('Use compact or legacy frame format');
  if(!['coop','teams'].includes(mode)||!Number.isInteger(seats)||seats<(mode==='teams'?2:1)||seats>10)
    throw Error('Choose 1–10 seats for coop or 2–10 for teams');
  if(!Number.isInteger(seconds)||seconds<2||seconds>15||stages.length*(seconds+1)>110)
    throw Error('Use 2–15 seconds per stage, up to 110 seconds including settling');
  if(stages.length>10||stages.some((n,i)=>!Number.isInteger(n)||n<1||n>256||n*seats>512||
      n<=(stages[i-1]||0)||(n-(stages[i-1]||0))*seats>160))
    throw Error('Use increasing stages, up to 10 steps, 256 rooms, 512 pilots and 160 new pilots per step');
  return o;
}
function stats(samples){
  samples.sort((a,b)=>a-b);
  const p=q=>round(samples[Math.ceil(q*samples.length)-1]||0);
  return {n:samples.length,p50:p(.5),p95:p(.95),p99:p(.99),max:p(1)};
}
function baseline(){
  return {at:now(),cpu:process.cpuUsage(),loop:performance.eventLoopUtilization()};
}
function usage(start){
  const ms=now()-start.at,cpu=process.cpuUsage(start.cpu);
  return {ms:round(ms),cpuPct:round((cpu.user+cpu.system)/ms/10),
    eluPct:round(100*performance.eventLoopUtilization(start.loop).utilization),
    rssMiB:round(process.memoryUsage.rss()/MiB)};
}

// Forked process. Observe actual room ticks and socket totals here, independent
// of presentation, client request scheduling and JSON parsing in the parent.
async function serve(profile){
  const {createMultiplayerServer}=await import('../server/index.mjs');
  const {Match}=await import('../server/simulation.mjs');
  const {createCapacity}=await import('../server/capacity.mjs');
  const capacity=createCapacity();
  const service=profile==='service',settings={trustProxy:true,maxRooms:256,
    pressure:service?()=>capacity.sample():()=>({blocked:false}),admission:{spacingMs:0,burst:256}};
  if(service){
    // Never read the live service's database, room limit or credentials.
    const {createRegistry}=await import('../server/registry.mjs');
    const {createHealth}=await import('../server/health.mjs');
    const {createRegions}=await import('../server/regions.mjs');
    const {mkdtempSync,unlinkSync,rmdirSync}=await import('node:fs');
    const {tmpdir}=await import('node:os');
    const temp=mkdtempSync(resolve(tmpdir(),'falcon-load-'));
    process.once('exit',()=>{
      settings.registry?.close();
      for(const suffix of ['','-shm','-wal','-journal']){
        try{unlinkSync(resolve(temp,'synthetic.sqlite'+suffix))}catch(err){if(err.code!=='ENOENT')throw err}
      }
      rmdirSync(temp);
    });
    settings.registry=createRegistry(resolve(temp,'synthetic.sqlite'));
    settings.health=createHealth();settings.region=createRegions();
  }
  const server=createMultiplayerServer(settings);
  const sockets=new Set();
  let peakSockets=0;
  let read=0,written=0;
  server.on('connection',s=>{
    sockets.add(s);
    peakSockets=Math.max(peakSockets,sockets.size);
    s.once('close',()=>{read+=s.bytesRead;written+=s.bytesWritten;sockets.delete(s)});
  });
  function traffic(){
    let rx=read,tx=written;
    for(const s of sockets){rx+=s.bytesRead;tx+=s.bytesWritten}
    return {rx,tx};
  }
  const delay=monitorEventLoopDelay({resolution:10}),step=Match.prototype.step,last=new WeakMap();
  let ticks,pressure,begin,bytes;
  Match.prototype.step=function(dt){
    const t=now(),prior=last.get(this);
    if(ticks&&prior!=null)ticks.push(t-prior);
    last.set(this,t);return step.call(this,dt);
  };
  const sample=setInterval(()=>{if(ticks)pressure.push({...capacity.sample(),rss:process.memoryUsage.rss()})},500);
  function close(){
    clearInterval(sample);capacity.close();delay.disable();
    server.closeAllConnections();server.close(()=>process.exit());
  }
  process.once('disconnect',close);
  setTimeout(()=>process.exit(1),155000).unref();
  process.on('message',cmd=>{
    if(cmd==='stop'){close();return}
    if(cmd==='start'){
      delay.reset();delay.enable();bytes=traffic();pressure=[];ticks=[];peakSockets=sockets.size;begin=baseline();
      process.send('ok');
    }else if(cmd==='finish'){
      const u=usage(begin),end=traffic(),rate=n=>round(n*8/u.ms/1000);
      delay.disable();
      const gauge=field=>round(100*Math.max(...pressure.map(p=>p[field]||0)));
      const result={...u,sockets:sockets.size,peakSockets,rxMbps:rate(end.rx-bytes.rx),txMbps:rate(end.tx-bytes.tx),
        peakRssMiB:round(Math.max(u.rssMiB,...pressure.map(p=>p.rss/MiB))),
        meanHostPct:round(100*pressure.reduce((sum,p)=>sum+p.hostCpu,0)/Math.max(1,pressure.length)),
        loopLagP99ms:round(Math.max(0,delay.percentile(99)/1e6-10)),tickMs:stats(ticks),
        pressure:{samples:pressure.length,blocked:pressure.filter(p=>p.blocked).length,
          peakCpuPct:gauge('cpu'),peakMemPct:gauge('memory'),hostCpuPct:gauge('hostCpu'),
          peakProcessPct:gauge('processCpu'),peakEluPct:gauge('loop')}};
      ticks=null;process.send(result);
    }
  });
  server.listen(0,host,()=>process.send({port:server.address().port}));
}

function receive(child,cmd){
  return new Promise((done,fail)=>{
    const timer=setTimeout(()=>finish(null,Error('Server sample timed out')),12000);
    const exit=()=>finish(null,Error('Local server exited unexpectedly'));
    function finish(message,error){
      clearTimeout(timer);child.off('message',finish);child.off('exit',exit);
      if(error)fail(error);else done(message);
    }
    child.once('message',finish);child.once('exit',exit);
    if(cmd)child.send(cmd);
  });
}

function session(port,index,compact){
  // Each pilot has its own persistent stream, keep-alive pool and simulated
  // source identity for the local server's per-address admission accounting.
  const agent=new Agent({keepAlive:true,maxSockets:4,maxFreeSockets:2,proxyEnv:{}});
  const address='127.0.'+Math.floor(index/250)+'.'+(1+index%250);
  let key;
  function call(action,data,consumer){
    return new Promise((done,fail)=>{
      const body=data?JSON.stringify(data):null;
      const headers={'X-Real-IP':address};
      if(consumer&&compact)headers['X-Flight-Frames']='compact-1';
      if(key)headers.Authorization='Bearer '+key;
      if(body)Object.assign(headers,{'Content-Type':'application/json','Content-Length':Buffer.byteLength(body)});
      const req=request({hostname:host,port,localAddress:host,family:4,agent,method:body?'POST':'GET',
        path:'/multiplayer/'+action,headers},res=>{
        res.on('error',fail);
        if(consumer&&res.statusCode===200){
          req.setTimeout(0);consumer(res);done();return;
        }
        let content='';res.setEncoding('utf8');
        res.on('data',s=>content+=s);
        res.on('end',()=>{
          if(res.statusCode===409&&action==='fire'){done(false);return}
          if(![200,204].includes(res.statusCode)){fail(Error(action+' returned HTTP '+res.statusCode));return}
          if(action==='state'){done(headers['Content-Length']);return}
          const reply=content?JSON.parse(content):true;
          if(reply.token)key=reply.token;
          done(reply);
        });
      });
      req.setTimeout(3500,()=>req.destroy(Error(action+' timed out')));
      req.on('error',fail);req.end(body);
    });
  }
  return {call,close:()=>agent.destroy()};
}

// Approximate level turning pursuits with the same pose quantization and
// movement speed as a spawned pilot. Steering and firing use received frames.
function pose(p,dt){
  const enemy=p.enemy,loc=p.pos;
  const diff=enemy?Math.atan2(enemy.pos[0]-loc[0],loc[2]-enemy.pos[2])-p.yaw:0;
  const turn=Math.min(.21,Math.max(-.21,Math.atan2(Math.sin(diff),Math.cos(diff))));
  p.yaw+=dt*turn;
  const speed=221,bank=-Math.atan(turn*speed/9.81);
  loc[0]+=Math.sin(p.yaw)*speed*dt;loc[2]-=Math.cos(p.yaw)*speed*dt;
  const y=-p.yaw/2,z=bank/2,c=Math.cos(y),s=Math.sin(y),a=Math.cos(z),b=Math.sin(z);
  return {match:p.match,life:p.life,seq:++p.seq,target:enemy?.id??null,
    pos:loc.map(n=>Math.round(n*10)/10),rot:[s*b,s*a,c*b,c*a].map(n=>Math.round(n*1e4)/1e4),
    speed,gear:0,burner:0,crashed:false};
}

function clients(port,config,unpackFrame){
  const pilots=[];
  let stopped=false,failure,measuring;
  const fail=e=>{if(!stopped)failure??=e};
  function pilot(){
    const index=pilots.length;
    const p={...session(port,index,unpackFrame),index,seq:0,pending:0,lastFrame:0};
    pilots.push(p);return p;
  }
  function consume(p,res){
    let pending='';
    res.setEncoding('utf8');res.on('error',fail);
    res.on('close',()=>fail(Error('Pilot stream closed')));
    res.on('data',chunk=>{
      pending+=chunk;
      let i;
      while((i=pending.indexOf('\n'))>=0){
        const line=pending.slice(0,i);pending=pending.slice(i+1);
        if(!line)continue;
        const message=JSON.parse(line);
        if(message.room||message.type==='chat'||message.type==='history')continue;
        if(!!message.compact!==!!unpackFrame){fail(Error('Unexpected frame format'));return}
        const frame=unpackFrame?unpackFrame(message.compact):message.frame;
        if(!frame)continue;
        const t=now(),actor=frame.actors.find(a=>a.id===p.id);
        if(!actor||frame.match!==p.match){fail(Error('Inconsistent multiplayer frame'));return}
        if(measuring){
          measuring.frames++;
          measuring.bytes+=Buffer.byteLength(line)+1;
          if(p.lastFrame)measuring.gaps.push(t-p.lastFrame);
          if(actor.alive)measuring.alive++;
          p.seen=true;
          if(p.owner)p.npcs=frame.actors.filter(a=>a.npc).length;
        }
        p.lastFrame=t;p.actor=actor;
        if(p.life!==actor.life){
          p.life=actor.life;p.pos=[...actor.pos];p.yaw=actor.team==='blue'?0:Math.PI;p.lastState=t;
        }
        p.enemy=frame.actors.find(a=>a.alive&&a.team!==actor.team&&a.id===actor.target)??
          frame.actors.find(a=>a.alive&&a.team!==actor.team);
      }
    });
  }
  function update(p){
    const a=p.actor;
    if(!a?.alive||p.pending>=2||stopped||failure)return;
    const t=now(),dt=Math.min((t-p.lastState)/1000,.15);
    p.lastState=t;p.pending++;
    p.call('state',pose(p,dt)).then(bytes=>{
      if(measuring){measuring.rtt.push(now()-t);measuring.sent+=bytes;p.moved=true}
    }).catch(fail).finally(()=>p.pending--);
    if(a.lock===1&&a.target&&!a.cooldown&&(!p.fired||t-p.fired>1000)){
      p.fired=t;
      p.call('fire',{match:p.match,life:p.life,target:a.target}).then(ok=>{
        if(measuring&&ok)measuring.fired++;
      }).catch(fail);
    }
  }
  async function addRoom(number){
    const group=Array.from({length:config.seats},pilot),owner=group[0];
    owner.owner=true;
    const created=await owner.call('create',{name:'Pilot 1',title:'Local '+number,
      scenario:'high',mode:config.mode,separation:config.profile?8000:4000});
    await Promise.all(group.map(async(p,i)=>{
      const seat=i?await p.call('join',{name:'Pilot '+(i+1),code:created.room.code}):created;
      p.id=seat.id;p.match=seat.room.match+1;
      await p.call('stream',null,res=>consume(p,res));
    }));
    const {room}=await owner.call('start',{match:created.room.match});
    if(room.phase!=='playing'||room.count!==config.seats)throw Error('Incomplete room start');
    for(const p of group)p.start=setTimeout(()=>{
      p.clock=setInterval(()=>update(p),80);
    },p.index*31%80);
  }
  return {
    addRoom,
    check(){
      if(failure)throw failure;
      // On Darwin the raw free-page count excludes reclaimable file cache.
      const available=process.availableMemory?.();
      if(available==null?freemem()<384*MiB:available<1024*MiB)throw Error('Low available memory');
      if(process.memoryUsage.rss()>480*MiB)throw Error('Load client memory safety stop');
    },
    start(){
      for(const p of pilots)p.seen=p.moved=false;
      measuring={gaps:[],rtt:[],frames:0,alive:0,bytes:0,sent:0,fired:0,start:baseline()};
    },
    finish(){
      const data=measuring;measuring=null;
      const u=usage(data.start),{frames,gaps,rtt,alive,bytes,sent,fired}=data;
      const streams=pilots.filter(p=>p.seen).length;
      if(streams!==pilots.length||!rtt.length)throw Error('Missing frame or pilot traffic');
      return {client:u,players:pilots.length,streams,frames,launches:fired,
        activePilots:pilots.filter(p=>p.moved).length,npcs:pilots.reduce((n,p)=>n+(p.npcs||0),0),
        stateHz:round(1000*rtt.length/u.ms/pilots.length),frameHz:round(1000*frames/u.ms/pilots.length),
        meanStateBytes:Math.round(sent/rtt.length),stateMbps:round(8*sent/u.ms/1000),
        alivePct:round(100*alive/frames),meanFrameBytes:Math.round(bytes/frames),frameMbps:round(8*bytes/u.ms/1000),
        frameGapMs:stats(gaps),stateRttMs:stats(rtt)};
    },
    close(){
      stopped=true;
      for(const p of pilots){clearTimeout(p.start);clearInterval(p.clock);p.close()}
    }
  };
}

export function stopReason(row){
  const {client,server}=row;
  if(server.rssMiB+client.rssMiB>640)return 'memory safety stop';
  if(server.pressure.blocked)return '80% admission threshold';
  if(server.cpuPct>=80||server.eluPct>=80)return 'server saturation';
  if(client.cpuPct>=85||client.eluPct>=80)return 'load client saturation';
  if(server.tickMs.p99>90||row.frameGapMs.p99>210||row.stateRttMs.p99>180)
    return 'latency safety stop';
  return null;
}

async function run(config){
  // Use the browser's actual decoder. The .js source is a standalone module
  // even on Node 18 where .js defaults to CommonJS outside a package.
  let unpackFrame;
  if(config.format==='compact'){
    const source=await readFile(new URL('../dist/multiplayer-client.js',import.meta.url));
    ({unpackFrame}=await import('data:text/javascript;base64,'+source.toString('base64')));
    if(!unpackFrame)throw Error('Missing compact frame decoder');
  }
  const child=fork(here,['--worker',config.profile||'simulation'],{stdio:['ignore','ignore','inherit','ipc'],
    execArgv:['--max-old-space-size=256']});
  let load;
  try{
    const {port}=await receive(child);
    load=clients(port,config,unpackFrame);
    let rooms=0;
    for(const target of config.stages){
      while(rooms<target){
        load.check();await load.addRoom(++rooms);
        await wait(Math.max(8,5*config.seats));
      }
      await wait(1200);load.check();
      await receive(child,'start');load.start();
      for(let i=0;i<config.seconds;i++){await wait(1000);load.check()}
      const result=load.finish(),server=await receive(child,'finish');
      const row={rooms,mode:config.mode,seats:config.seats,format:config.format,...result,server};
      row.stop=stopReason(row);
      console.log(JSON.stringify(row));
      if(row.stop)break;
    }
  }finally{
    load?.close();
    if(child.connected)child.send('stop');
    const watchdog=setTimeout(()=>child.kill('SIGKILL'),2500);
    watchdog.unref();
  }
}

if(process.argv[1]&&resolve(process.argv[1])===here){
  if(process.send&&process.argv[2]==='--worker')await serve(process.argv[3]);
  else try{await run(options(process.argv.slice(2)))}
  catch(e){console.error(e.message);process.exitCode=1}
}
