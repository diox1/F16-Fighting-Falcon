// All dimensions in airframe coordinates, metres. The exterior loft and
// the wet cockpit surface share exactly the same longitudinal profiles.
const lerp = (a,b,t) => a+(b-a)*t;
// Shortest monotone interpolation between measured sections, no ringing at steps.
export function station(rows,f) {
  const t=(rows.length-1)*f,i=Math.min(rows.length-2,Math.floor(t)),r=t-i;
  const a=rows[Math.max(i-1,0)],b=rows[i],c=rows[i+1],d=rows[Math.min(i+2,rows.length-1)];
  const slope=(x,y)=>x*y<=0?0:2*x*y/(x+y);
  return b.map((x,j)=>{
    if(j===0) return lerp(x,c[j],r);
    const v=c[j]-x,u=slope(x-a[j],v),w=slope(v,d[j]-c[j]);
    return x+r*(u+r*((3*v-2*u-w)+r*(w+u-2*v)));
  });
}
export const canopy=[
    [-5.657,.017,.415,.008],[-5.619,.094,.421,.046],[-5.475,.212,.428,.162],[-5.206,.323,.438,.357],
    [-4.859,.408,.432,.527],[-4.361,.455,.425,.677],[-3.992,.456,.444,.706],
    [-3.6,.441,.48,.639],[-3.277,.404,.533,.514],[-3.181,.399,.548,.469],
    [-2.915,.365,.59,.331],[-2.554,.294,.631,.181],[-2.132,.135,.673,.054],[-2.064,.034,.679,.009]
  ];

// Interpolate pre-tabulated sections to keep the droplet solver allocation
// free. u is the arc angle, z runs from the windscreen towards the tail.
const begin=-5.49,end=-2.87,resolution=512;
const sections=[];
let idx=0;
for(let i=0;i<=resolution;i++){
  const z=begin+(end-begin)*i/resolution;
  while(canopy[idx+1][0]<z)idx++;
  const t=idx+(z-canopy[idx][0])/(canopy[idx+1][0]-canopy[idx][0]);
  sections.push(station(canopy,t/(canopy.length-1)));
}
export function canopyPoint(out,u,z){
  const r=Math.min(resolution,Math.max(0,(z-begin)*resolution/(end-begin)));
  const i=Math.min(resolution-1,r|0),a=sections[i],b=sections[i+1],f=r-i;
  const w=lerp(a[1],b[1],f),base=lerp(a[2],b[2],f),h=lerp(a[3],b[3],f);
  const s=Math.sin(u),c=Math.cos(u),rate=resolution/(end-begin);
  // Local coordinates relative to the design eye and the two partials of
  // the loft. Cross the longitudinal and circumferential tangents for n.
  out.x=w*s;out.y=base+h*c-.88;out.z=z+4.1;
  out.ux=w*c;out.uy=-h*s;
  out.zx=(b[1]-a[1])*rate*s;out.zy=(b[2]-a[2]+(b[3]-a[3])*c)*rate;
  const nx=-out.uy,ny=out.ux,nz=out.zx*out.uy-out.zy*out.ux;
  const inv=1/Math.sqrt(nx*nx+ny*ny+nz*nz);
  out.nx=nx*inv;out.ny=ny*inv;out.nz=nz*inv;
  return out;
}
// Project apparent airflow onto the actual tangent plane. Solve the
// non-orthogonal surface basis for angular and longitudinal slip rates.
export function slip(p,air){
  const inward=p.nx*air.x+p.ny*air.y+p.nz*air.z;
  const dz=air.z-p.nz*inward;
  const du=((air.x-p.nx*inward-p.zx*dz)*p.ux+(air.y-p.ny*inward-p.zy*dz)*p.uy)/
      (p.ux*p.ux+p.uy*p.uy);
  p.du=du;p.dz=dz;
  return p;
}
