// The two forest LODs use different scatter grids. Keep sparse replacements
// for affected tiles, independent of the viewport, quality and camera cache.
import * as T from './three.module.js';
const {min,max,abs,sqrt,floor,cos,sin}=Math;
let forest;
export function damageTrees(p,radius,time,ground){
  return forest?.strike(p,radius,time,ground)??0;
}
export function resetTrees(){forest?.reset()}
export function traceTrees(a,b){return forest?.trace(a,b)??null}

// Entry of a swept point into an ellipsoid of revolution. Scale Y before
// intersecting the sphere. Use the nearer root even for very short steps.
function entry(x,y,z,dx,dy,dz,r,h){
  y*=r/h;dy*=r/h;
  const c=x*x+y*y+z*z-r*r;
  if(c<=0)return 0;
  const b=x*dx+y*dy+z*dz;
  if(b>=0)return Infinity;
  const disc=b*b-c*(dx*dx+dy*dy+dz*dz);
  return disc<0?Infinity:c/(sqrt(disc)-b);
}
function trace(a,b,span,read){
  const lo=min(a.y,b.y),hi=max(a.y,b.y);
  if(lo>1140||hi<0)return null;
  const dx=b.x-a.x,dy=b.y-a.y,dz=b.z-a.z;
  if(!Number.isFinite(dx+dy+dz))return null;
  const x0=min(a.x,b.x)-16,z0=min(a.z,b.z)-16,x1=max(a.x,b.x)+16,z1=max(a.z,b.z)+16;
  let nearest=Infinity;
  for(let i=floor(x0/span);i<=floor(x1/span);i++)for(let j=floor(z0/span);j<=floor(z1/span);j++){
    const {data,box}=read(i,j);
    if(lo>box.max.y||hi<box.min.y)continue;
    for(let n=0;n<data.length;n+=10){
      const x=data[n],y=data[n+1],z=data[n+2],h=data[n+3],w=data[n+4];
      if(y>hi||y+h<lo||x<x0||x>x1||z<z0||z>z1)continue;
      // Leave open space below the crown except for the narrow trunk.
      const u=a.x-x,v=a.y-y,s=a.z-z;
      nearest=min(nearest,entry(u,v-.56*h,s,dx,dy,dz,.305*w,.405*h),
        entry(u,v-.28*h,s,dx,dy,dz,min(.36,.025*w),.28*h));
    }
  }
  if(nearest>1)return null;
  const point=new T.Vector3().lerpVectors(a,b,nearest);
  point.kind='tree';
  return point;
}

export function connectForestDamage(scene,uniforms,common,baseGround,span,prepare,readTile){
  resetTrees();
  const near=new Map(),far=new Map(),events=[];
  let head=0;
  const read=(i,j)=>readTile(i,j,false,near);
  function apply(event,on){
    for(const swap of event.swaps)swap.map.set(swap.id,on?swap.after:swap.before);
    event.mesh.visible=on;
  }
  function seek(time,eye){
    // Reverse in impact order so overlapping blasts restore the survivor
    // list from immediately before each strike, including a replay seek.
    while(head>0&&events[head-1].time>time+.0001)apply(events[--head],false);
    while(head<events.length&&events[head].time<=time+.0001)apply(events[head++],true);
    for(let i=0;i<head;i++){
      const event=events[i],mesh=event.mesh;
      mesh.visible=mesh.geometry.boundingSphere.distanceToPoint(eye)<1900;
      if(mesh.visible)mesh.material.uniforms.elapsed.value=max(0,time-event.time);
    }
  }
  function reset(){
    for(const {mesh} of events){
      scene.remove(mesh);mesh.geometry.dispose();mesh.material.dispose();
    }
    events.length=head=0;near.clear();far.clear();
  }
  function strike(p,radius,time,ground=baseGround){
    if(!uniforms.relief.value||p.y-radius>1140||p.y+radius<0||radius<0||
       !Number.isFinite(p.x+p.y+p.z+radius+time))return 0;
    prepare();
    const swaps=[],fallen=[];
    function clear(map,distant){
      const side=distant?span*3:span,pad=radius+(distant?42:16);
      for(let i=floor((p.x-pad)/side);i<=floor((p.x+pad)/side);i++)
        for(let j=floor((p.z-pad)/side);j<=floor((p.z+pad)/side);j++){
          const tile=readTile(i,j,distant,map),src=tile.data;
          if(!src.length||tile.box.distanceToPoint(p)>radius)continue;
          let survivors,write=0;
          for(let n=0;n<src.length;n+=10){
            const dx=src[n]-p.x,dz=src[n+2]-p.z,dy=p.y-src[n+1],h=src[n+3],w=src[n+4];
            const horizontal=dx*dx+dz*dz;
            // The far strip represents a grove, not a single wide trunk.
            // Drop cards centered in the clearing without eating its rim.
            const r=distant?radius+.09*w:radius+.305*w;
            const vertical=max(0,-dy,dy-h);
            if(horizontal<=r*r&&vertical*vertical+max(0,sqrt(horizontal)-(r-radius))**2<=radius*radius){
              if(!survivors)survivors=src.slice();
              if(!distant)fallen.push(src.subarray(n,n+10));
              continue;
            }
            if(survivors)survivors.copyWithin(write,n,n+10);
            write+=10;
          }
          if(survivors)swaps.push({map,id:i*65536+j,before:tile,after:{...tile,data:survivors.subarray(0,write)}});
        }
    }
    clear(near,false);
    if(!fallen.length)return 0;
    clear(far,true);
    const mesh=timber(p,radius,fallen,ground,uniforms,common);
    scene.add(mesh);
    const event={mesh,swaps,time};
    events.push(event);apply(event,true);head++;
    return fallen.length;
  }
  forest={strike,reset,trace(a,b){
    if(!uniforms.relief.value||min(a.y,b.y)>1140)return null;
    prepare();return trace(a,b,span,read);
  }};
  return {near,far,seek};
}

