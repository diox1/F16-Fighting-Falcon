// Flies dist-site/ once as a phone or as a computer, the way the private lab
// serves it: fixed address, strict policy, 404 without the reader's cookie.
//   node tools/fly.mjs desk|phone|tall <folder for the pictures>
import {createServer} from 'node:http';
import {readFileSync,existsSync} from 'node:fs';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {homedir} from 'node:os';
import {join,extname} from 'node:path';

const {browser,sleep}=await import(pathToFileURL(process.env.QA_PAGE||join(homedir(),'Documents/GitHub/HonestApps/lib/gamekit/qa/page.mjs')));
const [who='desk',out='/tmp']=process.argv.slice(2),phone=who!=='desk';
const site=fileURLToPath(new URL('../dist-site/',import.meta.url)),base='/games/fjordlight';
const types={'.js':'text/javascript','.html':'text/html; charset=utf-8','.css':'text/css','.json':'application/json','.svg':'image/svg+xml',
  '.webp':'image/webp','.png':'image/png','.jpg':'image/jpeg','.woff2':'font/woff2','.bin':'application/octet-stream','.txt':'text/plain','.mp3':'audio/mpeg'};
const asked=new Map();
const server=createServer((req,res)=>{
  const path=req.url.split('?')[0],name=path===base?'index.html':path.startsWith(base+'/')?path.slice(base.length+1):'';
  const file=join(site,name),ok=name&&!name.includes('..')&&existsSync(file)&&(name==='index.html'||/reader=1/.test(req.headers.cookie||''));
  asked.set(req.method+' '+path+' '+(ok?200:404),1);
  if(!ok)return res.writeHead(404).end();
  res.writeHead(200,{'Content-Type':types[extname(name)],'Cache-Control':'private, no-store',...(name==='index.html'?{'Set-Cookie':'reader=1; Path=/games; HttpOnly'}:{}),
    'Content-Security-Policy':"default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; connect-src 'self' blob:; worker-src 'self' blob:"});
  res.end(readFileSync(file));
}).listen(0,'127.0.0.1');
await new Promise(r=>server.once('listening',r));
const b=await browser();
setTimeout(()=>{console.error('Stopped after 60 s');process.exit(1)},60000).unref();
try{
  const t0=Date.now(),took=()=>((Date.now()-t0)/1000).toFixed(1)+' s';
  const p=await b.open('http://127.0.0.1:'+server.address().port+base,who==='tall'?{w:390,h:844,mobile:true,dpr:2}:phone?{w:844,h:390,mobile:true,dpr:2}:{w:1280,h:720});
  const press=async selector=>{
    const at=await p.wait(`(()=>{const r=[...document.querySelectorAll(${JSON.stringify(selector)})].find(e=>e.offsetParent)?.getBoundingClientRect();return r&&[r.x+r.width/2,r.y+r.height/2]})()`,8000);
    await p.tap(...at);
  };
  await p.wait("document.querySelector('.startCopy')||document.querySelector('#startScene img').complete",8000);
  await p.wait("document.getElementById('menu').classList.contains('live')",25000);
  console.log('menu live after',took());
  await sleep(1200);await p.shot(join(out,who+'-menu.jpg'));
  await press('#creditLine');await p.wait("document.querySelector('.credits pre')",5000).catch(async e=>{
    throw Error(e.message+' | under the pointer: '+await p.eval("(()=>{const r=document.getElementById('creditLine').getBoundingClientRect(),e=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2);return JSON.stringify(r)+' '+e?.outerHTML.slice(0,120)})()"));
  });
  console.log('credits:',await p.eval("document.querySelector('.credits a').textContent"));
  await press('#close');await sleep(300);
  console.log('buttons somebody can reach:',await p.eval("[...document.querySelectorAll('#menu button,#menu a')].filter(e=>e.offsetParent).filter(e=>{const r=e.getBoundingClientRect();return !e.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2))}).map(e=>'COVERED '+(e.id||e.className)).join(', ')||'all'"));
  const id=process.env.MISSION;
  if(id){
    await press('#missions');await press('.sortie[data-id="'+id+'"]');await sleep(300);
    if(process.env.STILL)await p.shot(join(out,who+'-missions.jpg'));
    await press('[data-go="launch"]');
    await p.wait("document.querySelector('#readyFlight button')",20000);
  }
  const t1=Date.now();await press(id?'#readyFlight button':'#fly');
  await p.wait("!document.getElementById('flight').hidden&&document.getElementById('loading').hidden",25000);
  console.log('in the air',((Date.now()-t1)/1000).toFixed(1)+' s after FLY');
  if(process.env.STILL){await sleep(+process.env.STILL*1000);await p.shot(join(out,who+'-start.jpg'))}
  if(process.env.MENU)process.exit(0);
  // Climb, bank and burn for a while with real input.
  for(let i=0;i<4;i++){
    if(phone){
      const [x,y]=await p.eval("(()=>{const r=document.getElementById('stick').getBoundingClientRect();return [r.x+r.width/2,r.y+r.height/2]})()");
      await p.swipe(x,y,i%2?18:-18,20,900);
    }else{await p.key('ArrowDown',700);await p.key(i%2?'ArrowRight':'ArrowLeft',450)}
    await sleep(700);
  }
  await p.shot(join(out,who+'-flight.jpg'));
  const frames=await p.eval("new Promise(r=>{let n=0,t=performance.now();const f=()=>{n++;performance.now()-t<2000?requestAnimationFrame(f):r(n/2)};f()})");
  console.log('frames per second',frames);
  await sleep(4000);
  if(process.env.PAUSE){
    await press('#pause');await p.wait("document.querySelector('.ourPause')",5000);await sleep(300);
    await p.shot(join(out,who+'-pause.jpg'));
    await press('[data-go="sound"]');await sleep(150);
    console.log('sound button:',await p.eval("document.querySelector('[data-go=sound]').textContent"));
    await press('[data-go="resume"]');await sleep(300);
    console.log('back in flight:',await p.eval("document.getElementById('shade').hidden"));
  }
  console.log('words on screen:',await p.eval("document.title+' | '+[...document.querySelectorAll('body *')].filter(e=>e.offsetParent&&!e.children.length).map(e=>e.textContent.trim()).filter(Boolean).slice(0,40).join(' · ')"));
  const urls=await p.eval("performance.getEntriesByType('resource').map(e=>e.name)");
  console.log('hosts:',[...new Set(urls.filter(u=>!u.startsWith('blob:')).map(u=>new URL(u).host))].join(', '),'| requests',asked.size,'|',(p.bytes/1e6).toFixed(1)+' MB');
  console.log('not found:',[...asked.keys()].filter(k=>k.endsWith('404')).join(', ')||'none','| not GET:',[...asked.keys()].filter(k=>!k.startsWith('GET')).join(', ')||'none');
  console.log('outside the game folder:',[...asked.keys()].filter(k=>!k.includes(' '+base)).join(', ')||'none');
  console.log('errors:',p.errors.join('\n')||'none');
}finally{await b.close();server.close();server.closeAllConnections()}
