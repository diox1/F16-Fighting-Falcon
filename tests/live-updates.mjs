import test from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {mkdtempSync,rmSync,unlinkSync,writeFileSync} from 'node:fs';
import {request} from 'node:http';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createMultiplayerServer} from '../server/index.mjs';
import {createUpdates,readBuildId,validBuildId} from '../server/updates.mjs';
import {createRegistry} from '../server/registry.mjs';

function scratch(t){
  const dir=mkdtempSync(join(tmpdir(),'falcon-update-'));
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  return dir;
}
const draft={name:'Lead',title:'North Coast'};
const current='0.1.0-r7',next='0.1.0-r8';
const expected=(phase,matches=0,players=0)=>({
  current,next:phase==='ready'?'':next,phase,matches,players
});
async function setup(t,options={}){
  const patchFile=join(scratch(t),'patch.json');
  const registry=createRegistry(':memory:');
  let busy=false;
  const server=createMultiplayerServer({buildId:current,patchFile,registry,ground:()=>0,
    pressure:()=>({blocked:busy}),admission:{spacingMs:0},...options});
  server.listen(0,'127.0.0.1');
  await once(server,'listening');
  t.after(async()=>{
    server.closeAllConnections();
    await new Promise(resolve=>server.close(resolve));
    registry.close();
  });
  const root='http://127.0.0.1:'+server.address().port+'/multiplayer/';
  async function post(path,body={},token,build=current){
    const res=await fetch(root+path,{method:'POST',body:JSON.stringify(body),headers:{
      'Content-Type':'application/json',...(token&&{Authorization:'Bearer '+token}),
      ...(build&&{'X-Flight-Build':build})
    }});
    return {status:res.status,...(res.status!==204&&await res.json())};
  }
  async function status(){
    const res=await fetch(root+'update');
    assert.equal(res.status,200);
    assert.equal(res.headers.get('cache-control'),'no-store');
    assert.equal(res.headers.get('x-flight-patching'),'1');
    return res.json();
  }
  const queue=(id=next,validating)=>writeFileSync(patchFile,JSON.stringify({next:id,validating}));
  return {root,server,status,post,queue,cancel:()=>unlinkSync(patchFile),pressure:value=>{busy=value}};
}

test('a queued patch drains every match without closing flight, chat, or room streams',async t=>{
  const {root,post,status,queue,cancel}=await setup(t);
  const a=await post('create',draft);
  const b=await post('create',{...draft,title:'Flight two'});
  const guest=await post('join',{name:'Wing',code:b.room.code});
  const waiting=await post('create',{...draft,title:'Lobby'});
  const match=await post('start',{match:0},a.token);
  assert.equal(match.status,200);
  assert.equal((await post('start',{match:0},b.token)).status,200);
  assert.deepEqual(await status(),expected('ready',2,3));
  const stream=await fetch(root+'stream',{headers:{Authorization:'Bearer '+a.token},
    signal:AbortSignal.timeout(10000)});
  const reader=stream.body.pipeThrough(new TextDecoderStream()).getReader();
  let pending='';
  async function notice(phase){
    while(true){
      if(!pending.includes('\n')){
        const {done,value}=await reader.read();
        assert.equal(done,false);
        pending+=value;
        continue;
      }
      const end=pending.indexOf('\n'),line=pending.slice(0,end);
      pending=pending.slice(end+1);
      if(!line)continue;
      const {type,...update}=JSON.parse(line);
      if(type==='update'&&update.phase===phase)return update;
    }
  }
  queue();
  const draining=expected('draining',2,3);
  assert.deepEqual(await status(),draining);
  assert.deepEqual(await notice('draining'),draining);
  for(const args of [['create',draft],['join',{name:'Other',code:waiting.room.code}],['start',{match:0},waiting.token]]){
    const res=await post(...args);
    assert.equal(res.status,503);
    assert.deepEqual(res.update,draining);
  }
  assert.equal((await post('state',{match:1,life:1,seq:1,pos:match.room.players[0].spawn.pos,
    rot:[0,0,0,1],speed:260,gear:0,burner:0,crashed:false},a.token,null)).status,204);
  assert.equal((await post('chat',{text:'See you after the update',channel:'global'},a.token,null)).status,200);
  assert.equal((await post('lobby',{match:1},a.token,null)).status,200);
  assert.deepEqual(await status(),expected('draining',1,2));
  assert.equal((await post('leave',{},guest.token,null)).status,204);
  assert.deepEqual(await status(),expected('draining',1,1));
  assert.equal((await post('leave',{},b.token,null)).status,204);
  assert.deepEqual(await status(),expected('applying'));
  assert.deepEqual(await notice('applying'),expected('applying'));
  assert.equal((await post('start',{match:1},a.token)).status,503);
  cancel();
  assert.deepEqual(await notice('ready'),expected('ready'));
  assert.equal((await post('start',{match:1},a.token)).status,200);
  await reader.cancel();
});

