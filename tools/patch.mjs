// Host-side release queue. No uploads, commands or file paths from the web UI.
// The game service needs read access only. Run this from a deployment account.
import {readBuildId,validBuildId} from '../server/updates.mjs';
import {chmodSync,copyFileSync,linkSync,lstatSync,mkdirSync,mkdtempSync,readFileSync,readdirSync,
  realpathSync,renameSync,rmSync,symlinkSync,unlinkSync,writeFileSync} from 'node:fs';
import {basename,dirname,extname,join,resolve,sep} from 'node:path';
import {fileURLToPath} from 'node:url';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {randomUUID} from 'node:crypto';
import {setTimeout as delay} from 'node:timers/promises';

const run=promisify(execFile);
const exists=p=>lstatSync(p,{throwIfNoEntry:false});
function release(root,id){
  if(!validBuildId(id)||id==='dev')throw Error('Use a unique build ID of up to 64 letters, numbers, dots, dashes or underscores.');
  return join(root,'releases',id);
}
// Fail before notifying anyone if the candidate omitted a browser module,
// page asset, worker or server dependency. Walk local references only.
function checkRuntime(root){
  root=resolve(root);
  const seen=new Set();
  function visit(file){
    if(seen.has(file))return;
    seen.add(file);
    if(!file.startsWith(root+sep)||!exists(file)?.isFile())throw Error('Incomplete build. Missing '+file);
    const ext=extname(file);
    if(!['.mjs','.js','.html','.css'].includes(ext))return;
    const text=readFileSync(file,'utf8');
    const refs=ext==='.html'?/\b(?:src|href)="([^"?#]+)(?:[?#][^"]*)?"/g:
      ext==='.css'?/url\(\s*["']?([^"'()?#\s]+)["']?\s*\)/g:
      /(?:\bfrom\s*|\bimport\s*(?:\(\s*)?|new\s+URL\s*\(\s*)['"](\.{1,2}\/[^'"?#]+)['"](?!\s*\+)/g;
    for(const [,ref] of text.matchAll(refs)){
      if(ref.endsWith('/')||ref.startsWith('/')||/^[a-zA-Z]+:/.test(ref))continue;
      visit(resolve(dirname(file),ref));
    }
  }
  for(const name of ['dist/index.html','dist/main.js','server/index.mjs','server/updates.mjs','dist/fjord.bin'])visit(join(root,name));
}
function verify(root,id){
  const path=release(root,id);
  if(!exists(path)?.isDirectory()||readBuildId(join(path,'dist'))!==id)
    throw Error('Missing or mismatched staged build '+id);
  for(const file of ['dist/main.js','dist/fjord.bin','server/index.mjs','server/updates.mjs']){
    if(!exists(join(path,file))?.isFile())throw Error('Incomplete build. Missing '+file);
  }
  return path;
}
const publicTypes=new Set(['.html','.js','.css','.jpg','.webp','.png','.svg','.woff2','.webmanifest','.bin','.mp3','.txt']);
function copyRuntime(source,dest,api=false,sub=''){
  mkdirSync(dest,{mode:0o755});
  chmodSync(dest,0o755);
  for(const e of readdirSync(source,{withFileTypes:true})){
    if(e.name.startsWith('.')||e.name==='node_modules')continue;
    const a=join(source,e.name),b=join(dest,e.name);
    if(e.isSymbolicLink())throw Error('Unexpected runtime symlink '+e.name);
    if(e.isDirectory()){
      if(!api||(!sub&&e.name==='portal'))copyRuntime(a,b,api,e.name);
    }else if(e.isFile()&&(api&&!sub?e.name.endsWith('.mjs'):publicTypes.has(extname(e.name)))){
      copyFileSync(a,b);chmodSync(b,0o644);
    }
  }
}
export function stage(root,id,source){
  const target=release(root,id);
  if(resolve(root)===resolve(source,'dist')||resolve(root).startsWith(resolve(source,'dist')+'/'))throw Error('Keep the release store outside dist.');
  if(exists(target))throw Error('Build ID already exists. Choose a new one.');
  const releases=join(root,'releases');
  const dist=realpathSync(join(source,'dist'));
  mkdirSync(releases,{recursive:true,mode:0o755});
  if(realpathSync(releases)===dist||realpathSync(releases).startsWith(dist+'/'))throw Error('Keep the release store outside dist.');
  const scratch=mkdtempSync(join(root,'.stage-'));
  try{
    copyRuntime(dist,join(scratch,'dist'));
    copyRuntime(join(source,'server'),join(scratch,'server'),true);
    const index=join(scratch,'dist/index.html');
    const marker='<meta name="flight-build" content="dev">';
    const html=readFileSync(index,'utf8');
    if(html.split(marker).length!==2)throw Error('Stage a clean checkout with the dev build marker.');
    writeFileSync(index,html.replace(marker,marker.replace('"dev"','"'+id+'"')));
    writeFileSync(join(scratch,'package.json'),'{"type":"module","private":true}\n');
    chmodSync(join(scratch,'package.json'),0o644);
    checkRuntime(scratch);
    // mkdtemp creates a private folder. Allow the read-only service to traverse it.
    chmodSync(scratch,0o755);
    renameSync(scratch,target);
  }catch(error){
    rmSync(scratch,{recursive:true,force:true});
    throw error;
  }
  return verify(root,id);
}
export function initialize(root,id){
  verify(root,id);
  symlinkSync('releases/'+id,join(root,'current'),'dir');
}
function switchTo(root,id){
  verify(root,id);
  const temp=join(root,'.switch-'+randomUUID());
  symlinkSync('releases/'+id,temp,'dir');
  renameSync(temp,join(root,'current'));
}
function marker(root,next){
  const file=join(root,'pending.json'),temp=join(root,'.queue-'+randomUUID());
  writeFileSync(temp,JSON.stringify({next,validating:true})+'\n',{flag:'wx',mode:0o644});
  chmodSync(temp,0o644);
  // Atomic no-clobber acquire. A second rollout never cancels the first.
  try{linkSync(temp,file)}finally{unlinkSync(temp)}
  const inode=lstatSync(file).ino;
  let released=false;
  return ()=>{
    if(!released&&exists(file)?.ino===inode)unlinkSync(file);
    released=true;
  };
}
function operatorStatus(port){
  if(!Number.isInteger(port)||port<1||port>65535)throw Error('Invalid local port.');
  return async()=>{
    const response=await fetch('http://127.0.0.1:'+port+'/multiplayer/update',{
      cache:'no-store',redirect:'error',signal:AbortSignal.timeout(2500)});
    if(!response.ok||response.headers.get('x-flight-patching')!=='1')
      throw Error('The service must be running with FALCON_PATCH_FILE configured.');
    return response.json();
  };
}

export async function rollout(root,id,{status,restart,wait=()=>delay(1000),log=console.log,signal}){
  const selected=join(root,'current');
  if(!exists(selected)?.isSymbolicLink())throw Error('Initialize the current release link first.');
  const previous=basename(realpathSync(selected));
  if(realpathSync(verify(root,previous))!==realpathSync(selected))throw Error('Unexpected current link.');
  checkRuntime(verify(root,id));
  if(previous===id)throw Error('That release is already live.');
  const live=await status();
  if(live.current!==previous||live.phase!=='ready')throw Error('Running build differs or another update is in progress.');
  if(typeof restart!=='function')throw Error('A service restart command is required.');
  const releaseLock=marker(root,id);
  let switched=false;
  try{
    let report='';
    for(;;){
      signal?.throwIfAborted();
      const info=await status();
      if(info.current!==previous||info.next!==id)
        throw Error('Server did not confirm the queued release. Check the patch marker and running build.');
      if(info.phase==='applying'&&info.matches===0&&info.players===0)break;
      if(info.phase!=='draining'||!(info.matches>0))throw Error('Invalid drain status.');
      const line='Waiting for '+info.matches+' active matches with '+info.players+' pilots.';
      if(report!==line){report=line;log(line)}
      await wait();
    }
    signal?.throwIfAborted();
    if(realpathSync(selected)!==realpathSync(release(root,previous)))throw Error('Current release changed during drain.');
    log('Matches finished. Activating '+id+'.');
    switchTo(root,id);
    switched=true;
    await restart();
    let last;
    for(let i=0;i<30;i++){
      try{
        const after=await status();
        if(after.current===id&&after.next===id&&after.phase==='applying'&&after.matches===0&&after.players===0){
          releaseLock();
          log('Release '+id+' is ready.');
          return {...after,next:'',phase:'ready'};
        }
        last=after.current;
      }catch(e){last=e.message}
      await wait();
    }
    throw Error('Release failed its readiness check. Last response '+last);
  }catch(e){
    if(switched){
      log('Activation failed. Restoring '+previous+'.');
      switchTo(root,previous);
      try{await restart()}catch(restore){
        throw new AggregateError([e,restore],'Previous release selected. Service restart failed. Check the process manager.');
      }
    }
    throw e;
  }finally{releaseLock()}
}

async function main([action,id,...args]){
  const base=process.env.FALCON_RELEASE_ROOT;
  if(!base)throw Error('Set FALCON_RELEASE_ROOT to the absolute release directory outside the web root.');
  if(resolve(base)!==base||base==='/')throw Error('Use a dedicated absolute release path without a trailing slash.');
  const status=operatorStatus(Number(process.env.PORT||8787));
  if(action==='status')return console.log(await status());
  if(action==='stage')return console.log('Staged',stage(base,id,resolve(args[0]||'.')));
  if(action==='init')return initialize(base,id);
  if(action!=='apply'||args[0]!=='--'||!args[1])throw Error('Use stage ID [source], init ID, status or apply ID -- program [args].');
  const abort=new AbortController();
  for(const name of ['SIGINT','SIGTERM'])process.once(name,()=>abort.abort(Error('Release cancelled.')));
  await rollout(base,id,{status,signal:abort.signal,restart:()=>run(args[1],args.slice(2),{timeout:45000})});
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  main(process.argv.slice(2)).catch(e=>{console.error(e.message);process.exitCode=1});
}
