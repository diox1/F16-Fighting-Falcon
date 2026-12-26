import os from 'node:os';
import {readFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {posix as path} from 'node:path';
import {performance} from 'node:perf_hooks';

const period=500;
const fraction=(used,total)=>total>0&&Number.isFinite(used)?Math.min(1,Math.max(0,used/total)):0;
function readText(file){
  try{return readFileSync(file,'utf8')}catch{return ''}
}
const field=(text,name)=>Number(text.match(new RegExp('^'+name+'\\s+(\\d+)','m'))?.[1]);

// Resolve the process's own hierarchy, including a container whose mount
// starts partway down the host tree. A parent may constrain an unlimited leaf.
function controllers(read){
  const mounts=[];
  for(const line of read('/proc/self/mountinfo').split('\n')){
    const [left,right]=line.split(' - ');
    if(!right?.startsWith('cgroup'))continue;
    const [,,,root,dir]=left.split(' '),[type,,options='']=right.split(' ');
    if(!root||!dir)continue;
    mounts.push({root,dir,v2:type==='cgroup2',names:options.split(',')});
  }
  const groups=new Map();
  for(const line of read('/proc/self/cgroup').split('\n')){
    const match=line.match(/^\d+:([^:]*):(\/.*)$/);
    if(!match)continue;
    const v2=!match[1],names=match[1].split(','),member=path.normalize(match[2]);
    for(const name of names){
      if(!v2&&!['cpu','cpuacct','memory'].includes(name))continue;
      const mount=mounts.find(m=>m.v2===v2&&(v2||m.names.includes(name)));
      const dir=mount?.dir??path.join('/sys/fs/cgroup',match[1]);
      const root=mount?.root??'/';
      const local=member===root||member.startsWith(root+'/')?member.slice(root.length):member;
      const dirs=[];
      for(let d=path.resolve(dir,'.'+(local||'/'));;d=path.dirname(d)){
        dirs.push(d);
        if(d===dir||d==='/')break;
      }
      groups.set(name,dirs);
    }
  }
  if(!groups.size)groups.set('',['/sys/fs/cgroup']);
  return groups;
}

function cpuCount(list){
  if(!list.trim())return Infinity;
  return list.trim().split(',').reduce((sum,part)=>{
    const [a,b=a]=part.split('-').map(Number);
    return sum+b-a+1;
  },0);
}

function linuxLimits(read){
  const groups=controllers(read),unified=groups.get('')??[];
  const cpus=groups.get('cpu')??unified,accounting=groups.get('cpuacct')??cpus;
  const memory=groups.get('memory')??unified;
  return ()=>{
    let used=0,cores=1;
    const counters=[];
    for(const dir of memory){
      const legacy=groups.has('memory');
      const limit=Number(read(dir+(legacy?'/memory.limit_in_bytes':'/memory.max')));
      if(!(limit>0))continue;
      const current=Number(read(dir+(legacy?'/memory.usage_in_bytes':'/memory.current')));
      // Reclaimable file cache should not keep a quiet room host closed.
      const cache=field(read(dir+'/memory.stat'),legacy?'total_inactive_file':'inactive_file')||0;
      used=Math.max(used,fraction(current-cache,limit));
    }
    for(const [i,dir] of cpus.entries()){
      let budget,usage;
      if(!groups.has('cpu')){
        const [quota,interval]=read(dir+'/cpu.max').trim().split(/\s+/).map(Number);
        budget=Math.min(quota>0&&interval>0?quota/interval:Infinity,cpuCount(read(dir+'/cpuset.cpus.effective')));
        if(!Number.isFinite(budget))continue;
        usage=field(read(dir+'/cpu.stat'),'usage_usec');
      }else{
        budget=Number(read(dir+'/cpu.cfs_quota_us'))/Number(read(dir+'/cpu.cfs_period_us'));
        usage=parseFloat(read((accounting[i]??dir)+'/cpuacct.usage'))/1000;
      }
      if(!(budget>0&&Number.isFinite(budget)))continue;
      cores=Math.min(cores,budget);
      counters[i]={budget,usage};
    }
    return {used,cores,counters};
  };
}

function memoryUsage(system,proc,read){
  const total=system.totalmem();
  let available;
  if(proc.platform==='linux'){
    const info=read('/proc/meminfo');
    const bytes=field(info,'MemAvailable:')*1024;
    if(Number.isFinite(bytes))return 1-fraction(bytes,field(info,'MemTotal:')*1024||total);
  }else if(proc.platform==='darwin'){
    // Darwin's free pages exclude reclaimable memory. Older Node releases
    // predate availableMemory(), so use the built-in Mach page counters.
    available=proc.availableMemory?.();
    if(available==null)try{
      const stats=execFileSync('/usr/bin/vm_stat',[],{encoding:'utf8',timeout:150});
      available=(field(stats,'Pages free:')+field(stats,'File-backed pages:'))*
        Number(stats.match(/page size of (\d+)/)?.[1]);
    }catch{}
  }
  return 1-fraction(Number.isFinite(available)?available:system.freemem(),total);
}

// Separate latches: a healthy 77% memory reading need not prevent recovery
// from CPU saturation. Require two fresh low readings before reopening.
function gate(){
  let blocked=false,low=0;
  return value=>{
    if(value>.8)blocked=true;
    low=blocked&&value<.75?low+1:0;
    if(low>=2)blocked=false;
    return blocked;
  };
}

export function createCapacity({
  system=os,proc=process,read=readText,now=()=>performance.now(),
  loop=()=>performance.eventLoopUtilization()
}={}){
  const limits=proc.platform==='linux'?linuxLimits(read):()=>({used:0,cores:1,counters:[]});
  const cpuGate=gate(),memoryGate=gate();
  let last,previous,result;
  function sample(){
    const time=now();
    // Repeated admissions share one reading. Refresh here as well as on the
    // timer so a delayed event loop cannot serve a stale low reading.
    if(last&&time-last.time<period-10)return result;
    const cg=limits(),hostMemory=memoryUsage(system,proc,read);
    let busy=0,total=0;
    for(const {times} of system.cpus()){
      const work=times.user+times.nice+times.sys+times.irq;
      busy+=work;total+=work+times.idle;
    }
    const {user,system:kernel}=proc.cpuUsage(),{active,idle}=loop();
    const current={time,busy,total,active,idle,task:user+kernel,counters:cg.counters};
    // Roughly one second of cumulative deltas smooths per-tick bursts.
    // Seed with the first real interval, never with lifetime averages.
    const start=previous&&time-previous.time<1500?previous:last??current;
    const elapsed=(time-start.time)*1000;
    const hostCpu=fraction(busy-start.busy,total-start.total);
    const processCpu=fraction(current.task-start.task,elapsed*cg.cores);
    const utilization=fraction(active-start.active,active-start.active+idle-start.idle);
    let cgroupCpu=0;
    cg.counters.forEach(({budget,usage},i)=>{
      cgroupCpu=Math.max(cgroupCpu,fraction(usage-start.counters[i]?.usage,elapsed*budget));
    });
    const cpu=Math.max(hostCpu,processCpu,utilization,cgroupCpu);
    const memory=Math.max(hostMemory,cg.used);
    const cpuHot=cpuGate(cpu),memoryHot=memoryGate(memory);
    previous=last;last=current;
    result={blocked:cpuHot||memoryHot,reason:memoryHot?'memory':cpuHot?'cpu':null,
      cpu,memory,hostCpu,processCpu,loop:utilization,cgroupCpu,hostMemory,cgroupMemory:cg.used};
    return result;
  }
  sample();
  const timer=setInterval(sample,period);
  timer.unref();
  return {sample,close:()=>clearInterval(timer)};
}