test('a paused match stays in the patch drain until it ends and can resume during the drain',async t=>{
  const {post,status,queue}=await setup(t);
  const {token}=await post('create',draft),match={match:1};
  await post('start',{match:0},token);
  assert.equal((await post('pause',match,token)).room.paused,true);
  queue();
  assert.deepEqual(await status(),expected('draining',1,1));
  assert.equal((await post('resume',match,token,null)).room.paused,false);
  assert.equal((await post('pause',match,token,null)).room.paused,true);
  assert.equal((await post('lobby',match,token,null)).room.paused,false);
  assert.deepEqual(await status(),expected('applying'));
  assert.equal((await post('start',match,token)).status,503);
});

test('a reserved queue ticket cannot bypass a patch and resumes after cancellation',async t=>{
  const {post,pressure,queue,cancel}=await setup(t);
  pressure(true);
  const {queue:{token}}=await post('create',draft);
  pressure(false);
  assert.ok((await post('wait',{},token)).queue.ready);
  queue();
  assert.equal((await post('claim',{},token)).status,503);
  assert.equal((await post('wait',{},token)).queue.ready,false);
  cancel();
  assert.equal((await post('claim',{},token,'old')).status,409);
  assert.equal((await post('claim',{},token)).status,200);
});

test('a start whose body arrives after a drain begins cannot reopen the drained server',async t=>{
  const {root,server,post,queue,status}=await setup(t);
  const {token}=await post('create',draft);
  const accepted=once(server,'request');
  const req=request(root+'start',{method:'POST',headers:{
    'Content-Type':'application/json','X-Flight-Build':current,Authorization:'Bearer '+token}});
  const answer=once(req,'response');
  req.write('{"match":');
  await accepted;
  queue();
  assert.deepEqual(await status(),expected('applying'));
  req.end('0}');
  const [response]=await answer;
  response.resume();
  assert.equal(response.statusCode,503);
  assert.deepEqual(await status(),expected('applying'));
});

test('the new service acknowledges the installed marker and blocks stale or missing builds',async t=>{
  const {status,post,queue,root}=await setup(t);
  queue(current);
  assert.deepEqual(await status(),expected('ready'));
  const a=await post('create',draft);
  for(const build of ['old',null]){
    for(const args of [['create',draft,null],['join',{name:'Other',code:a.room.code},null],['start',{match:0},a.token]]){
      const res=await post(...args,build);
      assert.equal(res.status,409);
      assert.deepEqual(res.update,expected('ready'));
    }
  }
  queue('../untrusted');
  assert.deepEqual(await status(),{...expected('applying'),next:''});
  assert.equal((await post('create',draft)).status,503);
  assert.equal((await post('update',{next})).status,404);
  assert.equal((await fetch(root+'health')).status,200);
});

test('a validating release keeps admission closed on the new process until verification finishes',async t=>{
  const {status,queue,cancel,post}=await setup(t,{buildId:next});
  queue(next,true);
  assert.deepEqual(await status(),{...expected('applying'),current:next});
  assert.equal((await post('create',draft,null,next)).status,503);
  cancel();
  assert.deepEqual(await status(),{...expected('ready'),current:next});
  assert.equal((await post('create',draft,null,current)).status,409);
  assert.equal((await post('create',draft,null,next)).status,200);
});

test('a victory display still holds the release until its room returns to the lobby',t=>{
  const patchFile=join(scratch(t),'pending.json');
  const room={game:{won:true},players:new Map([['lead',{}]])};
  const updates=createUpdates({rooms:new Map([['live',room]]),dist:'dist',buildId:current,patchFile});
  writeFileSync(patchFile,JSON.stringify({next,validating:true}));
  assert.deepEqual(updates.status(),expected('draining',1,1));
  room.game=null;
  assert.deepEqual(updates.status(),expected('applying'));
});

test('build stamp stays fixed for the life of a running server and the marker stays private',async t=>{
  const dist=scratch(t);
  const stamp=id=>writeFileSync(join(dist,'index.html'),'<meta name="flight-build" content="'+id+'">');
  stamp(current);
  assert.equal(readBuildId(dist),current);
  const {status,queue}=await setup(t,{dist,buildId:undefined});
  stamp(next);queue();
  assert.deepEqual(await status(),expected('applying'));
  assert.throws(()=>createUpdates({rooms:new Map(),dist,patchFile:join(dist,'patch.json')}),/outside/);
  stamp('bad name');
  assert.throws(()=>readBuildId(dist),/Invalid/);
  for(const value of ['','../anything','long'.repeat(30),null,{},'abc def'])assert.equal(validBuildId(value),false);
});

test('unstamped local servers stay playable without enabling a patch control plane',async t=>{
  const {root,post}=await setup(t,{buildId:'dev',patchFile:''});
  const res=await fetch(root+'update');
  assert.equal(res.headers.has('x-flight-patching'),false);
  assert.deepEqual(await res.json(),{...expected('ready'),current:'dev'});
  assert.equal((await post('create',draft,null,null)).status,200);
});
