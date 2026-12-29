// The service only observes the operator's local marker. It never runs an
// installer or accepts a release identifier, command or file from a player.
import {lstatSync,readFileSync} from 'node:fs';
import {join,resolve,sep} from 'node:path';

export const validBuildId=id=>typeof id==='string'&&/^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/.test(id);

export function readBuildId(dist){
  const html=readFileSync(join(dist,'index.html'),'utf8');
  const tag=html.match(/<meta\s+name=["']flight-build["'][^>]*>/i);
  if(!tag)return 'dev';
  const id=tag[0].match(/\bcontent=["']([^"']+)["']/i)?.[1];
  if(!validBuildId(id))throw Error('Invalid flight-build in index.html');
  return id;
}

export function createUpdates({rooms,dist,buildId:current=readBuildId(dist),patchFile}){
  if(!validBuildId(current))throw Error('Invalid game build ID');
  const marker=patchFile&&resolve(patchFile);
  if(marker&&(marker===resolve(dist)||marker.startsWith(resolve(dist)+sep)))
    throw Error('Store the patch marker outside the public game directory');

  // No cached admission decision. A slow request must see a marker written
  // while its body was in flight. The local file is small and atomically
  // installed. Fail closed on malformed or unreadable markers, never echoing
  // their contents to the browser. Removal cancels a pending update.
  function pending(){
    if(!marker)return '';
    try{
      const info=lstatSync(marker,{throwIfNoEntry:false});
      if(!info)return '';
      if(!info.isFile()||info.size>1024)return null;
      const {next,validating=false}=JSON.parse(readFileSync(marker,'utf8'));
      if(!validBuildId(next)||typeof validating!=='boolean')return null;
      // A validating rollout keeps the new service locked until its
      // operator confirms readiness and removes the marker. If checks fail,
      // rollback can still proceed without interrupting a newly opened match.
      return next===current&&!validating?'':next;
    }catch(error){return error.code==='ENOENT'?'':null}
  }
  function status(next=pending()){
    let matches=0,players=0;
    // Count a match through its victory screen and reconnect grace period.
    // Lobbies, including empty rooms retained for adoption, can safely restart.
    for(const room of rooms.values())if(room.game){
      matches++;
      players+=room.players.size;
    }
    const phase=next===''?'ready':matches?'draining':'applying';
    return {current,next:next??'',phase,matches,players};
  }
  function admit(build){
    const next=pending();
    if(next!=='')throw Object.assign(Error('Game update pending. Wait for the update before joining a new match.'),
      {status:503,update:status(next)});
    if(build!==current&&!(build===undefined&&current==='dev'))
      throw Object.assign(Error('The game has updated. Reload to join a new match.'),{status:409,update:status(next)});
  }
  return {enabled:!!marker,status,admit,pending};
}
