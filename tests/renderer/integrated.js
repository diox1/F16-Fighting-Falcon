import {weather,observerWeather,volume} from '../../dist/atmosphere.js';
import {populate,rocks,cull} from './dense-scene.js';
import {createCloudLayer,createCloudPipelines} from './sky-compute.js';
import {createGround,flight,compositor} from './integrated.scene.js';
import {createAircraft} from './integrated.jet.js';
import {createMountains} from './integrated.mountains.js';

const settings=new URLSearchParams(location.search);
const hd=settings.has('hd'),uhd=settings.has('uhd'),long=settings.has('long'),quick=settings.has('quick');
const [width,height,cw,ch,steps]=hd?[1280,720,1130,635,42]:uhd?[3840,2160,1860,1046,73]:[2560,1440,1860,1046,73];
const count=524288,samples=quick?12:long?240:64,warmup=quick?4:12;
const canvas=document.querySelector('canvas'),button=document.querySelector('button');
const status=document.querySelector('output'),report=document.querySelector('pre');
const raf=()=>new Promise(requestAnimationFrame);
const format='rgba8unorm',depthFormat='depth24plus';
const info=width+' × '+height+' display   ·   '+cw+' × '+ch+' resolve   ·   '+
  Math.ceil(cw/2)+' × '+Math.ceil(ch/2)+' traces   ·   '+steps+' max step budget, stratified';
let release;

function summary(values){
  const sorted=[...values].sort((a,b)=>a-b);
  const p=q=>sorted[Math.ceil(q*sorted.length)-1]??null;
  return {p50:p(.50),p95:p(.95),n:values.length};
}

// Eight queries cover four passes. Resolve only after the last measured
// frame. Inter-pass barriers and indirect draw validation enter the total.
function instrument(device,timed){
  const count=samples*8,bytes=count*8;
  const querySet=timed?device.createQuerySet({type:'timestamp',count}):null;
  function writes(frame,index){
    if(!timed||frame<0)return undefined;
    const begin=frame*8+index*2;
    return {querySet,beginningOfPassWriteIndex:begin,endOfPassWriteIndex:begin+1};
  }
  async function collect(){
    if(!timed)return {};
    const U=GPUBufferUsage;
    const resolve=device.createBuffer({size:bytes,usage:U.QUERY_RESOLVE|U.COPY_SRC});
    const read=device.createBuffer({size:bytes,usage:U.MAP_READ|U.COPY_DST});
    const encoder=device.createCommandEncoder();
    encoder.resolveQuerySet(querySet,0,count,resolve,0);
    encoder.copyBufferToBuffer(resolve,0,read,0,bytes);
    device.queue.submit([encoder.finish()]);
    try{
      await read.mapAsync(GPUMapMode.READ);
      const stamps=new BigUint64Array(read.getMappedRange());
      function duration(a,b){
        const ms=[];
        for(let i=0;i<count;i+=8){
          const dt=stamps[i+b]-stamps[i+a];
          if(dt>=0n)ms.push(Number(dt)*1e-6);
        }
        return summary(ms);
      }
      return {cull:duration(0,1),objects:duration(2,3),sky:duration(4,5),
        composite:duration(6,7),gpu:duration(0,7)};
    }finally{read.destroy();resolve.destroy();querySet.destroy()}
  }
  return {writes,collect};
}

