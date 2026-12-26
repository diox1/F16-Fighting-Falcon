import {width,height,background,cull} from './dense-scene.js';

const vertex=`#version 300 es
precision highp float;
precision highp int;
layout(location=0) in vec3 point;
layout(location=1) in ivec4 item;
uniform mat4 vp;
out vec3 tint;
void main(){
  vec3 q=point;
  if((item.w&64)!=0)q.xz=vec2(-point.z,point.x);
  if((item.w&128)!=0)q.xz=-q.xz;
  float sizeM=float(item.w&63)*.25;
  vec3 world=vec3(item.xyz)*.25+q*sizeM;
  gl_Position=vp*vec4(world,1.);
  float grain=float((item.w>>8)&31)*.012;
  tint=vec3(.52,.54,.55)*(.5+.24*q.y+.18*q.x+grain);
}`;
const fragment=`#version 300 es
precision highp float;
in vec3 tint;
out vec4 color;
void main(){color=vec4(tint,1.);}`;

export function webgl(mesh,objects,timers){
  const canvas=document.createElement('canvas');
  canvas.width=canvas.height=1;
  const gl=canvas.getContext('webgl2',{powerPreference:'high-performance',antialias:false,depth:false});
  if(!gl)throw Error('WebGL2 unavailable');
  const program=gl.createProgram(),framebuffer=gl.createFramebuffer();
  const geometry=gl.createBuffer(),index=gl.createBuffer(),stream=gl.createBuffer();
  const surface=gl.createRenderbuffer(),depth=gl.createRenderbuffer();
  const pixel=new Uint8Array(4),packed=new Int32Array(objects.length);
  const timer=timers&&gl.getExtension('EXT_disjoint_timer_query_webgl2');
  const times=[],pending=[],pool=[];
  function destroy(){
    for(const q of [...pool,...pending])gl.deleteQuery(q);
    for(const b of [geometry,index,stream])gl.deleteBuffer(b);
    gl.deleteRenderbuffer(surface);gl.deleteRenderbuffer(depth);
    gl.deleteFramebuffer(framebuffer);gl.deleteProgram(program);
    gl.getExtension('WEBGL_lose_context')?.loseContext();
  }
  function check(){
    if(gl.isContextLost()||gl.getError()!==gl.NO_ERROR)throw Error('WebGL2 rendering failed');
  }
  try{
    for(const [stage,text] of [[gl.VERTEX_SHADER,vertex],[gl.FRAGMENT_SHADER,fragment]]){
      const s=gl.createShader(stage);
      gl.shaderSource(s,text);gl.compileShader(s);gl.attachShader(program,s);gl.deleteShader(s);
      if(!gl.getShaderParameter(s,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(s));
    }
    gl.linkProgram(program);
    if(!gl.getProgramParameter(program,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(program));
    gl.useProgram(program);
    const vp=gl.getUniformLocation(program,'vp');
    gl.bindFramebuffer(gl.FRAMEBUFFER,framebuffer);
    for(const [target,format,attachment] of [[surface,gl.RGBA8,gl.COLOR_ATTACHMENT0],
      [depth,gl.DEPTH_COMPONENT24,gl.DEPTH_ATTACHMENT]]){
      gl.bindRenderbuffer(gl.RENDERBUFFER,target);
      gl.renderbufferStorage(gl.RENDERBUFFER,format,width,height);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER,attachment,gl.RENDERBUFFER,target);
    }
    if(gl.checkFramebufferStatus(gl.FRAMEBUFFER)!==gl.FRAMEBUFFER_COMPLETE)throw Error('Incomplete GL target');
    gl.viewport(0,0,width,height);gl.enable(gl.DEPTH_TEST);gl.disable(gl.DITHER);
    gl.clearColor(...background);
    gl.bindBuffer(gl.ARRAY_BUFFER,geometry);
    gl.bufferData(gl.ARRAY_BUFFER,mesh.vertices,gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);gl.vertexAttribPointer(0,3,gl.FLOAT,false,12,0);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,index);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER,mesh.indices,gl.STATIC_DRAW);
    gl.bindBuffer(gl.ARRAY_BUFFER,stream);gl.bufferData(gl.ARRAY_BUFFER,objects.byteLength,gl.STREAM_DRAW);
    gl.enableVertexAttribArray(1);gl.vertexAttribIPointer(1,4,gl.INT,16,0);gl.vertexAttribDivisor(1,1);
    if(timer)for(let i=0;i<12;i++)pool.push(gl.createQuery());
    let count=0;
    function draw(frame,sample){
      count=cull(objects,frame.planes,packed);
      gl.uniformMatrix4fv(vp,false,frame.matrix);
      if(count)gl.bufferSubData(gl.ARRAY_BUFFER,0,packed,0,4*count);
      const query=sample>=0&&pool.pop();
      if(query)gl.beginQuery(timer.TIME_ELAPSED_EXT,query);
      gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
      gl.drawElementsInstanced(gl.TRIANGLES,mesh.indices.length,gl.UNSIGNED_INT,0,count);
      if(query){gl.endQuery(timer.TIME_ELAPSED_EXT);pending.push(query)}
      return count;
    }
    function drain(){
      gl.readPixels(0,0,1,1,gl.RGBA,gl.UNSIGNED_BYTE,pixel);
    }
    function poll(){
      check();
      if(!timer)return;
      if(gl.getParameter(timer.GPU_DISJOINT_EXT)){
        while(pending.length)pool.push(pending.pop());
      }
      while(pending.length&&gl.getQueryParameter(pending[0],gl.QUERY_RESULT_AVAILABLE)){
        const q=pending.shift(),ns=gl.getQueryParameter(q,gl.QUERY_RESULT);
        if(ns>0)times.push(ns/1e6);
        pool.push(q);
      }
    }
    async function gpuTimes(){
      for(let i=0;i<8&&pending.length;i++){
        await new Promise(requestAnimationFrame);poll();
      }
      return times;
    }
    function read(){
      const data=new Uint8Array(width*height*4),pixels=new Uint8Array(data.length);
      gl.readPixels(0,0,width,height,gl.RGBA,gl.UNSIGNED_BYTE,data);
      for(let y=0;y<height;y++){
        const row=y*width*4;
        pixels.set(data.subarray(row,row+width*4),(height-y-1)*width*4);
      }
      check();
      return {items:packed.slice(0,4*count),pixels};
    }
    check();
    return {name:'WebGL2',draw,drain,poll,gpuTimes,read,destroy};
  }catch(e){destroy();throw e}
}
