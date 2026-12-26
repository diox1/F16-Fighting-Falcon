import test from 'node:test';
import assert from 'node:assert/strict';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {fileURLToPath} from 'node:url';
import {options,stopReason} from '../tools/room-load.mjs';

test('room simulator allows only bounded local configurations',()=>{
  assert.deepEqual(options([]),{stages:[1,4,8],seats:10,mode:'coop',seconds:5,format:'compact'});
  assert.deepEqual(options(['--seats=1','--stages=32,128,256']).stages,[32,128,256]);
  for(const args of [
    ['--port=8787'],['--host=localhost'],['--url=https://localhost'],['--worker'],['--format=bogus'],
    ['--stages=0'],['--stages=5,5'],['--stages=17'],['--stages=16,32,48,52'],
    ['--stages=1,2,3,4,5,6,7,8','--seconds=15'],['--seats=11'],['--seats=1','--mode=teams']
  ])assert.throws(()=>options(args),args.join(' '));
});

test('server pressure, client exhaustion and stalled ticks each stop a ramp',()=>{
  const stage={server:{pressure:{blocked:0},tickMs:{p99:51}},client:{},frameGapMs:{},stateRttMs:{}};
  assert.equal(stopReason(stage),null);
  stage.server.pressure.blocked=1;
  assert.match(stopReason(stage),/80%/);
  stage.server.pressure.blocked=0;
  stage.client.cpuPct=86;assert.match(stopReason(stage),/client/);
  stage.client.cpuPct=20;
  stage.server.tickMs.p99=130;assert.match(stopReason(stage),/latency/);
});

test('an ephemeral ten-seat room exchanges frames and piloting updates then exits',async()=>{
  const script=fileURLToPath(new URL('../tools/room-load.mjs',import.meta.url));
  const {stdout}=await promisify(execFile)(process.execPath,[script,'--stages=1','--seconds=2'],{timeout:18000});
  const row=JSON.parse(stdout);
  assert.equal(row.players,10);assert.equal(row.streams,10);assert.equal(row.npcs,10);
  assert.equal(row.format,'compact');assert.ok(row.stateMbps>0);
  assert.ok(row.frames>=10&&row.stateRttMs.n>=10&&row.server.tickMs.n>0);
  assert.ok(row.server.txMbps>row.frameMbps&&row.server.rxMbps>0&&row.server.pressure.samples>0);
  assert.ok(row.server.rssMiB>0&&row.client.rssMiB>0&&row.server.sockets>=10);
  assert.ok(!/token|authorization|bearer/i.test(stdout));
});

test('service profile runs four pilots and four AI through a fresh SQLite registry',async()=>{
  const script=fileURLToPath(new URL('../tools/room-load.mjs',import.meta.url));
  const {stdout}=await promisify(execFile)(process.execPath,[script,'--profile=service','--seats=4','--stages=1','--seconds=2'],{timeout:18000});
  const row=JSON.parse(stdout);
  assert.deepEqual([row.players,row.streams,row.npcs,row.activePilots],[4,4,4,4]);
  assert.ok(row.server.peakRssMiB>=row.server.rssMiB);
  assert.ok(row.server.meanHostPct>=0&&row.server.meanHostPct<=100);
  assert.throws(()=>options(['--profile=live']));
});
