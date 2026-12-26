// F-16 Fighting Falcon WebGPU development renderer. Everything between opaque depth and
// compositing stays on the same device, in the caller's command encoder.
// The caller owns the depth texture, noise field, queue and presentation.
import {kernel} from './sky-kernel.js';
import {Matrix4,Quaternion,Vector3} from '../../dist/three.module.js';

const code=kernel+`
@group(0) @binding(3) var depthMap: texture_depth_2d;
@group(0) @binding(4) var writeRays: texture_storage_2d<rgba8unorm,write>;
@group(0) @binding(5) var writeRange: texture_storage_2d<rgba8unorm,write>;

fn ndcAt(st: vec2f) -> vec2f {
  return st*vec2f(2,-2)+vec2f(-1,1);
}
fn limitAt(st: vec2f, ray: vec3f) -> f32 {
  let sz=textureDimensions(depthMap);
  let pixel=clamp(vec2u(st*vec2f(sz)),vec2u(0),sz-vec2u(1));
  let z=textureLoad(depthMap,pixel,0);
  return u.near*u.far/(u.far-z*(u.far-u.near))*length(ray);
}
// One integration per 2x2 block. March only through the visible part of
// the layer, saving its absorption moment for the second dispatch.
@compute @workgroup_size(8,8)
fn trace(@builtin(global_invocation_id) id: vec3u){
  let grid=textureDimensions(writeRays);
  if(any(id.xy>=grid)){return;}
  let xy=vec2f(id.xy)+.5;
  let frag=vec2f(xy.x,f32(grid.y)-xy.y);
  let st=xy/vec2f(grid)+u.shift;
  let ndc=ndcAt(st);
  let ray=(u.rayMatrix*vec4f(ndc,1,1)).xyz;
  let hit=integrate(frag,ndc,limitAt(st,ray));
  let r=sqrt(max(0.0,hit.moment*hit.color.a/50000.0));
  textureStore(writeRays,id.xy,hit.color);
  textureStore(writeRange,id.xy,vec4f(r,0,0,1));
}

@group(0) @binding(6) var rays: texture_2d<f32>;
@group(0) @binding(7) var distances: texture_2d<f32>;
@group(0) @binding(8) var history: texture_2d<f32>;
@group(0) @binding(9) var bilinear: sampler;
@group(0) @binding(10) var result: texture_storage_2d<rgba8unorm,write>;

fn tap(st: vec2f) -> vec4f {
  return textureSampleLevel(rays,bilinear,st,0);
}
fn reconstruct(st: vec2f) -> vec4f {
  let texels=vec2f(textureDimensions(rays));
  let coord=clamp(st-u.shift,.5/texels,vec2f(1)-.5/texels);
  var now=tap(coord);
  if(now.a<.004){return vec4f(0);}
  let ray=(u.rayMatrix*vec4f(ndcAt(st),1,1)).xyz;
  let limit=limitAt(st,ray);
  let dir=normalize(ray);
  let lo=(u.base-u.eye.y)/(dir.y+.000001);
  let hi=(u.base+5340.0-u.eye.y)/(dir.y+.000001);
  if(limit<=max(0.0,min(lo,hi))){return vec4f(0);}
  if(u.dt<=0.0){return now;}
  let root=textureSampleLevel(distances,bilinear,coord,0).r/now.a;
  let travel=clamp(50000.0*root*root,2.,min(50000.,limit));
  let parcel=u.eye+dir*travel+vec3f(14,0,4)*u.dt;
  let prev=u.previous*vec4f(parcel,1);
  let uv=vec2f(.5)+vec2f(.5,-.5)*prev.xy/max(.01,prev.w);
  let border=min(uv,1.-uv);
  let valid=step(.01,prev.w)*smoothstep(.001,.018,min(border.x,border.y));
  let last=textureSampleLevel(history,bilinear,uv,0);
  var difference=max(abs(now.a-last.a),1.68*abs(now.g-last.g));
  let dx=vec2f(.9/texels.x,0);
  let dy=vec2f(0,.9/texels.y);
  let mean=.25*(tap(coord+dx)+tap(coord-dx)+tap(coord+dy)+tap(coord-dy));
  let agreement=max(abs(mean.a-last.a),1.68*abs(mean.g-last.g));
  let support=smoothstep(.06,.37,difference)*(1.-smoothstep(.08,.43,agreement));
  now=mix(now,mean,.32*support);
  difference=mix(difference,agreement,.85*support);
  let nearEye=smoothstep(25.,380.,travel);
  let trust=valid*mix(.42,.84,nearEye)*(1.-smoothstep(.139,.55,difference));
  let center=fract(coord*texels)-.5;
  let exact=1.-smoothstep(.05,.45,length(center));
  return mix(now,last,trust*(1.078-.22*exact));
}

@compute @workgroup_size(8,8)
fn resolve(@builtin(global_invocation_id) id: vec3u){
  if(any(id.xy>=textureDimensions(result))){return;}
  textureStore(result,id.xy,reconstruct((vec2f(id.xy)+.5)/u.size));
}`;

