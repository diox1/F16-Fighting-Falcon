import * as T from './three.module.js';
import {disabledFixtures,fixtures} from './field.js';
import {airport} from './airfields.js';
import {onStrike} from './worldDamage.js';

// Bounds are in the same local frame as the airfield meshes and flight
// contacts. The control tower has separate base and shaft boxes.
function bounds([x,z,w,d,h]) {
  return new T.Box3(
    new T.Vector3(airport.x+x-w/2,airport.y,z-d/2),
    new T.Vector3(airport.x+x+w/2,airport.y+h,z+d/2)
  );
}
export function airfieldDamage() {
  const targets=[],hits=[],ray=new T.Ray(),point=new T.Vector3(),extent=new T.Box3();
  function add(x,z,kind,extra) {
    const shapes=fixtures.filter(f=>f[0]===x&&f[1]===z);
    if(!shapes.length) shapes.push([x,z,...extra]);
    const boxes=shapes.map(bounds);
    for(const box of boxes) extent.union(box);
    const target={kind,boxes,shapes,parts:[],lights:[],broken:false,phase:0};
    targets.push(target);
    return target;
  }
  function apply(t,phase) {
    if(t.phase===phase)return;
    t.phase=phase;
    const down=phase>0;
    if(down!==t.broken) {
      t.broken=down;
      for(const shape of t.shapes) {
        if(down)disabledFixtures.add(shape);
        else disabledFixtures.delete(shape);
      }
      for(const [attr,i,power] of t.lights) {
        attr.setX(i,down?0:power);
        attr.needsUpdate=true;
      }
    }
    for(const part of t.parts) collapse(part,phase);
  }
  function update(time) {
    for(const t of hits) {
      const age=time-t.when;
      apply(t,age<0?0:Math.min(1,.03+age/t.duration));
    }
  }
  function reset() {
    for(const t of hits)apply(t,0);
    hits.length=0;
  }
  const remove=onStrike({
    trace(a,b) {
      ray.origin.copy(a);
      const length=ray.direction.subVectors(b,a).length();
      if(!length)return null;
      ray.direction.multiplyScalar(1/length);
      if(!extent.containsPoint(a)&&(!ray.intersectBox(extent,point)||point.distanceToSquared(a)>length**2))return null;
      let best=length**2,hit=null;
      for(const t of targets)if(!t.broken)for(const box of t.boxes) {
        if(box.containsPoint(a))point.copy(a);
        else if(!ray.intersectBox(box,point))continue;
        const d=point.distanceToSquared(a);
        if(d<=best) {
          best=d;
          hit=point.clone();
          hit.kind=t.kind;
        }
      }
      return hit;
    },
    strike(p,radius,time,store,report) {
      if(extent.distanceToPoint(p)>radius)return 0;
      let count=0;
      for(const t of targets) {
        if(t.broken||!t.boxes.some(box=>box.distanceToPoint(p)<=radius))continue;
        t.when=time;
        t.duration=Math.min(1.8,.48+.048*t.shapes[0][4]);
        if(!hits.includes(t)){
          hits.push(t);
          report?.(t.kind);
        }
        apply(t,.03);
        count++;
      }
      return count;
    },
    reset
  });
  return {add,update,dispose(){reset();remove()}};
}

// Retain only contiguous instance ranges for intact scenery. Save the exact
// original buffers on the first hit so seeking backwards restores all LODs.
export function bindParts(mesh,items) {
  for(let start=0;start<items.length;) {
    const target=items[start][3];
    let end=start+1;
    while(end<items.length&&items[end][3]===target)end++;
    target?.parts.push({mesh,start,end});
    start=end;
  }
}
function collapse(part,phase) {
  const {mesh,start,end}=part,pose=mesh.instanceMatrix,tint=mesh.instanceColor;
  const finish=tint&&mesh.geometry.attributes.finish;
  part.initial??=pose.array.slice(start*16,end*16);
  if(tint) {
    part.colors??=tint.array.slice(start*3,end*3);
    part.types??=finish.array.slice(start,end);
  }
  pose.needsUpdate=true;
  if(tint)tint.needsUpdate=finish.needsUpdate=true;
  if(!phase) {
    pose.array.set(part.initial,start*16);
    if(tint) {
      tint.array.set(part.colors,start*3);
      finish.array.set(part.types,start);
    }
    return;
  }
  const f=phase*phase*(3-2*phase),burst=4*phase*(1-phase),burn=Math.min(1,.5+phase*2);
  for(let i=start;i<end;i++) {
    const j=i-start,o=16*i,q=16*j,m=pose.array,s=part.initial;
    const wave=Math.sin(17*i+3),skew=Math.cos(23*i+1),height=s[q+13];
    // Shear beams outwards, scatter siding, settle roofs at slightly
    // different heights. The same transforms drive projected shadows.
    const squash=1-f*(.87+.072*wave);
    for(let k=0;k<16;k+=4) {
      const y=s[q+k+1];
      m[o+k]=s[q+k]+y*f*.19*skew;
      m[o+k+1]=y*squash;
      m[o+k+2]=s[q+k+2]+y*f*.16*wave;
    }
    const scatter=f*Math.min(4,.37*height);
    m[o+12]+=scatter*wave;
    m[o+14]+=scatter*skew;
    m[o+13]+=f*.15+burst*Math.min(1.8,height*.28);
    if(tint) {
      for(let k=0;k<3;k++)tint.array[3*i+k]=part.colors[3*j+k]*(1-.94*burn)+burn*(.01+.007*wave);
      finish.array[i]=0;
    }
  }
}
