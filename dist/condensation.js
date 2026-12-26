import * as T from './three.module.js';
import {clamp} from './flight.js';
import {stationAt,upper} from './wing.js';

// Build sections normal to the upper surface. Height and span both taper
// at the tips. Layers hug the actual camber even at a large angle of attack.
// They follow the airfoil before being shed into the free stream.
function sheet(){
  const pos=[],tex=[],idx=[];
  const bands=28,rows=27;
  for(const side of [-1,1])for(let k=0;k<8;k++){
    const level=(k+.25)/8;
    for(let i=0;i<=bands;i++){
      const x=.79+3.73*i/bands;
      const section=stationAt(x);
      for(let j=0;j<=rows;j++){
        const u=j<=20?.5*(1-Math.cos(Math.PI*j/20)):1+(j-20)*.115;
        const z=section[1]+u*(section[2]-section[1]);
        const h=upper(section,u);
        const n=pos.length/3;
        pos.push(x*side,h,z);
        tex.push(i/bands,u,level);
        if(i*j)idx.push(n-rows-2,n-rows-1,n,n-rows-2,n,n-1);
      }
    }
  }
  const geo=new T.BufferGeometry();
  geo.setAttribute('position',new T.Float32BufferAttribute(pos,3));
  geo.setAttribute('stl',new T.Float32BufferAttribute(tex,3));geo.setIndex(idx);
  return geo;
}
const shared=`
precision highp sampler3D;
uniform sampler3D volume;
uniform float clock,wind,pressure,loss,roll,shear;
uniform vec3 tint;
varying vec3 coord,loc,peak;
varying float strength;
`;
const vertexShader=shared+`
attribute vec3 stl;
void main(){
  float span=stl.x,u=stl.y,level=stl.z;
  float s=sign(position.x);
  float g=clamp(pressure*(1.+.117*s*roll),0.,1.);
  // The pressure minima migrate independently on the two wings. Carry
  // each disturbance aft instead of moving the entire cloud in unison.
  float age=clock-.39*u;
  float surge=sin(6.77*age+1.61*s+1.39*span);
  float ripple=sin(17.81*age+4.72*span-2.17*s);
  float billow=cos(11.46*age+2.57*s+3.74*span);
  float pulse=.871+.083*surge+.058*ripple+.036*billow;
  peak=vec3(.268+.081*g+.043*surge+.019*ripple+.026*s*roll,
    .244+.036*billow+.024*ripple,.69+.33*g+.07*surge);
  float offset=(span-peak.x)/peak.z;
  float bell=exp(-9.62*offset*offset)*smoothstep(.01,.13,span)*(1.-smoothstep(.72,.975,span));
  float onset=smoothstep(.0,.12,u);
  float downstream=smoothstep(.39,1.47,u);
  float roof=onset*(1.-smoothstep(peak.y,1.08,u));
  float flutter=.023*sin(clock*23.-u*15.+15.*span)+.029*billow;
  // The inner edge crests over the leading-edge root extension. At the
  // wing itself the first layer starts a few millimetres from the skin.
  float crown=.102*(1.-smoothstep(.925,1.49,abs(position.x)))*(1.-smoothstep(.36,.93,u));
  float thickness=(.015+(.129+.328*g)*pulse*roof*bell)*g;
  vec3 p=position;
  p.y+=.003+crown+level*thickness+flutter*level*onset*g*bell;
  p.y+=downstream*(.11+.12*level+flutter*1.72)+max(0.,u-1.)*shear;
  p.x+=s*(downstream*(.07+.075*level+.036*ripple)+level*bell*roof*.075*billow);
  coord=stl;loc=p;
  strength=g*pulse*smoothstep(.003,.142,span)*(1.-smoothstep(.74,.976,span));
  gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
}`;
const fragmentShader=shared+`
void main(){
  if(strength<.004||(loss>5.5&&loc.x>0.)||loss>6.5||(loss>3.5&&loc.x< -2.82)||(loss>2.5&&loc.x>3.74))discard;
  float u=coord.y,span=coord.x,level=coord.z;
  vec3 uvw=vec3(loc.x*.237,loc.y*.42+.2,loc.z*.113-wind);
  vec4 flow=texture(volume,uvw);
  vec4 fine=texture(volume,vec3(uvw.x*3.74,uvw.y*2.43,uvw.z*1.59)+flow.bga*.14);
  float drift=dot(flow.rgb,vec3(.57,.18,.25))-.5;
  float humid=drift+.36*(fine.g-.5)+.22*(fine.a-.5);
  float downstream=u-peak.y;
  float across=(span-peak.x+.16*(flow.a-.5)+.071*(fine.b-.5)+.069*downstream)/peak.z;
  float along=downstream+.189*(flow.g-.5)+.069*(fine.a-.5);
  // A dense oval over the forward chord, then a widening fan of droplets
  // whose edges erode into wisps. Leave the roots and tips transparent.
  float distance2=across*across*16.8+along*along*(along<0.?29.:10.6);
  float core=exp(-distance2);
  float sheet=exp(-distance2*.59)*smoothstep(-.31,.11,humid-.082*distance2);
  float roof=1.-smoothstep(.105,1.,level+.074*distance2-.47*humid);
  float vapour=(.766*core+.518*sheet)*roof*smoothstep(.005,.131,u+.15*humid);
  float tail=smoothstep(.26,.68,u)*(1.-smoothstep(.63,1.63,u-.47*humid));
  float filament=smoothstep(-.092,.211,humid+.105*sin(89.*span-4.3*u+drift*10.));
  float wake=tail*(.016+.29*filament)*exp(-12.3*across*across)*(1.-level*.82);
  float veil=clamp(.85+2.08*humid,.077,1.27);
  float optical=(vapour+wake)*strength*veil;
  float alpha=1.-exp(-.458*optical);
  vec3 scattered=tint*(.74+.22*level+.075*fine.r+.075*flow.b);
  gl_FragColor=vec4(scattered,alpha);
  #include <colorspace_fragment>
}`;

