// Exercise the production HTTP and SQLite routes on ephemeral loopback ports.
// Only the restart test touches disk, in its own disposable temp directory.
import test from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {randomBytes} from 'node:crypto';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createAdminAuth} from '../server/admin-auth.mjs';
import {createRegistry} from '../server/registry.mjs';
import {createMultiplayerServer} from '../server/index.mjs';

const submit='/multiplayer/feedback',inbox='/admin/api/feedback';
const draft={title:'Crosswind taxi',description:'Add a route from the apron.'};
const foreign='https://unrelated.invalid';

async function fixture(t,{persistent=false,storage=true}={}){
  const dir=persistent?mkdtempSync(join(tmpdir(),'falcon-feedback-')):null;
  const path=dir?join(dir,'registry.sqlite'):':memory:';
  const admin=createAdminAuth();
  let server,registry,base,owner;
  function open(){
    registry=storage?createRegistry(path):undefined;
    server=createMultiplayerServer({registry,admin,trustProxy:true,ground:()=>0,pressure:()=>({blocked:false})});
    server.listen(0,'127.0.0.1');
    return once(server,'listening').then(()=>{base='http://127.0.0.1:'+server.address().port});
  }
  async function close(){
    if(server?.listening){
      server.closeAllConnections();
      await new Promise(resolve=>server.close(resolve));
    }
    registry?.close();
  }
  t.after(async()=>{
    await close();
    admin.close();
    if(dir)rmSync(dir,{recursive:true,force:true});
  });
  await open();
  async function request(path,expected,{body,raw,cookie,csrf,origin=base,ip='192.0.2.1',type='application/json'}={}){
    const headers={'X-Real-IP':ip,'User-Agent':'AnonymousFeedbackTest/1','Origin':origin};
    if(cookie)headers.Cookie=cookie;
    if(csrf)headers['X-Falcon-CSRF']=csrf;
    const post=body!==undefined||raw!==undefined;
    if(post)headers['Content-Type']=type;
    const response=await fetch(base+path,{method:post?'POST':'GET',headers,body:raw??JSON.stringify(body),
      redirect:'error',signal:AbortSignal.timeout(6000)});
    const data=await response.json();
    assert.equal(response.status,expected,path+' returned '+response.status+' '+(data.error||''));
    assert.match(response.headers.get('Cache-Control'),/no-store/);
    if(expected>=400)assert.ok(data.error);
    return {data,cookie:response.headers.get('set-cookie')?.split(';')[0]};
  }
  async function login(){
    if(!owner){
      owner={username:'FeedbackOwner',password:'Local8!'+randomBytes(16).toString('hex')};
      await admin.bootstrap(owner.username,owner.password);
    }
    const {data,cookie}=await request('/admin/api/login',200,{body:owner});
    assert.ok(cookie&&data.csrf);
    return {cookie,csrf:data.csrf};
  }
  async function post(body,ip){
    const {data,cookie}=await request(submit,201,{body,ip});
    assert.deepEqual(Object.keys(data),['id']);
    assert.ok(Number.isSafeInteger(data.id)&&data.id>0);
    assert.equal(cookie,undefined);
    return data.id;
  }
  async function list(session,query=''){
    return (await request(inbox+query,200,{cookie:session.cookie})).data;
  }
  async function update(session,body){
    return (await request(inbox,200,{...session,body})).data.item;
  }
  return {request,login,post,list,update,reopen:async()=>{await close();await open()}};
}

test('anonymous submissions and private review notes persist across a SQLite reopen',async t=>{
  const {request,post,login,list,update,reopen}=await fixture(t,{persistent:true});
  const before=Date.now();
  const id=await post({title:'  Flight café  ',description:'  北\r\nMore landing lights.\r\n  '});
  await request(submit,404);
  await request(submit+'?id='+id,404);
  await request(inbox,401);
  await request(inbox,401,{body:{id,status:'done'}});
  const session=await login();
  const initial=await list(session);
  assert.equal(initial.total,1);
  const [item]=initial.items;
  assert.deepEqual(item,{id,title:'Flight café',description:'北\nMore landing lights.',status:'new',note:'',
    createdAt:item.createdAt,updatedAt:item.updatedAt});
  assert.ok(Number.isSafeInteger(item.createdAt)&&item.createdAt>=before&&item.createdAt<=Date.now());
  assert.equal(item.updatedAt,item.createdAt);
  const saved=await update(session,{id,status:'planned',note:'Staff only.\nCheck visibility.',updatedAt:item.updatedAt});
  assert.ok(saved.updatedAt>item.updatedAt);
  assert.deepEqual(saved,{...item,status:'planned',note:'Staff only.\nCheck visibility.',updatedAt:saved.updatedAt});
  await reopen();
  const owner=await login();
  const restored=await list(owner);
  assert.deepEqual(restored.items,[saved]);
  assert.equal(restored.counts.planned,1);
  assert.equal(restored.counts.new,0);
  assert.ok(await post(draft)>id);
  const {data}=await request('/admin/api/dashboard',200,owner);
  const changes=data.audit.filter(row=>row.action==='feedback');
  assert.equal(changes.length,1);
  assert.ok(changes[0].detail.includes(String(id))&&changes[0].detail.includes('planned'));
  assert.doesNotMatch(JSON.stringify(data),/Staff only|Flight café|More landing lights/);
});

