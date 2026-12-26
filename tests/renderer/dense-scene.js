import * as T from '../../dist/three.module.js';
import {createForest} from '../../dist/forest.js';

export const width=1280,height=720;
export const background=[.11,.164,.221,0];

// Exercise the production river talus topology. Keep these synthetic slopes
// and the simple shading identical across APIs to isolate visibility cost.
export function rocks(){
  const forest=new T.Scene();
  createForest(forest,{},'',null);
  const g=forest.getObjectByName('River talus')?.geometry;
  if(!g?.index)throw Error('Missing indexed river talus in forest.js');
  return {vertices:g.attributes.position.array,indices:Uint32Array.from(g.index.array)};
}

// Positions and scale in quarter metres. Pack a stable object ID into the
// remaining bits so verification can tolerate unordered compute output.
export function populate(count){
  const objects=new Int32Array(count*4);
  let seed=729144;
  const rand=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
  for(let i=0;i<count;i++){
    const x=rand()*2688-1344,z=rand()*2688-1344;
    const bank=Math.abs(x-180*Math.sin(z*.0041));
    const y=2+.22*bank+25*Math.sin(x*.017+z*.012)+10*Math.sin(z*.049-x*.024);
    objects[4*i]=Math.round(x*4);
    objects[4*i+1]=Math.round(y*4);
    objects[4*i+2]=Math.round(z*4);
    objects[4*i+3]=(i<<6)|(8+Math.floor(32*rand()));
  }
  return objects;
}

export function flightPath(length){
  const cam=new T.PerspectiveCamera(51,width/height,1,1260);
  const frustum=new T.Frustum(),vp=new T.Matrix4();
  return Array.from({length},(_,i)=>{
    const t=i/(length-1);
    cam.position.set(72*Math.sin(t*5),107+18*Math.sin(t*5),206-451*t);
    cam.rotation.set(-.17-.09*Math.cos(t*5),.64*Math.sin(t*5-.7),.23*Math.cos(t*5),'YXZ');
    cam.updateMatrixWorld();
    vp.multiplyMatrices(cam.projectionMatrix,cam.matrixWorldInverse);
    frustum.setFromProjectionMatrix(vp);
    const uniform=new ArrayBuffer(160);
    const matrix=new Float32Array(uniform,0,16),planes=new Int32Array(uniform,64);
    matrix.set(vp.elements);
    // Quantized planes avoid classification differences at the edges of
    // the frustum. Even the extreme dot products fit in signed 32 bits.
    frustum.planes.forEach(({normal:n,constant:d},j)=>{
      planes.set([Math.round(n.x*16384),Math.round(n.y*16384),
        Math.round(n.z*16384),Math.round(d*65536)],j*4);
    });
    return {uniform,matrix,planes};
  });
}

export function cull(objects,planes,output){
  let n=0;
  object:for(let i=0;i<objects.length;i+=4){
    const x=objects[i],y=objects[i+1],z=objects[i+2],data=objects[i+3];
    // The longest diagonal of the slab fits a sphere of radius 2.25*scale.
    const radius=(data&63)*36864;
    for(let p=0;p<24;p+=4){
      if(x*planes[p]+y*planes[p+1]+z*planes[p+2]+planes[p+3]<-radius)continue object;
    }
    output[n++]=x;output[n++]=y;output[n++]=z;output[n++]=data;
  }
  return n/4;
}
