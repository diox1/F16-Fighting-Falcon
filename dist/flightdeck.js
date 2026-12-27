import * as T from './three.module.js';
import {createInterior} from './interior.js';
import {createPanel} from './panel.js';
import {clamp,damp} from './flight.js';

// The near camera lives at the pilot's design eye, in metres. A second,
// wider lens captures the live instrument lighting reflected in the bubble.
export function flightDeck(renderer,compact=false){
  const cabin=new T.Scene(),eye=new T.PerspectiveCamera(60,1,.014,4);
  const deck=createPanel(),body=createInterior(compact);
  const key=new T.DirectionalLight(),sky=new T.HemisphereLight(),bounce=new T.PointLight(0x91baef,.13,1.86);
  bounce.position.set(.12,.27,.1);
  key.castShadow=true;key.shadow.autoUpdate=false;
  key.shadow.mapSize.setScalar(compact?512:1024);
  Object.assign(key.shadow.camera,{left:-1.37,right:1.37,bottom:-1.37,top:1.37,near:.4,far:6});
  key.shadow.camera.updateProjectionMatrix();key.shadow.bias=-.00015;key.shadow.normalBias=.0015;
  cabin.add(deck.group,body.group,key,key.target,sky,bounce);
  cabin.traverse(o=>{
    if(o.isMesh&&!o.material.transparent&&o.material.isMeshStandardMaterial){
      o.castShadow=!o.material.map;o.receiveShadow=true;
    }
  });
  const inv=new T.Quaternion(),axis=new T.Vector3(1,0,0);
  const probe=new T.PerspectiveCamera(97,1.67,.03,3.5);
  probe.rotation.x=-.59;probe.updateMatrixWorld();
  const reflection=new T.WebGLRenderTarget(480,288,{minFilter:T.LinearFilter});
  const u={panel:{value:reflection.texture},ray:{value:new T.Matrix4()},day:{value:1},
    aim:{value:new T.Matrix4().multiplyMatrices(probe.projectionMatrix,probe.matrixWorldInverse)},
    sunDir:{value:new T.Vector3()},origin:{value:eye.position}};
  const glass=new T.Mesh(new T.PlaneGeometry(2,2),new T.ShaderMaterial({
    transparent:true,blending:T.AdditiveBlending,depthWrite:false,depthTest:false,uniforms:u,
    vertexShader:`varying vec2 p;
    void main(){ p=position.xy; gl_Position=vec4(p,0.,1.); }`,
    fragmentShader:`varying vec2 p;
    uniform mat4 ray,aim;
    uniform sampler2D panel;
    uniform vec3 sunDir,origin;
    uniform float day;
    void main(){
      vec3 d=normalize((ray*vec4(p,1.,1.)).xyz);
      // Intersect the eye ray with an ellipsoid, then reflect it back
      // across the glazing to a virtual plane through the instrument stack.
      vec3 axis=vec3(.58,.695,1.53);
      vec3 a=(origin+vec3(0.,.233,.294))/axis;
      vec3 b=d/axis;
      float B=dot(a,b),C=dot(a,a)-1.,A=dot(b,b);
      float t=(-B+sqrt(max(0.,B*B-A*C)))/A;
      vec3 n=normalize((a+t*b)/axis);
      vec3 r=reflect(d,n);
      vec3 point=origin+d*t;
      float travel=clamp((.49+point.y)/max(.045,-r.y),.1,1.2);
      vec4 q=aim*vec4(point+r*travel,1.);
      vec2 uv=.5+.5*q.xy/max(.01,q.w);
      float edge=max(abs(uv.x-.5),abs(uv.y-.5));
      float mask=(1.-smoothstep(.34,.5,edge))*smoothstep(.02,.25,q.w)*smoothstep(.08,.37,-r.y);
      vec3 ghost=texture2D(panel,uv).rgb+.32*texture2D(panel,uv+.0023).rgb;
      float f=1.-max(dot(d,n),0.);
      float glare=pow(max(0.,dot(sunDir,d)),9.)*day;
      float fine=fract(sin(dot(floor(point.xy*1920.),vec2(54.1,67.7)))*4216.58);
      vec3 c=vec3(.34,.52,.68)*(.018+.09*f*f);
      c+=vec3(1.,.85,.58)*glare*(.035+.045*pow(fine,7.));
      c+=sqrt(ghost)*mask*(.098+.14*f);
      gl_FragColor=vec4(c,1.);
    }`
  }));
  glass.frustumCulled=false;
  const ortho=new T.OrthographicCamera(-1,1,1,-1,0,2);
  const home=new T.Vector3(),rest=new T.Vector3();
  let last=-1,owner=null;
  function moveEye(dt,f,cam,vibration){
    inv.setFromAxisAngle(axis,f.aoa).premultiply(f.rot).invert();
    eye.userData.hideGlass=cam.userData.hideGlass;
    eye.fov=cam.fov;eye.aspect=cam.aspect;eye.updateProjectionMatrix();
    eye.quaternion.copy(inv).multiply(cam.quaternion);
    const force=clamp((f.g-1)*.004,-.017,.033);
    home.set(-f.yaw*.014-f.roll*.009,-force+vibration*.0029,-f.brake*.018);
    rest.lerp(home,owner!==f||f.time===0?1:1-Math.exp(-dt*8));
    // Rise and lean forward to see over the headrest. Apply this after
    // the G response so a paused replay and a fast pan have identical
    // clearance, and only the aft hemisphere shifts the design eye.
    const yaw=cam.userData.panX||0,aft=clamp(-Math.cos(yaw));
    const reach=aft*aft*(3-2*aft);
    eye.position.set(rest.x-.12*Math.sin(yaw)*reach,rest.y+.164*reach,rest.z-.10*reach);
    if(owner!==f){last=-1;owner=f}
    eye.updateMatrixWorld();
    cam.userData.eyeOffset=eye.position;
  }
  function draw(dt,f,m,w,cam,env,flash,vibration,quality){
    cabin.environment=env;cabin.environmentRotation.setFromQuaternion(inv);cabin.environmentIntensity=.43;
    key.position.copy(w.sun).applyQuaternion(inv).multiplyScalar(3.5);
    key.color.copy(w.sunlight);key.intensity=3.6*(1-.95*(w.mist||0));
    sky.color.copy(w.ambient);sky.groundColor.setRGB(.134,.156,.183);
    sky.position.set(0,1,0).applyQuaternion(inv);
    sky.intensity=2.3+3*flash;
    deck.update(dt,f,m,w,eye);body.update(dt,f,m,w,eye);
    // The probe and the pilot see the same cabin in this frame. Whichever
    // camera renders first updates the directional light's shadow map.
    key.shadow.needsUpdate=true;
    renderer.clearDepth();
    if(quality>0){
      if(f.time<last||f.time===0||f.time-last>.22){
        last=f.time;
        renderer.setRenderTarget(reflection);renderer.clear();renderer.render(cabin,probe);
        renderer.setRenderTarget(null);
      }
      u.ray.value.extractRotation(eye.matrixWorld).multiply(eye.projectionMatrixInverse);
      u.sunDir.value.copy(key.position).normalize();u.day.value=1-w.storm;
      renderer.render(glass,ortho);
    }
    renderer.render(cabin,eye);
  }
  return Object.assign(draw,{moveEye});
}
