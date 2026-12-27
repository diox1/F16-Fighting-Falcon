// Exercise the real release pointer and room protocol without a process manager,
// public listener, live SQLite database or production release directory.
import test from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {existsSync,mkdirSync,mkdtempSync,readFileSync,realpathSync,rmSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createMultiplayerServer} from '../server/index.mjs';
import {createUpdates,readBuildId} from '../server/updates.mjs';
import {stage,initialize,rollout} from '../tools/patch.mjs';

const old='r101',next='r102',log=()=>{};
const posix={skip:process.platform==='win32'&&'Release activation uses POSIX symlinks'};
async function fixture(t){
  const dir=mkdtempSync(join(tmpdir(),'falcon-rollout-'));
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  const root=join(dir,'deploy'),source=join(dir,'source');
  for(const d of [root,join(source,'dist'),join(source,'server')])mkdirSync(d,{recursive:true});
  writeFileSync(join(source,'dist/index.html'),'<meta name="falcon-build" content="dev">');
  writeFileSync(join(source,'dist/main.js'),'export const flight=true;');
  writeFileSync(join(source,'dist/fjord.bin'),'fixture');
  writeFileSync(join(source,'server/index.mjs'),'export const server=true;');
  writeFileSync(join(source,'server/updates.mjs'),'export const patches=true;');
  writeFileSync(join(source,'package.json'),'{"type":"module"}');
  await stage(root,old,source);
  await initialize(root,old);
  await stage(root,next,source);
  const dist=()=>realpathSync(join(root,'current/dist'));
  return {root,source,dist,active:()=>readBuildId(dist()),patchFile:join(root,'pending.json')};
}

test('staging isolates releases, preserves the source and refuses to replace a release',posix,async t=>{
  const {root,source,active,patchFile}=await fixture(t);
  assert.equal(readBuildId(join(source,'dist')),'dev');
  assert.equal(readBuildId(join(root,'releases',next,'dist')),next);
  assert.equal(active(),old);
  await assert.rejects(async()=>stage(root,old,source));
  await assert.rejects(async()=>stage(root,'../escape',source));
  await assert.rejects(async()=>initialize(root,next));
  assert.equal(active(),old);
  assert.equal(existsSync(patchFile),false);
});

test('operator waits for the last real match, switches both site and API, then admits refreshed players',posix,async t=>{
  const {root,dist,active,patchFile}=await fixture(t);
  let server,url;
  async function stop(){
    if(!server?.listening)return;
    server.closeAllConnections();
    await new Promise(resolve=>server.close(resolve));
  }
  async function start(){
    server=createMultiplayerServer({serveStatic:true,patchFile,dist:dist(),ground:()=>0,
      pressure:()=>({blocked:false}),admission:{spacingMs:0},graceMs:60000});
    server.listen(0,'127.0.0.1');
    await once(server,'listening');
    url='http://127.0.0.1:'+server.address().port;
  }
  t.after(stop);
  await start();
  const status=async()=> (await fetch(url+'/multiplayer/update')).json();
  async function post(path,body,token,build=old){
    const response=await fetch(url+'/multiplayer/'+path,{method:'POST',body:JSON.stringify(body),
      headers:{'Content-Type':'application/json','X-Falcon-Build':build,...(token&&{Authorization:'Bearer '+token})}});
    return {status:response.status,...(response.status===204?{}:await response.json())};
  }
  const draft={name:'Lead',title:'Test flight'},pilots=[];
  for(let n=0;n<2;n++){
    const {token}=await post('create',draft);
    assert.equal((await post('start',{match:0},token)).status,200);
    pilots.push(token);
  }
  const seen=[];
  let restarts=0,polls=0;
  await rollout(root,next,{status,log,
    async wait(){
      assert.ok(++polls<20,'rollout stalled');
      const state=await status();
      if(state.phase!=='draining')return;
      assert.equal(active(),old);
      assert.equal(state.next,next);
      assert.equal(state.matches,pilots.length);
      seen.push(state.matches);
      assert.equal((await post('create',draft)).status,503);
      assert.equal((await post('lobby',{match:1},pilots.pop())).status,200);
    },
    async restart(){
      restarts++;
      assert.equal(active(),next);
      assert.deepEqual(await status(),{current:old,next,phase:'applying',matches:0,players:0});
      const queued=JSON.parse(readFileSync(patchFile,'utf8'));
      assert.equal(queued.next,next);
      assert.equal(queued.validating,true);
      await stop();
      await start();
      // The candidate stays locked while the operator verifies its health.
      assert.deepEqual(await status(),{current:next,next,phase:'applying',matches:0,players:0});
      assert.equal((await post('create',draft,null,next)).status,503);
    }
  });
  assert.deepEqual(seen,[2,1]);
  assert.equal(restarts,1);
  assert.equal(existsSync(patchFile),false);
  assert.deepEqual(await status(),{current:next,next:'',phase:'ready',matches:0,players:0});
  assert.ok((await (await fetch(url)).text()).includes('content="'+next+'"'));
  assert.equal((await post('create',draft)).status,409);
  assert.equal((await post('create',draft,null,next)).status,200);
});

