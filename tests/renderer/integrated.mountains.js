import {Matrix4} from '../../dist/three.module.js';
import {elevationMap,terrainGrid} from '../../dist/terrain.js';
import {skyImage} from '../../dist/assets.js';

// The same 25 m survey, packed heights, grid, morph bands, granite and
// frustum sectors as flight. This stress scene moves the survey east so
// a pass in the massif sits behind the synthetic, rock-filled foreground.
const land=`
struct Frame {
  vp:mat4x4f,
  eye:vec3f,
  sun:vec3f,
  light:vec3f,
  ambient:vec3f,
  haze:vec3f,
}
@group(0) @binding(0) var<uniform> u:Frame;
@group(0) @binding(1) var relief:texture_2d<f32>;
@group(0) @binding(2) var granite:texture_2d<f32>;
@group(0) @binding(3) var linearRepeat:sampler;
@group(0) @binding(4) var mirror:sampler;
fn at(p:vec2f)->vec2f{
  return (p+vec2f(8175.,300.))/102400.+vec2f(1608.5,2448.5)/4096.;
}
fn height(q:vec4f)->f32{
  return dot(q.rg,vec2f(4080.,15.9375))-224.;
}
fn field(p:vec2f,lod:f32)->f32{
  return height(textureSampleLevel(relief,linearRepeat,at(p),lod));
}
struct Out {
  @builtin(position) clip:vec4f,
  @location(0) world:vec3f,
  @location(1) light:vec3f,
}
@vertex fn vs(@location(0) vertex:vec3f)->Out{
  let level=vertex.y;
  let strideM=25.*exp2(level);
  let fine=(floor(u.eye.xz/strideM)+vertex.xz)*strideM;
  let rel=abs(fine-u.eye.xz)/strideM;
  let extent=select(176.,88.,level<0.);
  let morph=smoothstep(extent*.648,extent-1.,max(rel.x,rel.y));
  let coarse=floor(fine/(2.*strideM))*(2.*strideM);
  let p=mix(fine,coarse,morph);
  let elev=field(p,max(0.,level+morph-1.87));
  let point=p-vec2f(1500,-3000);
  let radius=length(point);
  let bank=abs(point.x-180.*sin(point.y*.0041));
  // Match the dense mesh test's terrain floor under the rock scatter.
  let bed=2362.+.22*bank+25.*sin(point.x*.017+point.y*.012)+10.*sin(point.y*.049-point.x*.024);
  let blend=smoothstep(970.,2270.,radius);
  let y=mix(bed,max(0.,elev),blend);
  let world=vec3f(p.x,y,p.y);
  let ao=clamp(.89+(elev-field(p,3.75))*.002+(elev-field(p,5.3))*.00061,.39,1.);
  let axis=normalize(u.sun.xz);
  let slope=u.sun.y/length(u.sun.xz);
  var shadow=1.;
  var stepM=58.;
  for(var i=0;i<7;i++){
    let diff=field(p+stepM*axis,.54*f32(i))-y-stepM*slope;
    shadow=min(shadow,1.-smoothstep(-.038,.038,diff/stepM));
    stepM*=2.16;
  }
  let pos=u.vp*vec4f(world,1);
  return Out(vec4f(pos.xy,.5*(pos.z+pos.w),pos.w),world,vec3f(ao,shadow,blend));
}

@fragment fn fs(v:Out)->@location(0) vec4f{
  let p=v.world;
  let reach=distance(p,u.eye);
  let raw=textureSample(relief,linearRepeat,at(p.xz));
  let slope=(raw.ba*255.-128.)*.02;
  let large=normalize(vec3f(slope.x,1.,slope.y));
  let triangle=normalize(cross(dpdy(p),dpdx(p)));
  let normal=normalize(mix(triangle,large,.82*v.light.z));
  let xy=vec2f(.89*p.x+.46*p.z,p.y+.16*p.x);
  let zy=vec2f(.92*p.z-.31*p.x,p.y-.11*p.z);
  let weights=normal*normal;
  let side=textureSample(granite,mirror,xy/vec2f(307.,282.)).rgb;
  let cliff=textureSample(granite,mirror,zy/vec2f(352.,365.)).rgb;
  let top=textureSample(granite,mirror,p.xz/317.).rgb;
  let stone=cliff*weights.x+top*weights.y+side*weights.z;
  let fold=textureSample(granite,mirror,(xy+zy*.72)/934.).g;
  let detail=(stone.g-.405)*1.17+(fold-.405)*.51;
  let ridge=clamp(.51+detail,.05,.95);
  let snowLine=smoothstep(1670.,2690.,p.y+detail*963.+(normal.y-.62)*863.);
  let snow=snowLine*smoothstep(.28,.71,normal.y+.32*detail);
  let vegetation=smoothstep(.49,.88,normal.y)*(1.-smoothstep(530.,1140.,p.y+detail*460.));
  let rock=mix(vec3f(.041,.046,.052),vec3f(.271,.247,.231),ridge);
  let base=mix(mix(rock,vec3f(.033,.081,.054)*(.56+ridge),vegetation),vec3f(.83,.91,.98)*(.86+.22*ridge),snow);
  let diffuse=clamp(dot(normal,u.sun)+.31*detail,0.,1.);
  let ambient=(.37+.57*normal.y)*v.light.x*u.ambient;
  let direct=v.light.y*diffuse*u.light*1.58;
  let lit=(ambient+direct)*base;
  let direction=normalize(p-u.eye);
  let glow=pow(max(0.,dot(direction,u.sun)),9.);
  let fringe=smoothstep(11100.,53000.,reach);
  let mist=mix(vec3f(.062,.103,.167)+.09*u.light*glow,u.haze*.79,fringe);
  let aerial=1.-exp(-reach*.000058);
  let color=mix(lit,mist,aerial);
  return vec4f(sqrt(max(vec3f(0),color)),.75);
}`;

