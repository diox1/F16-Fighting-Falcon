import * as T from '../../dist/three.module.js';
import {volume,weather,observerWeather} from '../../dist/atmosphere.js';
import {create as gl} from './cloud-gl.js';
import {create as gpu} from './cloud-wgpu.js';
const status=document.querySelector('output'),table=document.querySelector('pre');
const gallery=document.querySelector('section'),again=document.querySelector('button');
import {transform} from './skip.js';
const untrimmed=(...args)=>gl(...args,transform);
const baseline=new URLSearchParams(location.search).has('skip');
const timers=!new URLSearchParams(location.search).has('wall');
const noise=volume(),raf=()=>new Promise(resolve=>requestAnimationFrame(resolve));
const median=(values,q=.5)=>values.length?[...values].sort((a,b)=>a-b)[Math.ceil(q*values.length)-1].toFixed(2):'n/a';
function frames(storm,steps){
  const camera=new T.PerspectiveCamera(49,16/9,10,72000);
  camera.position.set(...(storm?[-2350,10400,840]:[-1250,3880,1400]));
  camera.rotation.set((storm?-16:8)*Math.PI/180,-(storm?30:32)*Math.PI/180,0,'YXZ');
  camera.updateMatrixWorld();
  const rayMatrix=Float32Array.from(new T.Matrix4().extractRotation(camera.matrixWorld).multiply(camera.projectionMatrixInverse).elements);
  const w=observerWeather(weather(storm?2:0),camera.position.y);
  return Array.from({length:96},(_,i)=>{
    camera.translateZ(-(storm?420:230)/60);
    return {rayMatrix,eye:camera.position.toArray(),sun:w.sun.toArray(),sunlight:w.sunlight.toArray(),haze:w.haze.toArray(),ambient:w.ambient.toArray(),
      storm:w.storm,deckStorm:w.deckStorm??w.storm,cloud:w.cloud,base:w.base,gold:w.gold,flash:0,
      clock:9+i/60,frameOffset:i*.61803399%1,steps};
  });
}
function compare(a,b){
  if(a.length!==b.length)throw Error('Mismatched readbacks');
  let err=0,opaque=0,bad=0;
  for(let i=0;i<a.length;i++){
    const diff=Math.abs(a[i]-b[i]);
    err+=diff;
    if(diff>12)bad++;
    if(i%4===3)opaque+=a[i];
  }
  if(opaque<.01*a.length*255/4)throw Error('Empty cloud layer');
  return [(err/a.length).toFixed(3),(bad*100/a.length).toFixed(2)+'%',(100*opaque/(255*a.length/4)).toFixed(0)+'%'];
}
function preview(pixels,width,height,title){
  const image=new ImageData(width,height),fig=document.createElement('figure'),canvas=document.createElement('canvas');
  canvas.width=width;canvas.height=height;
  for(let i=0;i<pixels.length;i+=4){
    const sky=1-pixels[i+3]/255;
    for(let k=0;k<3;k++)image.data[i+k]=255*Math.sqrt(2*pixels[i+k]/255+[.13,.27,.45][k]*sky);
    image.data[i+3]=255;
  }
  canvas.getContext('2d').putImageData(image,0,0);
  fig.append(canvas,title);gallery.append(fig);
}
async function run(){
  again.disabled=true;gallery.replaceChildren();
  table.textContent='View       API      Width Steps   GPU p50   Wall p50   Wall p90    MAE   >12/255   Cover\n';
  for(const [width,steps] of [[1130,42],[1860,73]])for(const storm of [true,false]){
    const name=storm?'Storm':'Fair';
    const height=Math.floor(width*9/16),path=frames(storm,steps);
    const adapters=[];
    for(const [key,create] of [['WebGL2',gl],baseline?['Uncut',untrimmed]:['WebGPU',gpu]]){
      try{adapters.push({key,engine:await create(width,height,noise,timers),wall:[],device:[]})}
      catch(e){table.textContent+=key+' '+e.message+'\n';console.error(e)}
    }
    status.textContent=name+' · '+width+' × '+height+' · paired passes';
    try{
      // Alternate order and complete each pass so a tile-based GPU cannot
      // skip fragments hidden by a later draw into the same target.
      for(let i=0;i<path.length;i++){
        await raf();
        for(const {engine,wall,device} of adapters){
          const start=performance.now();
          engine.draw(path[i]);
          const elapsed=await engine.drain();
          if(i>=16){
            wall.push(performance.now()-start);
            if(elapsed>0)device.push(elapsed);
          }
        }
        adapters.reverse();
      }
      let reference;
      for(const {key,engine,wall,device} of adapters){
        const pixels=await engine.read();
        reference??=pixels;
        const [mae,excess,cover]=compare(pixels,reference);
        if(+mae>2)throw Error("Image mismatch");
        if(steps===73)preview(pixels,width,height,name+' · '+key);
        table.textContent+=name.padEnd(11)+key.padEnd(9)+width+'    '+steps+
          [median(device),median(wall),median(wall,.9),mae,excess,cover].map((v,i)=>v.padStart([10,11,11,7,10,8][i])).join('')+'\n';
      }
    }catch(e){table.textContent+=e.message+'\n';console.error(e)}
    finally{adapters.forEach(({engine})=>engine.destroy())}
  }
  status.textContent='Complete';again.disabled=false;
}
again.onclick=run;
run();