// Short-lived ribbons advect away from the swept trailing edge. History
// is stored in world space so a fragment can visibly separate in a turn.
function wake(scene,uniforms){
  const count=14,segments=15,p=new Float32Array(count*segments*6),st=new Float32Array(count*segments*6);
  const idx=[];
  for(let k=0;k<count;k++)for(let i=1;i<segments;i++){
    const n=2*(k*segments+i);idx.push(n-2,n-1,n,n-1,n,n+1);
  }
  const g=new T.BufferGeometry();
  g.setAttribute('position',new T.BufferAttribute(p,3));
  g.setAttribute('life',new T.BufferAttribute(st,3));
  g.setIndex(idx);
  const mat=new T.ShaderMaterial({transparent:true,forceSinglePass:true,side:T.DoubleSide,depthWrite:false,uniforms,
    vertexShader:`attribute vec3 life;
    varying vec3 flow;
    void main(){flow=life;gl_Position=projectionMatrix*viewMatrix*vec4(position,1.);}`,
    fragmentShader:`varying vec3 flow;
    uniform vec3 tint;
    void main(){
      float edge=1.-smoothstep(.04,1.,abs(flow.x));
      gl_FragColor=vec4(tint,flow.z*edge*edge*(1.-smoothstep(.02,.92,flow.y)));
      #include <colorspace_fragment>
    }`});
  const mesh=new T.Mesh(g,mat);mesh.frustumCulled=false;scene.add(mesh);
  const v=()=>new T.Vector3(),along=v(),axis=v(),tip=v(),tmp=v();
  const data=Array.from({length:count},(_,j)=>{
    const side=j%2?1:-1;
    const x=1.37+.265*Math.floor(j/2);
    const row=stationAt(x);
    return {x,side,row,trail:Array.from({length:segments},()=>({pos:v(),span:v(),life:1,weight:0}))};
  });
  let prev=-1,origin=null;
  return (jet,f)=>{
    const dt=clamp(f.time-prev,0,.25);
    if(f!==origin||prev>f.time||f.crashed||dt>.16){
      for(const stream of data)for(const point of stream.trail)point.weight=0;
      origin=f;
    }
    prev=f.time;
    mesh.visible=f.vapor>.008&&!f.crashed&&f.losses<7;
    if(!mesh.visible)return;
    const duration=Math.min(.118,18/Math.max(120,f.speed));
    axis.set(1,0,0).applyQuaternion(jet.quaternion);
    along.set(0,1,0).applyQuaternion(jet.quaternion);
    let j=0;
    for(const {x,side,row,trail} of data){
      const t=f.time;
      const pulse=clamp(.31+.52*Math.sin(x*15.43+t*17+side)+.32*Math.cos(x*11.3-t*26.71));
      const offset=x-1.97-.119*Math.sin(6.77*t+1.61*side);
      const w=.071*Math.exp(-2.13*offset*offset)*f.vapor*pulse;
      const active=(side<0?f.losses>=4&&x>=2.82:f.losses>=6)?0:w;
      tip.set(x*side,upper(row,1)+.125+.035*pulse,row[2]-.25).applyQuaternion(jet.quaternion).add(f.pos);
      if(dt>=.001){trail.unshift(trail.pop())}
      const first=trail[0];
      first.pos.copy(tip);first.span.copy(axis);first.life=0;first.weight=active;
      for(const pt of trail){
        if(pt!==first){
          pt.life+=dt/duration;
          pt.pos.addScaledVector(f.forward,dt*f.speed*.59).addScaledVector(along,dt*1.45).addScaledVector(pt.span,side*dt*.75);
        }
        if(pt.life>=1||!pt.weight){pt.pos.copy(tip);pt.weight=0}
        const width=.111+pt.life*.22;
        for(const s of [-1,1]){
          tmp.copy(pt.pos).addScaledVector(pt.span,width*s).toArray(p,j);
          st[j++]=s;st[j++]=pt.life;st[j++]=pt.weight;
        }
      }
    }
    g.attributes.position.needsUpdate=g.attributes.life.needsUpdate=true;
  };
}
export function condensation(scene,map){
  const u={volume:{value:map},clock:{value:0},wind:{value:0},pressure:{value:0},loss:{value:0},
    roll:{value:0},shear:{value:0},tint:{value:new T.Color()}};
  const mat=new T.ShaderMaterial({transparent:true,depthWrite:false,side:T.DoubleSide,forceSinglePass:true,uniforms:u,vertexShader,fragmentShader});
  const mist=new T.Mesh(sheet(),mat);scene.add(mist);mist.frustumCulled=false;
  const shed=wake(scene,u);
  return (jet,f,w)=>{
    mist.visible=!f.crashed&&f.vapor>.008&&f.losses<7;
    if(mist.visible){
      mist.position.copy(f.pos);mist.quaternion.copy(jet.quaternion);
      u.roll.value=f.roll;
      u.pressure.value=f.vapor;
      u.shear.value=.4*f.aoa;
      u.clock.value=f.time;
      u.wind.value=f.distance*.00195+f.time*.097;
      u.loss.value=f.losses;
      u.tint.value.copy(w.ambient).multiplyScalar(1.23);
      u.tint.value.r+=.38*w.sunlight.r;u.tint.value.g+=.38*w.sunlight.g;u.tint.value.b+=.38*w.sunlight.b;
    }
    shed(jet,f);
  };
}