test('feedback validation enforces title, multiline text, JSON shape and independent byte limits',async t=>{
  const {request,post,login,list}=await fixture(t);
  const valid={title:'🛩'.repeat(50),description:'航'.repeat(2000)};
  await post(valid);
  const cases=[{},null,[],{title:'Missing description'},{description:'Missing title'},
    {...draft,title:' \t '},{...draft,description:' \r\n '},{...draft,title:45},{...draft,description:['no']},
    {...draft,title:'Top\nBottom'},{...draft,title:valid.title+'!'},
    {...draft,description:valid.description+'!'}, {...draft,status:'done'}, {...draft,note:'not allowed'}];
  for(const [i,body] of cases.entries())
    await request(submit,400,{body,ip:'192.0.2.'+(10+i)});
  await request(submit,400,{raw:'{"title":'});
  await request(submit,415,{type:'text/plain',body:draft});
  await request(submit,413,{body:{...draft,description:'界'.repeat(6000)}});
  const {items}=await list(await login());
  assert.equal(items.length,1);
  assert.equal(items[0].title,valid.title);
  assert.equal(items[0].description,valid.description);
});

test('origin checks precede the per-address quota and invalid bodies also count',async t=>{
  const {request,post,login,list}=await fixture(t);
  await request(submit,403,{body:draft,origin:foreign});
  await request(submit,400,{body:{}});
  for(let i=0;i<5;i++)await post({...draft,title:'Suggestion '+i});
  await request(submit,429,{body:draft});
  await post(draft,'192.0.2.2');
  assert.equal((await list(await login())).total,6);
});

test('a server without a registry reports feedback unavailable',async t=>{
  const {request}=await fixture(t,{storage:false});
  await request(submit,503,{body:draft});
});

test('admin edits require a current session and its CSRF token, and reject stale changes',async t=>{
  const {post,login,request,list,update}=await fixture(t);
  const id=await post(draft);
  const a=await login(),b=await login();
  const [initial]=(await list(a)).items;
  const body={id,status:'reviewing',updatedAt:initial.updatedAt};
  for(const csrf of [undefined,'wrong',b.csrf])await request(inbox,403,{cookie:a.cookie,csrf,body});
  await request(inbox,403,{...a,origin:foreign,body});
  assert.deepEqual((await list(a)).items,[initial]);
  const reviewed=await update(a,body);
  assert.equal(reviewed.status,'reviewing');
  assert.ok(reviewed.updatedAt>initial.updatedAt);
  await request(inbox,409,{...b,body:{id,note:'overwrite',updatedAt:initial.updatedAt}});
  assert.deepEqual((await list(b)).items,[reviewed]);
  const note='💡'.repeat(500);
  const annotated=await update(b,{id,note,updatedAt:reviewed.updatedAt});
  assert.equal(annotated.status,'reviewing');
  assert.equal(annotated.note,note);
  const done=await update(a,{id,status:'done'});
  assert.equal(done.note,note);
  const cleared=await update(b,{id,note:''});
  assert.equal(cleared.status,'done');assert.equal(cleared.note,'');
  await request(inbox,404,{...a,body:{id:id+99,status:'closed'}});
  await request('/admin/api/logout',200,{...a,body:{}});
  await request(inbox,401,a);
  await request(inbox,401,{...a,body});
});

test('status filtering, newest-first pagination, counts and literal searches use the same rows',async t=>{
  const {post,login,list,update}=await fixture(t);
  const session=await login(),ids=[];
  const statuses=['new','reviewing','planned','done','closed','new'];
  for(const [i,status] of statuses.entries()){
    const id=await post({title:i===1?'Panel 100%':i===4?'No changes':'Layout '+i,
      description:i===2?'PANEL controls':i===5?'stand_by':'Cockpit'});
    ids.push(id);
    if(status!=='new')await update(session,{id,status,note:i===3?'Panel design':'Other'});
  }
  const all=await list(session);
  assert.equal(all.total,6);assert.equal(all.page,1);assert.equal(all.limit,20);
  assert.deepEqual(all.items.map(row=>row.id),ids.slice().reverse());
  assert.deepEqual(all.counts,{all:6,new:2,reviewing:1,planned:1,done:1,closed:1});
  const page=await list(session,'?status=all&page=2&limit=2');
  assert.deepEqual(page.items.map(row=>row.id),[ids[3],ids[2]]);
  assert.equal(page.total,6);assert.equal(page.page,2);assert.equal(page.limit,2);
  const filtered=await list(session,'?q=panel&status=planned');
  assert.equal(filtered.total,1);
  assert.deepEqual(filtered.items.map(row=>row.id),[ids[2]]);
  assert.deepEqual(filtered.counts,{all:3,new:0,reviewing:1,planned:1,done:1,closed:0});
  for(const [query,index] of [['%',1],['_',5]]){
    const matches=await list(session,'?q='+encodeURIComponent(query));
    assert.deepEqual(matches.items.map(row=>row.id),[ids[index]]);
  }
  assert.deepEqual((await list(session,'?status=new&limit=1&page=3')).items,[]);
});

test('invalid admin queries and edits leave the inbox unchanged',async t=>{
  const {request,post,login,list}=await fixture(t);
  const session=await login(),id=await post(draft);
  const initial=await list(session);
  for(const query of ['status=unknown','page=0','page=1.5','limit=0','limit=101','q='+'s'.repeat(101)])
    await request(inbox+'?'+query,400,session);
  for(const body of [{id},{id,status:'bogus'},{id,note:7},{id,note:'s'.repeat(1001)},
    {id,status:'closed',title:'changed'},{id:-1,note:''},{id,status:'planned',updatedAt:'stale'}])
    await request(inbox,400,{...session,body});
  assert.deepEqual(await list(session),initial);
});
