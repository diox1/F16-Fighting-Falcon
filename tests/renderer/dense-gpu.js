import {width,height,background} from './dense-scene.js';

const code=`
struct Camera {
  vp:mat4x4f,
  planes:array<vec4i,6>,
}
struct Arguments {
  indices:u32,
  instances:atomic<u32>,
  first:u32,
  base:i32,
  offset:u32,
}
@group(0) @binding(0) var<uniform> camera:Camera;
@group(0) @binding(1) var<storage,read> scene:array<vec4i>;
@group(0) @binding(2) var<storage,read_write> packed:array<vec4i>;
@group(0) @binding(3) var<storage,read_write> args:Arguments;
var<workgroup> tally:atomic<u32>;
var<workgroup> firstSlot:u32;

// Reserve one contiguous range per workgroup. Only one global atomic
// operation is needed for every 128 candidates, even at full visibility.
@compute @workgroup_size(128)
fn compact(@builtin(global_invocation_id) globalID:vec3u,
           @builtin(local_invocation_index) lane:u32){
  var item:vec4i;
  var slot:u32;
  var keep=globalID.x<arrayLength(&scene);
  if(keep){
    item=scene[globalID.x];
    let radius=(item.w&63)*36864;
    for(var p=0u;p<6u;p++){
      let plane=camera.planes[p];
      let extent=item.x*plane.x+item.y*plane.y+item.z*plane.z+plane.w;
      if(extent < -radius){
        keep=false;break;
      }
    }
    if(keep){slot=atomicAdd(&tally,1u);}
  }
  workgroupBarrier();
  if(lane==0u){
    let size=atomicLoad(&tally);
    if(size!=0u){firstSlot=atomicAdd(&args.instances,size);}
  }
  workgroupBarrier();
  if(keep){packed[firstSlot+slot]=item;}
}

struct Vertex {
  @builtin(position) position:vec4f,
  @location(0) tint:vec3f,
}
@vertex fn vs(@location(0) point:vec3f,@location(1) item:vec4i)->Vertex{
  var q=point;
  if((item.w&64)!=0){q=vec3f(-point.z,point.y,point.x);}
  if((item.w&128)!=0){q=vec3f(-q.x,q.y,-q.z);}
  let sizeM=f32(item.w&63)*.25;
  let world=vec3f(item.xyz)*.25+q*sizeM;
  let pos=camera.vp*vec4f(world,1.);
  let grain=f32((item.w>>8u)&31)*.012;
  let tint=vec3f(.52,.54,.55)*(.5+.24*q.y+.18*q.x+grain);
  return Vertex(vec4f(pos.xy,.5*(pos.z+pos.w),pos.w),tint);
}
@fragment fn fs(@location(0) tint:vec3f)->@location(0) vec4f{return vec4f(tint,1.);}
`;
export {code as denseWGSL};

