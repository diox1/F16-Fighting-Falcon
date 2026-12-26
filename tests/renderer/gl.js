import * as T from '../../dist/three.module.js';

const vertexShader=`precision highp float;
layout(location=0) in vec3 position;
layout(location=1) in vec3 normal;
layout(location=2) in vec3 albedo;
layout(location=3) in vec3 delta;
uniform mat4 vp;
out vec3 lit;
void main(){
  gl_Position=vp*vec4(position+delta,1.);
  lit=sqrt(clamp(albedo*(.30+1.12*max(0.,dot(normal,vec3(.36,.8,.48)))),0.,1.));
}`;
const fragmentShader=`precision highp float;
in vec3 lit;
out vec4 result;
void main(){result=vec4(lit,1.);}`;
const options={alpha:false,antialias:false,powerPreference:'high-performance',stencil:false};
const sky=[.075,.165,.285];

function adapter(name,gl,draw,dispose){
  const pixel=new Uint8Array(4);
  async function drain(){
    gl.readPixels(0,0,1,1,gl.RGBA,gl.UNSIGNED_BYTE,pixel);
    if(gl.getError()!==gl.NO_ERROR||gl.isContextLost())throw new Error('WebGL2 draw failed');
  }
  return {name,draw,drain,destroy(){dispose();gl.getExtension('WEBGL_lose_context')?.loseContext()},
    info:{depth:gl.getParameter(gl.DEPTH_BITS),samples:gl.getParameter(gl.SAMPLES)}};
}

export function raw(canvas,scene){
  const gl=canvas.getContext('webgl2',options);
  if(!gl)throw new Error('WebGL2 unavailable');
  const program=gl.createProgram();
  for(const [kind,src] of [[gl.VERTEX_SHADER,vertexShader],[gl.FRAGMENT_SHADER,fragmentShader]]){
    const shader=gl.createShader(kind);
    gl.shaderSource(shader,'#version 300 es\n'+src);
    gl.compileShader(shader);
    if(!gl.getShaderParameter(shader,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(shader));
    gl.attachShader(program,shader);gl.deleteShader(shader);
  }
  gl.linkProgram(program);
  if(!gl.getProgramParameter(program,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(program));
  gl.useProgram(program);
  const vp=gl.getUniformLocation(program,'vp');
  function buffer(data,target=gl.ARRAY_BUFFER){
    const b=gl.createBuffer();
    gl.bindBuffer(target,b);gl.bufferData(target,data,gl.STATIC_DRAW);
    return b;
  }
  const geo=scene.meshes.map(m=>({
    attributes:[buffer(m.positions),buffer(m.normals),buffer(m.colors)],
    index:buffer(m.indices,gl.ELEMENT_ARRAY_BUFFER),count:m.indices.length
  }));
  const draws=scene.batches.map(({mesh,offsets})=>{
    const vao=gl.createVertexArray(),g=geo[mesh];
    gl.bindVertexArray(vao);
    [...g.attributes,buffer(offsets)].forEach((b,i)=>{
      gl.bindBuffer(gl.ARRAY_BUFFER,b);
      gl.enableVertexAttribArray(i);
      gl.vertexAttribPointer(i,3,gl.FLOAT,false,0,0);
    });
    gl.vertexAttribDivisor(3,1);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,g.index);
    return {vao,count:g.count,instances:offsets.length/3};
  });
  gl.enable(gl.DEPTH_TEST);gl.depthFunc(gl.LESS);gl.clearColor(...sky,1);
  return adapter('WebGL2',gl,matrix=>{
    gl.uniformMatrix4fv(vp,false,matrix);
    gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
    for(const d of draws){
      gl.bindVertexArray(d.vao);
      gl.drawElementsInstanced(gl.TRIANGLES,d.count,gl.UNSIGNED_INT,0,d.instances);
    }
  },()=>gl.deleteProgram(program));
}

export function three(canvas,scene){
  const renderer=new T.WebGLRenderer({...options,canvas});
  renderer.outputColorSpace=T.LinearSRGBColorSpace;
  renderer.setClearColor(new T.Color(...sky),1);
  renderer.sortObjects=false;
  const world=new T.Scene(),camera=new T.Camera(),vp=new T.Matrix4();
  const mat=new T.RawShaderMaterial({glslVersion:T.GLSL3,vertexShader,fragmentShader,
    side:T.DoubleSide,depthFunc:T.LessDepth,uniforms:{vp:{value:vp}}});
  const geo=scene.meshes.map(m=>({
    attrs:[m.positions,m.normals,m.colors].map(a=>new T.BufferAttribute(a,3)),
    indices:new T.BufferAttribute(m.indices,1)
  }));
  for(const {mesh,offsets} of scene.batches){
    const g=new T.InstancedBufferGeometry(),src=geo[mesh];
    ['position','normal','albedo'].forEach((key,i)=>g.setAttribute(key,src.attrs[i]));
    g.setIndex(src.indices);
    g.setAttribute('delta',new T.InstancedBufferAttribute(offsets,3));
    g.instanceCount=offsets.length/3;
    const obj=new T.Mesh(g,mat);
    obj.matrixAutoUpdate=false;obj.frustumCulled=false;
    world.add(obj);
  }
  return adapter('Three r'+T.REVISION,renderer.getContext(),matrix=>{
    vp.fromArray(matrix);renderer.render(world,camera);
    if(renderer.info.render.calls!==scene.batches.length)throw Error('Unexpected draw count');
  },()=>{world.children.forEach(o=>o.geometry.dispose());mat.dispose();renderer.dispose()});
}