const mipShader=`
@group(0) @binding(0) var src:texture_2d<f32>;
@group(0) @binding(1) var dst:texture_storage_2d<rgba8unorm,write>;
@group(0) @binding(2) var bilinear:sampler;
@compute @workgroup_size(8,8)
fn reduce(@builtin(global_invocation_id) id:vec3u){
  let dims=textureDimensions(dst);
  if(any(id.xy>=dims)){return;}
  let st=(vec2f(id.xy)+.5)/vec2f(dims);
  textureStore(dst,id.xy,textureSampleLevel(src,bilinear,st,0.));
}`;

export async function createMountains(device){
  const shader=(code,label)=>device.createShaderModule({code,label});
  const module=shader(land,'Haldor survey');
  const [elevation,rock,render,mip]=await Promise.all([
    elevationMap(),skyImage('granite.png'),
    device.createRenderPipelineAsync({
      layout:'auto',vertex:{module,entryPoint:'vs',buffers:[
        {arrayStride:12,attributes:[{shaderLocation:0,format:'float32x3',offset:0}]}]},
      fragment:{module,entryPoint:'fs',targets:[{format:'rgba8unorm'}]},
      primitive:{topology:'triangle-list',cullMode:'back'},
      depthStencil:{format:'depth24plus',depthWriteEnabled:true,depthCompare:'less'}
    }),
    device.createComputePipelineAsync({layout:'auto',compute:{module:shader(mipShader,'Elevation mips'),entryPoint:'reduce'}})
  ]);
  const U=GPUBufferUsage,T=GPUTextureUsage,queue=device.queue;
  const grid=terrainGrid(2),positions=grid.attributes.position.array;
  const buffer=(bytes,usage)=>device.createBuffer({size:bytes,usage:usage|U.COPY_DST});
  const vertices=buffer(positions.byteLength,U.VERTEX),indices=buffer(grid.index.array.byteLength,U.INDEX);
  queue.writeBuffer(vertices,0,positions);
  const state=new Float32Array(36),vp=new Matrix4(),frame=buffer(state.byteLength,U.UNIFORM);
  const sampler=(mode)=>device.createSampler({minFilter:'linear',magFilter:'linear',mipmapFilter:'linear',addressModeU:mode,addressModeV:mode});
  const repeat=sampler('repeat'),mirror=sampler('mirror-repeat');
  const bind=(pipeline,resources)=>device.createBindGroup({layout:pipeline.getBindGroupLayout(0),entries:resources.map((resource,binding)=>({binding,resource}))});
  function upload(image,levels){
    const {width,height,data}=image;
    const texture=device.createTexture({size:[width,height],format:'rgba8unorm',mipLevelCount:levels,
      usage:T.COPY_DST|T.TEXTURE_BINDING|T.STORAGE_BINDING|T.RENDER_ATTACHMENT});
    if(data)queue.writeTexture({texture},data,{bytesPerRow:4*width},[width,height]);
    else queue.copyExternalImageToTexture({source:image,flipY:true},{texture},[width,height]);
    const encoder=device.createCommandEncoder();
    const view=baseMipLevel=>texture.createView({baseMipLevel,mipLevelCount:1});
    const pass=encoder.beginComputePass();
    pass.setPipeline(mip);
    for(let i=1;i<levels;i++){
      pass.setBindGroup(0,bind(mip,[view(i-1),view(i),repeat]));
      pass.dispatchWorkgroups(Math.ceil((width>>i)/8),Math.ceil((height>>i)/8));
    }
    pass.end();queue.submit([encoder.finish()]);
    return texture;
  }
  const relief=upload(elevation.image,7),stone=upload(rock,9);
  const inputs=bind(render,[{buffer:frame},relief.createView(),stone.createView(),repeat,mirror]);
  let version=-1,count=0;
  function draw(pass,cam,w){
    grid.selectView(cam);
    if(grid.index.version!==version){
      version=grid.index.version;count=Math.min(grid.drawRange.count,grid.index.count);
      queue.writeBuffer(indices,0,grid.index.array,0,count);
    }
    vp.multiplyMatrices(cam.projectionMatrix,cam.matrixWorldInverse).toArray(state);
    cam.position.toArray(state,16);w.sun.toArray(state,20);w.sunlight.toArray(state,24);
    w.ambient.toArray(state,28);w.haze.toArray(state,32);
    queue.writeBuffer(frame,0,state);
    pass.setPipeline(render);pass.setBindGroup(0,inputs);
    pass.setIndexBuffer(indices,'uint32');pass.setVertexBuffer(0,vertices);
    pass.drawIndexed(count);
  }
  return {draw,get triangles(){return count/3},destroy(){
    grid.dispose();for(const resource of [vertices,indices,frame,relief,stone])resource.destroy();
  }};
}
