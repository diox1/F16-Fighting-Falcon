import * as T from './three.module.js';
import {parked,rampService} from './field.js';
import {airport,gearY} from './airfields.js';
import {airfieldDamage} from './airfield-damage.js';

// Keep the pristine local-space reference after the live jet starts moving,
// shedding panels or changing stores. The ramp itself only uses clones.
const references=new WeakMap();
export const parkingReference=jet=>references.get(jet);

// Collapse only sub-pixel detail, using a regular error bound. Distant
// silhouettes retain the same geometry, layout and colours as the live jet.
export function simplify(root,cell,variants=false){
  const points=[],colours=[],index=[],tips=[],tanks=[],p=new T.Vector3(),c=new T.Color();
  root.updateMatrixWorld(true);
  root.traverseVisible(mesh=>{
    if(!mesh.isMesh)return;
    const g=mesh.geometry,m=mesh.material,attr=g.attributes;
    if(!g.index||!attr.color)return;
    const part=mesh.parent?.name||'';
    const faces=!variants?index:part.endsWith('drop tank')?tanks:part.endsWith('wingtip missile')?tips:index;
    const table=new Map(),remap=new Uint32Array(attr.position.count);
    const snap=x=>Math.round(x/cell);
    for(let i=0;i<remap.length;i++){
      p.fromBufferAttribute(attr.position,i).applyMatrix4(mesh.matrixWorld);
      const k=(snap(p.x)*512+snap(p.y))*512+snap(p.z);
      if(!table.has(k)){
        const id=points.length/3;
        table.set(k,id);points.push(p.x,p.y,p.z);
        c.fromBufferAttribute(attr.color,i);
        if(m.transparent)c.setRGB(.053,.084,.124);
        else c.multiply(m.color);
        colours.push(c.r,c.g,c.b);
      }
      remap[i]=table.get(k);
    }
    const indices=g.index.array;
    for(let i=0;i<indices.length;i+=3){
      const a=remap[indices[i]],b=remap[indices[i+1]],c=remap[indices[i+2]];
      if(a!==b&&b!==c&&a!==c)faces.push(a,b,c);
    }
  });
  const g=new T.BufferGeometry();
  g.setAttribute('position',new T.Float32BufferAttribute(points,3));g.setAttribute('color',new T.Float32BufferAttribute(colours,3));
  g.setIndex(variants?index.concat(tips,tanks):index);g.computeVertexNormals();
  if(variants){
    // Share all GPU buffers. The stores are two optional trailing index
    // ranges, so a clean jet, trainer or long-range jet each costs one draw.
    function subset(n){
      const other=new T.BufferGeometry();
      for(const [key,attr] of Object.entries(g.attributes))other.setAttribute(key,attr);
      other.setIndex(g.index);other.setDrawRange(0,n);return other;
    }
    return [subset(index.length),subset(index.length+tips.length),g];
  }
  return g;
}
// One shared, scorched low-detail shell. Warp only the wreck, since
// formation LODs and fresh sorties rely on the undamaged reference jet.
function wreckage(g){
  const shell=g.clone(),{position:p,color:c}=shell.attributes;
  for(let i=0;i<p.count;i++){
    const x=p.getX(i),y=p.getY(i),z=p.getZ(i),wing=Math.max(0,Math.abs(x)-1.4);
    const bend=Math.max(0,z-3.1),t=Math.sin(3.1*x+2.9*z+6*y);
    p.setXYZ(i,x+.075*bend*bend+.07*t,Math.max(-.84,y*.68+wing*(x<0?.21:-.23)-.19*bend+.1*t),
      z+wing*.18-.05*bend*bend);
    const ash=.026+.018*t+.012*Math.sin(z);
    c.setXYZ(i,ash*1.3+.078*Math.max(0,t-.5),ash*.91,ash*.76);
  }
  shell.computeVertexNormals();
  return new T.Mesh(shell,new T.MeshStandardMaterial({vertexColors:true,roughness:.94,side:T.DoubleSide}));
}
// Project a single continuous planform instead of flattening every opaque
// panel in the airframe onto itself. The vertical fin casts its own long
// wedge at dusk. All seventeen stands share one draw and the weather sun.
function standShadows(scene){
  const vertices=[],indices=[];
  const profile=[[-8.43,.028],[-7.24,.245],[-5.1,.531],[-3.67,.74],[-1.705,.838],
    [1.66,4.78],[2.82,4.78],[2.83,1.11],[4.07,1.07],[5.58,2.76],[6.61,2.68]];
  function row(z,w,y=0){
    const j=vertices.length/3;
    vertices.push(-w,y,z,w,y,z);
    if(j)indices.push(j-2,j-1,j,j,j-1,j+1);
  }
  for(const [z,w] of profile)row(z,w);
  const j=vertices.length/3;
  vertices.push(0,0,2.62,0,0,6.13,0,3.14,5.346,0,3.14,7.115);
  indices.push(j,j+1,j+2,j+2,j+1,j+3);
  const geom=new T.BufferGeometry();
  geom.setAttribute('position',new T.Float32BufferAttribute(vertices,3));geom.setIndex(indices);
  const uniforms={sun:{value:new T.Vector3(-.82,.52,-.4)},storm:{value:0}};
  const shadow=new T.InstancedMesh(geom,new T.ShaderMaterial({
    uniforms,transparent:true,depthWrite:false,side:T.DoubleSide,forceSinglePass:true,
    polygonOffset:true,polygonOffsetUnits:-4,
    vertexShader:`uniform vec3 sun;
    void main(){
      vec4 p=instanceMatrix*vec4(position,1.);
      p.xz-=sun.xz*(p.y-35.07)/max(.128,sun.y);
      p.y=35.088;gl_Position=projectionMatrix*viewMatrix*p;
    }`,
    fragmentShader:`uniform float storm;
    void main(){gl_FragColor=vec4(.022,.036,.077,.39-.28*storm);}`
  }),parked.length);
  shadow.name='Apron flight line shadows';
  // The projection can move the silhouette outside the original geometry.
  shadow.frustumCulled=false;
  scene.add(shadow);
  let lastMask=-1;
  return (jets,weather,mask)=>{
    shadow.visible=mask!==0;
    if(!mask)return;
    if(weather?.sun)uniforms.sun.value.copy(weather.sun);
    uniforms.storm.value=weather?.storm||0;
    if(lastMask===mask)return;
    lastMask=mask;shadow.count=0;
    jets.forEach(({holder},i)=>{
      if(mask&(1<<i))shadow.setMatrixAt(shadow.count++,holder.matrix);
    });
    shadow.instanceMatrix.needsUpdate=true;
  };
}

