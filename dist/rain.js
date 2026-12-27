import * as T from './three.module.js';

// A wind-driven volume of rain surrounding the exterior camera. Each drop is
// integrated over the shutter interval, in world space, so a side view streams
// across the frame while a chase view rushes past the camera.
export function precipitation(scene){
  const count=10500;
  let state=34753;
  const rand=()=>((state=Math.imul(state,1103515245)+12345>>>0)/4294967296);
  const geometry=new T.InstancedBufferGeometry();
  const mesh=new T.PlaneGeometry(2,2);
  geometry.setAttribute('position',mesh.getAttribute('position'));
  geometry.index=mesh.index;geometry.instanceCount=count;
  geometry.setAttribute('particle',new T.InstancedBufferAttribute(Float32Array.from({length:count*4},rand),4));
  const uniforms={rain:{value:0},velocity:{value:new T.Vector3()},clock:{value:0},size:{value:new T.Vector2()}};
  const material=new T.ShaderMaterial({
    uniforms,depthWrite:false,transparent:true,side:T.DoubleSide,forceSinglePass:true,
    vertexShader:`
      uniform vec3 velocity;
      uniform float clock,rain;
      uniform vec2 size;
      attribute vec4 particle;
      varying float brightness;
      varying vec2 coord;
      void main(){
        // Carry the shower in the same direction as its parent cloud.
        vec3 wind=vec3(-8.,-11.-6.*particle.w,-2.5);
        vec3 pos=mod(particle.xyz*29.+clock*wind-cameraPosition,29.)-14.5;
        vec3 a=mat3(viewMatrix)*pos;
        float shutter=mix(.004,.011,particle.w);
        vec3 b=a+mat3(viewMatrix)*(wind-velocity)*shutter;
        if(a.z>-.54||b.z>-.54||particle.w>rain+.22){
          gl_Position=vec4(2.,2.,2.,1.);return;
        }
        vec4 p=projectionMatrix*vec4(a,1.);
        vec4 q=projectionMatrix*vec4(b,1.);
        vec2 v=(q.xy/q.w-p.xy/p.w)*size;
        vec2 normal=normalize(vec2(-v.y,v.x)+vec2(.0001));
        float width=mix(.7,1.7,particle.w)*min(1.,5./max(1.,-a.z));
        vec4 rect=mix(p,q,.5+.5*position.y);
        rect.xy+=normal*position.x*rect.w*width*1.57/size;
        coord=position.xy;
        float fade=smoothstep(particle.w-.22,particle.w-.1,rain);
        brightness=(.13+.28*particle.w)*rain*fade*(1.-smoothstep(8.,15.,length(pos)));
        gl_Position=rect;
      }
    `,
    fragmentShader:`
      varying vec2 coord;
      varying float brightness;
      void main(){
        float opacity=(1.-abs(coord.x))*(1.-abs(coord.y)*.86);
        gl_FragColor=vec4(.87,.935,1.,brightness*opacity);
      }
    `
  });
  const rain=new T.Mesh(geometry,material);
  rain.frustumCulled=false;rain.renderOrder=28;
  scene.add(rain);
  return (f,w,width,height,external,rescue)=>{
    rain.visible=external&&(w.rain||0)>.016;
    if(!rain.visible)return;
    uniforms.size.value.set(width,height);
    uniforms.rain.value=w.rain;
    // The aircraft clock stops on breakup. Rain should keep falling past
    // the pilot at canopy speed through the entire descent.
    uniforms.clock.value=f.time+(rescue?f.crashTime:0);
    if(rescue?.vel)uniforms.velocity.value.copy(rescue.vel);
    else uniforms.velocity.value.copy(f.forward).multiplyScalar(f.speed);
  };
}
