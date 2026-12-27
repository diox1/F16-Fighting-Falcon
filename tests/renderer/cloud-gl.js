// Read the same shader as the flight renderer without importing or executing
// the module. Fail clearly if a change to the source invalidates the trial.
async function cloudShader(){
  const response=await fetch('/dist/atmosphere.js');
  if(!response.ok)throw Error('Cloud shader source unavailable ('+response.status+')');
  const source=await response.text();
  function section(marker){
    const start=source.indexOf(marker);
    const end=source.indexOf('`;',start+marker.length);
    if(start<0||end<0)throw Error('Missing shader section '+marker);
    return source.slice(start+marker.length,end);
  }
  const shader=section('const common=`')+section('const clouds=common+`');
  const cutoff='float raw=readDepth(vUv);';
  if(!shader.includes(cutoff))throw Error('Cloud depth expression changed');
  return `#version 300 es
precision highp float;
precision highp int;
#define varying in
#define texture2D texture
layout(location=0) out vec4 result;
#define gl_FragColor result
`+shader.replace(cutoff,'float raw=1.;');
}

const vertex=`#version 300 es
out vec2 vUv;
void main(){
  vUv=vec2((gl_VertexID<<1)&2,gl_VertexID&2);
  gl_Position=vec4(2.*vUv-1.,0.,1.);
}`;

export async function create(width,height,volume,timers=true,transform=source=>source){
  const fragment=transform(await cloudShader());
  const canvas=document.createElement('canvas');
  canvas.width=canvas.height=1;
  const gl=canvas.getContext('webgl2',{
    antialias:false,depth:false,stencil:false,powerPreference:'high-performance'
  });
  if(!gl)throw Error('WebGL2 unavailable');
  const program=gl.createProgram(),target=gl.createFramebuffer();
  const color=gl.createTexture(),noise=gl.createTexture(),empty=gl.createTexture();
  const timer=timers&&gl.getExtension('EXT_disjoint_timer_query_webgl2');
  const available=[],pending=[],pixel=new Uint8Array(4);
  let closed=false;
  function destroy(){
    if(closed)return;
    closed=true;
    for(const q of [...available,...pending])gl.deleteQuery(q);
    gl.deleteFramebuffer(target);
    gl.deleteTexture(color);gl.deleteTexture(noise);gl.deleteTexture(empty);
    gl.deleteProgram(program);
    gl.getExtension('WEBGL_lose_context')?.loseContext();
  }
  try{
    for(const [type,source] of [[gl.VERTEX_SHADER,vertex],[gl.FRAGMENT_SHADER,fragment]]){
      const shader=gl.createShader(type);
      gl.shaderSource(shader,source);
      gl.compileShader(shader);
      gl.attachShader(program,shader);
      gl.deleteShader(shader);
      if(!gl.getShaderParameter(shader,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(shader));
    }
    gl.linkProgram(program);
    if(!gl.getProgramParameter(program,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(program));
    gl.useProgram(program);
    const location=key=>gl.getUniformLocation(program,key);
    const matrix=location('rayMatrix');
    const vectors=['eye','sun','sunlight','haze','ambient'];
    const floats=['clock','storm','deckStorm','cloud','base','gold','flash','frameOffset','steps'];
    const vectorLocations=vectors.map(location),floatLocations=floats.map(location);

    gl.bindTexture(gl.TEXTURE_2D,color);
    gl.texStorage2D(gl.TEXTURE_2D,1,gl.RGBA8,width,height);
    gl.bindFramebuffer(gl.FRAMEBUFFER,target);
    gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.TEXTURE_2D,color,0);
    if(gl.checkFramebufferStatus(gl.FRAMEBUFFER)!==gl.FRAMEBUFFER_COMPLETE)throw Error('Cloud framebuffer incomplete');
    gl.bindTexture(gl.TEXTURE_2D,null);
    gl.viewport(0,0,width,height);
    gl.disable(gl.DITHER);

    // Match the linear, repeating, non-mipmapped RGBA8 volume used in flight.
    const image=volume.image;
    gl.bindTexture(gl.TEXTURE_3D,noise);
    gl.texImage3D(gl.TEXTURE_3D,0,gl.RGBA8,image.width,image.height,image.depth,0,gl.RGBA,gl.UNSIGNED_BYTE,image.data);
    for(const axis of [gl.TEXTURE_WRAP_S,gl.TEXTURE_WRAP_T,gl.TEXTURE_WRAP_R])
      gl.texParameteri(gl.TEXTURE_3D,axis,gl.REPEAT);
    for(const filter of [gl.TEXTURE_MIN_FILTER,gl.TEXTURE_MAG_FILTER])
      gl.texParameteri(gl.TEXTURE_3D,filter,gl.LINEAR);
    gl.uniform1i(location('noiseTex'),0);
    // Keep the original history branch disabled. The sampler still needs
    // its own unit, distinct from the 3D field and the active attachment.
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D,empty);
    gl.texStorage2D(gl.TEXTURE_2D,1,gl.RGBA8,1,1);
    gl.uniform1i(location('depthMap'),1);
    gl.uniform1i(location('historyMap'),1);
    gl.uniform1f(location('historyWeight'),0);
    if(timer)for(let i=0;i<8;i++)available.push(gl.createQuery());

    function draw(frame){
      gl.uniformMatrix4fv(matrix,false,frame.rayMatrix);
      for(let i=0;i<vectors.length;i++)gl.uniform3fv(vectorLocations[i],frame[vectors[i]]);
      for(let i=0;i<floats.length;i++)gl.uniform1f(floatLocations[i],frame[floats[i]]);
      const query=available.pop();
      if(query)gl.beginQuery(timer.TIME_ELAPSED_EXT,query);
      gl.drawArrays(gl.TRIANGLES,0,3);
      if(query){
        gl.endQuery(timer.TIME_ELAPSED_EXT);
        pending.push(query);
      }
    }
    function check(){
      if(gl.getError()!==gl.NO_ERROR||gl.isContextLost())throw Error('WebGL2 cloud draw failed');
    }
    async function drain(){
      gl.readPixels(0,0,1,1,gl.RGBA,gl.UNSIGNED_BYTE,pixel);
      check();
      if(!timer)return null;
      let ms=null;
      if(gl.getParameter(timer.GPU_DISJOINT_EXT)){
        while(pending.length)available.push(pending.shift());
      }else{
        // Browser timer results are often deferred to the next frame.
        while(pending.length&&gl.getQueryParameter(pending[0],gl.QUERY_RESULT_AVAILABLE)){
          const q=pending.shift(),ns=gl.getQueryParameter(q,gl.QUERY_RESULT);
          available.push(q);
          if(ns>0)ms=ns/1e6;
        }
      }
      return ms;
    }
    async function read(){
      const stride=width*4,rgba=new Uint8Array(height*stride);
      gl.readPixels(0,0,width,height,gl.RGBA,gl.UNSIGNED_BYTE,rgba);
      check();
      const row=new Uint8Array(stride);
      for(let a=0,b=rgba.length-stride;a<b;a+=stride,b-=stride){
        row.set(rgba.subarray(a,a+stride));
        rgba.copyWithin(a,b,b+stride);
        rgba.set(row,b);
      }
      return rgba;
    }
    check();
    return {draw,drain,read,destroy};
  }catch(error){
    destroy();
    throw error;
  }
}
