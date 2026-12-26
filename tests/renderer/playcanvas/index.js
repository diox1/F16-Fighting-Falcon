// Serve the official PlayCanvas 2.25.0 playcanvas.min.mjs at this test-only URL.
import * as pc from '/playcanvas-runtime.mjs';

const vertexGLSL=`
attribute vec3 position;
attribute vec3 normal;
attribute vec3 color;
attribute vec3 offset;
uniform mat4 vp;
varying vec3 vColor;
void main(){
  gl_Position=vp*vec4(position+offset,1.);
  float diffuse=.30+1.12*max(0.,dot(normal,vec3(.36,.8,.48)));
  vColor=sqrt(clamp(color*diffuse,0.,1.));
}`;
const fragmentGLSL=`
varying vec3 vColor;
void main(){
  gl_FragColor=vec4(vColor,1.);
}`;

const attributes={
  position:pc.SEMANTIC_POSITION,normal:pc.SEMANTIC_NORMAL,
  color:pc.SEMANTIC_COLOR,offset:pc.SEMANTIC_ATTR12
};
const xyz=semantic=>({semantic,type:pc.TYPE_FLOAT32,components:3});

function upload(device,{positions,normals,colors,indices}){
  // A non-interleaved format keeps the same three packed float3 streams
  // as the other trials. Preserve 32-bit indices even for small meshes.
  const count=positions.length/3;
  const format=new pc.VertexFormat(device,[
    xyz(attributes.position),xyz(attributes.normal),xyz(attributes.color)
  ],count);
  const data=new Float32Array(positions.length*3);
  data.set(positions);data.set(normals,positions.length);data.set(colors,positions.length*2);
  const mesh=new pc.Mesh(device);
  mesh.vertexBuffer=new pc.VertexBuffer(device,format,count,{usage:pc.BUFFER_STATIC,data});
  mesh.indexBuffer[0]=new pc.IndexBuffer(device,pc.INDEXFORMAT_UINT32,indices.length,pc.BUFFER_STATIC,indices);
  mesh.primitive[0]={type:pc.PRIMITIVE_TRIANGLES,base:0,count:indices.length,indexed:true};
  return mesh;
}

export async function create(canvas,scene){
  const device=new pc.WebglGraphicsDevice(canvas,{
    antialias:false,alpha:false,depth:true,stencil:false,powerPreference:'high-performance'
  });
  const gl=device.gl,app=new pc.AppBase(canvas);
  const options=new pc.AppOptions();
  options.graphicsDevice=device;
  options.componentSystems=[pc.CameraComponentSystem];
  options.devtools=false;
  app.init(options);
  app.scene.clusteredLightingEnabled=false;
  const layer=app.scene.layers.getLayerById(pc.LAYERID_WORLD);
  layer.opaqueSortMode=pc.SORTMODE_NONE;
  const camera=new pc.Entity('Benchmark',app);
  camera.addComponent('camera',{
    layers:[pc.LAYERID_WORLD],frustumCulling:false,
    clearColor:new pc.Color(.075,.165,.285,1),clearDepth:1,clearStencilBuffer:false,
    gammaCorrection:pc.GAMMA_NONE,toneMapping:pc.TONEMAP_LINEAR
  });
  app.root.addChild(camera);
  const material=new pc.ShaderMaterial({uniqueName:'ViperBenchmark',attributes,vertexGLSL,fragmentGLSL});
  material.cull=pc.CULLFACE_NONE;
  material.blendType=pc.BLEND_NONE;
  material.depthFunc=pc.FUNC_LESS;
  const meshes=[],buffers=[],instances=[];
  let closed=false;
  function destroy(){
    if(closed)return;
    closed=true;
    layer.removeMeshInstances(instances);
    for(const instance of instances)instance.destroy();
    for(const buffer of buffers)buffer.destroy();
    // MeshInstance destroys a shared mesh when the last reference retires.
    for(const mesh of meshes)if(mesh.vertexBuffer)mesh.destroy();
    material.destroy();
    app.destroy();
    gl.getExtension('WEBGL_lose_context')?.loseContext();
  }
  try{
    for(const mesh of scene.meshes)meshes.push(upload(device,mesh));
    const format=new pc.VertexFormat(device,[xyz(attributes.offset)]);
    for(const {mesh,offsets} of scene.batches){
      if(!offsets.length)continue;
      const buffer=new pc.VertexBuffer(device,format,offsets.length/3,{usage:pc.BUFFER_STATIC,data:offsets});
      buffers.push(buffer);
      const instance=new pc.MeshInstance(meshes[mesh],material,app.root);
      instance.setInstancing(buffer,false);
      instances.push(instance);
    }
    layer.addMeshInstances(instances);
    // The harness owns frame timing. Avoid app.start() and its RAF loop.
    function draw(vp){
      material.setParameter('vp',vp);
      app.render();
    }
    const pixel=new Uint8Array(4);
    async function drain(){
      gl.readPixels(0,0,1,1,gl.RGBA,gl.UNSIGNED_BYTE,pixel);
      if(gl.getError()!==gl.NO_ERROR||gl.isContextLost())throw new Error('PlayCanvas WebGL2 draw failed');
      return null;
    }
    // Compile and initialize the draw list off the measured path.
    const clipped=new Float32Array(16);
    clipped[14]=2;clipped[15]=1;
    draw(clipped);
    await drain();
    const info={version:pc.version,backend:device.deviceType,
      depth:gl.getParameter(gl.DEPTH_BITS),samples:gl.getParameter(gl.SAMPLES),
      renderer:gl.getParameter(gl.RENDERER),batches:instances.length};
    return {name:'PlayCanvas',draw,drain,destroy,info};
  }catch(error){
    destroy();
    throw error;
  }
}