export async function createCloudPipelines(device,stratified=false){
  const module=device.createShaderModule({label:'F-16 Fighting Falcon cloud field',code});
  const compilation=await module.getCompilationInfo();
  const errors=compilation.messages.filter(m=>m.type==='error');
  if(errors.length)throw Error(errors.map(m=>m.lineNum+' '+m.message).join('\n'));
  const [trace,resolve]=await Promise.all(['trace','resolve'].map(entryPoint=>
    device.createComputePipelineAsync({label:'Cloud '+entryPoint,layout:'auto',compute:{module,entryPoint,constants:entryPoint==='trace'?{stratified}:{}}})));
  return {trace,resolve};
}

export function createCloudLayer(device,pipelines,width,height,noise,depth){
  const {trace,resolve}=pipelines;
  const tw=Math.ceil(width*.5),th=Math.ceil(height*.5);
  const data=new Float32Array(60),previous=new Matrix4(),ray=new Matrix4(),origin=new Vector3();
  data[36]=width;data[37]=height;
  const uniforms=device.createBuffer({size:data.byteLength,usage:GPUBufferUsage.UNIFORM|GPUBufferUsage.COPY_DST});
  const uniform={buffer:uniforms};
  const linear=device.createSampler({minFilter:'linear',magFilter:'linear'});
  const repeat=device.createSampler({addressModeU:'repeat',addressModeV:'repeat',addressModeW:'repeat',minFilter:'linear',magFilter:'linear'});
  const texture=(label,w,h)=>device.createTexture({label,format:'rgba8unorm',size:[w,h],
    usage:GPUTextureUsage.STORAGE_BINDING|GPUTextureUsage.TEXTURE_BINDING|GPUTextureUsage.COPY_SRC});
  const rays=texture('Cloud samples',tw,th),distances=texture('Cloud range',tw,th);
  const history=[0,1].map(i=>texture('Cloud history '+i,width,height));
  const views=history.map(t=>t.createView());
  const hit=rays.createView(),range=distances.createView();
  const bind=(pipe,entries)=>device.createBindGroup({layout:pipe.getBindGroupLayout(0),
    entries:Object.entries(entries).map(([binding,resource])=>({binding:+binding,resource}))});
  const sample=bind(trace,{0:uniform,1:noise,2:repeat,3:depth,4:hit,5:range});
  const pairs=views.map((v,i)=>bind(resolve,{0:uniform,3:depth,6:hit,7:range,8:views[1-i],9:linear,10:v}));
  const previousView=new Quaternion();
  let index=0,phase=0,offset=0,last=-1,flash=0,lastFov=0;
  function encode(encoder,camera,clock,w,steps,light=0,timestamps=null){
    const dt=clock-last,eye=camera.position;
    const stable=last>=0&&dt>0&&dt<.105&&origin.distanceToSquared(eye)<4900&&Math.abs(light-flash)<.14&&
      Math.abs(previousView.dot(camera.quaternion))>.985&&Math.abs(lastFov-camera.fov)<6;
    phase=stable?(phase+1)%4:0;
    offset=stable?(offset+.61803399)%1:0;
    ray.extractRotation(camera.matrixWorld).multiply(camera.projectionMatrixInverse).toArray(data);
    eye.toArray(data,16);data[19]=clock;
    w.sun.toArray(data,20);data[23]=w.storm;
    w.sunlight.toArray(data,24);data[27]=w.deckStorm??w.storm;
    w.haze.toArray(data,28);data[31]=w.cloud;
    data[32]=w.base;data[33]=w.gold;data[34]=light;data[35]=offset;
    data[38]=steps;data[39]=stable?dt:0;
    previous.toArray(data,40);
    data[56]=(phase&1?.25:-.25)/tw;data[57]=(phase===0||phase===3?.25:-.25)/th;
    data[58]=camera.near;data[59]=camera.far;
    device.queue.writeBuffer(uniforms,0,data);
    index=1-index;
    const pass=encoder.beginComputePass(timestamps?{timestampWrites:timestamps}:{});
    pass.setPipeline(trace);
    pass.setBindGroup(0,sample);
    pass.dispatchWorkgroups(Math.ceil(tw/8),Math.ceil(th/8));
    pass.setPipeline(resolve);
    pass.setBindGroup(0,pairs[index]);
    pass.dispatchWorkgroups(Math.ceil(width/8),Math.ceil(height/8));
    pass.end();
    previous.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse);
    last=clock;flash=light;origin.copy(eye);previousView.copy(camera.quaternion);lastFov=camera.fov;
    return views[index];
  }
  return {encode,get output(){return history[index]},reset(){last=-1},destroy(){
    for(const obj of [rays,distances,uniforms,...history])obj.destroy();
  }};
}