export async function webgpu(mesh,objects,timers,samples){
  const adapter=await navigator.gpu?.requestAdapter({powerPreference:'high-performance'});
  if(!adapter)throw Error('WebGPU unavailable');
  const timing=timers&&adapter.features.has('timestamp-query');
  const device=await adapter.requestDevice({requiredFeatures:timing?['timestamp-query']:[]});
  const queue=device.queue,U=GPUBufferUsage,T=GPUTextureUsage;
  let failure=null,closed=false;
  device.addEventListener('uncapturederror',e=>{failure=e.error});
  device.lost.then(info=>{if(!closed)failure=Error('WebGPU device lost '+info.message)});
  const destroy=()=>{closed=true;device.destroy()};
  function poll(){if(failure)throw failure}
  const buffer=(size,usage)=>device.createBuffer({size,usage});
  function upload(data,usage){
    const b=device.createBuffer({size:data.byteLength,usage,mappedAtCreation:true});
    new Uint8Array(b.getMappedRange()).set(new Uint8Array(data.buffer,data.byteOffset,data.byteLength));
    b.unmap();return b;
  }
  try{
    device.pushErrorScope('validation');
    const module=device.createShaderModule({code});
    const format='rgba8unorm',depthFormat='depth24plus';
    const compute=await device.createComputePipelineAsync({
      layout:'auto',compute:{module,entryPoint:'compact'}
    });
    const graphics=await device.createRenderPipelineAsync({
      layout:'auto',vertex:{module,entryPoint:'vs',buffers:[
        {arrayStride:12,attributes:[{shaderLocation:0,format:'float32x3',offset:0}]},
        {arrayStride:16,stepMode:'instance',attributes:[{shaderLocation:1,format:'sint32x4',offset:0}]}
      ]},
      fragment:{module,entryPoint:'fs',targets:[{format}]},
      primitive:{topology:'triangle-list',cullMode:'none'},
      depthStencil:{format:depthFormat,depthWriteEnabled:true,depthCompare:'less'}
    });
    const vertices=upload(mesh.vertices,U.VERTEX),indices=upload(mesh.indices,U.INDEX);
    const scene=upload(objects,U.STORAGE),camera=buffer(160,U.UNIFORM|U.COPY_DST);
    const packed=buffer(objects.byteLength,U.STORAGE|U.VERTEX|U.COPY_SRC);
    const args=upload(new Uint32Array([mesh.indices.length,0,0,0,0]),
      U.STORAGE|U.INDIRECT|U.COPY_DST|U.COPY_SRC);
    const bind=(p,buffers)=>device.createBindGroup({layout:p.getBindGroupLayout(0),
      entries:buffers.map((buffer,binding)=>({binding,resource:{buffer}}))});
    const cullBindings=bind(compute,[camera,scene,packed,args]);
    const drawBindings=bind(graphics,[camera]);
    const target=device.createTexture({size:[width,height],format,usage:T.RENDER_ATTACHMENT|T.COPY_SRC});
    const depth=device.createTexture({size:[width,height],format:depthFormat,usage:T.RENDER_ATTACHMENT});
    const renderPass={
      colorAttachments:[{view:target.createView(),clearValue:background,loadOp:'clear',storeOp:'store'}],
      depthStencilAttachment:{view:depth.createView(),depthLoadOp:'clear',depthStoreOp:'store',depthClearValue:1}
    };
    const computePass={};
    const querySet=timing?device.createQuerySet({type:'timestamp',count:4*samples}):null;
    const invalid=await device.popErrorScope();
    if(invalid)throw Error(invalid.message);

    function draw(frame,sample){
      poll();
      queue.writeBuffer(camera,0,frame.uniform);
      const measure=sample>=0&&timing;
      const writes=i=>measure?{querySet,beginningOfPassWriteIndex:i,endOfPassWriteIndex:i+1}:undefined;
      computePass.timestampWrites=writes(sample*4);
      renderPass.timestampWrites=writes(sample*4+2);
      const encoder=device.createCommandEncoder();
      // Reset instance count only. The vertex stream and indirect draw
      // arguments stay entirely on the GPU until correctness checks.
      encoder.clearBuffer(args,4,4);
      const c=encoder.beginComputePass(computePass);
      c.setPipeline(compute);c.setBindGroup(0,cullBindings);
      c.dispatchWorkgroups(Math.ceil(objects.length/(4*128)));c.end();
      const r=encoder.beginRenderPass(renderPass);
      r.setPipeline(graphics);r.setBindGroup(0,drawBindings);
      r.setVertexBuffer(0,vertices);r.setVertexBuffer(1,packed);
      r.setIndexBuffer(indices,'uint32');r.drawIndexedIndirect(args,0);r.end();
      queue.submit([encoder.finish()]);
    }
    const drain=()=>queue.onSubmittedWorkDone();
    async function gpuTimes(){
      if(!timing)return [];
      const bytes=32*samples,times=[];
      const resolve=buffer(bytes,U.QUERY_RESOLVE|U.COPY_SRC);
      const read=buffer(bytes,U.COPY_DST|U.MAP_READ);
      const encoder=device.createCommandEncoder();
      encoder.resolveQuerySet(querySet,0,4*samples,resolve,0);
      encoder.copyBufferToBuffer(resolve,0,read,0,bytes);
      queue.submit([encoder.finish()]);
      await read.mapAsync(GPUMapMode.READ);poll();
      const values=new BigUint64Array(read.getMappedRange());
      for(let i=0;i<values.length;i+=4){
        const ns=values[i+3]-values[i];
        if(ns>0n)times.push(Number(ns)/1e6);
      }
      read.unmap();read.destroy();resolve.destroy();
      return times;
    }
    async function read(){
      const bytes=width*height*4;
      const result=buffer(bytes+20+objects.byteLength,U.MAP_READ|U.COPY_DST);
      const encoder=device.createCommandEncoder();
      encoder.copyTextureToBuffer({texture:target},{buffer:result,bytesPerRow:width*4},[width,height]);
      encoder.copyBufferToBuffer(args,0,result,bytes,20);
      encoder.copyBufferToBuffer(packed,0,result,bytes+20,objects.byteLength);
      queue.submit([encoder.finish()]);
      await result.mapAsync(GPUMapMode.READ);poll();
      const data=result.getMappedRange(),count=new Uint32Array(data,bytes,5)[1];
      if(count>objects.length/4)throw Error('Indirect draw count exceeded object count');
      const pixels=new Uint8Array(data,0,bytes).slice();
      const items=new Int32Array(data,bytes+20,4*count).slice();
      result.unmap();result.destroy();
      return {items,pixels};
    }
    return {name:'WebGPU',draw,drain,poll,gpuTimes,read,destroy};
  }catch(e){destroy();throw e}
}
