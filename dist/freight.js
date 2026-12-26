// A harbour shunter works the siding under the container gantries. The
// track sits on the actual quay slab, above the submerged survey here.
import * as T from './three.module.js';
const sides=[-1,1],x=1003,grade=3.82,spacing=13.8;
const P=(...p)=>p;

function track(batch){
  const g=batch(),rail=(u,h,z)=>[x+u,grade+h,z];
  g.solid(rail,0,-.68,1260,3.62,.45,351,0x554f49);
  for(let z=1085;z<1435;z+=1.05)g.solid(rail,0,-.25,z,2.54,.11,.23,0x463e36);
  for(const side of sides){
    g.solid(rail,side*.74,-.16,1260,.111,.16,351,0x654433,0,0xadaca0);
    const z=1260+side*174;
    g.solid(rail,0,-.13,z,2.81,.86,.74,0x423e3b);
    g.solid(rail,0,.73,z,3.08,.25,.93,0xd79639);
  }
  return g.geometry();
}
function chassis(batch,engine){
  const g=batch(),iron=0x302f30,grey=0x5a5c5f,orange=0xe18838,cream=0xe0dbbf;
  g.solid(P,0,.64,0,2.86,.48,13.16,iron,0,grey);
  g.solid(P,0,.38,0,2.41,.43,6,0x272728);
  for(const s of sides){
    g.solid(P,0,.24,s*4.47,2.58,.53,2.73,grey);
    g.solid(P,0,.64,s*6.61,.54,.24,.61,iron);
    for(const k of sides)for(const axle of [-1,1]){
      const z=s*4.47+axle*.83;
      g.solid(P,k*.78,0,z,.31,.65,.65,iron);
      g.solid(P,k*1.26,.32,z,.19,.31,.39,iron);
    }
  }
  if(engine){
    g.solid(P,0,1.12,0,2.66,1.59,12.63,orange,0,grey);
    g.solid(P,0,2.71,-3.84,2.79,1.31,3.17,0x26353f);
    g.solid(P,0,4.02,-3.84,2.93,.18,3.32,cream);
    g.solid(P,0,2.71,1.25,.73,.94,1.22,iron);
    for(const s of sides){
      g.solid(P,0,1.72,s*6.34,2.65,.37,.12,cream);
      g.solid(P,s*1.34,1.13,0,.13,.19,12.59,cream);
      g.solid(P,s*1.15,2.09,-6.34,.31,.24,.13,cream,10);
      for(let j=0;j<8;j++)g.solid(P,s*1.33,1.62,2+j*.44,.07,.79,.26,grey);
      for(const z of [-5.33,-3.91,-2.37])g.solid(P,s*1.4,2.68,z,.11,1.4,.14,orange);
    }
  }else{
    g.solid(P,0,1.12,0,2.46,2.61,12.18,0xffffff,7,0xffffff,0,7);
    for(const s of sides){
      for(let j=-10;j<=10;j++)g.solid(P,s*1.23,1.22,j*.55,.07,2.41,.094,0xb4afa1,7);
      g.solid(P,s*1.14,3.73,0,.08,.053,12.14,0xc8c5ba,7,0xc8c5ba,0,7);
      for(const k of sides)g.solid(P,k*.74,1.23,s*6.1,.086,2.42,.074,grey);
    }
  }
  return g.geometry();
}
export function harborTrain(scene,batch,material,damage){
  const rails=new T.Mesh(track(batch),material);rails.name='Harbor siding';scene.add(rails);
  const paint=[0xffffff,0x9f4134,0x306271,0xc2bfac,0x315281,0xc8822e];
  const bodies=paint.map((color,i)=>({
    color:new T.Color(color),target:damage.body('train',2.9,i?3.78:4.2,13.2)
  }));
  const fleet=[true,false].map(engine=>{
    const mesh=new T.InstancedMesh(chassis(batch,engine),material,engine?1:bodies.length-1);
    mesh.name=engine?'Harbor locomotive':'Container wagons';mesh.frustumCulled=false;
    mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
    scene.add(mesh);return mesh;
  });
  return (camera,time)=>{
    // If one wagon derails, the entire consist stops. The rest of the
    // train stays independently targetable, including after replay seeks.
    let clock=time;
    for(const {target} of bodies)clock=Math.min(clock,target.hit);
    const z=1260-(bodies.length-1)*spacing/2+118*Math.sin(clock*.056);
    const p=camera.position;
    rails.visible=(p.x-x)**2+(p.y-grade)**2+(p.z-1260)**2<4300**2;
    for(const mesh of fleet)mesh.count=0;
    for(let i=0;i<bodies.length;i++){
      const {target,color}=bodies[i];
      target.ready=time<target.hit;
      if(!target.ready)continue;
      target.matrix.makeTranslation(x,grade,z+i*spacing);
      if(!rails.visible)continue;
      const mesh=fleet[i?1:0];
      mesh.setMatrixAt(mesh.count,target.matrix);
      mesh.setColorAt(mesh.count++,color);
    }
    for(const mesh of fleet){
      mesh.visible=mesh.count>0;
      if(mesh.visible)mesh.instanceMatrix.needsUpdate=mesh.instanceColor.needsUpdate=true;
    }
  };
}
