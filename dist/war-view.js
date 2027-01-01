// Draws what war.js has decided: machines, tracers, smoke, fire, wakes, lamps.
// One pool of soft puffs and one of streaks, so a busy sky is two draw calls.
import * as T from './three.module.js';
import {model} from './war-models.js';
import {clamp,position} from './flight.js';

const {min,max,hypot,random}=Math;
const most=1500,streaks=340;
const vertex=`
attribute vec4 place,tint,shape;
uniform vec3 haze;uniform float fog;
varying vec2 at;varying vec4 col;varying float seed,add,veil;
void main(){
  vec4 p=viewMatrix*vec4(place.xyz,1.);
  float a=shape.x,c=cos(a),s=sin(a);
  at=position.xy;
  vec2 q=mat2(c,s,-s,c)*position.xy*place.w;
  p.xy+=q;p.z+=min(place.w*.4,-p.z*.2);
  gl_Position=projectionMatrix*p;
  float d=length(p.xyz)*fog;
  veil=1.-exp(-d*d);
  col=tint;seed=shape.y;add=shape.z;
}`;
const fragment=`
uniform vec3 haze,sun,ambient,light;
varying vec2 at;varying vec4 col;varying float seed,add,veil;
float hash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7))+seed*17.)*43758.5453);}
float noise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
  return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y);}
void main(){
  float r=length(at)*2.;
  float n=noise(at*4.5+seed*9.)*.62+noise(at*10.+seed*5.)*.38;
  float body=mix(smoothstep(1.,.25,r+(n-.5)*.75),pow(max(0.,1.-r),2.2)*1.6,add);
  float a=clamp(body,0.,1.)*col.a;
  if(a<.004)discard;
  vec3 bump=normalize(vec3(at*1.6+(n-.5)*.9,.62));
  vec3 lit=col.rgb*(ambient*1.15+light*(.25+.75*max(0.,dot(bump,sun)))*.72);
  vec3 c=mix(mix(lit,haze,veil),col.rgb*(1.-veil*.6),add);
  gl_FragColor=vec4(c*a,a*(1.-add));
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;
export function createWarView(scene){
  const root=new T.Group();root.name='Winter war';root.visible=false;scene.add(root);
  // Puffs: a ring buffer on the CPU, written once a frame.
  const quad=new T.PlaneGeometry(1,1),puffs=new T.InstancedBufferGeometry();
  puffs.index=quad.index;puffs.setAttribute('position',quad.attributes.position);
  const attr=Object.fromEntries(['place','tint','shape'].map(n=>{const a=new T.InstancedBufferAttribute(new Float32Array(most*4),4);a.setUsage(T.DynamicDrawUsage);puffs.setAttribute(n,a);return [n,a]}));
  const uniforms={haze:{value:new T.Color()},fog:{value:0},sun:{value:position(0,1,0)},light:{value:new T.Color()},ambient:{value:new T.Color()}};
  const cloud=new T.Mesh(puffs,new T.ShaderMaterial({vertexShader:vertex,fragmentShader:fragment,uniforms,transparent:true,depthWrite:false,
    blending:T.CustomBlending,blendSrc:T.OneFactor,blendDst:T.OneMinusSrcAlphaFactor,blendEquation:T.AddEquation}));
  cloud.frustumCulled=false;cloud.renderOrder=8;root.add(cloud);
  const pool=Array.from({length:most},()=>({life:0,age:1}));let next=0;
  function emit(p,{vel=null,size=3,grow=8,life=2,color=[.5,.5,.5],alpha=.6,add=0,rise=0,drag=.8,fadeIn=.06}={}){
    const o=pool[next=(next+1)%most];
    Object.assign(o,{x:p.x,y:p.y,z:p.z,vx:vel?.x??0,vy:vel?.y??0,vz:vel?.z??0,size,grow,life,color,alpha,add,rise,drag,fadeIn,age:0,seed:random(),turn:random()*6.3});
  }
  const streakMaterial=new T.MeshBasicMaterial({transparent:true,depthWrite:false,blending:T.AdditiveBlending,toneMapped:false});
  const streak=new T.InstancedMesh(new T.BoxGeometry(1,1,1),streakMaterial,streaks);
  streak.instanceMatrix.setUsage(T.DynamicDrawUsage);streak.frustumCulled=false;streak.renderOrder=9;
  streak.setColorAt(0,new T.Color());root.add(streak);
  const ours=new T.Color(1.9,1.25,.5),theirs=new T.Color(2,.52,.3),shell=new T.Color(1.2,.9,.7);
  const shared=new T.MeshStandardMaterial({color:0x2b3238,roughness:.5,metalness:.3});
  const rod=new T.CylinderGeometry(.5,.5,1,10).rotateX(Math.PI/2),tip=new T.ConeGeometry(.5,1,10).rotateX(-Math.PI/2);
  const shapes=new Map(),stores=new Map(),seen=new Set();
  const v=position(0,0,0),u=position(0,0,0),m4=new T.Matrix4(),quat=new T.Quaternion(),size=position(1,1,1),z=position(0,0,1);
  const spray=(p,o)=>emit(v.copy(p).add(u.set((random()-.5)*o.wide,(random()-.5)*(o.high??o.wide),(random()-.5)*o.wide)),o);

  function torpedo(){
    const g=new T.Group(),a=new T.Mesh(rod,shared);a.scale.set(.7,.7,7);g.add(a);return g;
  }
  function round(arm){
    const g=new T.Group(),a=new T.Mesh(rod,shared),b=new T.Mesh(tip,shared),bomb=arm.type==='bomb',k=bomb?.62:.24,l=bomb?2.9:3.1;
    a.scale.set(k,k,l);b.scale.set(k,k,l*.28);b.position.z=-l*.63;g.add(a,b);return g;
  }
  // Snow on a slope and what is left of it on the road.
  const snow=new T.MeshStandardMaterial({color:0xe9f0f6,roughness:.95}),lump=(()=>{
    const g=new T.IcosahedronGeometry(1,3),a=g.attributes.position;
    for(let i=0;i<a.count;i++){const x=a.getX(i),y=a.getY(i),z=a.getZ(i),k=1+.16*Math.sin(x*4.1+z*2.3)+.1*Math.sin(z*7.7-x*3);a.setXYZ(i,x*k,y*(y<0?.4:1)*k,z*k)}
    g.computeVertexNormals();return g;
  })();
  function heap(unit){
    const g=new T.Group(),n=unit.kind==='shelf'?4:6;
    for(let i=0;i<n;i++){const a=new T.Mesh(lump,snow),s=unit.kind==='shelf'?1:.8;a.scale.set((15+i*3%8)*s,(unit.kind==='shelf'?11:6)*(1-i*.07),(13+i*5%9)*s);a.position.set(Math.cos(i*2.4)*i*6,0,Math.sin(i*2.4)*i*5);a.rotation.y=i*1.3;g.add(a)}
    return g;
  }
  // A frozen bay: floes with dark cracks, and holes of open water in it.
  let ice=null;
  function freeze(m){
    if(ice){root.remove(ice);ice.geometry.dispose();ice.material.dispose();ice=null}
    if(!m?.ice)return;
    const holes=Array.from({length:12},(_,i)=>{const h=m.ice.holes[i];return new T.Vector3(...(h??[0,0,-1]))}),lane=m.ice.lane??[0,0,0,0,-1];
    ice=new T.Mesh(new T.PlaneGeometry(m.ice.size*2,m.ice.size*2).rotateX(-Math.PI/2),new T.ShaderMaterial({transparent:true,uniforms:{...uniforms,holes:{value:holes},a:{value:new T.Vector2(lane[0],lane[1])},b:{value:new T.Vector2(lane[2],lane[3])},wide:{value:lane[4]},middle:{value:new T.Vector2(...m.ice.at)},size:{value:m.ice.size}},
      vertexShader:`varying vec3 w;varying float d;void main(){vec4 p=modelMatrix*vec4(position,1.);w=p.xyz;p=viewMatrix*p;d=length(p.xyz);gl_Position=projectionMatrix*p;gl_Position.z-=.00002*gl_Position.w;}`,
      fragmentShader:`
