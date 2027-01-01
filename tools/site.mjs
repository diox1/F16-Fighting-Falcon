// Builds dist-site/, the game as it stands at one fixed address of ours. The
// code becomes a few bundles, pictures and textures shrink, every file is
// named after its content (so browsers may keep it for good), nothing is over
// the server's 4 MB, and nothing points anywhere but home.
import {build} from 'esbuild';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {copyFileSync,existsSync,mkdirSync,mkdtempSync,readFileSync,writeFileSync,rmSync,readdirSync,statSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {fileURLToPath} from 'node:url';
import {basename,join} from 'node:path';

const root=fileURLToPath(new URL('../',import.meta.url)),src=join(root,'dist'),out=process.env.OUT||join(root,'dist-site'),assets=join(out,'assets');
const base='/games/fjordlight',limit=3_500_000,tmp=mkdtempSync(join(tmpdir(),'fjordlight-'));
process.on('exit',()=>rmSync(tmp,{recursive:true,force:true}));
rmSync(out,{recursive:true,force:true});
mkdirSync(join(assets,'fonts'),{recursive:true});
const pieces={},sizes={};
// name-1a2b3c4d.ext, the pattern our server recognises as never changing
function put(name,data,ext=name.split('.').pop()){
  const hash=createHash('sha256').update(data).digest('hex').slice(0,8);
  const file=basename(name).replace(/\.\w+$/,'')+'-'+hash+'.'+ext;
  writeFileSync(join(assets,file),data);
  return file;
}
function webp(name,...options){
  const file=join(tmp,basename(name)+'.webp');
  execFileSync('cwebp',['-quiet','-m','6',...options,join(src,name),'-o',file]);
  return readFileSync(file);
}
const map=readFileSync(join(src,'fjord.bin'));
pieces['fjord.bin']=[];sizes['fjord.bin']=map.length;
for(let i=0;i*limit<map.length;i++)pieces['fjord.bin'].push(put('fjord'+i+'.bin',map.subarray(i*limit,(i+1)*limit)));
const rock=webp('granite.png','-q','86');
pieces['granite.png']=[put('granite.webp',rock)];sizes['granite.png']=rock.length;
// The first picture of all: it shows for a second or two and then comes alive.
pieces['title-4k.webp']=[put('title-wide.webp',webp('title-4k.webp','-q','76','-resize','2560','1440'))];
pieces['title-tablet.webp']=[put('title-tablet.webp',webp('title-tablet.webp','-q','76','-resize','1440','1080'))];
pieces['title-portrait.webp']=[put('title-portrait.webp',webp('title-portrait.webp','-q','76'))];
for(const name of ['logo.webp','mark.svg','apple-touch-icon.png','icon-192.png','icon-512.png'])pieces[name]=[put(name,readFileSync(join(src,name)))];
for(const folder of ['sfx','faces','vo'])if(existsSync(join(src,folder)))for(const name of readdirSync(join(src,folder)))pieces[folder+'/'+name]=[put(name,readFileSync(join(src,folder,name)))];
// Licences keep their names. The credits link to them.
for(const name of readdirSync(src,{recursive:true}).map(String).filter(n=>/LICENSE\.txt$/.test(n)))copyFileSync(join(src,name),join(assets,name));
copyFileSync(join(root,'LICENSE'),join(out,'LICENSE.txt'));
writeFileSync(join(out,'THIRD_PARTY_NOTICES.txt'),readFileSync(join(root,'THIRD_PARTY_NOTICES.md'),'utf8').replace('[F-16 Fighting Falcon](https://github.com/sumohax0r/F16-Fighting-Falcon), copyright','a flight game by [sumohax0r](https://github.com/sumohax0r), copyright'));
copyFileSync(join(src,'share.jpg'),join(out,'share.jpg'));

let html=readFileSync(join(src,'index.html'),'utf8');
const sheets=[...html.matchAll(/<link rel="stylesheet" href="([^"]+)">\n/g)];
writeFileSync(join(tmp,'all.css'),sheets.map(([,file])=>'@import '+JSON.stringify(join(src,file))+';').join('\n'));
const shared={bundle:true,minify:true,format:'esm',target:['es2022','safari16.4'],outdir:assets,metafile:true,write:true,
  entryNames:'[name]-[hash]',chunkNames:'[name]-[hash]',assetNames:'[name]-[hash]',loader:{'.woff2':'file'},legalComments:'none',logLevel:'warning'};
const named=(result,end)=>basename(Object.keys(result.metafile.outputs).find(f=>result.metafile.outputs[f].entryPoint?.endsWith(end)));
const css=named(await build({...shared,entryPoints:[join(tmp,'all.css')],plugins:[{name:'pictures',setup(b){
  b.onResolve({filter:/\.(webp|png|svg)$/},({path})=>{
    const served=pieces[basename(path)];
    if(!served)throw Error('A style sheet asks for '+path+', which the build does not know');
    return {path:'./'+served[0],external:true};
  });
}}]}),'all.css');
const worker=named(await build({...shared,entryPoints:[join(src,'cloud-worker.js')]}),'cloud-worker.js');
const swap={name:'served names',setup(b){
  b.onLoad({filter:/interior\.js$/},({path})=>({contents:readFileSync(path,'utf8').replace("'F-16C cockpit'","'Cockpit'")}));
  b.onLoad({filter:/pieces\.js$/},()=>({contents:'export const pieces='+JSON.stringify(pieces)+';'}));
  b.onLoad({filter:/atmosphere\.js$/},({path})=>{
    const code=readFileSync(path,'utf8'),next=code.replace("'./cloud-worker.js'",JSON.stringify('./'+worker));
    if(next===code)throw Error('atmosphere.js no longer starts the cloud worker this way');
    return {contents:next};
  });
  b.onLoad({filter:/assets\.js$/},({path})=>{
    const code=readFileSync(path,'utf8'),next=code.replace(/export const flightAssets=\{[^}]*\}/,'export const flightAssets='+JSON.stringify({'fjord.bin':sizes['fjord.bin'],'granite.png':sizes['granite.png']}));
    if(next===code)throw Error('assets.js no longer lists its sizes this way');
    return {contents:next};
  });
}};
// QA=1 (into another folder, never the real one) lets tools/mission.mjs see where the jet is.
if(process.env.QA){
  if(!process.env.OUT)throw Error('QA builds need their own OUT folder');
  const setup=swap.setup;
  swap.setup=b=>{setup(b);b.onLoad({filter:/\/game\.js$/},({path})=>({contents:"import {autopilot as warBrain} from '../tools/war-brain.mjs';\n"+readFileSync(path,'utf8').replace('    attach(f,m,net?','    globalThis.flightQA=()=>({f,m,ground});let warThink=null;globalThis.warU=(w,dt)=>globalThis.warAuto&&w?.war?(warThink??=warBrain(w,ground))(dt):null;attach(f,m,net?').replace('    const u=menuOpen?','    const u=globalThis.warU?.(m,dt)??(menuOpen?').replace(':controls;',':controls);').replace('dt=clamp(raw,.0001,.075)','dt=clamp(raw,.0001,.075)*(globalThis.warWarp||1)')}))};
}
const code=await build({...shared,entryPoints:[join(src,'main.js')],splitting:true,plugins:[swap]});
const main=named(code,'dist/main.js'),game=named(code,'dist/game.js');
// What a chunk needs before it can run, so the page can ask for all of it at once.
const needs=new Set(),follow=file=>{
  if(needs.has(file))return;needs.add(file);
  const key=Object.keys(code.metafile.outputs).find(f=>basename(f)===file);
  for(const i of code.metafile.outputs[key].imports)if(i.kind==='import-statement')follow(basename(i.path));
};
follow(main);follow(game);

