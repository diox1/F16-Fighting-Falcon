// Black Tide, five seconds at 60 fps. Cuts skip the middle of the glide.
// Everything shown, including the bent hull and explosion, runs on the
// mission clock. Only the camera, lighting and reflected fire are for film.
import * as T from '../../dist/three.module.js';
import {Flight,position as v,clamp} from '../../dist/flight.js';
import {ground} from '../../dist/terrain.js';
import {weather} from '../../dist/atmosphere.js';
import {sortie} from '../../dist/missions.js';
import {attach} from '../../dist/payload.js';
import {operation} from '../../dist/operations.js';

const {cos,sin,exp,max,min}=Math;
const release=30,follow=82,broadside=174,impact=192;
const ease=x=>{x=clamp(x);return x*x*(3-2*x)};
const silent=()=>{};

function flight(){
  const m=sortie(7),ship=m.ships[0];
  const f=new Flight({pos:[ship.pos.x,340,ship.pos.z],speed:226,throttle:.91,hdg:-62,skinSeed:184},ground,silent);
  const origin=f.pos.clone().addScaledVector(f.forward,-1820).addScaledVector(f.right,37);
  const course=f.forward.clone(),bearing=f.heading;
  attach(f,m,{tip:'missile',outer:'bombHeavy',inner:'empty'});
  m.phase=1;m.armed=true;
  function pose(t){
    // The jet starts pulling clear as soon as the rack is empty.
    const climb=max(0,t-.47),duration=min(2.6,climb);
    f.time=44+t;f.pos.copy(origin).addScaledVector(course,f.speed*t);
    f.pos.y+=5.2*duration*(2*climb-duration);
    f.rot.setFromEuler(new T.Euler(Math.atan(10.4*duration/f.speed),-bearing,
      .058*sin(t*1.28)-.081*ease(climb/1.8),'YXZ'));
    f.burner=.34+.44*ease(climb/1.6);f.g=1+ease(climb/.45);
    f.sync();
  }
  // Bake the actual release and swept impact once at 120 Hz. Saving just
  // poses makes frame sampling independent of render cadence and seeks.
  const tape=[],dt=1/120;
  let contact;
  for(let i=-release*2;i<1800;i++){
    pose(i*dt);
    m.action=i===0;
    operation(f,m,i===-release*2?0:dt,silent,silent,ground);
    const b=m.bomb;
    tape.push({
      positions:m.ships.map(s=>s.pos.clone()),
      shot:b&&{...b,pos:b.pos.clone(),rot:b.rot.clone()}
    });
    if(ship.disabled&&contact==null)contact=i;
    if(contact!=null&&i>=contact+216)break;
  }
  if(contact==null)throw Error('Black Tide camera take missed the signal ship');
  const hit=m.blast.clone(),hitTime=44+contact*dt;
  return {f,m,hit,sample(frame){
    const i=frame<follow?(frame-release)*2:contact+(frame-impact)*2;
    const sample=tape[i+release*2];
    pose(i*dt);
    m.bomb=sample.shot;
    m.shots=Number(frame>=release);m.loadout.bombs=2-m.shots;
    m.index=Number(frame>=impact);m.target=m.path[m.index];
    m.blast=frame>=impact?hit:null;m.groundBlast=!!m.blast;
    m.blastAge=m.blast?(frame-impact)/60:Infinity;
    m.ships.forEach((s,k)=>{
      s.pos.copy(sample.positions[k]);m.path[k].copy(s.pos).setY(18);
      s.disabled=k===0&&!!m.blast;s.hitTime=s.disabled?hitTime:-90;
    });
  }};
}

// Use the existing water normal and reflected ray. A moving, extended
// source leaves broken ribbons on the waves, with brighter specular tips.
function reflection(landscape){
  const water=landscape.getObjectByName('Open water')?.material;
  const fire=new T.Vector4();
  if(!water)return {fire,dispose:silent};
  const source=water.fragmentShader,hook='lit+=sunlight*glint*light;';
  if(!source.includes(hook))throw Error('Missing Open water reflection hook');
  water.uniforms.nightFire={value:fire};
  water.fragmentShader='uniform vec4 nightFire;\n'+source.replace(hook,hook+`
    if(nightFire.w>0.001){
      vec3 toFlame=nightFire.xyz-p;
      float r2=dot(toFlame,toFlame);
      vec3 towardFlame=toFlame*inversesqrt(max(1.,r2));
      float footprint=1./(1.+r2*.000052);
      float specular=max(0.,dot(ray,towardFlame));
      float crest=pow(specular,48.)+.42*pow(specular,11.);
      float scatter=.071+.29*max(0.,dot(n,towardFlame));
      vec3 fireTint=mix(vec3(1.,.137,.017),vec3(1.,.54,.126),min(1.,crest));
      lit+=nightFire.w*footprint*fireTint*(crest*2.18+scatter*(.46+chop.g));
    }
  `);
  water.needsUpdate=true;
  return {fire,dispose(){
    water.fragmentShader=source;delete water.uniforms.nightFire;water.needsUpdate=true;
  }};
}