// A separate replay frame copies the actual presentation texture, opaque
// color IDs and cloud opacity. This also checks occlusion before compositing.
function capture(device,encoder,solid,clouds,screen,args){
  const rgba=4*width*height,pitch=Math.ceil(4*cw/256)*256,offset=2*rgba+ch*pitch;
  const read=device.createBuffer({size:offset+4,usage:GPUBufferUsage.MAP_READ|GPUBufferUsage.COPY_DST});
  for(const [texture,base] of [[solid,0],[screen,rgba]]){
    encoder.copyTextureToBuffer({texture},{buffer:read,offset:base,bytesPerRow:4*width},[width,height]);
  }
  encoder.copyTextureToBuffer({texture:clouds},{buffer:read,offset:2*rgba,bytesPerRow:pitch},[cw,ch]);
  encoder.copyBufferToBuffer(args,4,read,offset,4);
  return async expected=>{
    try{
      await read.mapAsync(GPUMapMode.READ);
      const data=read.getMappedRange(),n=width*height;
      const pixels=new Uint8Array(data),visible=new Uint32Array(data,offset,1)[0];
      let jet=0,stone=0,mountains=0,cloud=0,bleed=0,background=0,peak=0,floor=255;
      for(let y=0;y<height;y++)for(let x=0;x<width;x++){
        const index=4*(y*width+x),mask=pixels[index+3];
        const alpha=pixels[2*rgba+Math.floor((y+.5)*ch/height)*pitch+4*Math.floor((x+.5)*cw/width)+3];
        const luma=(pixels[index+rgba]+2*pixels[index+rgba+1]+pixels[index+rgba+2])*.25;
        peak=Math.max(peak,luma);floor=Math.min(floor,luma);
        if(mask>240)stone++;
        else if(mask>160)mountains++;
        else if(mask>0){jet++;bleed+=alpha}
        else{background++;if(alpha>=26)cloud++}
      }
      const percent=k=>Math.round(k*1e4/n)/100;
      const qa={visible,rocks:percent(stone),mountains:percent(mountains),jet:percent(jet),
        sky:percent(background),clouds:percent(cloud),jetCloudOpacity:bleed/(255*jet),contrast:peak-floor};
      if(visible!==expected)throw Error('GPU selected '+visible+' rocks, expected '+expected);
      if(stone<.03*n||jet<.002*n||mountains<.002*n||cloud<.005*n||background<.07*n||
        qa.jetCloudOpacity>.025||qa.contrast<49)throw Error('Insufficient coverage or failed depth test '+JSON.stringify(qa));
      return qa;
    }finally{read.destroy()}
  };
}

function show(result){
  const {qa,timings}=result;
  const lines=[info,count.toLocaleString()+' candidates   ·   '+result.triangles.toLocaleString()+' aircraft triangles',
    result.mountainTriangles.toLocaleString()+' mountain triangles in the image check',
    warmup+' warmup frames   ·   '+samples+' measured frames   ·   times in ms','',
    'Stage                            p50       p95      n'];
  const ms=n=>(n==null?'n/a':n.toFixed(2)).padStart(10);
  for(const [stage,name] of Object.entries({cull:'GPU frustum culling',objects:'GPU opaque geometry',
    sky:'GPU clouds and history',composite:'GPU canvas composition',gpu:'GPU full frame',
    submit:'CPU through submit',wall:'Wall through GPU wait'})){
    const stat=timings[stage];
    lines.push(name.padEnd(26)+ms(stat?.p50)+ms(stat?.p95)+String(stat?.n??0).padStart(7));
  }
  lines.push('',qa.visible.toLocaleString()+' accepted rocks, verified against CPU frustum tests.',
    'Canvas coverage   ·   Rocks '+qa.rocks+'%   Mountains '+qa.mountains+'%   Jet '+qa.jet+'%   Sky '+qa.sky+'%',
    'Cloud opacity ≥ 10% over '+qa.clouds+'% of the canvas in open sky.',
    'Mean cloud opacity over the near aircraft before composition '+(qa.jetCloudOpacity*100).toFixed(3)+'%.');
  if(!result.timed)lines.push('GPU timestamps unavailable or disabled.');
  report.textContent=lines.join('\n');
}

