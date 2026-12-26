// Offline traces. Observe the boxes that actually reach forest.js's frustum
// tests. Collect the two tiers in their original order, including cache misses.
import {readFile,writeFile} from 'node:fs/promises';
import {gzipSync} from 'node:zlib';
import assert from 'node:assert/strict';
import * as T from '../../../dist/three.module.js';
import {createTerrain,ground} from '../../../dist/terrain.js';
import {along} from '../../../dist/pass.js';
import {cascades} from '../../../dist/cascades.js';
import {fronts} from '../../../dist/atmosphere.js';

const scene=new T.Scene(),camera=new T.PerspectiveCamera(49,16/9,1.2,72000);
const fetch=globalThis.fetch;
globalThis.fetch=async url=>new Response(await readFile(url));
const terrain=createTerrain(scene);
try{await terrain.ready}finally{globalThis.fetch=fetch}
cascades(scene,ground,null);

const traces=[],original=T.Frustum.prototype.intersectsBox;
const span=144,groveSpan=3*span,pad=39;
const canopy=scene.children.find(o=>o.material?.defines?.CANOPY)?.material.uniforms.rangeM;
const groves=scene.children.find(o=>o.material?.defines?.GROVES)?.material.uniforms.rangeM;
assert.ok(canopy&&groves,'Missing forest visibility tiers');
let coarseBox;
for(const quality of ['Performance','Balanced','High']){
  const frames=[],tiles=[],ids=new Map();
  let frame,inner,outer;
  T.Frustum.prototype.intersectsBox=function(box){
    const visible=original.call(this,box);
    const {min,max}=box,width=max.x-min.x;
    // Both distant tests span 510 m. Only a cache miss reuses the full
    // 0–1140 m survey box. Identify that object in the warmup frames.
    if(width===span+2*pad||min.y===0&&max.y===1140)coarseBox??=box;
    if(!frame)return visible;
    const coarse=box===coarseBox,distant=width===groveSpan+2*pad;
    assert.ok(distant||(coarse?width===span+2*pad:width===span+24||width===span+66),'update forest tier widths');
    if(coarse)assert.ok(min.y===0&&max.y===1140,'update forest cache bounds');
    const close=distant&&!coarse?inner*.5-groveSpan*1.5:-1,far=distant?outer:inner;
    const tile=[...min.toArray(),...max.toArray(),coarse?-2:close<0?-1:close**2,far**2];
    const key=tile.join(',');
    if(!ids.has(key)){ids.set(key,tiles.length);tiles.push(tile)}
    const d=visible?box.distanceToPoint(camera.position):Infinity;
    if((coarse?d<=far:d<far)&&d>close)frame.hits.push(frame.ids.length);
    frame.ids.push(ids.get(key));
    frame.camera??=[...camera.position.toArray(),...this.planes.flatMap(p=>[...p.normal.toArray(),p.constant])];
    return visible;
  };
  try{
    // A 226 m/s coastal departure and a low, banked 161 m/s canyon pass.
    // Warm the terrain caches for each view, then trace at 60 Hz.
    for(const gorge of [false,true])for(let i=-1;i<30;i++){
      const t=i/60;
      if(gorge){
        const s=3590+161*t;
        camera.position.copy(along(s));camera.lookAt(along(s+420));
        camera.rotateZ(.33+t*.28);
      }else{
        camera.position.set(0,1050,5600-226*t);
        camera.rotation.set(-.145,-.077,0,'YXZ');
      }
      camera.updateMatrixWorld();
      frame=i<0?null:{ids:[],hits:[]};
      terrain.update(camera,t,fronts[0],traces.length);
      // Read the live radii after each cache warmup, when both tier
      // uniforms are set for the selected quality.
      if(!frame){
        inner=canopy.value;outer=groves.value;
        assert.ok(coarseBox&&inner>0&&outer>inner,'forest did not initialize');
      }
      if(frame)frames.push(frame);
    }
  }finally{T.Frustum.prototype.intersectsBox=original}
  assert.ok(frames.every(f=>f.camera.length===27&&f.ids.length));
  console.log(quality,inner,outer,'radii',tiles.length,'distinct boxes',frames.reduce((n,f)=>n+f.ids.length,0),'tests');
  traces.push({quality,tiles,frames});
}
await writeFile(new URL('traces.bin',import.meta.url),gzipSync(JSON.stringify(traces),{level:9}));
