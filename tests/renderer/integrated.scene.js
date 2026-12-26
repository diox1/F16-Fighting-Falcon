import * as T from '../../dist/three.module.js';
import {denseWGSL} from './dense-gpu.js';

// Dense test geometry is local to a survey origin. Reconstruct the world
// position only for the sky pass so the plane tests stay in integer range.
const origin=new T.Vector3(1500,2370,-3000);
const survey=new T.Matrix4().makeTranslation(...origin.toArray());
export function flight(width,height){
  const cam=new T.PerspectiveCamera(51,width/height,2,72000);
  const vp=new T.Matrix4(),frustum=new T.Frustum();
  const uniform=new ArrayBuffer(160);
  const matrix=new Float32Array(uniform,0,16),planes=new Int32Array(uniform,64);
  function advance(t){
    cam.position.set(31-47*t,121+7*Math.sin(t*3),143-213*t).add(origin);
    cam.rotation.set(.054-.021*Math.sin(3*t),.193+.056*t,.116*Math.cos(t*2.4),'YXZ');
    cam.updateMatrixWorld();
    vp.multiplyMatrices(cam.projectionMatrix,cam.matrixWorldInverse).multiply(survey);
    frustum.setFromProjectionMatrix(vp);
    matrix.set(vp.elements);
    frustum.planes.forEach(({normal:n,constant:d},j)=>{
      // The camera far plane is 72 km away. All local objects are within
      // 2 km of the survey origin, so saturating its offset is conservative.
      planes.set([Math.round(n.x*16384),Math.round(n.y*16384),
        Math.round(n.z*16384),Math.round(Math.min(16384,d)*65536)],j*4);
    });
  }
  return {cam,advance,uniform,planes};
}

export async function createGround(device,upload,mesh,objects,format,depthFormat){
  const module=device.createShaderModule({code:denseWGSL,label:'Dense valley selection and shading'});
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
  const U=GPUBufferUsage,vertices=upload(mesh.vertices,U.VERTEX),indices=upload(mesh.indices,U.INDEX);
  const data=upload(objects,U.STORAGE);
  const camera=device.createBuffer({size:160,usage:U.UNIFORM|U.COPY_DST});
  const packed=device.createBuffer({size:objects.byteLength,usage:U.STORAGE|U.VERTEX});
  const args=upload(new Uint32Array([mesh.indices.length,0,0,0,0]),U.STORAGE|U.INDIRECT|U.COPY_DST|U.COPY_SRC);
  const bind=(p,buffers)=>device.createBindGroup({layout:p.getBindGroupLayout(0),
    entries:buffers.map((buffer,binding)=>({binding,resource:{buffer}}))});
  const cullBindings=bind(compute,[camera,data,packed,args]);
  const drawBindings=bind(graphics,[camera]);
  function compact(encoder,frame,timestampWrites){
    device.queue.writeBuffer(camera,0,frame.uniform);
    encoder.clearBuffer(args,4,4);
    const c=encoder.beginComputePass({timestampWrites});
    c.setPipeline(compute);c.setBindGroup(0,cullBindings);
    c.dispatchWorkgroups(Math.ceil(objects.length/(4*128)));c.end();
  }
  function draw(r){
    r.setPipeline(graphics);r.setBindGroup(0,drawBindings);
    r.setVertexBuffer(0,vertices);r.setVertexBuffer(1,packed);
    r.setIndexBuffer(indices,'uint32');r.drawIndexedIndirect(args,0);
  }
  return {compact,draw,args};
}

