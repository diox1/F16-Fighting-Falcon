import * as T from '../../dist/three.module.js';
import {createAtmosphere,weather,observerWeather} from '../../dist/atmosphere.js';

const gallery=document.querySelector('section'),status=document.querySelector('output'),log=document.querySelector('pre');
const renderer=new T.WebGLRenderer({powerPreference:'high-performance',antialias:true});
renderer.autoClear=false;renderer.info.autoReset=false;
const gl=renderer.getContext(),timer=gl.getExtension('EXT_disjoint_timer_query_webgl2');
const params=new URLSearchParams(location.search);
let gpu=null;
if(params.has('gpu')){
  try{gpu=await (await import('./compute-trial.js')).computeTrial(params.has('strata'))}
  catch(e){status.textContent=e.message;throw e}
}
const pair=[createAtmosphere(renderer),createAtmosphere(renderer)];
await Promise.all(pair.map(a=>a.ready));
const camera=new T.PerspectiveCamera(49,16/9,10,72000),empty=new T.Scene();
const raf=()=>new Promise(resolve=>requestAnimationFrame(resolve));
const ms=(a,p=.5)=>a.length?[...a].sort((x,y)=>x-y)[Math.ceil(p*a.length)-1].toFixed(2):'—';
const pending=[],pixel=new Uint8Array(4);
let active,target,started,query,draws;
const draw=renderer.render.bind(renderer);
renderer.render=(mesh,cam)=>{
  // With no elevation map there is no shaft pass. The depth-only scene
  // precedes our two timed alternatives. Omit the final sky composite.
  if(mesh===empty){draw(mesh,cam);return}
  if(!renderer.getRenderTarget()){
    if(query)gl.endQuery(timer.TIME_ELAPSED_EXT);
    active.cpu.push(performance.now()-started);
    active.draws=draws;return;
  }
  if(draws++===0){
    query=timer?gl.createQuery():null;
    if(query){
      gl.beginQuery(timer.TIME_ELAPSED_EXT,query);
      pending.push({query,active});
    }
    started=performance.now();
  }
  draw(mesh,cam);
  target=renderer.getRenderTarget();
};
function collect(){
  if(!timer||!pending.length)return;
  const disjoint=gl.getParameter(timer.GPU_DISJOINT_EXT);
  while(pending.length&&(disjoint||gl.getQueryParameter(pending[0].query,gl.QUERY_RESULT_AVAILABLE))){
    const {query,active}=pending.shift();
    if(!disjoint)active.gpu.push(gl.getQueryParameter(query,gl.QUERY_RESULT)*1e-6);
    gl.deleteQuery(query);
  }
}
function sample(name,mode,bytes){
  const {width,height}=target;
  if(!bytes){
    bytes=new Uint8Array(width*height*4);
    renderer.readRenderTargetPixels(target,0,0,width,height,bytes);
  }
  const image=new ImageData(width,height),canvas=document.createElement('canvas'),fig=document.createElement('figure');
  canvas.width=width;canvas.height=height;
  for(let i=0;i<bytes.length;i+=4){
    const j=(height-1-Math.floor(i/4/width))*width*4+i%(width*4);
    const a=1-bytes[i+3]/255;
    for(let k=0;k<3;k++)image.data[j+k]=255*Math.sqrt(2*bytes[i+k]/255+[.123,.266,.45][k]*a);
    image.data[j+3]=255;
  }
  canvas.getContext('2d').putImageData(image,0,0);
  fig.append(canvas,name+' · '+mode);gallery.append(fig);
  return bytes;
}
log.textContent='Cloud buffer  Weather  Mode        Draws   GPU p50   GPU p90   JS p50    MAE\n';
for(const [width,q] of [[1280,0],[1920,1],[2560,2]])for(const storm of [true,false]){
  if(params.has('high')&&q!==2)continue;
  const name=storm?'Storm':'Fair';
  status.textContent='Q'+q+' · '+name;
  pair.forEach(a=>a.resize(width,width*9/16,q));
  camera.position.set(...(storm?[-2350,10400,840]:[-1250,3880,1400]));
  camera.rotation.set((storm?-16:8)*Math.PI/180,-(storm?30:32)*Math.PI/180,0,'YXZ');
  const w=observerWeather(weather(storm?2:0),camera.position.y);
  const f={speed:storm?420:230,boomAge:10,throttle:0,burner:0,impact:0};
  const runs=(gpu?['Full','Adaptive',params.has('strata')?'GPU strata':'GPU compute']:['Full','Adaptive']).map(mode=>({mode,gpu:[],cpu:[],draws:0}));
  if(gpu){
    const cloudWidth=[590,1130,1860][q];
    await gpu.resize(cloudWidth,Math.floor(cloudWidth*9/16),width,width*9/16);
  }
  for(let i=0;i<96;i++){
    await raf();collect();camera.translateZ(-f.speed/60);
    const order=gpu?[0,1,2]:[0,1];
    if(i%2)order.reverse();
    if(params.has('roll'))camera.rotation.z=1.2*Math.sin(i*.043);
    for(const n of order){
      active=i<16?{gpu:[],cpu:[]}:runs[n];draws=0;
      if(n===2){
        await gpu.render(camera,9+i/60,w,[24,42,73][q],active);
        active.draws='2c';
        if(i===95)runs[n].bytes=sample(name,runs[n].mode,await gpu.read());
        continue;
      }
      pair[n].render(empty,camera,9+i/60,w,0,f,false,false,null,1,n===1);
      // Force independent completions. Some drivers coalesce both passes
      // into one submission and report its duration for both timer queries.
      renderer.readRenderTargetPixels(target,0,0,1,1,pixel);
      if(i===95)runs[n].bytes=sample(name,runs[n].mode);
    }
  }
  for(let i=0;pending.length&&i<12;i++){await raf();collect()}
  for(const {mode,draws,gpu,cpu,bytes} of runs){
    if(bytes.length!==runs[0].bytes.length||!bytes.some((v,k)=>k%4===3&&v>0))throw Error('Invalid image');
    let e=0;
    for(let i=0;i<bytes.length;i++)e+=Math.abs(bytes[i]-runs[0].bytes[i]);
    const size=target.width+'×'+target.height;
    log.textContent+=size.padEnd(14)+name.padEnd(9)+mode.padEnd(13)+draws+
      [ms(gpu),ms(gpu,.9),ms(cpu),(e/bytes.length).toFixed(2)].map(v=>v.padStart(10)).join('')+'\n';
  }
}
gpu?.destroy();status.textContent='Complete';