async function run(){
  button.disabled=true;window.result=null;release?.();release=null;
  status.textContent='Loading WebGPU';report.textContent=info;
  const result={width,height,cw,ch,steps,stratified:true,count,warmup,samples};
  try{
    const adapter=await navigator.gpu?.requestAdapter({powerPreference:'high-performance'});
    if(!adapter)throw Error('WebGPU unavailable');
    const timed=result.timed=!settings.has('wall')&&adapter.features.has('timestamp-query');
    const device=await adapter.requestDevice({requiredFeatures:timed?['timestamp-query']:[]});
    let failure,closed=false;
    device.addEventListener('uncapturederror',e=>{failure=e.error});
    device.lost.then(e=>{if(!closed)failure=Error('Device lost '+e.message)});
    canvas.width=width;canvas.height=height;
    const context=canvas.getContext('webgpu');
    let disposeMountains;
    release=()=>{closed=true;disposeMountains?.();context?.unconfigure();device.destroy()};
    if(!context)throw Error('WebGPU canvas unavailable');
    const T=GPUTextureUsage,queue=device.queue;
    device.pushErrorScope('validation');
    context.configure({device,format,alphaMode:'opaque',usage:T.RENDER_ATTACHMENT|T.COPY_SRC});
    const depth=device.createTexture({format:depthFormat,size:[width,height],usage:T.RENDER_ATTACHMENT|T.TEXTURE_BINDING});
    const opaque=device.createTexture({format,size:[width,height],usage:T.RENDER_ATTACHMENT|T.TEXTURE_BINDING|T.COPY_SRC});
    const depthView=depth.createView(),colorView=opaque.createView();
    const {image}=volume(),size=[image.width,image.height,image.depth];
    const noise=device.createTexture({format,dimension:'3d',size,usage:T.TEXTURE_BINDING|T.COPY_DST});
    queue.writeTexture({texture:noise},image.data,{bytesPerRow:4*size[0],rowsPerImage:size[1]},size);
    const upload=(array,usage)=>{
      const b=device.createBuffer({size:array.byteLength,usage,mappedAtCreation:true});
      new Uint8Array(b.getMappedRange()).set(new Uint8Array(array.buffer,array.byteOffset,array.byteLength));
      b.unmap();return b;
    };
    status.textContent='Building aircraft and landscape';
    const world=flight(width,height),objects=populate(count);
    const [pipes,terrain,aircraft,mountains,compose]=await Promise.all([
      createCloudPipelines(device,true),createGround(device,upload,rocks(),objects,format,depthFormat),
      createAircraft(device,upload,format,depthFormat),createMountains(device),
      compositor(device,format,colorView,depthView)
    ]);
    result.triangles=aircraft.triangles;
    disposeMountains=()=>mountains.destroy();
    const layer=createCloudLayer(device,pipes,cw,ch,noise.createView(),depthView);
    const {writes,collect}=instrument(device,timed);
    const invalid=await device.popErrorScope();
    if(invalid)throw Error(invalid.message);
    const golden=weather(1),submit=[],wall=[];
    const passInfo={colorAttachments:[{view:colorView,clearValue:[0,0,0,0],loadOp:'clear',storeOp:'store'}],
      depthStencilAttachment:{view:depthView,depthClearValue:1,depthLoadOp:'clear',depthStoreOp:'store'}};
    async function frame(index,verify=false){
      await raf();
      const t=(index+warmup)/60,sample=verify?-1:index;
      const start=performance.now();
      // Repeat the same continuous survey sweep at longer duration.
      world.advance(long?1.27*(.5-.5*Math.cos(t*2.3)):t);
      const cam=world.cam,w=observerWeather(golden,cam.position.y);
      const encoder=device.createCommandEncoder(),surface=context.getCurrentTexture();
      terrain.compact(encoder,world,writes(sample,0));
      passInfo.timestampWrites=writes(sample,1);
      const pass=encoder.beginRenderPass(passInfo);
      terrain.draw(pass);
      mountains.draw(pass,cam,w);
      aircraft.encode(pass,cam,t,w);
      pass.end();
      const sky=layer.encode(encoder,cam,23+t,w,steps,0,writes(sample,2));
      compose(encoder,cam,w,sky,surface.createView(),writes(sample,3));
      const inspect=verify&&capture(device,encoder,opaque,layer.output,surface,terrain.args);
      queue.submit([encoder.finish()]);
      const sent=performance.now();
      await queue.onSubmittedWorkDone();
      const end=performance.now();
      if(failure)throw failure;
      if(sample>=0){submit.push(sent-start);wall.push(end-start)}
      if(inspect)result.qa=await inspect(cull(objects,world.planes,new Int32Array(objects.length)));
    }
    for(let i=-warmup;i<samples;i++){
      if(i===-warmup||i%8===0)status.textContent=i<0?'Warming up':'Frame '+(i+1)+' / '+samples;
      await frame(i);
    }
    status.textContent='Checking combined image';
    result.timings={...await collect(),submit:summary(submit),wall:summary(wall)};
    await frame(samples,true);
    result.mountainTriangles=mountains.triangles;
    show(result);status.textContent='Complete · image checks passed';
  }catch(e){
    result.error=e.message;status.textContent='Failed';report.textContent+='\n'+e.message;
    console.error(e);
  }finally{window.result=result;button.disabled=false}
}
button.onclick=run;
run();
