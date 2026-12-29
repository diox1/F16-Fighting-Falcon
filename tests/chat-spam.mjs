import test from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {createRegistry} from '../server/registry.mjs';
import {restrictedWords} from '../server/restricted-words.mjs';
import {moderation} from '../server/moderation.mjs';
import {createMultiplayerServer} from '../server/index.mjs';

function fixture(t){
  const registry=createRegistry(':memory:');
  t.after(()=>registry.close());
  const lead={id:'a',name:'Lead',team:'blue'},wing={id:'b',name:'Wing',team:'blue'};
  const room={code:'JET234',title:'North Coast',players:new Map([[lead.id,lead],[wing.id,wing]])};
  registry.openRoom(room);
  const sent=[];
  const service=moderation({registry,rooms:new Map([[room.code,room]]),
    write:(p,line)=>{if(p===wing)sent.push(JSON.parse(line).message.text)},
    auth:{session:()=>({username:'FlightOwner',csrf:'test'})},limit:()=>{},
    read:async req=>req.body,json:(_res,status)=>status});
  return {lead,wing,room,registry,sent,service};
}

test('repeats share a window across channels, stay out of history and never block another pilot',t=>{
  const {lead,wing,room,registry,sent,service}=fixture(t);
  let now=Date.now();
  t.mock.method(Date,'now',()=>now);
  service.chat(room,lead,'Break left','team');
  service.chat(room,lead,'Break left!');
  now+=5000;
  assert.throws(()=>service.chat(room,lead,'ＢＲＥＡＫ\u200b LEFT!!!','team'),{status:429});
  assert.deepEqual(sent,['Break left','Break left!']);
  assert.deepEqual(registry.history(room.code,50,'blue').map(m=>m.text),sent);
  const rejected=registry.dashboard().chat.filter(m=>m.blocked);
  assert.equal(rejected.length,1);
  assert.equal(rejected[0].channel,'team');
  service.chat(room,wing,'Break left');
  now+=1000;
  service.chat(room,lead,'Break left');
  assert.equal(sent.length,4);
});

test('different messages can also flood chat, but moderator notices remain available',async t=>{
  const {lead,room,service,sent}=fixture(t);
  let now=Date.now();
  t.mock.method(Date,'now',()=>now);
  for(const text of ['One','Two','Three','Four'])service.chat(room,lead,text);
  assert.throws(()=>service.chat(room,lead,'Five','team'),{status:429});
  assert.throws(()=>service.chat(room,lead,'\u200b'),{status:400});
  now+=2000;
  service.chat(room,lead,'Five','team');
  for(let i=0;i<5;i++){
    const status=await service.portal({method:'POST',headers:{'x-flight-csrf':'test'},
      body:{action:'message',code:room.code,text:'Hold position'}},
      {setHeader(){}},'/admin/api/action','127.0.0.1');
    assert.equal(status,200);
  }
  assert.equal(sent.length,10);
});

test('a word rule covers public and private room names, hosts, joining pilots and both chat channels',async t=>{
  const registry=createRegistry(':memory:',restrictedWords);
  registry.addRule('word','fogbound');
  const server=createMultiplayerServer({registry,pressure:()=>({blocked:false}),ground:()=>0,admission:{spacingMs:0}});
  t.after(async()=>{
    server.closeAllConnections();
    await new Promise(done=>server.close(done));
    registry.close();
  });
  server.listen(0,'127.0.0.1');
  await once(server,'listening');
  async function post(action,body,token){
    const headers={'Content-Type':'application/json'};
    if(token)headers.Authorization='Bearer '+token;
    const r=await fetch('http://127.0.0.1:'+server.address().port+'/multiplayer/'+action,
      {method:'POST',headers,body:JSON.stringify(body),signal:AbortSignal.timeout(5000)});
    const data=await r.json();
    if(r.status===400)assert.match(data.error,/moderation/i);
    return {status:r.status,data};
  }
  for(const locked of [false,true]){
    const draft={title:'North Coast',name:'Lead',private:locked,mode:'teams'};
    assert.equal((await post('create',{...draft,title:'Fogbound ridge'})).status,400);
    assert.equal((await post('create',{...draft,title:'F R E E Nitro'})).status,400);
    assert.equal((await post('create',{...draft,name:'d1sc0rd.gg'})).status,400);
    assert.equal((await post('create',{...draft,name:'FOGBOUND'})).status,400);
    const host=await post('create',draft);
    assert.equal(host.status,200);
    const {room,pin,token}=host.data;
    const admission={code:room.code,pin};
    assert.equal((await post('join',{...admission,name:'Fogbound'})).status,400);
    assert.equal((await post('join',{...admission,name:'Claim Your Prize'})).status,400);
    assert.equal((await post('join',{...admission,name:'Wing'})).status,200);
    for(const channel of ['global','team']){
      assert.equal((await post('chat',{text:'Field fogbound',channel},token)).status,400);
      assert.equal((await post('chat',{text:'join my d1sc0rd',channel},token)).status,400);
      assert.equal((await post('chat',{text:'Field clear',channel},token)).status,200);
    }
    assert.deepEqual(registry.history(room.code,50,'blue').map(m=>m.text),['Field clear','Field clear']);
  }
});
