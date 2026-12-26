import * as T from '../../dist/three.module.js';
import {createJet} from '../../dist/airframe.js';

// Freeze one in-flight pose. Transform the production vertices once,
// retaining the original indices, UVs, paint and per-vertex colors.
export function bakeJet(){
  const jet=createJet(true);
  jet.update(.016,{time:3,throttle:1,burner:.12,speed:201,roll:-.18,aoa:.045});
  jet.group.updateMatrixWorld(true);
  let vertexCount=0,indexCount=0;
  const meshes=[],maps=new Set();
  jet.group.traverseVisible(o=>{
    if(!o.isMesh||o.material.isShaderMaterial)return;
    const {geometry:g,material:m}=o;
    if(!g.index||!g.attributes.normal||!g.attributes.color)throw Error('Unexpected jet mesh '+o.name);
    meshes.push(o);vertexCount+=g.attributes.position.count;indexCount+=g.index.count;
    if(m.map)maps.add(m.map);
  });
  const atlas=document.createElement('canvas'),rects=new Map();
  const pad=6;
  let x=0,y=0,row=0;
  atlas.width=2048;
  for(const map of [...maps].sort((a,b)=>b.image.height-a.image.height)){
    const {width:w,height:h}=map.image;
    if(x+w+2*pad>atlas.width){x=0;y+=row;row=0}
    rects.set(map,[x+pad,y+pad,w,h]);
    x+=w+2*pad;row=Math.max(row,h+2*pad);
  }
  atlas.height=Math.ceil((y+row+16)/16)*16;
  const ctx=atlas.getContext('2d',{willReadFrequently:true});
  ctx.fillStyle='#fff';ctx.fillRect(0,0,atlas.width,atlas.height);
  for(const [map,[x,y]] of rects)ctx.drawImage(map.image,x,y);
  const vertices=new Float32Array(vertexCount*14),indices=new Uint32Array(indexCount);
  let head=0,tail=0;
  const p=new T.Vector3(),n=p.clone(),a=p.clone(),b=p.clone(),matrix=new T.Matrix3();
  for(const o of meshes){
    const {geometry:g,material:m}=o;
    const {position,normal,color,uv}=g.attributes;
    const [left,top,w,h]=rects.get(m.map)??[6,atlas.height-8,1,1];
    matrix.getNormalMatrix(o.matrixWorld);
    for(let i=0;i<g.index.count;i++)indices[tail++]=head+g.index.getX(i);
    for(let i=0;i<position.count;i++){
      const k=(head++)*14;
      p.fromBufferAttribute(position,i);n.fromBufferAttribute(normal,i);
      const influences=o.morphTargetInfluences;
      if(influences)for(let j=0;j<influences.length;j++){
        const weight=influences[j];
        if(!weight)continue;
        a.fromBufferAttribute(g.morphAttributes.position[j],i);
        b.fromBufferAttribute(position,i);
        p.addScaledVector(a.sub(b),weight);
        if(g.morphAttributes.normal?.[j]){
          a.fromBufferAttribute(g.morphAttributes.normal[j],i);
          b.fromBufferAttribute(normal,i);
          n.addScaledVector(a.sub(b),weight);
        }
      }
      p.applyMatrix4(o.matrixWorld).toArray(vertices,k);
      n.applyNormalMatrix(matrix).toArray(vertices,k+3);
      vertices[k+6]=color.getX(i)*m.color.r;
      vertices[k+7]=color.getY(i)*m.color.g;
      vertices[k+8]=color.getZ(i)*m.color.b;
      let u=uv.getX(i),v=uv.getY(i);
      if(m.map?.wrapS===T.RepeatWrapping)u-=Math.floor(u);
      if(m.map?.wrapT===T.RepeatWrapping)v-=Math.floor(v);
      if(m.map?.flipY)v=1-v;
      vertices[k+9]=(left+.5+(w-1)*Math.min(1,Math.max(u,0)))/atlas.width;
      vertices[k+10]=(top+.5+(h-1)*Math.min(1,Math.max(v,0)))/atlas.height;
      vertices[k+11]=m.metalness??0;
      vertices[k+12]=m.roughness??.6;
      vertices[k+13]=m.transparent?1:m.name==='burner heat'?2:0;
    }
  }
  return {vertices,indices,atlas};
}