uniform vec3 haze,ambient,light,holes[12];uniform float fog,wide,size;uniform vec2 a,b,middle;varying vec3 w;varying float d;
vec2 h2(vec2 p){p=vec2(dot(p,vec2(127.1,311.7)),dot(p,vec2(269.5,183.3)));return fract(sin(p)*43758.5453);}
float n1(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h2(i).x,h2(i+vec2(1,0)).x,f.x),mix(h2(i+vec2(0,1)).x,h2(i+vec2(1,1)).x,f.x),f.y);}
vec2 cell(vec2 p){vec2 i=floor(p),f=fract(p);float one=9.,two=9.;for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){vec2 g=vec2(x,y),o=h2(i+g);float r=length(g+o-f);if(r<one){two=one;one=r;}else two=min(two,r);}return vec2(two-one,one);}
void main(){
  float ragged=(n1(w.xz*.011)-.5)*120.+(n1(w.xz*.05)-.5)*34.,open=1e5;
  for(int i=0;i<12;i++)if(holes[i].z>0.)open=min(open,length(w.xz-holes[i].xy)-holes[i].z);
  if(wide>0.){vec2 q=b-a;float t=clamp(dot(w.xz-a,q)/dot(q,q),0.,1.);open=min(open,length(w.xz-a-q*t)-wide);}
  float edge=min(open+ragged,size*.96-length(w.xz-middle)+ragged*4.);
  if(edge<0.)discard;
  vec2 big=cell(w.xz/150.+n1(w.xz*.012)*.5),small=cell(w.xz/34.);
  float px=max(1.,d*.0012);
  float crack=smoothstep(.02,.05+px*.01,big.x),fine=mix(1.,smoothstep(.0,.07,small.x),clamp(1.-d/2600.,0.,1.)*.5);
  float snow=.78+.2*n1(w.xz*.02)+.1*n1(w.xz*.13);
  vec3 c=mix(vec3(.10,.17,.22),vec3(.84,.91,.97)*snow,crack*(.72+.28*fine));
  c=mix(vec3(.55,.72,.8),c,smoothstep(0.,26.,edge));
  c*=ambient*1.1+light*.5;
  float v=1.-exp(-d*fog*d*fog);
  gl_FragColor=vec4(mix(c,haze,v),smoothstep(0.,5.,edge));
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`}));
    ice.position.set(m.ice.at[0],.7,m.ice.at[1]);ice.renderOrder=1;root.add(ice);
  }
  function body(unit){
    let g=shapes.get(unit);
    if(!g){
      g=unit.kind==='fish'?torpedo():unit.kind==='shelf'||unit.kind==='drift'?heap(unit):unit.model?model(unit.model):new T.Group();
      shapes.set(unit,g);root.add(g);
      g.userData.spins=(g.userData.spin??[]).map(s=>({...s,node:g.getObjectByName(s.name)})).filter(s=>s.node);
      g.userData.named=Object.fromEntries(Object.keys(g.userData.parts??{}).map(n=>[n,g.getObjectByName(n)]));
    }
    return g;
  }
  function event(p){
    const s=p.size;
    if(p.kind==='flash'){emit(p.pos,{size:10*s,grow:60,life:.16,color:[2.6,1.7,.8],alpha:1,add:1});for(let i=0;i<4;i++)spray(p.pos,{wide:4*s,size:3*s,grow:9,life:1.3,color:[.22,.2,.19],alpha:.6,rise:3})}
    else if(p.kind==='spark'){emit(p.pos,{size:2.6,grow:22,life:.13,color:[2.6,1.5,.6],alpha:1,add:1});for(let i=0;i<2;i++)spray(p.pos,{wide:2,size:1,grow:5,life:.6,color:[.25,.22,.2],alpha:.5,vel:p.vel})}
    else if(p.kind==='clang')emit(p.pos,{size:1.6,grow:10,life:.1,color:[1.6,1.7,1.9],alpha:1,add:1});
    else if(p.kind==='flak'){
      emit(p.pos,{size:12,grow:70,life:.12,color:[2.6,1.6,.8],alpha:1,add:1});
      for(let i=0;i<5;i++)spray(p.pos,{wide:9,size:6,grow:4.6,life:3.4+random()*1.6,color:[.1,.1,.115],alpha:.74,drag:1,vel:{x:(random()-.5)*9,y:(random()-.5)*9,z:(random()-.5)*9}});
    }else if(p.kind==='slide')for(let i=0;i<5;i++)spray(p.pos,{wide:60*s,high:10,size:16*s,grow:13,life:4.5+random()*2,color:[.93,.96,1],alpha:.72,drag:.7,rise:1.2,vel:p.vel});
    else if(p.kind==='fog')emit(p.pos,{size:130*s,grow:5,life:6.8,color:[.9,.93,.97],alpha:.34,fadeIn:2});
    else if(p.kind==='spray')for(let i=0;i<4*s;i++)spray(p.pos,{wide:2*s,size:2.4*s,grow:5*s,life:1.1,color:[.86,.92,.98],alpha:.62,vel:{x:(random()-.5)*6,y:13*s*random()+4,z:(random()-.5)*6},rise:-13,drag:.5});
    else if(p.kind==='dirt')for(let i=0;i<4*s;i++)spray(p.pos,{wide:2*s,size:2*s,grow:5*s,life:1.4,color:[.4,.38,.36],alpha:.6,vel:{x:(random()-.5)*7,y:10*s*random()+3,z:(random()-.5)*7},rise:-7,drag:.7});
  }
  let owner=null;
  function clear(){
    for(const g of [...shapes.values(),...stores.values()])root.remove(g);
    shapes.clear();stores.clear();seen.clear();for(const o of pool)o.age=o.life=0;
  }
  return (f,m,dt,camera,sky)=>{
    const on=!!m?.war&&!!m.units;
    root.visible=on;
    if(owner!==m){owner=m;clear();freeze(on?m:null)}
    if(!on)return;
    uniforms.haze.value.copy(sky.haze);uniforms.fog.value=sky.fog*1.05;
    uniforms.light.value.copy(sky.sunlight);uniforms.ambient.value.copy(sky.ambient);
    uniforms.sun.value.copy(sky.sun).transformDirection(camera.matrixWorldInverse);
    const rate=n=>random()<n*dt;
    for(const unit of m.units){
      if(unit.kind==='jet'||unit.kind==='ace'){
        const r=unit.pos.distanceTo(camera.position);
        if(!unit.alive||unit.hp<unit.hpMax*.5)if(r<9000&&rate(unit.alive?16:46)){
          emit(unit.pos,{size:2.4,grow:7,life:2.6,color:unit.alive?[.3,.3,.32]:[.09,.085,.09],alpha:.62,rise:1,vel:{x:unit.vel.x*.1,y:0,z:unit.vel.z*.1}});
          if(!unit.alive)emit(unit.pos,{size:4.2,grow:2,life:.34,color:[2.6,1,.24],alpha:.9,add:1});
        }
        // A thin white line off the wingtips when it turns hard.
        if(unit.alive&&Math.abs(unit.bank)>.75&&r<2600&&rate(30))for(const s of [-4.6,4.6])emit(v.set(s,0,2).applyQuaternion(unit.rot).add(unit.pos),{size:.7,grow:1.4,life:.7,color:[.95,.97,1],alpha:.34});
        continue;
      }
      const g=body(unit);seen.add(unit);
      g.visible=!unit.gone;if(unit.gone)continue;
      g.position.copy(unit.pos);g.quaternion.copy(unit.rot);
      const far=unit.pos.distanceTo(camera.position);
      if(unit.alive)for(const s of g.userData.spins)s.node.rotation[s.axis]+=s.rate*dt;
      if(unit.parts)for(const [name,p] of Object.entries(unit.parts)){
        const node=g.userData.named[name];
        if(node)node.visible=p.alive||name.startsWith('engine')||name==='core'||name==='magazine'||name==='bridge';
        if(!p.alive&&far<9000&&rate(14)){
          m.partAt(unit,p,v);emit(v.clone(),{size:p.r*.8,grow:p.r*1.2,life:2.6,color:[.1,.095,.1],alpha:.6,rise:5,vel:{x:unit.vel.x*.3,y:0,z:unit.vel.z*.3}});
          emit(v.clone(),{size:p.r*1.1,grow:p.r*.5,life:.4,color:[2.4,.9,.22],alpha:.8,add:1,vel:unit.vel});
        }
      }
      const spread=unit.box,big=hypot(...spread);
      const hurt=unit.alive?clamp(.75-unit.hp/unit.hpMax)+(unit.burning?.5:0):1.2;
      if(hurt>0&&far<12000&&!(unit.fade>.96)&&rate(9+22*min(1,hurt))){
        v.set((random()-.5)*spread[0],spread[1]*.4,(random()-.5)*spread[2]).applyQuaternion(unit.rot).add(unit.pos);
        if(v.y>0||!unit.sea){
          const k=clamp(big*.12,1.6,11);
          emit(v.clone(),{size:k,grow:k*.9,life:unit.air?2.6:5,color:[.1,.095,.1],alpha:.62,rise:unit.air?1:7,vel:{x:unit.vel.x*.25+2,y:unit.air?0:3,z:unit.vel.z*.25}});
          if(hurt>.35)emit(v,{size:k*1.15,grow:k*.4,life:.45,color:[2.5,.95,.22],alpha:.85,add:1,rise:5,vel:unit.vel});
        }
      }
      if(unit.sea&&unit.alive&&unit.speed>4&&far<7000&&rate(min(26,unit.speed*(unit.kind==='fish'?.7:1)))){
        // Foam at the stern, thrown higher by anything fast.
        v.set((random()-.5)*spread[0],.4,spread[2]*.9).applyQuaternion(unit.rot).add(unit.pos);v.y=.5;
        const k=unit.kind==='fish'?1.6:clamp(spread[0]*.7,2.2,8);
        emit(v.clone(),{size:k,grow:k*.55,life:unit.kind==='fish'?3.4:5,color:[.9,.95,1],alpha:.42,drag:2});
        if(unit.speed>18&&unit.kind!=='fish')for(const s of [-1,1])emit(v.set(s*spread[0],1,-spread[2]*.3).applyQuaternion(unit.rot).add(unit.pos),{size:1.8,grow:5,life:.7,color:[.92,.96,1],alpha:.5,rise:-6,vel:{x:unit.vel.x*.5+s*3,y:5,z:unit.vel.z*.5}});
      }
      if(unit.kind==='raft'&&rate(20)){v.copy(unit.pos);v.y+=3;emit(v.clone(),{size:4,grow:5,life:4.5,color:[1.25,.34,.12],alpha:.55,rise:6,vel:{x:3,y:6,z:1}});emit(v,{size:9,grow:0,life:.25,color:[2.6,.8,.3],alpha:.7,add:1})}
      if(unit.shotAt&&m.time-unit.shotAt<.06&&far<6000&&rate(40)){v.copy(unit.pos);v.y+=spread[1]*.8;emit(v,{size:5,grow:20,life:.08,color:[2.5,1.6,.8],alpha:.9,add:1})}
    }
    for(const [unit,g] of shapes)if(!seen.has(unit)){root.remove(g);shapes.delete(unit)}
    seen.clear();
    for(const p of m.puffs)if(!p.drawn){p.drawn=true;event(p)}
    for(const s of m.stores){
      let g=stores.get(s);if(!g){stores.set(s,g=round(s.arm));root.add(g)}
      seen.add(s);g.visible=s.age>=0;g.position.copy(s.pos);g.quaternion.copy(s.rot);
      if(s.arm.type!=='bomb'&&s.age>.03&&dt>0){
        // The trail is laid along the way flown since the last picture.
        const back=s.speed*dt,steps=min(9,max(1,Math.round(back/3.2)));
        for(let i=0;i<steps;i++)emit(v.copy(s.pos).addScaledVector(s.dir,-2-back*i/steps),{size:s.side==='red'?1.5:1.25,grow:1.9,life:s.arm.type==='rocket'?1.1:2.5,color:s.side==='red'?[.5,.46,.46]:[.86,.88,.92],alpha:.5});
        emit(v.copy(s.pos).addScaledVector(s.dir,-2),{size:3.4,grow:0,life:.05,color:[2.8,1.6,.7],alpha:1,add:1});
      }
    }
    for(const [s,g] of stores)if(!seen.has(s)){root.remove(g);stores.delete(s)}
    seen.clear();
    if(m.hull<m.hullMax*.4&&!f.crashed&&rate(22))emit(v.copy(f.pos).addScaledVector(f.forward,-9),{size:1.6,grow:6,life:1.7,color:[.16,.155,.165],alpha:.5});
    let n=0;
    for(const r of m.rounds){
      if(n>=streaks)break;
      const d=r.pos.distanceTo(camera.position);if(d>6500)continue;
      const speed=r.vel.length(),long=min(r.fuse!=null?9:30,8+r.age*speed*.5),wide=max(.13,d*(r.by==='you'?.00095:.0012));
      quat.setFromUnitVectors(z,u.copy(r.vel).divideScalar(speed));
      streak.setMatrixAt(n,m4.compose(v.copy(r.pos).addScaledVector(u,-long*.5),quat,size.set(wide,wide,long)));
      streak.setColorAt(n++,r.fuse!=null?shell:r.side==='blue'?ours:theirs);
    }
    streak.count=n;streak.visible=n>0;streak.instanceMatrix.needsUpdate=true;if(streak.instanceColor)streak.instanceColor.needsUpdate=true;
    let k=0;const P=attr.place.array,C=attr.tint.array,S=attr.shape.array;
    for(const o of pool){
      if(o.age>=o.life)continue;
      o.age+=dt;const t=o.age/o.life;if(t>=1)continue;
      const slow=Math.exp(-o.drag*dt);o.vx*=slow;o.vz*=slow;o.vy=o.vy*slow+o.rise*dt;
      o.x+=o.vx*dt;o.y+=o.vy*dt;o.z+=o.vz*dt;
      const i=k++*4;
      P[i]=o.x;P[i+1]=o.y;P[i+2]=o.z;P[i+3]=2*(o.size+o.grow*o.age);
      C[i]=o.color[0];C[i+1]=o.color[1];C[i+2]=o.color[2];C[i+3]=o.alpha*min(1,o.age/o.fadeIn+.2)*(1-t)*(o.add?1:1-t*.35);
      S[i]=o.turn+o.age*.12;S[i+1]=o.seed;S[i+2]=o.add;
    }
    // Lamps in the dark: never smaller than a dot on the glass.
    for(const l of m.lights??[]){
      if(k>=most)break;
      if(l.u)v.set(...l.at).applyQuaternion(l.u.rot).add(l.u.pos);else v.copy(l.pos);
      const i=k++*4,d=v.distanceTo(camera.position),beat=l.blink?.55+.45*Math.sin(m.time*l.blink):1;
      P[i]=v.x;P[i+1]=v.y;P[i+2]=v.z;P[i+3]=2*max(l.size,d*(l.least??.0026));
      C[i]=l.color[0];C[i+1]=l.color[1];C[i+2]=l.color[2];C[i+3]=beat*clamp((l.until??1e9)-m.time);
      S[i]=0;S[i+1]=.5;S[i+2]=1;
    }
    puffs.instanceCount=k;cloud.visible=k>0;
    for(const a of Object.values(attr)){a.clearUpdateRanges();a.addUpdateRange(0,k*4);a.needsUpdate=true}
  };
}
