// Builds dist-site/, the game as it stands at one fixed address of ours:
// absolute links, no file over the server's 4 MB, nothing but our own files.
import {cpSync,renameSync,readFileSync,writeFileSync,rmSync,readdirSync,statSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {join} from 'node:path';

const root=fileURLToPath(new URL('../',import.meta.url)),out=join(root,'dist-site');
const base='/games/fjordlight',limit=3_500_000;
rmSync(out,{recursive:true,force:true});
cpSync(join(root,'dist'),out,{recursive:true});
cpSync(join(root,'LICENSE'),join(out,'LICENSE.txt'));
cpSync(join(root,'THIRD_PARTY_NOTICES.md'),join(out,'THIRD_PARTY_NOTICES.txt'));

const pieces={};
for(const name of ['fjord.bin']){
  const data=readFileSync(join(out,name)),list=[];
  for(let i=0;i*limit<data.length;i++){
    list.push(name.replace('.','-'+i+'.'));
    writeFileSync(join(out,list[i]),data.subarray(i*limit,(i+1)*limit));
  }
  rmSync(join(out,name));pieces[name]=list;
}
writeFileSync(join(out,'pieces.js'),'export const pieces='+JSON.stringify(pieces)+';\n');

let html=readFileSync(join(out,'index.html'),'utf8');
html=html.replace(/(<link rel="preload" href=")fjord\.bin(" as="fetch" crossorigin>)/,
  (_,a,b)=>pieces['fjord.bin'].map(name=>a+name+b).join('\n'));
// The lab hands out .json but no .webmanifest, and only to a signed-in reader.
html=html.replace('<link rel="manifest" href="app.webmanifest">','<link rel="manifest" href="app.json" crossorigin="use-credentials">');
html=html.replaceAll('href="./"','href="https://www.honestapps.io'+base+'"')
  .replace(/\b(href|src|srcset)="(?!https?:|data:|\/|#)([^"]+)"/g,(_,k,url)=>k+'="'+base+'/'+url+'"')
  .replace("import('./main.js')","import('"+base+"/main.js')");
writeFileSync(join(out,'index.html'),html);
const manifest=join(out,'app.webmanifest');
writeFileSync(manifest,readFileSync(manifest,'utf8').replaceAll('"./"','"'+base+'"').replaceAll('"icon-','"'+base+'/icon-'));
renameSync(manifest,join(out,'app.json'));

// The guard: no address of anybody else in anything that runs.
const foreign=[];
for(const file of readdirSync(out)){
  if(!/\.(js|html|css|json)$/.test(file))continue;
  for(const [url] of readFileSync(join(out,file),'utf8').matchAll(/(?:https?|wss?):\/\/[\w.-]+[^\s"'`)]*/g)){
    const allowed=url.startsWith('https://www.honestapps.io/games/fjordlight')||url.startsWith('http://www.w3.org/')||
      url==='https://ogp.me/ns#'||file==='credits.js'&&url==='https://github.com/sumohax0r/F16-Fighting-Falcon';
    if(!allowed)foreign.push(file+': '+url);
  }
}
if(foreign.length){console.error('Foreign addresses:\n'+foreign.join('\n'));process.exit(1)}
const files=readdirSync(out,{recursive:true}).map(f=>statSync(join(out,f))).filter(s=>s.isFile());
console.log('dist-site: '+files.length+' files, '+(files.reduce((a,s)=>a+s.size,0)/1e6).toFixed(1)+' MB');
