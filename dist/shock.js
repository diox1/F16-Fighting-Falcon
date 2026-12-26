import * as T from './three.module.js';

const clamp=x=>Math.min(1,Math.max(0,x));
const smooth=(a,b,x)=>{const q=clamp((x-a)/(b-a));return q*q*(3-2*q)};

// Integrate in planes perpendicular to the sight line. An oblique view
// never grazes the sample planes and each slice still depth-tests against
// the wings, tail and exhaust of the aircraft.
const slices=33;
function shells(){
  const geometry=new T.InstancedBufferGeometry(),unit=new T.PlaneGeometry(2,2);
  geometry.index=unit.index;
  geometry.setAttribute('position',unit.attributes.position);
  geometry.instanceCount=slices;
  return geometry;
}
const shared=`
precision highp sampler3D;
uniform sampler3D volume;
uniform vec3 eye,sun,sky,key;
uniform float clock,drift,span,lengthZ,breakup,power,opening;
varying vec3 localPos;
varying float stepLength;
`;
const vertexShader=shared+`
void main(){
  vec3 center=vec3(0.,0.,lengthZ*.56);
  vec3 view=normalize(eye-center);
  vec3 u=normalize(cross(view,abs(view.y)>.96?vec3(1.,0.,0.):vec3(0.,1.,0.)));
  vec3 v=cross(view,u);
  float t=(float(gl_InstanceID)+.5)/${slices}.;
  vec3 halfbox=vec3(span*1.19,span*1.12,lengthZ*.78);
  float width=dot(abs(u),halfbox),height=dot(abs(v),halfbox);
  float depth=dot(abs(view),halfbox);
  stepLength=2.*depth/${slices}.;
  localPos=center+u*position.x*width+v*position.y*height+view*(2.*t-1.)*depth;
  gl_Position=projectionMatrix*modelViewMatrix*vec4(localPos,1.);
}`;
const fragmentShader=shared+`
void main(){
  vec3 toEye=eye-localPos;
  vec3 view=normalize(toEye);
  float jitter=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))))-.5;
  vec3 p=localPos+view*stepLength*jitter*.66;
  vec2 transverse=p.xy/vec2(span,span*.915);
  float r=length(transverse);
  float z=p.z/lengthZ;
  if(r>1.16||z<-.12||z>1.32||r<.05)discard;
  vec3 uv=vec3(transverse*.58,z*.53-drift*.69);
  vec4 swirl=texture(volume,uv);
  vec4 eddies=texture(volume,uv*vec3(3.11,3.11,1.97)+.133*swirl.gbr-vec3(0.,0.,drift*.36));
  float filament=texture(volume,uv*vec3(9.8,9.8,3.74)+eddies.bra*.19).g;
  float moisture=dot(swirl.rg-.5,vec2(.73,.54))+.39*(eddies.r-.5)+.3*(eddies.a-.5)+.24*(filament-.5);
  float radius=r+moisture*(.048+.222*breakup);
  // Rapid condensation along a pressure front. The downstream face
  // evaporates almost normal to the fuselage and frays into streamers.
  float front=.015+.73*radius+.138*radius*radius;
  float back=.708+.172*radius+.13*moisture;
  float rim=smoothstep(.104+.49*breakup,.34+.42*breakup,radius)
    *(1.-smoothstep(.68,.99,radius));
  float face=smoothstep(front-.057,front+.063,z);
  float tail=1.-smoothstep(back-.13,back+.067+.33*breakup,z);
  // The cold leading edge condenses first and catches a hard line of
  // sunlight. Let it disappear as the trailing veil tears into wisps.
  float lip=opening*(1.-breakup)*rim*(1.-smoothstep(.019,.098,abs(z-front)));
  float body=(face*rim+.47*lip)*tail;
  float streak=face*rim*smoothstep(.04,.34,moisture)*.38*(1.-smoothstep(.66,1.22,z));
  float density=(body+streak)*clamp(.83+moisture*1.17,.08,1.42);
  density*=mix(1.,smoothstep(-.082,.145,moisture),breakup);
  if(density<.004)discard;
  vec3 radial=vec3(normalize(transverse),0.);
  vec3 N=normalize(radial-vec3(0.,0.,span/lengthZ));
  float sunward=dot(N,sun);
  float silver=pow(max(0.,dot(-view,sun)),7.);
  float shade=clamp(.38+.61*sunward+.27*moisture+.15*radial.y,0.,1.);
  vec3 light=sky*(.73+.12*radial.y)+key*(.089+.46*shade+.151*silver)+vec3(.108,.119,.133);
  light+=lip*(.11*sky+.19*key*(shade+.28*silver));
  float sigma=density*power*stepLength*.62*smoothstep(.8,2.7,length(toEye));
  gl_FragColor=vec4(light,1.-exp(-sigma));
  #include <colorspace_fragment>
}`;

