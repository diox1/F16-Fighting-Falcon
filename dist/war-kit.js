// What the campaign's weapons look like under the wings.
import {arms} from './war.js';
import {catalog} from './payload.js';
export function stationsFor(list=[]){
  const air=list.find(id=>arms[id]?.type==='missile'),low=list.find(id=>arms[id]&&arms[id].type!=='missile');
  return {tip:arms[air]?.model??'empty',outer:arms[low]?.model??'empty',inner:'empty'};
}
// The rails empty as the rounds go, even where a pair stands for more of them.
export function emptied(kit,carried){
  const air=carried.find(a=>a.type==='missile'),low=carried.find(a=>a.type!=='missile');
  const left=(a,n)=>a?Math.ceil(n*a.rounds/a.full):0,pods=kit.outer==='rocketPod';
  kit.missiles=left(air,2)+(pods?left(low,2*catalog.rocketPod.rounds):0);
  kit.bombs=low&&!pods?left(low,2):0;
}