// One instanced draw per clearing. Trunks break above their rooted stumps,
// swing away from the wave, then rest on the slope at their far endpoints.
// All motion is evaluated from impact age, including in the flight recorder.
function timber(p,radius,fallen,ground,uniforms,common){
  const feet=[],ends=[],motion=[];
  function piece(x,y,z,r,dx,dy,dz,seed,stump,lift,drift){
    feet.push(x,y,z,r);ends.push(dx,dy,dz,seed);motion.push(stump,lift,drift);
  }
  for(const tree of fallen){
    const [x,,z,height,width,,seed]=tree;
    const dx=x-p.x,dz=z-p.z,dist=sqrt(dx*dx+dz*dz);
    const force=1-min(1,dist/max(1,radius));
    const angle=Math.atan2(dz,dx)+(seed-.5)*1.05;
    const r=min(.42,.09+width*.032),y=ground(x,z);
    const stump=min(2.6,(.47+height*.08)*(.78+.67*seed)*(1-.67*force));
    piece(x,y-.35,z,r*1.18,.18*cos(angle),stump+.35,.18*sin(angle),seed,1,0,0);
    if(height<3.6||force>.82)continue;
    const length=height*(.42+.39*seed)*(1-.53*force);
    const drift=force*(1+seed*3);
    const u=cos(angle)*length,v=sin(angle)*length;
    const end=ground(x+u+cos(angle)*drift,z+v+sin(angle)*drift)+r*.8;
    const foot=ground(x+cos(angle)*drift,z+sin(angle)*drift)+r;
    piece(x,foot,z,r,u,end-foot,v,seed,0,y+stump-foot,drift);
  }
  const geometry=new T.InstancedBufferGeometry();
  const log=new T.CylinderGeometry(.55,1,1,5);
  geometry.setIndex(log.index);
  geometry.setAttribute('position',log.attributes.position);
  geometry.setAttribute('normal',log.attributes.normal);
  geometry.setAttribute('footing',new T.InstancedBufferAttribute(new Float32Array(feet),4));
  geometry.setAttribute('fallen',new T.InstancedBufferAttribute(new Float32Array(ends),4));
  geometry.setAttribute('fracture',new T.InstancedBufferAttribute(new Float32Array(motion),3));
  geometry.instanceCount=feet.length/4;
  geometry.boundingSphere=new T.Sphere(new T.Vector3(p.x,p.y,p.z),radius+62);
  const material=new T.ShaderMaterial({
    uniforms:{...uniforms,elapsed:{value:0}},
    vertexShader:common+`
      uniform float elapsed;
      attribute vec4 footing,fallen;
      attribute vec3 fracture;
      varying vec3 tint;
      void main(){
        float t=clamp((elapsed-.19*fallen.w)/(.85+.94*fallen.w),0.,1.);
        float a=mix(t*t*(2.-t),1.,fracture.x);
        vec2 dir=normalize(fallen.xz);
        float theta=atan(length(fallen.xz),fallen.y)*a;
        vec3 up=vec3(sin(theta)*dir.x,cos(theta),sin(theta)*dir.y);
        vec3 across=vec3(-dir.y,0.,dir.x);
        vec3 forward=cross(across,up);
        vec3 center=footing.xyz;
        center.xz+=dir*fracture.z*t;
        center.y+=(1.-t)*(fracture.y+fracture.z*1.9*t);
        vec3 v=center+up*((position.y+.5)*length(fallen.xyz))
          +footing.w*(position.x*across+position.z*forward);
        vec3 n=normal.x*across+normal.y*up+normal.z*forward;
        vec3 wood=mix(vec3(.038,.025,.019),vec3(.14,.083,.042),fallen.w);
        wood=mix(wood,vec3(.35,.21,.115),abs(normal.y)*.83);
        tint=wood*(ambient+sunlight*max(0.,dot(n,sun)));
        tint+=vec3(.64,.084,.009)*abs(normal.y)*(1.-smoothstep(.6,5.,elapsed));
        tint=atmosphere(tint,v);
        gl_Position=projectionMatrix*viewMatrix*vec4(v,1.);
      }`,
    fragmentShader:`
      varying vec3 tint;
      void main(){
        gl_FragColor=vec4(tint,1.);
        #include <colorspace_fragment>
      }`
  });
  const mesh=new T.Mesh(geometry,material);
  mesh.name='Broken timber';
  return mesh;
}
