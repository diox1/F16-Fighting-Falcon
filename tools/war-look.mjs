// Walks through the campaign in a browser and takes pictures on the way.
//   QA=1 OUT=/tmp/fjqa node tools/site.mjs && SITE=/tmp/fjqa node tools/war-look.mjs desk|phone|tall <folder> "<steps>"
// Steps, split by spaces: pick:<selector>  wait:<seconds>  shot:<name>  save:<json>  key:<key>,<ms>  js:<expression without spaces>
import {createServer} from 'node:http';
import {readFileSync,existsSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
import {homedir} from 'node:os';
import {join,extname} from 'node:path';
const {browser,sleep}=await import(pathToFileURL(process.env.QA_PAGE||join(homedir(),'Documents/GitHub/HonestApps/lib/gamekit/qa/page.mjs')));
const [who='desk',out='/tmp',steps='']=process.argv.slice(2),site=process.env.SITE+'/',base='/games/fjordlight';
const types={'.js':'text/javascript','.html':'text/html; charset=utf-8','.css':'text/css','.json':'application/json','.svg':'image/svg+xml','.webp':'image/webp','.png':'image/png','.jpg':'image/jpeg','.woff2':'font/woff2','.bin':'application/octet-stream','.mp3':'audio/mpeg'};
const missing=new Set();
const server=createServer((req,res)=>{
  const path=req.url.split('?')[0],name=path===base?'index.html':path.startsWith(base+'/')?path.slice(base.length+1):'',file=join(site,name);
  if(!name||name.includes('..')||!existsSync(file)){missing.add(path);return res.writeHead(404).end()}
  res.writeHead(200,{'Content-Type':types[extname(name)]??'text/plain','Cache-Control':'no-store'});res.end(readFileSync(file));
}).listen(0,'127.0.0.1');
await new Promise(r=>server.once('listening',r));
const b=await browser();setTimeout(()=>{console.error('Stopped after '+(process.env.LIMIT||70)+' s');process.exit(1)},1000*(process.env.LIMIT||70)).unref();
const saved=steps.match(/save:(\S+)/)?.[1];
const before=`window.__errors=[];addEventListener('error',e=>__errors.push(e.message+' '+(e.filename||'').split('/').pop()+':'+e.lineno));addEventListener('unhandledrejection',e=>__errors.push('promise '+(e.reason?.stack||e.reason)));{const old=console.error;console.error=(...a)=>{__errors.push(a.map(x=>x?.stack||String(x)).join(' ').slice(0,700));old(...a)}}`+(saved?`;if(!localStorage.getItem('fjordlight-war-v1'))localStorage.setItem('fjordlight-war-v1',${JSON.stringify(saved)})`:'');
const size={desk:{w:+(process.env.W||1280),h:+(process.env.H||720)},phone:{w:844,h:390,mobile:true,dpr:2},tall:{w:390,h:844,mobile:true,dpr:2}}[who];
let code=0;
try{
  const p=await b.open('http://127.0.0.1:'+server.address().port+base,{...size,before});
  await p.wait("document.getElementById('menu').classList.contains('live')",30000);
  const t0=Date.now();
  for(const step of steps.split(/\s+/).filter(Boolean)){
    const [kind,...rest]=step.split(':'),arg=rest.join(':');
    if(kind==='pick'){
      const at=await p.wait(`(()=>{const r=[...document.querySelectorAll(${JSON.stringify(arg)})].find(e=>e.offsetParent||e.getClientRects().length)?.getBoundingClientRect();return r&&r.width&&[r.x+r.width/2,r.y+r.height/2]})()`,7000);
      await p.tap(...at);
    }else if(kind==='wait')await sleep(1000*arg);
    else if(kind==='until')await p.wait(arg,20000);
    else if(kind==='shot'){await p.shot(join(out,who+'-'+arg+'.jpg'));console.log('shot',arg,((Date.now()-t0)/1000).toFixed(1)+' s')}
    else if(kind==='key'){const [k,ms]=arg.split(',');await p.key(k,+ms||60)}
    else if(kind==='js')console.log(arg.slice(0,60),'=>',JSON.stringify(await p.eval(arg)));
  }
  const errors=await p.eval('__errors');if(errors.length){code=1;console.log('ERRORS',errors.slice(0,6).join('\n---\n'))}else console.log('no page errors');
}catch(e){code=1;console.log('FAILED',e.message)}
console.log('missing:',[...missing].join(' ')||'none');
process.exit(code);
