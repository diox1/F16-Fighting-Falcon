import * as T from './three.module.js';
import {parked} from './field.js';
import {airfieldDamage} from './airfield-damage.js';

// Keep the pristine local-space reference after the live jet starts moving,
// shedding panels or changing stores. The ramp itself only uses clones.
const references=new WeakMap();
export const parkingReference=jet=>references.get(jet);

// Collapse only sub-pixel detail, using a regular error bound. Distant
// silhouettes retain the same geometry, layout and colours as the live jet.
export function simplify(root,cell){
  const points=[],colours=[],index=[],p=new T.Vector3(),c=new T.Color();
  root.updateMatrixWorld(true);
  root.traverseVisible(mesh=>{
    if(!mesh.isMesh)return;
    const g=mesh.geometry,m=mesh.material,attr=g.attributes;
    if(!g.index||!attr.color)return;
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
      if(a!==b&&b!==c&&a!==c)index.push(a,b,c);
    }
  });
  const g=new T.BufferGeometry();
  g.setAttribute('position',new T.Float32BufferAttribute(points,3));g.setAttribute('color',new T.Float32BufferAttribute(colours,3));
  g.setIndex(index);g.computeVertexNormals();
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
export function parking(scene,jet){
  jet.update(0,{time:0,gear:1,throttle:0});
  const empty=jet.group.clone(true);
  jet.update(0,{time:0});
  empty.traverse(obj=>{
    if(obj.name==='afterburner'||obj.isSprite||/^pilot /.test(obj.name))obj.visible=false;
    if(obj.material?.name==='burner heat'){
      obj.material=obj.material.clone();obj.material.color.setRGB(.008,.007,.007);
    }
    obj.castShadow=obj.receiveShadow=false;
  });
  const paint=new T.MeshStandardMaterial({vertexColors:true,roughness:.48,metalness:.22,side:T.DoubleSide});
  const mid=new T.Mesh(simplify(empty,.107),paint),far=new T.Mesh(simplify(empty,.34),paint);
  references.set(jet,empty);
  const drop=new T.Mesh(far.geometry,new T.ShaderMaterial({
    transparent:true,depthWrite:false,
    vertexShader:`void main(){
      vec4 p=modelMatrix*vec4(position,1.);
      p.xz+=vec2(.44,.31)*(p.y-35.);
      p.y=35.126;gl_Position=projectionMatrix*viewMatrix*p;
    }`,
    fragmentShader:'void main(){gl_FragColor=vec4(.022,.036,.077,.38);}'
  }));
  const damage=airfieldDamage();
  let burnt;
  // Intact transforms stay frozen. Only visibility changes with range.
  const jets=parked.map(z=>{
    const holder=new T.Group();holder.position.set(2284,36.99,z);holder.rotation.y=Math.PI/2;
    const full=empty.clone(),medium=mid.clone(),low=far.clone();
    holder.add(full,medium,low,drop.clone());scene.add(holder);
    holder.updateMatrixWorld(true);
    holder.traverse(o=>{o.matrixAutoUpdate=false});
    return {holder,full,medium,low,target:damage.add(284,z,'parked jet')};
  });
  function update(cam,quality,time=Infinity){
    damage.update(time);
    const reach=quality===0?79:quality===1?119:148;
    for(const jet of jets){
      const {holder,full,medium,low,target}=jet;
      const d=cam.position.distanceTo(holder.position);
      holder.visible=d<4950;
      if(target.broken&&holder.visible){
        full.visible=medium.visible=low.visible=false;
        if(!jet.wreck){
          burnt??=wreckage(far.geometry);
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
        full.visible=d<reach;medium.visible=!full.visible&&d<560;low.visible=d>=560;
      }
    }
  }
  update.dispose=damage.dispose;
  return update;
}
