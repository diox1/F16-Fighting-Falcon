import * as T from '../../dist/three.module.js';
import {createAirport} from '../../dist/airport.js';
import {createJet} from '../../dist/airframe.js';

// Freeze geometry once so the adapters measure draw submission and raster
// work. Flight dynamics, texture uploads and the production shaders are
// separately covered by tests/scenes.html.
function extract(object){
  const geo=object.geometry,attr=geo.attributes;
  if(!attr.position || !attr.normal)return;
  const count=object.isInstancedMesh?object.count:1,n=attr.position.count;
  if(count===0)return;
  const m=geo.index?.count||n;
  const positions=new Float32Array(count*n*3),normals=new Float32Array(count*n*3);
  const colors=new Float32Array(count*n*3),indices=new Uint32Array(count*m);
  const world=new T.Matrix4(),normal=new T.Matrix3(),p=new T.Vector3();
  const base=new T.Color(),tint=new T.Color();
  for(let i=0;i<count;i++){
    if(object.isInstancedMesh){
      object.getMatrixAt(i,world);world.premultiply(object.matrixWorld);
      object.getColorAt(i,base);
    }else{
      world.copy(object.matrixWorld);
      base.set(object.material.color??0x5a6166);
      if(object.material.transparent)base.setHex(0x426082);
    }
    normal.getNormalMatrix(world);
    for(let j=0;j<n;j++){
      const k=(n*i+j)*3;
      p.fromBufferAttribute(attr.position,j).applyMatrix4(world).toArray(positions,k);
      p.fromBufferAttribute(attr.normal,j).applyNormalMatrix(normal).toArray(normals,k);
      tint.copy(base);
      if(attr.color)tint.multiply(new T.Color().fromBufferAttribute(attr.color,j));
      tint.toArray(colors,k);
    }
    for(let j=0;j<m;j++)indices[i*m+j]=n*i+(geo.index?geo.index.array[j]:j);
  }
  return {positions,normals,colors,indices};
}

export function prepare(){
  const world=new T.Scene();
  createAirport(world);
  // Center origin at the aircraft to avoid camera-relative precision loss.
  world.children[0].position.set(-218,-24,-486);
  const jet=createJet(true);
  jet.update(.016,{time:2,speed:190,roll:-.3});
  jet.group.rotation.set(.05,-.28,.29);
  world.add(jet.group);
  world.updateMatrixWorld(true);
  const meshes=[];
  world.traverseVisible(obj=>{
    if(!obj.isMesh||obj.isSprite||obj.material.isShaderMaterial&&obj.material.transparent)return;
    const data=extract(obj);
    if(data)meshes.push(data);
  });
  const common=meshes.map((m,mesh)=>({mesh,offsets:new Float32Array(3)}));
  // The stress control keeps the same lights and triangles. Only submission
  // changes, from one instance stream to one draw per light.
  const marker=new T.Mesh(new T.BoxGeometry(.26,.42,.44),new T.MeshBasicMaterial({color:0xffbc45}));
  const mesh=meshes.push(extract(marker))-1;
  const offsets=new Float32Array(1536*3);
  for(let i=0;i<1536;i++)offsets.set([i%8*24-84,-23.7,64-4.4*Math.floor(i/8)],i*3);
  const packed=[...common,{mesh,offsets}];
  const split=[...common,...Array.from({length:1536},(_,i)=>({mesh,offsets:offsets.subarray(i*3,i*3+3)}))];
  const triangles=packed.reduce((n,b)=>n+meshes[b.mesh].indices.length*b.offsets.length/9,0);
  const camera=new T.PerspectiveCamera(46,16/9,.5,3000),vp=new T.Matrix4();
  const path=Array.from({length:96},(_,i)=>{
    const a=(i-48)*.009;
    camera.position.set(16*Math.sin(a),5.2+.6*Math.sin(a*5),16*Math.cos(a));
    camera.lookAt(0,.5,0);
    camera.updateMatrixWorld();
    return Float32Array.from(vp.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse).elements);
  });
  return {meshes,packed,split,triangles,path};
}