test('failed restart returns to the previous release and opens admissions again',posix,async t=>{
  const {root,active,patchFile}=await fixture(t);
  const attempts=[];
  let running=old;
  const status=async()=>createUpdates({rooms:new Map(),buildId:running,dist:join(root,'current/dist'),patchFile}).status();
  await assert.rejects(rollout(root,next,{status,log,wait:async()=>{},
    async restart(){
      attempts.push(active());
      if(active()===next)throw Error('Candidate failed to start');
      running=active();
    }
  }));
  assert.deepEqual(attempts,[next,old]);
  assert.equal(active(),old);
  assert.equal(existsSync(patchFile),false);
  assert.equal((await status()).phase,'ready');
});

test('cancelling a draining update releases its lock and leaves the live service intact',posix,async t=>{
  const {root,active,patchFile}=await fixture(t);
  const signal=new AbortController();
  const rooms=new Map([[1,{game:{},players:new Set(['A'])}]]);
  const updates=createUpdates({rooms,buildId:old,dist:join(root,'current/dist'),patchFile});
  let restarts=0;
  await assert.rejects(rollout(root,next,{status:async()=>updates.status(),log,signal:signal.signal,
    restart:async()=>{restarts++},
    async wait(){
      assert.equal(updates.status().phase,'draining');
      signal.abort(Error('Operator cancelled'));
    }
  }),/Operator cancelled/);
  assert.equal(restarts,0);
  assert.equal(active(),old);
  assert.equal(existsSync(patchFile),false);
  assert.equal(updates.status().phase,'ready');
  assert.equal(updates.status().matches,1);
});

test('a competing operation cannot overwrite or cancel another queued release',posix,async t=>{
  const {root,active,patchFile}=await fixture(t);
  const other=JSON.stringify({next:'r103'});
  writeFileSync(patchFile,other);
  const status=async()=>({current:old,phase:'ready',next:'',matches:0,players:0});
  let restarts=0;
  await assert.rejects(rollout(root,next,{status,log,restart:async()=>{restarts++},wait:async()=>{}}));
  assert.equal(readFileSync(patchFile,'utf8'),other);
  assert.equal(active(),old);
  assert.equal(restarts,0);
});

test('a successful restart command alone cannot commit an unresponsive release',posix,async t=>{
  const {root,active,patchFile}=await fixture(t);
  const updates=createUpdates({rooms:new Map(),buildId:old,dist:join(root,'current/dist'),patchFile});
  const attempts=[];
  async function status(){
    if(attempts.length===1)throw Error('No response from candidate');
    return updates.status();
  }
  await assert.rejects(rollout(root,next,{status,log,wait:async()=>{},restart:async()=>{attempts.push(active())}}));
  assert.deepEqual(attempts,[next,old]);
  assert.equal(active(),old);
  assert.equal(existsSync(patchFile),false);
});


test('an incomplete client cannot start a rollout, even with valid entry points',posix,async t=>{
  const {root,source,active,patchFile}=await fixture(t);
  writeFileSync(join(source,'dist/main.js'),"import('./ui.js');");
  writeFileSync(join(source,'dist/ui.js'),"import {apply} from './patch-client.js';");
  assert.throws(()=>stage(root,'candidate',source),/Missing .*patch-client/);
  assert.equal(existsSync(join(root,'releases/candidate')),false);
  writeFileSync(join(source,'dist/patch-client.js'),"export function apply(){}");
  stage(root,'candidate',source);
  // Even a dependency that vanishes after staging should be caught before
  // the live game is asked to queue the change.
  rmSync(join(root,'releases/candidate/dist/patch-client.js'));
  await assert.rejects(rollout(root,'candidate',{status:assert.fail,restart:assert.fail,log}),/Missing .*patch-client/);
  assert.equal(active(),old);
  assert.equal(existsSync(patchFile),false);
});
