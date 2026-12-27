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
uniform float drift,span,lengthZ,breakup,power,opening,formation,layers;
varying vec3 localPos;
varying float stepLength;
`;
const vertexShader=shared+`
void main(){
  vec3 center=vec3(0.,0.,lengthZ*.56);
  vec3 delta=eye-center;
  vec3 view=dot(delta,delta)<.00001?vec3(0.,0.,1.):normalize(delta);
  vec3 u=normalize(cross(view,abs(view.y)>.96?vec3(1.,0.,0.):vec3(0.,1.,0.)));
  vec3 v=cross(view,u);
  float t=(float(gl_InstanceID)+.5)/layers;
  vec3 halfbox=vec3(span*1.19,span*1.12,lengthZ*.78);
  float width=dot(abs(u),halfbox),height=dot(abs(v),halfbox);
  float depth=dot(abs(view),halfbox);
  stepLength=2.*depth/layers;
  localPos=center+u*position.x*width+v*position.y*height+view*(2.*t-1.)*depth;
  gl_Position=projectionMatrix*modelViewMatrix*vec4(localPos,1.);
}`;
const fragmentShader=shared+`
void main(){
  vec3 toEye=eye-localPos;
  vec3 view=normalize(toEye);
  float jitter=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))))-.5;
  // As the front sweeps past the lens the distance between slices can
  // exceed a metre. Limit jitter in world space to keep wisps coherent.
  vec3 p=localPos+view*jitter*min(stepLength*.4,.104-.072*breakup);
  vec2 transverse=p.xy/vec2(span,span*.915);
  float r=length(transverse);
  float z=p.z/lengthZ;
  // Skip the empty volume in front of the sloping pressure surface
  // before the noise lookups, especially as it passes the chase camera.
  if(r>1.16||z<.62*r-.1-.23*breakup||z>1.22||r<.05)discard;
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
  float hollow=.11+.18*smoothstep(.39,1.,opening)+.31*breakup;
  float rim=smoothstep(hollow,hollow+.204,radius)
    *(1.-smoothstep(.68,.99,radius));
  float face=smoothstep(front-.057,front+.063,z);
  float tail=1.-smoothstep(back-.13,back+.067+.33*breakup,z);
  // The cold leading edge condenses first and catches a hard line of
  // sunlight. Let it disappear as the trailing veil tears into wisps.
  float lip=opening*(1.-breakup)*rim*(1.-smoothstep(.019,.098,abs(z-front)));
  float body=(face*rim+.47*lip)*tail;
  float streak=face*rim*smoothstep(.04,.34,moisture)*.38*(1.-smoothstep(.66,1.22,z));
  float density=(body+streak)*clamp(.83+moisture*1.17,.08,1.42);
  // Wisps form above the wing roots first. As compression rises, the
  // patches spread up over the spine and meet under the fuselage.
  float dy=abs(transverse.y-.11-.17*moisture);
  float wings=1.-smoothstep(.075+.35*formation,.26+.56*formation,dy);
  float patches=.4+1.1*smoothstep(-.16,.18,moisture);
  density*=mix(wings*patches,1.,formation*formation);
  density*=mix(1.,smoothstep(-.082,.145,moisture),breakup);
  if(density<.004)discard;
  vec3 radial=vec3(normalize(transverse),0.);
  vec3 N=normalize(radial-vec3(0.,0.,span/lengthZ));
  float sunward=dot(N,sun);
  float silver=pow(max(0.,dot(-view,sun)),7.);
  float shade=clamp(.38+.61*sunward+.27*moisture+.15*radial.y,0.,1.);
  vec3 light=sky*(.73+.12*radial.y)+key*(.089+.46*shade+.151*silver)+vec3(.108,.119,.133);
  light+=lip*(.11*sky+.19*key*(shade+.28*silver));
  // Broadside rays cross both sides of the collar. Reduce extinction
  // there so the inner shear and the wing beneath remain legible.
  float extinction=.32+.30*smoothstep(.19,.85,abs(view.z));
  float sigma=density*power*stepLength*extinction*smoothstep(.8,2.7,length(toEye));
  gl_FragColor=vec4(light,1.-exp(-sigma));
  #include <colorspace_fragment>
}`;

export function sonic(scene,volume){
  const u={volume:{value:volume}};
  for(const n of ['eye','sun'])u[n]={value:new T.Vector3()};
  for(const n of ['sky','key'])u[n]={value:new T.Color()};
  for(const n of ['drift','span','lengthZ','breakup','power','opening','formation','layers'])u[n]={value:0};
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
    const pulse=age>=0&&age<1.16;
    const build=pulse?1:clamp(f.sonicBuild||0);
    veil.visible=!f.crashed&&!f.grounded&&build>.005;
    if(!veil.visible){owner=null;previous=Infinity;return}
    const clock=f.time;
    const t=pulse?age:0;
    // Hold the initial direction while the aircraft banks away from the
    // released front. Use world-space displacements only for this short lag.
    if(!pulse||f!==owner||age<previous){
      crossing.copy(f.rot||jet.quaternion);
      direction.set(0,0,-1).applyQuaternion(crossing);
      start.copy(jet.position);
    }
    previous=age;owner=f;
    const release=smooth(.125,.85,t),open=smooth(0,.24,t);
    const fade=1-smooth(.42,1.16,t);
    const wet=clamp((w.wet||0)*.53+(w.mist||0)*.46+(w.storm||0)*.21);
    // Match the last frame of compression exactly at release. For the
    // next quarter second the veil thickens and the centre opens up,
    // then the front radiates out and peels back along the slipstream.
    const quiver=.94+.044*Math.sin(clock*14.72)+.03*Math.cos(clock*9.3);
    const air=.58+.42*clamp((f.density??1)*1.78);
    const spread=build*(1.42-.42*build);
    u.power.value=(.84*spread+.88*smooth(0,.13,t))*fade*quiver*(.90+.28*wet)*air;
    u.breakup.value=smooth(.23,1.06,t);
    u.formation.value=smooth(.088,.915,build);
    u.opening.value=.38*build+.62*open;
    u.drift.value=clock*.3+t*.46;
    u.span.value=2.95+2.28*spread+open*(3.22-.71*u.breakup.value)+t*t*5.9;
    u.lengthZ.value=3.95+1.41*spread+.97*open+.71*release;
    // Spend the full slice budget only on the opaque collar. Integrating
    // actual distance per slice keeps opacity independent of sample count.
    // Round only at submission so the interior samples slide continuously.
    u.layers.value=slices-16*(1-build)-18*smooth(.31,.93,t);
    veil.geometry.instanceCount=Math.round(u.layers.value);
    veil.quaternion.copy(jet.quaternion).slerp(crossing,.44+.56*release);
    veil.position.copy(jet.position);
    if(pulse){
      shift.subVectors(jet.position,start);
      shift.addScaledVector(direction,-shift.dot(direction)).clampLength(0,4.5);
      veil.position.addScaledVector(shift,-.62*release);
    }
    veil.position.addScaledVector(direction,1.92-t*1.43-14.4*t*t*t);
    inverse.copy(veil.quaternion).invert();
    u.eye.value.subVectors(camera.position,veil.position).applyQuaternion(inverse);
    u.sun.value.copy(w.sun).applyQuaternion(inverse);
    u.sky.value.copy(w.ambient);
    u.key.value.copy(w.sunlight).multiplyScalar(1-.43*(w.mist||0));
  };
}
