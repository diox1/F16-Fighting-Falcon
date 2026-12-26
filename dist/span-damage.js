// Move the original surface, detail, obstruction lights and wire cores as
// one section. Keep the initial coordinates only for bays that get struck.
import * as T from './three.module.js';
const {min,max,cos,sin,floor,exp}=Math;
const density=96;
export const spanShadow=new T.DataTexture(new Uint8Array(density*2).fill(255),density,2,T.RedFormat);
spanShadow.needsUpdate=true;

function animate(piece,age,release,frame,level){
  const [x,z,c,s]=frame;
  const {pin,u,width}=piece;
  // Failed ends remain hinged to the last intact bearing. Free sections
  // roll independently and accelerate until submerged in the fjord.
  const t=max(0,age),phase=sin(u*4.51),tilt=sin(u*.39);
  const swing=1-exp(-1.87*t)*(cos(3.1*t)+.603*sin(3.1*t));
  const turn=pin?pin*(.87+.21*phase)*swing+.46*release*phase:(.43+.19*tilt)*phase*t;
  const roll=pin?tilt*.17*swing:tilt*.53*t;
  const shrink=min(1,t*t*.33);
  const rollC=cos(roll),rollS=sin(roll);
  for(const part of piece.parts){
    const pos=part.position,buf=pos.data||pos;
    const start=part.index?part.index.array[part.start]:part.start;
    const end=part.index?part.index.array[part.start+part.count-1]+1:start+part.count;
    if(!part.saved){
      const saved=part.saved=new Float32Array((end-start)*3);
      for(let i=start,k=0;i<end;i++){
        saved[k++]=pos.getX(i);saved[k++]=pos.getY(i);saved[k++]=pos.getZ(i);
      }
    }
    const q=part.pier?Math.sign(phase)*min(1.65,t*t*.098):turn;
    const hinge=part.pier?u:u+pin*width*.5;
    const px=x+c*hinge,pz=z+s*hinge,py=part.pier?0:level(hinge);
    const co=cos(q),si=sin(q),drop=part.pier?max(0,t-3)**2*5:4.905*(pin?release**2:t*t);
    const kick=pin?0:phase*1.8*t;
    for(let i=start,k=0;i<end;i++,k+=3){
      const a=part.saved[k],b=part.saved[k+1],d=part.saved[k+2];
      if(age<=0){pos.setXYZ(i,a,b,d);continue}
      const along=(a-px)*c+(d-pz)*s,across=(d-pz)*c-(a-px)*s;
      // Suspension stays go slack before the slab reaches the water.
      const h=b-py-(part.pier?0:.94*shrink*max(0,b-py-10));
      const y=h*rollC-across*rollS,v=across*rollC+h*rollS+kick;
      const r=along*co-y*si;
      pos.setXYZ(i,px+r*c-v*s,py+along*si+y*co-drop,pz+r*s+v*c);
    }
    // A culled bridge can spend the whole collapse off camera. Accumulate
    // one dirty interval per buffer until the next actual draw.
    const stride=buf.stride||buf.itemSize,range=buf.updateRanges[0];
    if(range){
      const top=max(range.start+range.count,end*stride);
      range.start=min(range.start,start*stride);range.count=top-range.start;
    }else buf.addUpdateRange(start*stride,(end-start)*stride);
    buf.needsUpdate=true;
  }
}

export function breakableSpan(start,end,count,level,row=-1,frame=[0,0,1,0]){
  const width=(end-start)/count;
  const pieces=Array.from({length:count},(_,i)=>({
    i,u:start+(i+.5)*width,width,parts:[],lamps:[],down:false,at:Infinity
  }));
  const damaged=[];
  const index=u=>max(0,min(count-1,floor((u-start)/width)));
  const at=u=>pieces[index(u)];
  function update(time){
    let changed=false;
    for(const piece of damaged){
      const age=time-piece.at,down=age>=-.0001;
      if(piece.down!==down){
        changed=true;piece.down=down;
        for(const [pole,y] of piece.lamps)pole[1]=down?-500:y;
      }
      const t=down?min(8,max(0,age)):-1;
      // A second hit can tear out the support of a previously hinged bay.
      const release=piece.pin?min(8,max(0,time-pieces[piece.i+piece.pin].at)):0;
      if(t===piece.age&&release===piece.release)continue;
      animate(piece,t,release,frame,level);
      piece.age=t;piece.release=release;
    }
    if(row>=0&&changed){
      const data=spanShadow.image.data;
      for(let i=0;i<density;i++)data[row*density+i]=pieces[floor((i+.5)*count/density)].down?0:255;
      spanShadow.needsUpdate=true;
    }
  }
  function strike(u,radius,time=0,report,kind){
    if(!Number.isFinite(u+radius+time)||radius<0)return 0;
    const half=max(width*1.42,radius);
    const a=index(u-half),b=index(u+half);
    let hit=0;
    for(let i=a;i<=b;i++){
      const piece=pieces[i];
      if(piece.at!==Infinity)continue;
      piece.at=time;
      piece.pin=i===a&&i>0&&!pieces[i-1].down?-1:i===b&&i<count-1&&!pieces[i+1].down?1:0;
      damaged.push(piece);hit++;
    }
    if(hit){
      update(time);
      report?.(kind,hit);
    }
    return Number(hit>0);
  }
  function reset(){
    update(-Infinity);
    for(const p of damaged){
      p.at=Infinity;p.age=undefined;
      for(const part of p.parts)part.saved=null;
    }
    damaged.length=0;
  }
  return {strike,update,reset,at,width,pieces};
}
