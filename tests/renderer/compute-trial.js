// Standalone measurement only. GPU completion and readback never run in
// createCloudLayer. The flight renderer would composite the returned view.
import {createCloudLayer,createCloudPipelines} from './sky-compute.js';
import {volume} from '../../dist/atmosphere.js';

export async function computeTrial(stratified){
  const adapter=await navigator.gpu?.requestAdapter({powerPreference:'high-performance'});
  if(!adapter)throw Error('No WebGPU adapter');
  const timed=adapter.features.has('timestamp-query');
  const device=await adapter.requestDevice({requiredFeatures:timed?['timestamp-query']:[]});
  let error=null;
  device.onuncapturederror=e=>error=e.error;
  device.pushErrorScope('validation');
  const {queue}=device,pipelines=await createCloudPipelines(device,stratified);
  const {image}=volume(),size=[image.width,image.height,image.depth];
  const noise=device.createTexture({dimension:'3d',format:'rgba8unorm',size,
    usage:GPUTextureUsage.TEXTURE_BINDING|GPUTextureUsage.COPY_DST});
  queue.writeTexture({texture:noise},image.data,{bytesPerRow:4*image.width,rowsPerImage:image.height},size);
  let layer,queries,stamp,resolve,timestamps,width,height,depth;
  if(timed){
    queries=device.createQuerySet({type:'timestamp',count:2});
    timestamps={querySet:queries,beginningOfPassWriteIndex:0,endOfPassWriteIndex:1};
    stamp=device.createBuffer({size:16,usage:GPUBufferUsage.COPY_DST|GPUBufferUsage.MAP_READ});
    resolve=device.createBuffer({size:16,usage:GPUBufferUsage.QUERY_RESOLVE|GPUBufferUsage.COPY_SRC});
  }
  const validation=await device.popErrorScope();
  if(validation)throw Error(validation.message);
  async function resize(w,h,sw,sh){
    layer?.destroy();depth?.destroy();
    width=w;height=h;
    device.pushErrorScope('validation');
    depth=device.createTexture({size:[sw,sh],format:'depth24plus',usage:GPUTextureUsage.RENDER_ATTACHMENT|GPUTextureUsage.TEXTURE_BINDING});
    const view=depth.createView(),encoder=device.createCommandEncoder();
    encoder.beginRenderPass({colorAttachments:[],depthStencilAttachment:{view,depthClearValue:1,depthLoadOp:'clear',depthStoreOp:'store'}}).end();
    queue.submit([encoder.finish()]);
    layer=createCloudLayer(device,pipelines,w,h,noise.createView(),view);
    const invalid=await device.popErrorScope();
    if(invalid)throw Error(invalid.message);
  }
  async function read(){
    const row=width*4,pitch=Math.ceil(row/256)*256;
    const staging=device.createBuffer({size:height*pitch,usage:GPUBufferUsage.COPY_DST|GPUBufferUsage.MAP_READ});
    try{
      const encoder=device.createCommandEncoder();
      encoder.copyTextureToBuffer({texture:layer.output},{buffer:staging,bytesPerRow:pitch},[width,height]);
      queue.submit([encoder.finish()]);
      await staging.mapAsync(GPUMapMode.READ);
      const source=new Uint8Array(staging.getMappedRange()),pixels=new Uint8Array(height*row);
      for(let y=0;y<height;y++)pixels.set(source.subarray(y*pitch,y*pitch+row),(height-1-y)*row);
      return pixels;
    }finally{staging.destroy()}
  }
  async function render(cam,time,weather,steps,run){
    cam.updateMatrixWorld();
    const started=performance.now(),encoder=device.createCommandEncoder();
    layer.encode(encoder,cam,time,weather,steps,0,timestamps);
    if(timed){
      encoder.resolveQuerySet(queries,0,2,resolve,0);
      encoder.copyBufferToBuffer(resolve,0,stamp,0,16);
    }
    queue.submit([encoder.finish()]);
    run.cpu.push(performance.now()-started);
    if(timed){
      await stamp.mapAsync(GPUMapMode.READ);
      const [a,b]=new BigUint64Array(stamp.getMappedRange());
      stamp.unmap();
      if(b>a)run.gpu.push(Number(b-a)*1e-6);
    }else await queue.onSubmittedWorkDone();
    if(error)throw Error(error.message);
  }
  return {resize,render,read,destroy(){device.destroy()}};
}