const composition=`
struct Sky {
  rays:mat4x4f,
  sun:vec3f,near:f32,
  haze:vec3f,far:f32,
  zenith:vec3f,camY:f32,
  light:vec3f,base:f32,
}
@group(0) @binding(0) var<uniform> sky:Sky;
@group(0) @binding(1) var solid:texture_2d<f32>;
@group(0) @binding(2) var depth:texture_depth_2d;
@group(0) @binding(3) var clouds:texture_2d<f32>;
@group(0) @binding(4) var bilinear:sampler;
@vertex fn vs(@builtin(vertex_index) i:u32)->@builtin(position) vec4f{
  let p=vec2f(f32((i<<1u)&2u),f32(i&2u));
  return vec4f(p*2.-1.,0.,1.);
}
@fragment fn fs(@builtin(position) pos:vec4f)->@location(0) vec4f{
  let ix=vec2i(pos.xy);
  let uv=pos.xy/vec2f(textureDimensions(solid));
  let ndc=uv*vec2f(2,-2)+vec2f(-1,1);
  let ray=(sky.rays*vec4f(ndc,1,1)).xyz;
  let d=normalize(ray);
  let z=textureLoad(depth,ix,0);
  let rangeM=sky.near*sky.far/(sky.far-z*(sky.far-sky.near))*length(ray);
  let opaque=textureLoad(solid,ix,0);
  var vapor=textureSampleLevel(clouds,bilinear,uv,0);
  let angle=clamp(dot(d,sky.sun),0.,1.);
  let horizon=sky.haze*(.49+.32*angle);
  var rgb=mix(horizon,sky.zenith,1.-exp(-max(0.,d.y)*5.1));
  rgb+=sky.light*(.14*pow(angle,27.)+.5*pow(angle,542.)+3.5*smoothstep(.99989,.99996,angle));
  rgb=mix(rgb,vec3f(.059,.078,.115),smoothstep(.001,.16,-d.y));
  if(opaque.a>.9){
    let stone=opaque.rgb*opaque.rgb*vec3f(.6,.7,.83);
    let aerial=1.-exp(-.00035*rangeM);
    rgb=mix(stone,horizon*.78,aerial);
  }else if(opaque.a>.1){
    rgb=opaque.rgb*opaque.rgb;
  }
  // Recheck the layer bounds at canvas resolution to contain soft edges
  // from the lower-resolution cloud texture at near silhouettes.
  let lo=(sky.base-sky.camY)/(d.y+.000001);
  let hi=(sky.base+5340.-sky.camY)/(d.y+.000001);
  if(rangeM<min(lo,hi)||rangeM<25.){vapor=vec4f(0);}
  rgb=rgb*(1.-vapor.a)+2.*vapor.rgb;
  let tone=rgb*(1.+.25*rgb)/(.76+rgb);
  return vec4f(pow(max(vec3f(0),tone),vec3f(.454545)),1.);
}`;
export async function compositor(device,format,solid,depth){
  const module=device.createShaderModule({code:composition,label:'F-16 Fighting Falcon frame resolve'});
  const pipeline=await device.createRenderPipelineAsync({layout:'auto',
    vertex:{module,entryPoint:'vs'},fragment:{module,entryPoint:'fs',targets:[{format}]}});
  const state=new Float32Array(32),ray=new T.Matrix4();
  const uniform=device.createBuffer({size:state.byteLength,usage:GPUBufferUsage.UNIFORM|GPUBufferUsage.COPY_DST});
  const groups=new Map(),bilinear=device.createSampler({magFilter:'linear',minFilter:'linear'});
  return function resolve(encoder,cam,w,clouds,view,timestampWrites){
    ray.extractRotation(cam.matrixWorld).multiply(cam.projectionMatrixInverse).toArray(state);
    w.sun.toArray(state,16);state[19]=cam.near;
    w.haze.toArray(state,20);state[23]=cam.far;
    w.zenith.toArray(state,24);state[27]=cam.position.y;
    w.sunlight.toArray(state,28);state[31]=w.base;
    device.queue.writeBuffer(uniform,0,state);
    if(!groups.has(clouds))groups.set(clouds,device.createBindGroup({layout:pipeline.getBindGroupLayout(0),
      entries:[{buffer:uniform},solid,depth,clouds,bilinear].map((resource,binding)=>({resource,binding}))}));
    const pass=encoder.beginRenderPass({timestampWrites,
      colorAttachments:[{view,loadOp:'clear',clearValue:[0,0,0,1],storeOp:'store'}]});
    pass.setPipeline(pipeline);pass.setBindGroup(0,groups.get(clouds));pass.draw(3);pass.end();
  };
}
