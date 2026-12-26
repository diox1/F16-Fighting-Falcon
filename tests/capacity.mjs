import test from 'node:test';
import assert from 'node:assert/strict';
import {createCapacity} from '../server/capacity.mjs';

// Absolute counters, as returned by Node and the kernel. The clock moves
// independently of requests, including when an overloaded loop misses ticks.
function fixture(t,{platform='linux',files={},free=700}={}){
  let ms=0,work=18000,rest=2000,task=250000,active=1100,idle=800;
  const proc={platform,cpuUsage:()=>({user:task,system:0}),availableMemory:()=>free};
  const system={totalmem:()=>1000,freemem:()=>free,
    cpus:()=>[{times:{user:work,idle:rest,nice:0,sys:0,irq:0}}]};
  const monitor=createCapacity({system,proc,now:()=>ms,loop:()=>({active,idle}),
    read:file=>files[file]??''});
  t.after(monitor.close);
  function advance({cpu=0,process=0,loop=0,ms:dt=500}={}){
    ms+=dt;
    work+=dt*cpu;rest+=dt*(1-cpu);task+=dt*1000*process;
    active+=dt*loop;idle+=dt*(1-loop);
    return monitor.sample();
  }
  return {advance,sample:monitor.sample};
}

test('CPU uses fresh interval deltas, smooths short spikes and reopens only after sustained recovery',t=>{
  const {advance,sample}=fixture(t);
  assert.equal(sample().cpu,0,'ignore machine uptime before launch');
  assert.equal(advance({cpu:.8}).blocked,false);
  assert.equal(advance({cpu:.84}).reason,'cpu');
  assert.equal(advance({cpu:.77}).blocked,true);
  assert.equal(advance({cpu:.77}).blocked,true,'retain the latch between thresholds');
  assert.equal(advance().blocked,true);
  for(let i=0;i<100;i++)assert.equal(sample().blocked,true,'polling cannot clear the latch');
  assert.equal(advance().blocked,false);
  assert.equal(advance({cpu:1}).cpu,.5);
  assert.equal(advance({cpu:.9,ms:2300}).reason,'cpu','refresh on access after a delayed tick');
});

test('one saturated Node core or event loop can close admission on a quiet VM',t=>{
  const a=fixture(t).advance({process:.87,cpu:.12});
  assert.equal(a.processCpu,.87);assert.equal(a.reason,'cpu');
  const b=fixture(t).advance({process:.15,loop:.97,cpu:.04});
  assert.equal(b.loop,.97);assert.equal(b.reason,'cpu');
  assert.equal(fixture(t).advance({process:2}).cpu,1);
});

test('initial Linux memory uses MemAvailable, with independent CPU and RAM latches',t=>{
  const file='/proc/meminfo',files={[file]:'MemTotal: 1000 kB\nMemAvailable: 185 kB\n'};
  const {sample,advance}=fixture(t,{files,free:20});
  assert.equal(sample().reason,'memory');
  files[file]='MemTotal: 1000 kB\nMemAvailable: 210 kB\n';
  assert.equal(advance().blocked,true);
  files[file]='MemTotal: 1000 kB\nMemAvailable: 300 kB\n';
  assert.equal(advance({cpu:.77}).blocked,true);
  assert.equal(advance({cpu:.77}).blocked,false);
  assert.equal(advance().hostMemory,.7);
});

test('cgroup v2 uses constrained parent CPU and reclaimable cache, even with unlimited child',t=>{
  const files={
    '/proc/self/mountinfo':'30 29 0:26 /vm /cg rw - cgroup2 cgroup rw',
    '/proc/self/cgroup':'0::/vm/rooms/game\n',
    '/proc/meminfo':'MemTotal: 20000 kB\nMemAvailable: 17000 kB\n',
    '/cg/rooms/game/memory.max':'max','/cg/rooms/game/cpu.max':'max 100000',
    '/cg/rooms/memory.max':'1000','/cg/rooms/memory.current':'910',
    '/cg/rooms/memory.stat':'inactive_file 120\nactive_file 10',
    '/cg/rooms/cpu.max':'50000 100000','/cg/rooms/cpu.stat':'usage_usec 3000000'
  };
  const {sample,advance}=fixture(t,{files});
  assert.equal(sample().cgroupMemory,.79);
  assert.equal(sample().blocked,false);
  files['/cg/rooms/cpu.stat']='usage_usec 3225000';
  const loaded=advance({process:.25});
  assert.equal(loaded.processCpu,.5);assert.equal(loaded.cgroupCpu,.9);
  assert.equal(loaded.reason,'cpu');
  files['/cg/rooms/memory.current']='980';
  assert.equal(advance().reason,'memory');
});

test('a namespaced cgroup root respects effective CPU sets and a fractional process budget',t=>{
  const files={
    '/proc/self/cgroup':'0::/','/sys/fs/cgroup/cpu.max':'max 100000',
    '/sys/fs/cgroup/cpuset.cpus.effective':'0-1,6\n','/sys/fs/cgroup/cpu.stat':'usage_usec 1000'
  };
  const {advance}=fixture(t,{files});
  files['/sys/fs/cgroup/cpu.stat']='usage_usec 1351000';
  assert.equal(advance().cgroupCpu,.9);
  files['/sys/fs/cgroup/cpu.max']='25000 100000';
  assert.equal(fixture(t,{files}).advance({process:.22}).processCpu,.88);
});

test('legacy split CPU and memory controllers normalize nanoseconds and physical memory limits',t=>{
  const files={
    '/proc/self/cgroup':'4:cpu,cpuacct:/rooms\n7:memory:/rooms\n',
    '/sys/fs/cgroup/cpu,cpuacct/rooms/cpu.cfs_quota_us':'200000',
    '/sys/fs/cgroup/cpu,cpuacct/rooms/cpu.cfs_period_us':'100000',
    '/sys/fs/cgroup/cpu,cpuacct/rooms/cpuacct.usage':'2000000000',
    '/sys/fs/cgroup/memory/rooms/memory.limit_in_bytes':'500',
    '/sys/fs/cgroup/memory/rooms/memory.usage_in_bytes':'465',
    '/sys/fs/cgroup/memory/rooms/memory.stat':'total_inactive_file 20'
  };
  const {sample,advance}=fixture(t,{files});
  assert.equal(sample().cgroupMemory,.89);
  files['/sys/fs/cgroup/cpu,cpuacct/rooms/cpuacct.usage']='2820000000';
  assert.equal(advance().cgroupCpu,.82);
});

test('Mac sampling works without procfs, and missing Linux counters use portable OS values',t=>{
  assert.equal(fixture(t,{platform:'darwin',free:300}).sample().blocked,false);
  assert.equal(fixture(t,{platform:'darwin',free:150}).sample().reason,'memory');
  assert.equal(fixture(t,{free:120}).sample().reason,'memory');
  const real=createCapacity();t.after(real.close);
  for(const key of ['cpu','memory','hostCpu','hostMemory','processCpu','loop','cgroupCpu','cgroupMemory'])
    assert.ok(real.sample()[key]>=0&&real.sample()[key]<=1,key);
});