const code=`
struct Pose {
  clip:mat4x4f,
  eye:vec3f,
  up:vec3f,
  sun:vec3f,
  light:vec3f,
}
@group(0) @binding(0) var<uniform> pose:Pose;
@group(0) @binding(1) var paint:texture_2d<f32>;
@group(0) @binding(2) var linearFilter:sampler;
struct Vertex {
  @builtin(position) coord:vec4f,
  @location(0) point:vec3f,
  @location(1) normal:vec3f,
  @location(2) base:vec3f,
  @location(3) uv:vec2f,
  @location(4) params:vec3f,
}
@vertex fn vs(@location(0) point:vec3f, @location(1) normal:vec3f, @location(2) base:vec3f,
              @location(3) uv:vec2f,@location(4) params:vec3f)->Vertex{
  let p=pose.clip*vec4f(point,1);
  return Vertex(vec4f(p.xy,.5*(p.z+p.w),p.w),point,normal,base,uv,params);
}
@fragment fn fs(v:Vertex)->@location(0) vec4f{
  let paintColor=textureSample(paint,linearFilter,v.uv).rgb*v.base;
  let view=normalize(pose.eye-v.point);
  let n=normalize(v.normal)*select(-1.,1.,dot(view,v.normal)>=0.);
  let reflected=reflect(-view,n);
  let metal=v.params.x;
  let rough=v.params.y;
  let reflectSun=max(dot(reflected,pose.sun),0.);
  let fresnel=pow(1.-clamp(dot(view,n),0.,1.),4.);
  let ambient=mix(vec3f(.125,.142,.17),vec3f(.58,.65,.82),.5+.5*dot(n,pose.up));
  let direct=pose.light*max(dot(pose.sun,n),0.);
  let spec=pow(reflectSun,mix(156.,9.,rough))*mix(.67,.16,rough);
  let reflectedSky=mix(vec3f(.045,.053,.06),vec3f(.46,.537,.729),smoothstep(-.11,.25,dot(pose.up,reflected)));
  var rgb=paintColor*(ambient+direct)+pose.light*spec+
    reflectedSky*(.11+.43*metal)*(.12+fresnel);
  if(v.params.z>.5){
    rgb=reflectedSky*(.33+.48*fresnel)+pose.light*(.04+1.33*spec);
  }
  if(v.params.z>1.5){rgb=paintColor*2.25;}
  // Half alpha identifies the jet during depth and coverage checks.
  return vec4f(sqrt(max(vec3f(0),rgb)),.5);
}`;

export async function createAircraft(device,upload,format,depthFormat){
  const {vertices,indices,atlas}=bakeJet();
  const module=device.createShaderModule({code,label:'Airframe preview lighting'});
  const pipeline=await device.createRenderPipelineAsync({
    layout:'auto',vertex:{module,entryPoint:'vs',buffers:[{arrayStride:56,
      attributes:[0,12,24,36,44].map((offset,shaderLocation)=>({
        offset,shaderLocation,format:shaderLocation===3?'float32x2':'float32x3'
      }))}]},
    fragment:{module,entryPoint:'fs',targets:[{format}]},
    primitive:{topology:'triangle-list',cullMode:'none'},
    depthStencil:{format:depthFormat,depthCompare:'less',depthWriteEnabled:true}
  });
  const vbo=upload(vertices,GPUBufferUsage.VERTEX),ibo=upload(indices,GPUBufferUsage.INDEX);
  const tex=device.createTexture({size:[atlas.width,atlas.height],format:'rgba8unorm-srgb',mipLevelCount:4,
    usage:GPUTextureUsage.TEXTURE_BINDING|GPUTextureUsage.COPY_DST});
  const mip=document.createElement('canvas');
  for(let level=0;level<4;level++){
    const w=mip.width=atlas.width>>level,h=mip.height=atlas.height>>level;
    const ctx=mip.getContext('2d',{willReadFrequently:true});
    ctx.drawImage(atlas,0,0,w,h);
    device.queue.writeTexture({texture:tex,mipLevel:level},ctx.getImageData(0,0,w,h).data,{bytesPerRow:w*4},[w,h]);
  }
  const pose=new Float32Array(32);
  const uniform=device.createBuffer({size:pose.byteLength,usage:GPUBufferUsage.UNIFORM|GPUBufferUsage.COPY_DST});
  const filter=device.createSampler({magFilter:'linear',minFilter:'linear',mipmapFilter:'linear'});
  const group=device.createBindGroup({layout:pipeline.getBindGroupLayout(0),
    entries:[{binding:0,resource:{buffer:uniform}},{binding:1,resource:tex.createView()},{binding:2,resource:filter}]});
  const view=new T.Matrix4(),eye=view.clone(),clip=view.clone(),world=view.clone(),rot=new T.Euler(),v=new T.Vector3();
  function encode(pass,cam,t,w){
    view.makeRotationFromEuler(rot.set(.18+.018*Math.sin(t*3),.49+.08*Math.cos(t*2),.29+.13*Math.sin(t*2),'YXZ'));
    view.setPosition(-.14,-1.39+.12*Math.sin(t*4),-14.53+.43*Math.cos(t*3));
    clip.multiplyMatrices(cam.projectionMatrix,view).toArray(pose);
    v.setFromMatrixPosition(eye.copy(view).invert()).toArray(pose,16);
    world.multiplyMatrices(cam.matrixWorld,view).invert();
    v.set(0,1,0).transformDirection(world).toArray(pose,20);
    v.copy(w.sun).transformDirection(world).toArray(pose,24);
    w.sunlight.toArray(pose,28);
    device.queue.writeBuffer(uniform,0,pose);
    pass.setPipeline(pipeline);pass.setBindGroup(0,group);
    pass.setVertexBuffer(0,vbo);pass.setIndexBuffer(ibo,'uint32');
    pass.drawIndexed(indices.length);
  }
  return {encode,triangles:indices.length/3};
}
