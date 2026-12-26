import {prepare} from './scene.js';
import {raw,three} from './gl.js';
import {create as webgpu,createBundle as bundle} from './webgpu.js';
const all={three,raw,playcanvas:async(...args)=>(await import('./playcanvas/index.js')).create(...args),webgpu,bundle};
const output=document.querySelector('output'),log=document.querySelector('pre'),info=document.querySelector('#info');
const buttons=[...document.querySelectorAll('button')],strip=document.querySelector('section');
const frame=()=>new Promise(resolve=>requestAnimationFrame(resolve));
const params=new URLSearchParams(location.search),timers=params.has('timers');
const quantile=(a,q=.5)=>a.length?[...a].sort((a,b)=>a-b)[Math.ceil(q*a.length)-1].toFixed(3):'—';
function thumbnail(canvas,name,show){
  const figure=document.createElement('figure'),view=document.createElement('canvas');
  view.width=320;view.height=180;
  const ctx=view.getContext('2d');
  ctx.drawImage(canvas,0,0,320,180);
  const pixels=ctx.getImageData(0,0,320,180).data;
  if(show){
    figure.append(view,name);
    strip.append(figure);
  }
  return pixels;
}
function error(pixels,ref){
  let err=0,range=0;
  for(let i=0;i<pixels.length;i+=4){
    range=Math.max(range,pixels[i]);
    for(let j=i;j<i+3;j++)err+=Math.abs(pixels[j]-ref[j]);
  }
  if(range<48)throw new Error('Blank image');
  return (err/(pixels.length*.75)).toFixed(3);
}
const scene=prepare();
const {meshes,packed,split,triangles,path}=scene;
const label=triangles.toLocaleString()+' triangles · '+packed.length+' / '+split.length+' draws';
output.textContent=label+' · Ready';
async function measure(key,width,list,reference,show){
  const canvas=document.createElement('canvas');
  canvas.width=width;canvas.height=width*9/16;
  const renderer=await all[key](canvas,{meshes,batches:list,timers});
  try{
    const isGL=key!=='webgpu'&&key!=='bundle';
    const gl=isGL?canvas.getContext('webgl2'):null;
    const ext=timers&&gl?.getExtension('EXT_disjoint_timer_query_webgl2');
    renderer.draw(path[48]);
    const pixels=thumbnail(canvas,renderer.name,show);
    reference.pixels??=pixels;
    const match=error(pixels,reference.pixels);
    await renderer.drain();
    if(+match>2)throw Error('Image mismatch, mean absolute error '+match);
    const cpu=[],queue=[],gpu=[];
    if(show)info.textContent+=key+' '+JSON.stringify({...renderer.info,timerGL:!!ext})+'\n';
    // Two warmup groups then ten independent batches of eight frames. A
    // single drain prevents an indefinitely growing GPU queue. RAF is
    // outside both clocks, and lets GL expose completed timer queries.
    for(let j=0;j<12;j++){
      await frame();
      const query=ext&&gl.createQuery();
      const start=performance.now();
      for(let k=0;k<8;k++){
        if(query&&k===7)gl.beginQuery(ext.TIME_ELAPSED_EXT,query);
        renderer.draw(path[j*8+k]);
        if(query&&k===7)gl.endQuery(ext.TIME_ELAPSED_EXT);
      }
      const end=performance.now();
      const ms=await renderer.drain();
      const done=performance.now();
      if(j>=2){
        cpu.push((end-start)/8);queue.push((done-start)/8);
        if(ms>0)gpu.push(ms);
      }
      if(query){
        await frame();
        if(j>=2&&gl.getQueryParameter(query,gl.QUERY_RESULT_AVAILABLE)&&!gl.getParameter(ext.GPU_DISJOINT_EXT))
          gpu.push(gl.getQueryParameter(query,gl.QUERY_RESULT)*1e-6);
        gl.deleteQuery(query);
      }
    }
    return [renderer.name.padEnd(16),width,list.length,...[quantile(cpu),quantile(queue),quantile(queue,.9),quantile(gpu),match].map(x=>x.padStart(8))].map((s,i)=>i===2?String(s).padStart(5):s).join(' ');
  }finally{renderer.destroy()}
}

async function run(reverse=false){
  buttons.forEach(b=>b.disabled=true);
  log.textContent='Renderer         Width Draws   Submit    Queue      P90      GPU    Error\n';
  info.textContent=navigator.userAgent+' · isolated '+crossOriginIsolated+'\n';
  strip.replaceChildren();
  const names=Object.keys(all);
  if(reverse)names.reverse();
  const cases=[[1280,packed],[1280,split],[2560,packed],[3840,packed]];
  for(const [width,list] of cases){
    const ref={};
    for(const key of names){
      output.textContent=label+' · '+width+' × '+width*9/16+' · '+key;
      await frame();
      try{log.textContent+=await measure(key,width,list,ref,list===packed&&width===1280)+'\n'}
      catch(e){log.textContent+=key+' '+e.message+'\n';console.error(e)}
    }
  }
  buttons.forEach(b=>b.disabled=false);output.textContent=label+' · Complete';
}
buttons[0].onclick=()=>run();
buttons[1].onclick=()=>run(true);
if(params.has('run'))run(params.has('reverse'));
