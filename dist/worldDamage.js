// Render layers own their geometry and any history needed to replay it.
// Only moving weapons query the layers. No per-frame scene traversal.
const layers=new Set();
export function onStrike(layer){
  layers.add(layer);
  return ()=>layers.delete(layer);
}
export function traceWorld(a,b,best=null){
  for(const layer of layers){
    const hit=layer.trace?.(a,b);
    if(hit&&(!best||hit.distanceToSquared(a)<best.distanceToSquared(a)))best=hit;
  }
  return best;
}
export function strikeWorld(p,radius,time,store,report){
  let count=0;
  for(const layer of layers)count+=Number(layer.strike?.(p,radius,time,store,report))||0;
  return count;
}
export function resetWorld(){
  for(const layer of layers)layer.reset?.();
}
