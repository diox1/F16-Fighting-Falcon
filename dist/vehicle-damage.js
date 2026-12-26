// Moving targets use the same instance transforms as the road and rail
// renderers. Keep a separate pose only when the body leaves its route.
import * as T from './three.module.js';
import {onStrike} from './worldDamage.js';

let unregister;
const {min}=Math;
const V=(...p)=>new T.Vector3(...p);

export function vehicleDamage(scene,batch,material){
  const fleet=[],wrecks=[];
  let debris,clock=0;
  const inverse=new T.Matrix4(),ray=new T.Ray(),end=V(),point=V();
  const area=new T.Box3(),origin=V(),spin=new T.Matrix4(),matrix=new T.Matrix4();
  function body(kind,w,h,d,surface){
    const box=new T.Box3(V(-w/2,0,-d/2),V(w/2,h,d/2));
    const v={kind,box,matrix:new T.Matrix4(),ready:false,hit:Infinity,surface};
    fleet.push(v);
    return v;
  }
  function nearby(v){
    return v.ready&&clock<v.hit&&area.containsPoint(origin.setFromMatrixPosition(v.matrix));
  }
  function trace(a,b){
    // The longest half-length is a freight wagon, including its couplers.
    area.set(a,a).expandByPoint(b).expandByScalar(9);
    let distance=a.distanceToSquared(b),hit=null;
    for(const v of fleet){
      if(!nearby(v))continue;
      inverse.copy(v.matrix).invert();
      ray.origin.copy(a).applyMatrix4(inverse);
      end.copy(b).applyMatrix4(inverse);
      ray.direction.subVectors(end,ray.origin).normalize();
      if(v.box.containsPoint(ray.origin))point.copy(ray.origin);
      else if(!ray.intersectBox(v.box,point))continue;
      point.applyMatrix4(v.matrix);
      const d=point.distanceToSquared(a);
      if(d>distance+1e-8)continue;
      distance=d;hit=point.clone();hit.kind=v.kind;
    }
    return hit;
  }
  function strike(p,radius,time=clock,store,report){
    if(radius<0||!Number.isFinite(p.x+p.y+p.z+radius+time))return 0;
    area.set(p,p).expandByScalar(radius+9);
    let count=0;
    for(const v of fleet){
      if(!nearby(v)||Number.isFinite(v.hit))continue;
      point.copy(p).applyMatrix4(inverse.copy(v.matrix).invert());
      point.clamp(v.box.min,v.box.max).applyMatrix4(v.matrix);
      if(point.distanceToSquared(p)>radius*radius+1e-6)continue;
      v.hit=time;v.ready=false;
      report?.(v.kind);
      // The wreck is measured in half-widths and half-lengths.
      wrecks.push({v,pose:v.matrix.clone().scale(v.box.max),side:origin.x<p.x?-1:1});
      count++;
    }
    return count;
  }
  function reset(){
    for(const {v} of wrecks)v.hit=Infinity;
    wrecks.length=0;
    if(debris)debris.visible=false;
  }
  function update(camera,time){
    clock=time;
    if(!wrecks.length)return;
    if(!debris){
      debris=new T.InstancedMesh(wreckage(batch),material,fleet.length);
      debris.name='Burnt vehicles';debris.frustumCulled=false;
      debris.instanceMatrix.setUsage(T.DynamicDrawUsage);
      scene.add(debris);
    }
    debris.count=0;
    for(const {v,pose,side} of wrecks){
      const age=time-v.hit;
      if(age<0||origin.setFromMatrixPosition(pose).distanceToSquared(camera.position)>3300**2)continue;
      const floor=v.surface?v.surface(origin,time):origin.y;
      if(floor===null)continue;
      const rail=v.kind==='train',t=min(1,age/(rail?1.05:.76)),arc=t*(1-t);
      spin.makeRotationY(side*t*(rail?.052:.28));
      matrix.multiplyMatrices(pose,spin);
      matrix.elements[13]=floor+(rail?1.9:4.8)*arc;
      debris.setMatrixAt(debris.count++,matrix);
    }
    debris.visible=debris.count>0;
    if(debris.visible)debris.instanceMatrix.needsUpdate=true;
  }
  unregister?.();
  unregister=onStrike({trace,strike,reset});
  return {body,update};
}

// Buckled roof, exposed axles and scorched body panels, one shared draw.
function wreckage(batch){
  const g=batch(),P=(...p)=>p;
  g.solid(P,0,.06,0,1.94,.27,1.93,0x211f1d,0,0x3b3531);
  g.solid((x,y,z)=>[x+.14*y,y-.09*x+.07*z,z],0,.29,.12,1.72,.31,1.16,0x1c1c1c,0,0x443831);
  for(const s of [-1,1]){
    g.solid(P,0,.03,s*.64,2.1,.2,.16,0x151616);
    g.solid((x,y,z)=>[x,y+.15*s*z,z],s*.92,.29,0,.11,.15,1.41,0x4a413b);
    g.solid(P,s*1.17,.03,s*.39,.38,.08,.25,0x292523);
  }
  return g.geometry();
}
