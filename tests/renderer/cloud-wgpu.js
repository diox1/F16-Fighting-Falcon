// Isolated version of the cloud pass in dist/atmosphere.js. No landscape
// clipping or temporal reprojection. Output stores half radiance and opacity.
import {kernel} from './sky-kernel.js';
const shader=kernel+`
@vertex fn vs(@builtin(vertex_index) id: u32) -> @builtin(position) vec4f {
  let q=vec2f(f32((id<<1u)&2u),f32(id&2u));
  return vec4f(q*2.0-vec2f(1.0),0.0,1.0);
}

@fragment fn fs(@builtin(position) pos: vec4f) -> @location(0) vec4f {
  // Match GL both for the interpolated ray and for the 2x2 jitter pattern.
  let frag=vec2f(pos.x,u.size.y-pos.y);
  let ndc=frag/u.size*2.0-vec2f(1.0);
  return integrate(frag,ndc,50000.0).color;
}`;

export async function create(width,height,volume,timers=true){
  const gpu=globalThis.navigator?.gpu;
  if(!gpu)throw new Error('WebGPU unavailable in this context');
  const adapter=await gpu.requestAdapter({powerPreference:'high-performance'});
  if(!adapter)throw new Error('No WebGPU adapter available');
  const timestamps=timers&&adapter.features.has('timestamp-query');
  const device=await adapter.requestDevice({requiredFeatures:timestamps?['timestamp-query']:[]});
  const {queue}=device;
  let error=null,closed=false;
  device.addEventListener('uncapturederror',event=>{error=event.error});
  device.lost.then(reason=>{if(!closed)error=new Error('WebGPU device lost: '+reason.message)});
  function destroy(){
    if(closed)return;
    closed=true;
    device.destroy();
  }
  try{
    device.pushErrorScope('validation');
    const format='rgba8unorm';
    const data=new Float32Array(60);
    data[36]=width;data[37]=height;
    const uniforms=device.createBuffer({size:data.byteLength,usage:GPUBufferUsage.UNIFORM|GPUBufferUsage.COPY_DST});
    const tex=volume.image,size=[tex.width,tex.height,tex.depth];
    const volumeTexture=device.createTexture({dimension:'3d',format,size,
      usage:GPUTextureUsage.TEXTURE_BINDING|GPUTextureUsage.COPY_DST});
    queue.writeTexture({texture:volumeTexture},tex.data,{bytesPerRow:4*tex.width,rowsPerImage:tex.height},size);
    const sampler=device.createSampler({addressModeU:'repeat',addressModeV:'repeat',addressModeW:'repeat',
      minFilter:'linear',magFilter:'linear'});
    const output=device.createTexture({format,size:[width,height],
      usage:GPUTextureUsage.RENDER_ATTACHMENT|GPUTextureUsage.COPY_SRC});
    const module=device.createShaderModule({code:shader});
    const compilation=await module.getCompilationInfo();
    const mistakes=compilation.messages.filter(m=>m.type==='error');
    if(mistakes.length)throw new Error(mistakes.map(m=>m.lineNum+' '+m.message).join('\n'));
    const pipeline=await device.createRenderPipelineAsync({
      layout:'auto',vertex:{module,entryPoint:'vs'},fragment:{module,entryPoint:'fs',targets:[{format}]}
    });
    const bindings=device.createBindGroup({layout:pipeline.getBindGroupLayout(0),entries:[
      {binding:0,resource:{buffer:uniforms}},
      {binding:1,resource:volumeTexture.createView()},
      {binding:2,resource:sampler}
    ]});
    const pass={colorAttachments:[{view:output.createView(),loadOp:'clear',clearValue:[0,0,0,0],storeOp:'store'}]};
    let queries,resolve,stamp,drawn=false;
    if(timestamps){
      queries=device.createQuerySet({type:'timestamp',count:2});
      pass.timestampWrites={querySet:queries,beginningOfPassWriteIndex:0,endOfPassWriteIndex:1};
      resolve=device.createBuffer({size:16,usage:GPUBufferUsage.QUERY_RESOLVE|GPUBufferUsage.COPY_SRC});
      stamp=device.createBuffer({size:16,usage:GPUBufferUsage.COPY_DST|GPUBufferUsage.MAP_READ});
    }
    const invalid=await device.popErrorScope();
    if(invalid)throw new Error(invalid.message);
    function draw(f){
      if(error)throw error;
      data.set(f.rayMatrix);
      data.set(f.eye,16);data[19]=f.clock;
      data.set(f.sun,20);data[23]=f.storm;
      data.set(f.sunlight,24);data[27]=f.deckStorm;
      data.set(f.haze,28);data[31]=f.cloud;
      data[32]=f.base;data[33]=f.gold;data[34]=f.flash;data[35]=f.frameOffset;
      data[38]=f.steps;
      queue.writeBuffer(uniforms,0,data);
      const encoder=device.createCommandEncoder(),render=encoder.beginRenderPass(pass);
      render.setPipeline(pipeline);
      render.setBindGroup(0,bindings);
      render.draw(3);
      render.end();
      queue.submit([encoder.finish()]);
      drawn=true;
    }
    async function drain(){
      if(!timestamps||!drawn){
        await queue.onSubmittedWorkDone();
        if(error)throw error;
        return null;
      }
      const encoder=device.createCommandEncoder();
      encoder.resolveQuerySet(queries,0,2,resolve,0);
      encoder.copyBufferToBuffer(resolve,0,stamp,0,16);
      queue.submit([encoder.finish()]);
      await Promise.all([queue.onSubmittedWorkDone(),stamp.mapAsync(GPUMapMode.READ)]);
      const [start,end]=new BigUint64Array(stamp.getMappedRange());
      stamp.unmap();
      if(error)throw error;
      return end>start?Number(end-start)/1e6:null;
    }
    // Texture copies must use a 256-byte row pitch. WebGPU already
    // numbers rows from the top, so only the padding needs removing.
    async function read(){
      const row=width*4,pitch=Math.ceil(row/256)*256;
      const staging=device.createBuffer({size:height*pitch,usage:GPUBufferUsage.COPY_DST|GPUBufferUsage.MAP_READ});
      try{
        const encoder=device.createCommandEncoder();
        encoder.copyTextureToBuffer({texture:output},{buffer:staging,bytesPerRow:pitch},[width,height]);
        queue.submit([encoder.finish()]);
        await staging.mapAsync(GPUMapMode.READ);
        if(error)throw error;
        const source=new Uint8Array(staging.getMappedRange()),pixels=new Uint8Array(height*row);
        for(let y=0;y<height;y++)pixels.set(source.subarray(y*pitch,y*pitch+row),y*row);
        return pixels;
      }finally{staging.destroy()}
    }
    return {draw,drain,read,destroy};
  }catch(e){
    destroy();
    throw e;
  }
}