const at=name=>base+'/assets/'+(pieces[name]?.[0]||name);
for(const [line] of sheets)html=html.replace(line,'');
html=html.replace(/<link rel="modulepreload"[^>]*>\n/g,'')
  .replace(/<link rel="preload" href="fjord\.bin"[^>]*>\n/,()=>[...needs].map(f=>'<link rel="modulepreload" href="'+at(f)+'">\n').join('')+
    pieces['fjord.bin'].map(f=>'<link rel="preload" href="'+at(f)+'" as="fetch" crossorigin>\n').join('')+'<link rel="stylesheet" href="'+at(css)+'">\n')
  .replace('<link rel="manifest" href="app.webmanifest">','<link rel="manifest" href="'+base+'/app.json" crossorigin="use-credentials">')
  .replaceAll('href="./"','href="https://www.honestapps.io'+base+'"')
  .replace(/\b(href|src|srcset)="(?!https?:|data:|\/|#)([^"]+)"/g,(_,k,url)=>{
    if(!pieces[url])throw Error('index.html asks for '+url+', which the build does not know');
    return k+'="'+at(url)+'"';
  })
  .replace("import('./main.js')","import('"+at(main)+"')");
html=html.replace('</body>',()=>'<script>(/(^|\\.)honestapps\\.io$/.test(location.hostname)||/^\\?qa\\b/.test(location.search))&&import("/count.js")</script>\n</body>'); // the site's visitor counter
writeFileSync(join(out,'index.html'),html);
writeFileSync(join(out,'app.json'),readFileSync(join(src,'app.webmanifest'),'utf8').replaceAll('"./"','"'+base+'"').replace(/"(icon-[^"]+)"/g,(_,f)=>'"'+at(f)+'"'));

// The guard: no address of anybody else in anything that runs.
const files=readdirSync(out,{recursive:true}).map(String).filter(f=>statSync(join(out,f)).isFile()),foreign=[];
for(const file of files){
  if(!/\.(js|html|css|json)$/.test(file))continue;
  for(const [url] of readFileSync(join(out,file),'utf8').matchAll(/(?:https?|wss?):\/\/[\w.-]+[^\s"'`)]*/g)){
    const allowed=url.startsWith('https://www.honestapps.io/games/fjordlight')||url.startsWith('http://www.w3.org/')||
      url==='https://ogp.me/ns#'||url==='https://github.com/sumohax0r';
    if(!allowed)foreign.push(file+': '+url);
  }
}
// No name of the plane's maker or the air force in anything a visitor can load.
for(const file of files)if(/falcon|f-?16/i.test(file)||/\.(js|html|css|json|svg|txt)$/.test(file)&&/F-?16\b|[Ff]alcon|FALCON|USAF|Lockheed|[Ss]idewinder|SIDEWINDER|AIM-?9|[Ll]ongbow|LONGBOW/.test(readFileSync(join(out,file),'utf8')))foreign.push(file+': a name that stays out');
if(foreign.length){console.error('Foreign addresses:\n'+foreign.join('\n'));process.exit(1)}
const mb=list=>(list.reduce((a,f)=>a+statSync(join(out,f)).size,0)/1e6).toFixed(1)+' MB';
console.log('dist-site: '+files.length+' files, '+mb(files)+'; code '+mb(files.filter(f=>f.endsWith('.js')))+', first flight about '+
  mb(files.filter(f=>/\.(js|css|bin|html)$/.test(f)||/granite|title-wide|logo/.test(f))));
