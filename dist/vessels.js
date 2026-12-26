// Shared metres and bearings for scenery and practice shots. Only these
// civilian craft and the explicit practice site participate in free flight.
import {damageReporter} from './ga-damage.js';
const {abs,cos,sin,hypot,min,max}=Math;
export const routes=[
  [0,3600,1220,720,-.5,.0097],
  [3280,-9800,620,1070,.5,-.011],
  [-19850,-10400,2900,1150,2.7,.0057]
];
// Bow x, centre z, length, beam, freeboard, paint. Bows face west.
export const berths=[
  [869,1200,112,16.6,5.7,0x263f57],
  [887,1117.6,34,10.4,3.1,0xa33f30],
  [933,1372.6,28,9.7,2.78,0x296361]
];
export function ferryPose(route,time,p={}){
  const [cx,cz,a,b,phase,rate]=route;
  const t=phase+rate*time,s=sin(t),c=cos(t),length=hypot(a*c,b*s);
  const scale=Math.sign(rate)/length;
  p.x=cx+a*s;p.z=cz-b*c;
  p.dx=a*c*scale;p.dz=b*s*scale;
  p.curve=scale*a*b/(length*length);
  return p;
}

// Clip the segment in the moving craft's frame. Test the deck, bridge and
// mast separately so a low pass over the bow can clear the open foredeck.
function contact(a,b,x,y,z,dx,dz,travel,boxes,splash){
  const u=-(a.x-x)*dz+(a.z-z)*dx,v=-(a.x-x)*dx-(a.z-z)*dz,h=a.y-y;
  const du=-(b.x-a.x)*dz+(b.z-a.z)*dx,dv=-(b.x-a.x)*dx-(b.z-a.z)*dz+travel,dh=b.y-a.y;
  let near,far,best=Infinity;
  function clip(gap,rate){
    if(rate>0)far=min(far,gap/rate);
    else if(rate<0)near=max(near,gap/rate);
    else if(gap<0)return false;
    return near<=far;
  }
  for(const [width,front,rear,top] of boxes){
    near=0;far=1;
    if(clip(width-u,du)&&clip(width+u,-du)&&clip(rear-v,dv)&&clip(v-front,-dv)&&
       clip(top-h,dh)&&clip(h+2,-dh))best=min(best,near);
  }
  // Only an actual detonation can damage by proximity. Leave a near
  // miss at the true water/ground contact, even when the blast scores.
  if(splash&&best>1){
    const [width,front,rear,top]=boxes[0];
    const across=max(0,abs(u+du)-width),along=max(0,front-v-dv,v+dv-rear);
    const vertical=max(0,h+dh-top,-h-dh);
    if(across*across+along*along+vertical*vertical<=splash*splash)return 1;
  }
  return best;
}
const signal=[[13.6,-89,82,10],[11.7,-38,44,17],[9.8,-35,10,25],[10,20,40,25],[5,-24,-12,43]];
const radar=[[13,-13,13,13],[5,-5,5,25],[12,-12,12,31]];
const ferry=[[11.7,-68,63,8.5],[10,-41,46,16],[11,-40,-27,22],[4.5,11,21,28]];
const moored=berths.map(([,,length,width,deck])=>{
  const r=length/2,bridge=length>50?r-12:-.11*length;
  return [[width*.5,-r,r,deck],[width*.45,bridge-7,bridge+7,deck+(length>50?9:5)]];
});
const pose={};
export function strikeVessels(m,a,b,blast,time,dt){
  const site=m.site,low=min(a.y,b.y);
  let best=Infinity,id=-1;
  if(site&&!site.disabled&&!site.friendly&&!site.carrier&&site.kind!=='carrier'&&site.pos){
    const {pos,sea,hdg}=site;
    best=contact(a,b,pos.x,pos.y,pos.z,sin(hdg),-cos(hdg),sea?(site.speed??6)*dt:0,
      sea?signal:radar,blast);
  }
  if(low<=32){
    for(let i=0;i<routes.length;i++){
      if(m.wrecks?.[i]!=null)continue;
      const [cx,cz,rx,rz]=routes[i];
      if(abs(cx-b.x)>rx+110+abs(b.x-a.x)||abs(cz-b.z)>rz+110+abs(b.z-a.z))continue;
      const {x,z,dx,dz}=ferryPose(routes[i],time,pose);
      const t=contact(a,b,x,0,z,dx,dz,0,ferry,blast);
      if(t<best){best=t;id=i}
    }
    for(let j=0;j<berths.length;j++){
      const i=routes.length+j;
      if(m.wrecks?.[i]!=null)continue;
      const [x,z,length]=berths[j];
      const t=contact(a,b,x+length*.5,0,z,-1,0,0,moored[j],blast);
      if(t<best){best=t;id=i}
    }
  }
  if(best>1)return '';
  b.lerp(a,1-best);
  if(id>=0){
    // Copy on impact. Replay frames retain the exact previous set of hulls.
    m.wrecks={...m.wrecks,[id]:time};
    damageReporter(m)?.('ship');
    return 'ship';
  }
  site.disabled=true;site.hitTime=time;m.hits=(m.hits||0)+1;
  damageReporter(m)?.(site.sea?'ship':'radar');
  return site.sea?'ship':'radar';
}