// Paired rubber wheel chocks, their yellow safety stripes, and a soft
// fabric intake blank that follows the D-shaped lip of the parked jet.
function safetyKit(plug){
  const p=[],colors=[],index=[],color=new T.Color();
  function face(a,b,c,d,tint){
    const i=p.length/3;
    color.setHex(tint);
    for(const point of d?[a,b,c,d]:[a,b,c]){p.push(...point);colors.push(color.r,color.g,color.b)}
    index.push(i,i+1,i+2);
    if(d)index.push(i,i+2,i+3);
  }
  for(const side of [-1,1])for(const end of [-1,1]){
    const x=1.177*side;
    const P=(u,h,d)=>[x+u,-gearY+h,.506+end*d];
    for(const k of [-.173,.173]){
      face(P(k,0,.188),P(k,.137,.312),P(k,.137,.408),P(k,0,.408),0x333635);
    }
    face(P(-.173,0,.188),P(-.173,.137,.312),P(.173,.137,.312),P(.173,0,.188),0x323230);
    face(P(-.173,.137,.312),P(-.173,.137,.408),P(.173,.137,.408),P(.173,.137,.312),0xdba134);
    face(P(-.173,.137,.408),P(-.173,0,.408),P(.173,0,.408),P(.173,.137,.408),0xe5aa36);
  }
  if(plug){
    const rim=i=>{
      const a=i*Math.PI/14,c=Math.cos(a),s=Math.sin(a);
      const v=Math.sign(c)*Math.abs(c)**.795;
      return [.591*Math.sign(s)*Math.abs(s)**.795,-.603+(c>0?.201:.408)*v,-3.955-.135*v];
    };
    const center=[0,-.685,-4.012];
    for(let i=0;i<28;i++){
      const a=rim(i),b=rim(i+1);
      const seam=q=>q.map((v,j)=>center[j]+(v-center[j])*.925);
      face(a,b,seam(b),seam(a),0x682c25);
      face(seam(a),seam(b),center,null,i%3?0xb24231:0xa63d2e);
    }
    for(const s of [-1,1]){
      const x=s*.21;
      face([x,-.675,-4.025],[x+.069,-.675,-4.025],[x+.093,-1.004,-4.071],[x+.023,-1.004,-4.071],0xe85435);
      face([x+.023,-1.004,-4.071],[x+.093,-1.004,-4.071],[x+.057,-1.357,-4.029],[x-.011,-1.325,-4.029],0xcc4433);
    }
  }
  const geom=new T.BufferGeometry();
  geom.setAttribute('position',new T.Float32BufferAttribute(p,3));geom.setAttribute('color',new T.Float32BufferAttribute(colors,3));
  geom.setIndex(index);geom.computeVertexNormals();
  const kit=new T.Mesh(geom,new T.MeshStandardMaterial({vertexColors:true,roughness:.84,side:T.DoubleSide}));
  kit.name=plug?'Intake blank and wheel chocks':'Wheel chocks';
  return kit;
}
export function parking(scene,jet){
  jet.update(0,{time:0,gear:1,throttle:0,grounded:true});
  const empty=jet.group.clone(true);
  jet.update(0,{time:0});
  empty.traverse(obj=>{
    if(obj.name==='afterburner'||obj.isSprite||/^pilot /.test(obj.name))obj.visible=false;
    if(obj.material?.name==='burner heat'){
      obj.material=obj.material.clone();obj.material.color.setRGB(.008,.007,.007);
    }
    if(['lamp','Navigation lenses'].includes(obj.material?.name)){
      obj.material=obj.material.clone();obj.material.color.setRGB(.087,.093,.103);
    }
    obj.castShadow=obj.receiveShadow=false;
  });
  const paint=new T.MeshStandardMaterial({vertexColors:true,roughness:.48,metalness:.22,side:T.DoubleSide});
  const mid=simplify(empty,.107,true),far=simplify(empty,.34,true),horizon=simplify(empty,.54,true);
  references.set(jet,empty);
  const shadows=standShadows(scene),chocks=safetyKit(false),covered=safetyKit(true);
  const damage=airfieldDamage();
  let burnt;
  // Keep a small pool of the actual, empty player models. Attaching a full
  // hierarchy to every distant stand would traverse thousands of hidden
  // objects per frame. Discard unused pilot and flame subtrees on each copy.
  const pool=[];
  function detailed(load){
    let entry=pool.pop();
    if(!entry){
      const model=empty.clone(),tanks=[],tips=[],remove=[];
      model.traverse(o=>{
        if(!o.visible)remove.push(o);
        else if(o.name.endsWith('drop tank'))tanks.push(o);
        else if(o.name.endsWith('wingtip missile'))tips.push(o);
        o.updateMatrix();o.matrixAutoUpdate=false;
      });
      for(const o of remove)o.removeFromParent();
      entry={model,tanks,tips};
    }
    for(const tank of entry.tanks)tank.visible=load===2;
    for(const tip of entry.tips)tip.visible=load!==0;
    return entry;
  }
  const jets=parked.map((z,i)=>{
    const role=rampService.find(s=>s.stand===z)?.role;
    const load=role==='fuel'?2:role==='tow'?0:[2,1,0,1,2][i%5];
    const holder=new T.Group();holder.position.set(airport.x+284,airport.y+.07+gearY,z);holder.rotation.y=Math.PI/2;
    holder.name='North Coast stand '+(i+1);
    const kit=role==='tow'?new T.Group():(!role&&i%3!==1?covered:chocks).clone();
    const medium=new T.Mesh(mid[load],paint),low=new T.Mesh(far[load],paint);
    holder.add(kit,medium,low);scene.add(holder);
    holder.updateMatrixWorld(true);
    holder.traverse(o=>{o.matrixAutoUpdate=false});
    return {holder,kit,medium,low,load,target:damage.add(284,z,'parked jet')};
  });
  function update(cam,quality,time=Infinity,weather){
    damage.update(time);
    const reach=quality===0?79:quality===1?119:148;
    let mask=0;
    for(let i=0;i<jets.length;i++){
      const jet=jets[i],{holder,kit,medium,low,target}=jet;
      const d=cam.position.distanceTo(holder.position);
      holder.visible=d<6400;
      const near=!target.broken&&d<reach;
      if(near&&!jet.full){
        jet.full=detailed(jet.load);holder.add(jet.full.model);
        jet.full.model.updateMatrixWorld(true);
      }else if(!near&&jet.full){
        holder.remove(jet.full.model);pool.push(jet.full);jet.full=null;
      }
      if(!holder.visible)continue;
      if(!target.broken&&d<2100)mask|=1<<i;
      kit.visible=!target.broken&&d<255;
      if(target.broken){
        medium.visible=low.visible=false;
        if(!jet.wreck){
          burnt??=wreckage(far[2]);
          jet.wreck=burnt.clone();
          jet.wreck.name='Parked jet wreck';
          holder.add(jet.wreck);
        }
        const w=jet.wreck,a=target.phase,hop=Math.sin(Math.PI*a),sign=holder.position.z%2?-1:1;
        w.visible=true;
        w.position.set(.91*a*sign,-.96*a+1.22*hop,.72*a);
        w.rotation.set(.13*hop,sign*.23*a,.28*hop*sign);
      }else{
        if(jet.wreck)jet.wreck.visible=false;
        medium.visible=!near&&d<560;low.visible=d>=560;
        if(low.visible)low.geometry=(d<1400?far:horizon)[jet.load];
      }
    }
    shadows(jets,weather,mask);
  }
  update.dispose=damage.dispose;
  return update;
}