export function sonic(scene,volume){
  const u={volume:{value:volume}};
  for(const n of ['eye','sun'])u[n]={value:new T.Vector3()};
  for(const n of ['sky','key'])u[n]={value:new T.Color()};
  for(const n of ['clock','drift','span','lengthZ','breakup','power','opening'])u[n]={value:0};
  const material=new T.ShaderMaterial({
    vertexShader,fragmentShader,uniforms:u,transparent:true,side:T.DoubleSide,
    depthTest:true,depthWrite:false,forceSinglePass:true,toneMapped:false
  });
  const veil=new T.Mesh(shells(),material);
  veil.name='Transonic condensation';veil.visible=false;
  veil.frustumCulled=false;veil.renderOrder=8;
  scene.add(veil);
  const inverse=new T.Quaternion(),crossing=new T.Quaternion();
  const direction=new T.Vector3(),start=new T.Vector3(),shift=new T.Vector3();
  let owner=null,previous=Infinity;
  return (jet,f,w,camera)=>{
    const age=f.boomAge??Infinity;
    const pulse=age>=0&&age<.887;
    const near=f.mach<1&&f.boomArmed!==false&&age>=16?smooth(.957,.999,f.mach):0;
    veil.visible=!f.crashed&&!f.grounded&&(pulse||near>.005);
    if(!veil.visible){owner=null;previous=Infinity;return}
    const clock=f.time;
    const t=pulse?age*1.23:0;
    // Hold the initial direction while the aircraft banks away from the
    // released front. Use world-space displacements only for this short lag.
    if(!pulse||f!==owner||age<previous){
      crossing.copy(f.rot||jet.quaternion);
      direction.set(0,0,-1).applyQuaternion(crossing);
      start.copy(jet.position);
    }
    previous=age;owner=f;
    const release=smooth(.132,.795,t),open=smooth(.003,.196,t);
    const fade=1-smooth(.397,1.09,t);
    const wet=clamp((w.wet||0)*.53+(w.mist||0)*.46+(w.storm||0)*.21);
    const quiver=.848+.103*Math.sin(clock*29.72)+.046*Math.cos(clock*17.3);
    const pre=.45*near*quiver;
    u.power.value=pulse?
      (.43+1.03*smooth(0,.104,t))*fade*(.956+.044*Math.sin(clock*19.5))*(.87+.29*wet)*(.5+.5*clamp((f.density||1)*1.78)):
      pre*(1+.21*wet);
    u.breakup.value=smooth(.196,.958,t);
    u.opening.value=open;
    u.clock.value=clock;
    u.drift.value=clock*.261+t*.287;
    u.span.value=(pulse?4.71:2.91+near*1.8)+open*(2.38-.71*u.breakup.value)+t*t*5.36;
    u.lengthZ.value=(pulse?5.15:3.7+1.45*near)+.97*open+.71*release;
    veil.quaternion.copy(jet.quaternion).slerp(crossing,.44+.56*release);
    veil.position.copy(jet.position);
    if(pulse){
      shift.subVectors(jet.position,start);
      shift.addScaledVector(direction,-shift.dot(direction)).clampLength(0,4.5);
      veil.position.addScaledVector(shift,-.62*release);
    }
    veil.position.addScaledVector(direction,1.92-t*1.52-15.5*t*t*t);
    inverse.copy(veil.quaternion).invert();
    u.eye.value.subVectors(camera.position,veil.position).applyQuaternion(inverse);
    u.sun.value.copy(w.sun).applyQuaternion(inverse);
    u.sky.value.copy(w.ambient);
    u.key.value.copy(w.sunlight).multiplyScalar(1-.43*(w.mist||0));
  };
}
