// Match the GL comparisons' world-space attributes and per-vertex lighting.
// The only clip-space difference is WebGPU's [0, w] depth interval.
const shader=`
@group(0) @binding(0) var<uniform> vp: mat4x4f;
struct Vertex {
  @builtin(position) position: vec4f,
  @location(0) color: vec3f,
}
@vertex fn vs(@location(0) point: vec3f, @location(1) normal: vec3f,
              @location(2) albedo: vec3f, @location(3) delta: vec3f) -> Vertex {
  let p=vp*vec4f(point+delta,1.0);
  let diffuse=0.30+1.12*max(0.0,dot(normal,vec3f(0.36,0.8,0.48)));
  let color=sqrt(clamp(albedo*diffuse,vec3f(0.0),vec3f(1.0)));
  return Vertex(vec4f(p.xy,0.5*(p.z+p.w),p.w),color);
}
@fragment fn fs(@location(0) color: vec3f) -> @location(0) vec4f {
  return vec4f(color,1.0);
}`;

export async function create(canvas,scene){return build(canvas,scene,false)}
export async function createBundle(canvas,scene){return build(canvas,scene,true)}

async function build(canvas,scene,bundle){
  const gpu=globalThis.navigator?.gpu;
  if(!gpu)throw new Error('WebGPU unavailable in this context');
  const adapter=await gpu.requestAdapter({powerPreference:'high-performance'});
  if(!adapter)throw new Error('No WebGPU adapter available');
  const context=canvas.getContext('webgpu');
  if(!context)throw new Error('No WebGPU canvas context');
  const timestamps=scene.timers!==false&&adapter.features.has('timestamp-query');
  const device=await adapter.requestDevice({requiredFeatures:timestamps?['timestamp-query']:[]});
  const {queue}=device,format='rgba8unorm',depthFormat='depth24plus';
  let error=null,closed=false;
  device.addEventListener('uncapturederror',event=>{error=event.error});
  device.lost.then(reason=>{if(!closed)error=new Error('WebGPU device lost: '+reason.message)});
  function destroy(){
    if(closed)return;
    closed=true;
    context.unconfigure();
    device.destroy();
  }
  try{
    device.pushErrorScope('validation');
    context.configure({device,format,alphaMode:'opaque'});
    const depth=device.createTexture({size:[canvas.width,canvas.height],format:depthFormat,
      usage:GPUTextureUsage.RENDER_ATTACHMENT});
    const module=device.createShaderModule({code:shader});
    const buffers=[0,1,2,3].map(shaderLocation=>({
      arrayStride:12,stepMode:shaderLocation===3?'instance':'vertex',
      attributes:[{shaderLocation,offset:0,format:'float32x3'}]
    }));
    const pipeline=await device.createRenderPipelineAsync({
      layout:'auto',vertex:{module,entryPoint:'vs',buffers},
      fragment:{module,entryPoint:'fs',targets:[{format}]},
      primitive:{topology:'triangle-list',cullMode:'none'},
      depthStencil:{format:depthFormat,depthCompare:'less',depthWriteEnabled:true},
      multisample:{count:1}
    });
    const matrix=device.createBuffer({size:64,usage:GPUBufferUsage.UNIFORM|GPUBufferUsage.COPY_DST});
    const bindings=device.createBindGroup({layout:pipeline.getBindGroupLayout(0),
      entries:[{binding:0,resource:{buffer:matrix}}]});
    function upload(data,usage=GPUBufferUsage.VERTEX){
      const buffer=device.createBuffer({size:data.byteLength,usage,mappedAtCreation:true});
      new Uint8Array(buffer.getMappedRange()).set(new Uint8Array(data.buffer,data.byteOffset,data.byteLength));
      buffer.unmap();
      return buffer;
    }
    const meshes=scene.meshes.map(m=>({
      positions:upload(m.positions),normals:upload(m.normals),colors:upload(m.colors),
      indices:upload(m.indices,GPUBufferUsage.INDEX),count:m.indices.length
    }));
    const batches=scene.batches.map(b=>({
      mesh:meshes[b.mesh],offsets:upload(b.offsets),instances:b.offsets.length/3
    }));
    const color={view:null,clearValue:[.075,.165,.285,1],loadOp:'clear',storeOp:'store'};
    const pass={colorAttachments:[color],depthStencilAttachment:{
      view:depth.createView(),depthClearValue:1,depthLoadOp:'clear',depthStoreOp:'store'
    }};
    let queries,resolve,read,drawn=false;
    if(timestamps){
      queries=device.createQuerySet({type:'timestamp',count:2});
      pass.timestampWrites={querySet:queries,beginningOfPassWriteIndex:0,endOfPassWriteIndex:1};
      resolve=device.createBuffer({size:16,usage:GPUBufferUsage.QUERY_RESOLVE|GPUBufferUsage.COPY_SRC});
      read=device.createBuffer({size:16,usage:GPUBufferUsage.COPY_DST|GPUBufferUsage.MAP_READ});
    }
    // Both paths record identical draw calls. The bundle retains
    // references to the same immutable meshes and live matrix binding.
    function record(render){
      render.setPipeline(pipeline);
      render.setBindGroup(0,bindings);
      let previous;
      for(const {mesh,offsets,instances} of batches){
        if(mesh!==previous){
          render.setVertexBuffer(0,mesh.positions);
          render.setVertexBuffer(1,mesh.normals);
          render.setVertexBuffer(2,mesh.colors);
          render.setIndexBuffer(mesh.indices,'uint32');
          previous=mesh;
        }
        render.setVertexBuffer(3,offsets);
        render.drawIndexed(mesh.count,instances);
      }
    }
    let commands;
    if(bundle){
      const recorder=device.createRenderBundleEncoder({
        colorFormats:[format],depthStencilFormat:depthFormat,sampleCount:1
      });
      record(recorder);
      commands=[recorder.finish()];
    }
    const invalid=await device.popErrorScope();
    if(invalid)throw new Error(invalid.message);
    function draw(vp){
      if(error)throw error;
      queue.writeBuffer(matrix,0,vp);
      color.view=context.getCurrentTexture().createView();
      const encoder=device.createCommandEncoder(),render=encoder.beginRenderPass(pass);
      if(commands)render.executeBundles(commands);
      else record(render);
      render.end();
      queue.submit([encoder.finish()]);
      drawn=true;
    }
    // Resolve just the most recent pass at the harness's synchronization
    // point. No per-frame map, copy or readback in the throughput loop.
    async function drain(){
      if(!timestamps||!drawn){
        await queue.onSubmittedWorkDone();
        if(error)throw error;
        return null;
      }
      const encoder=device.createCommandEncoder();
      encoder.resolveQuerySet(queries,0,2,resolve,0);
      encoder.copyBufferToBuffer(resolve,0,read,0,16);
      queue.submit([encoder.finish()]);
      await Promise.all([queue.onSubmittedWorkDone(),read.mapAsync(GPUMapMode.READ)]);
      const [start,end]=new BigUint64Array(read.getMappedRange());
      read.unmap();
      if(error)throw error;
      return end>start?Number(end-start)/1e6:null;
    }
    const a=adapter.info;
    const info={vendor:a?.vendor,architecture:a?.architecture,description:a?.description,
      format,depthFormat,timestamps};
    return {name:bundle?'WebGPU bundle':'WebGPU',draw,drain,destroy,info};
  }catch(e){
    destroy();
    throw e;
  }
}