function moon(){
  // Emissive lunar disc centred on the game's key light. The sky shader
  // supplies the atmospheric halo and the cloud pass occludes the limb.
  const sphere=new T.Mesh(new T.SphereGeometry(478,64,40),new T.ShaderMaterial({
    vertexShader:`
      varying vec3 rock;
      void main(){
        rock=normal;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }`,
    fragmentShader:`
      varying vec3 rock;
      float hash(vec2 p){return fract(52.982*fract(dot(p,vec2(.06711056,.00583715))));}
      float noise(vec2 p){
        vec2 i=floor(p),u=fract(p);u=u*u*(3.-2.*u);
        return mix(mix(hash(i),hash(i+vec2(1.,0.)),u.x),
                   mix(hash(i+vec2(0.,1.)),hash(i+1.),u.x),u.y);
      }
      void main(){
        vec3 n=normalize(rock);
        vec2 uv=vec2(n.x*.53-n.z*.85,n.y);
        float mare=.54*noise(uv*3.1)+.29*noise(uv*7.3)+.17*noise(uv*29.);
        float light=smoothstep(-.3,.29,dot(n,normalize(vec3(.65,.42,.81))));
        vec3 tint=mix(vec3(.102,.164,.272),vec3(.77,.90,1.02),light);
        gl_FragColor=vec4(tint*(.70+.30*smoothstep(.32,.53,mare)),1.);
        #include <colorspace_fragment>
      }`
  }));
  sphere.name='Black Tide moon';
  return sphere;
}

export function create(g,settings){
  const {landscape,planeScene}=g,previous=settings.weather;
  settings.weather=0;
  const take=flight(),{f,m,hit}=take;
  const w=weather(0);
  // In clearSky the day mix is (1-storm)*(1-.86*gold). At this value
  // the LUT gives way to our own horizon and zenith colours.
  Object.assign(w,{base:1940,cloud:.265,storm:.035,gold:1/.86,fog:.000066,mist:0,rain:0,wet:0});
  w.sun.set(-.863,.12,-.49).normalize();
  w.haze.setRGB(.028,.073,.147);w.zenith.setRGB(.001,.004,.023);
  w.sunlight.setRGB(.164,.304,.586);w.ambient.setRGB(.091,.163,.306);
  const sea=reflection(landscape),disc=moon();
  const fire=new T.PointLight(0xff8128,0,460,2);
  const rim=new T.DirectionalLight(0xa0ccff,1.12);
  rim.position.set(.43,-.54,-.72);
  const edge=new T.DirectionalLight(0x91bfff,.65);
  edge.position.set(.65,.47,-.4);
  landscape.add(disc,fire,edge);planeScene.add(rim);
  const up=v(0,1,0),aim=v(),axis=v(),right=v(),target=v();
  let frame=0;
  const lens={phase:'return',apply(camera){
    const eye=camera.position;
    camera.up.copy(up);
    if(frame<follow){
      const u=frame/follow,fall=ease((frame-release)/(follow-release));
      eye.set(14.6-2.7*u+1.1*fall,-2.31-1.39*u,5.46-2.75*u).applyQuaternion(f.rot).add(f.pos);
      aim.set(.83+1.27*fall,.29-1.88*fall,-.19+1.04*fall).applyQuaternion(f.rot).add(f.pos);
      camera.fov=35.8+4.4*fall;
    }else if(frame<broadside){
      const u=(frame-follow)/(broadside-follow),b=m.bomb;
      axis.set(0,0,-1).applyQuaternion(b.rot);
      right.crossVectors(axis,up).normalize();
      eye.copy(b.pos).addScaledVector(axis,-4.5+.38*u).addScaledVector(right,3.45-1.04*u);
      eye.y+=1.43+.15*u;
      aim.subVectors(b.pos,eye).normalize();
      target.subVectors(m.path[0],eye).normalize();
      aim.lerp(target,.43+.21*u).add(eye);
      camera.fov=40+11*u*u;
    }else{
      const age=max(0,(frame-impact)/60),u=age/1.8;
      const arc=(frame-broadside)/126;
      const distance=183+24*arc+211*(1-exp(-1.22*age));
      const angle=.17-.226*arc;
      const shake=age>0?exp(-age*5.1):0;
      eye.set(distance*cos(angle),15+64*u,distance*sin(angle)).add(hit);
      aim.set(hit.x-6*u,18+78*(1-exp(-2*age))+11*u,hit.z-8+3*shake*sin(64*age));
      aim.y+=2.3*shake*sin(86*age);
      camera.fov=34.5+10.9*(1-exp(-3.5*age));
    }
    camera.lookAt(aim);
    if(frame>=follow&&frame<broadside)camera.rotateZ(.054*cos((frame-follow)*.025));
    camera.updateProjectionMatrix();camera.updateMatrixWorld();
    disc.position.copy(eye).addScaledVector(w.sun,25600);
    return true;
  }};
  const input={orbitX:0,orbitY:0,range:1,weaponCamera:lens};
  function sample(t,index=Math.round(60*t)){
    frame=clamp(index,0,299);
    take.sample(frame);
    // Face a clear patch of sky in the reverse angle. Transparent blast
    // particles are not part of the depth map used by the cloud pass.
    w.cloud=frame>=broadside?-1:.265;
    lens.phase=frame<follow?'return':frame<broadside?'flight':'impact';
    const a=max(0,m.blastAge);
    const pulse=m.blast?2.37*exp(-7.1*a)+(.72+.072*sin(19*a)+.048*cos(27*a))*exp(-.59*a):0;
    fire.position.copy(hit);
    fire.position.y+=15+52*(1-exp(-2*a));
    fire.intensity=51800*pulse;
    sea.fire.set(fire.position.x,fire.position.y,fire.position.z,pulse);
    return {f,m,w,input,view:0,flash:0};
  }
  sample.dispose=()=>{
    sea.dispose();disc.geometry.dispose();disc.material.dispose();
    landscape.remove(disc,fire,edge);planeScene.remove(rim);
    settings.weather=previous;
  };
  return sample;
}
