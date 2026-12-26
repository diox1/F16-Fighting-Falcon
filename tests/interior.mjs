import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from '../dist/three.module.js';
import {createInterior} from '../dist/interior.js';

// Exercise the actual geometry while suppressing label rasterisation.
const original=globalThis.document,ctx=new Proxy({},{get:(o,k)=>o[k]??(()=>{})});
globalThis.document={createElement:()=>({getContext:()=>ctx})};
let rig;
try{rig=createInterior(true)}
finally{if(original)globalThis.document=original;else delete globalThis.document}
const {group,update}=rig,get=name=>group.getObjectByName(name);

test('wrists follow both controls and the thumb reaches the release button',()=>{
  const m={id:5,phase:1,aim:1,target:{}};
  for(let i=0;i<=120;i++){
    const u=i/120,t=u*4*Math.PI;
    if(i===84)m.shots=1;
    update(1/60,{time:t,lever:Math.min(u*1.15,1),burner:Math.max(0,(u-.85)/.15),
      roll:Math.sin(t),pitch:Math.cos(t),g:3+6*Math.sin(t)},m);
    group.updateMatrixWorld(true);
    for(const [side,grip,at] of [['Left','Throttle gate',[-14,194,65]],['Right','Right side stick',[36,65,68]]]){
      const wrist=new T.Vector3(...at).applyMatrix4(get(grip).matrix);
      const cuff=new T.Vector3(0,0,-216).applyMatrix4(get(side+' sleeve').matrix);
      assert.ok(wrist.distanceTo(cuff)<.01);
    }
    if(i===82||i===92){
      const thumb=get('Right thumb • leather'),p=new T.Vector3(),button=new T.Vector3(-27.92,151.21,-18.4);
      let gap=Infinity;
      for(let j=0;j<thumb.geometry.attributes.position.count;j++)
        gap=Math.min(gap,thumb.getVertexPosition(j,p).distanceTo(button));
      assert.ok(i===82?gap>4:gap<1);
    }
  }
});

test('forward cockpit skips only clipped triangles, restoring all shadow casters',()=>{
  group.updateMatrixWorld(true);
  for(const [fov,pitch,yaw,offset] of [[60,-.103,0,0],[60,-.18,.034,-.02],[32,0,0,.016],
    [60,-.81,1.13,0],[60,-.82,-1.24,-.03],[97,-.59,0,0]]){
    const cam=new T.PerspectiveCamera(fov,16/9,.014,4);
    cam.rotation.set(pitch,yaw,0,'YXZ');cam.position.y=offset;cam.updateMatrixWorld();
    const clip=new T.Matrix4().multiplyMatrices(cam.projectionMatrix,cam.matrixWorldInverse);
    let saved=0,eligible=0;
    group.traverse(o=>{
      if(!o.isMesh||!Number.isFinite(o.geometry.drawRange.count))return;
      const g=o.geometry,full=g.drawRange.count,ix=g.index.array;
      eligible+=full/3;
      o.onBeforeRender(null,null,cam);
      const {start,count}=g.drawRange;
      o.onAfterRender();
      assert.deepEqual(g.drawRange,{start:0,count:full});
      if(count===full)return;
      saved+=(full-count)/3;
      const frustum=new T.Frustum().setFromProjectionMatrix(clip.clone().multiply(o.matrixWorld));
      const sides=new Uint8Array(g.attributes.position.count),p=new T.Vector3();
      for(let j=0;j<sides.length;j++){
        p.fromBufferAttribute(g.attributes.position,j);
        for(let k=0;k<6;k++)if(frustum.planes[k].distanceToPoint(p)<0)sides[j]|=1<<k;
      }
      let j=start;
      for(let i=0;i<full;i+=3){
        if(j<start+count&&ix[j]===ix[i]&&ix[j+1]===ix[i+1]&&ix[j+2]===ix[i+2])j+=3;
        else assert.ok(sides[ix[i]]&sides[ix[i+1]]&sides[ix[i+2]],o.name+' lost a visible triangle');
      }
      assert.equal(j,start+count);
    });
    // Flat tailoring removes thousands of permanently hidden triangles.
    // Keep the forward-view draw budget independent of garment detail.
    if(pitch===-.103)assert.ok(saved>eligible*.8&&eligible-saved<30000);
    if(pitch<-.5)assert.equal(saved,0);
  }
});

test('the suit, cuffs, palms and moving thumb share a flat print over the original fabric grain',()=>{
  const suit=get('Flight suit • seat'),print=suit.material.map;
  assert.ok(print.isCanvasTexture&&print.channel===1);
  for(const name of ['Flight suit • seat','Right thumb • leather','Right side stick • leather',
    'Throttle gate • leather','Left sleeve • seat','Right sleeve • seat','Left shoulder • seat','Right shoulder • seat']){
    const {geometry:g,material:m}=get(name),{position,uv,uv1}=g.attributes;
    assert.equal(m.map,print);
    assert.ok(m.bumpMap!==print&&m.bumpMap.channel===0);
    assert.equal(uv1.count,position.count);
    assert.equal(uv.count,position.count);
    let mapped=0;
    for(let i=0;i<uv1.count;i++){
      const x=uv1.getX(i),y=uv1.getY(i);
      assert.ok(x>=0&&x<=1&&y>=0&&y<=1,name);
      if(y<.99)mapped++;
    }
    assert.ok(mapped>position.count*.65,name);
  }
});
