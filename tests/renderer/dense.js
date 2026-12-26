import {width,height,rocks,populate,flightPath,cull} from './dense-scene.js';
import {webgl} from './dense-gl.js';
import {webgpu} from './dense-gpu.js';

const options=new URLSearchParams(location.search);
const quick=options.has('quick'),timers=!options.has('wall');
const samples=quick?12:64,warmup=quick?4:12;
const status=document.querySelector('output'),report=document.querySelector('pre');
const gallery=document.querySelector('section'),again=document.querySelector('button');
const raf=()=>new Promise(requestAnimationFrame);
function percentile(data,p){
  if(!data.length)return null;
  return [...data].sort((a,b)=>a-b)[Math.ceil(p*data.length)-1];
}
function stats(times){return {p50:percentile(times,.5),p95:percentile(times,.95)}}

function validate(expected,actual,candidates,reference){
  const {items,pixels}=actual;
  if(!expected.length||items.length!==expected.length)throw Error('Visible instance count mismatch');
  const wanted=new Uint8Array(candidates.length/4);
  for(let i=3;i<expected.length;i+=4)wanted[expected[i]>>>6]=1;
  for(let i=0;i<items.length;i+=4){
    const id=items[i+3]>>>6;
    if(!wanted[id])throw Error('Wrong or duplicate object '+id);
    wanted[id]=0;
    for(let k=0;k<4;k++)if(items[i+k]!==candidates[4*id+k])throw Error('Corrupt instance '+id);
  }
  let filled=0,disagreement=0,diff=0;
  for(let i=0;i<pixels.length;i+=4){
    if(pixels[i+3])filled++;
    if(reference){
      if(pixels[i+3]!==reference[i+3])disagreement++;
      for(let c=i;c<i+3;c++)diff+=Math.abs(pixels[c]-reference[c]);
    }
  }
  const n=width*height,coverage=100*filled/n,maskError=100*disagreement/n,mae=diff/(3*n);
  if(coverage<.5||coverage>99.9)throw Error('Unexpected coverage '+coverage.toFixed(2)+'%');
  if(maskError>.25||mae>.8)throw Error('Image mismatch, mask '+maskError.toFixed(3)+'% MAE '+mae.toFixed(3));
  return {visible:items.length/4,coverage,maskError,mae};
}

function preview(pixels,caption){
  const fig=document.createElement('figure'),canvas=document.createElement('canvas');
  canvas.width=width;canvas.height=height;
  const frame=new ImageData(width,height);frame.data.set(pixels);
  for(let i=3;i<pixels.length;i+=4)frame.data[i]=255;
  canvas.getContext('2d').putImageData(frame,0,0);
  fig.append(canvas,caption);gallery.append(fig);
}

function row(result){
  const {count,api,visible,submit,gpu,wall,gpuSamples,checks}=result;
  const values=[submit.p50,submit.p95,gpu.p50,gpu.p95,wall.p50,wall.p95];
  const text=n=>String(n).padStart(9);
  const max=key=>Math.max(...checks.map(c=>c[key]));
  return String(count).padStart(7)+'   '+api.padEnd(8)+text(visible)+
    values.map(v=>text(v?.toFixed(2)??'n/a')).join('')+text(gpuSamples)+
    text(checks.at(-1).coverage.toFixed(2)+'%')+text(max('maskError').toFixed(3)+'%')+
    text(max('mae').toFixed(3))+'\n';
}

async function measure(mesh,count,path,result){
  const objects=populate(count),stages=[];
  try{
    for(const [name,create] of [['WebGL2',webgl],['WebGPU',webgpu]]){
      try{
        const engine=await create(mesh,objects,timers,samples);
        stages.push({engine,submit:[],wall:[],checks:[]});
      }catch(e){
        result.errors.push(name+' '+e.message);report.textContent+=name+' '+e.message+'\n';
        console.error(e);
      }
    }
    if(!stages.length)throw Error('No renderer available');
    for(let i=-warmup;i<samples;i++){
      await raf();
      const frame=path[i<0?i+warmup:i];
      for(const {engine,submit,wall} of stages){
        engine.poll();
        const start=performance.now();
        engine.draw(frame,i);
        const sent=performance.now();
        await engine.drain();
        const end=performance.now();
        if(i>=0){submit.push(sent-start);wall.push(end-start)}
      }
      stages.reverse();
    }
    for(const s of stages){
      s.engine.poll();s.gpu=await s.engine.gpuTimes();
    }
    // Reading the packed buffers and targets is deliberately outside the
    // measurements. GPU compaction can change draw order, but not membership.
    const expected=new Int32Array(objects.length);
    const totals=path.map(f=>cull(objects,f.planes,expected));
    for(const i of [0,Math.floor(samples/2),samples-1]){
      const size=cull(objects,path[i].planes,expected);
      let reference;
      for(const s of stages){
        s.engine.draw(path[i],-1);await s.engine.drain();
        const snapshot=await s.engine.read();
        const check=validate(expected.subarray(0,size*4),snapshot,objects,reference);
        reference??=snapshot.pixels;
        s.checks.push(check);
        if(i===samples-1&&count===524288)preview(snapshot.pixels,s.engine.name+' · '+check.visible.toLocaleString()+' visible rocks');
      }
    }
    for(const {engine,submit,wall,gpu,checks} of stages){
      const entry={count,api:engine.name,visible:percentile(totals,.5),submit:stats(submit),
        wall:stats(wall),gpu:stats(gpu),gpuSamples:gpu.length,checks};
      result.rows.push(entry);
      report.textContent+=row(entry);
    }
  }finally{for(const s of stages)s.engine.destroy()}
}

async function run(){
  again.disabled=true;gallery.replaceChildren();window.result=null;
  const result={width,height,samples,warmup,timers,rows:[],errors:[]};
  const line='  Rocks   API       Visible  CPU p50      p95  GPU p50      p95 Wall p50      p95    GPU n    Cover     Mask      MAE\n';
  report.textContent=line;
  try{
    const mesh=rocks(),path=flightPath(samples);
    for(const count of [32768,131072,524288]){
      status.textContent=count.toLocaleString()+' candidates · '+samples+' timed frames';
      await measure(mesh,count,path,result);
    }
    status.textContent=result.errors.length?'Incomplete comparison':'Complete · all visibility checks passed';
  }catch(e){
    result.errors.push(e.message);report.textContent+='Failed · '+e.message+'\n';
    status.textContent='Failed';console.error(e);
  }finally{window.result=result;again.disabled=false}
}
again.onclick=run;
run();
