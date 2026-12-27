// A single advected weather field for cloud density, rain and shadows.
// Sample columns in the low deck's wind frame, independent of the eye and
// altitude. A tilted slice through the volume avoids repeating rows of cells.
const smooth=(lo,hi,x)=>{
  const t=Math.max(0,Math.min(1,(x-lo)/(hi-lo)));
  return t*t*(3-2*t);
};
export const showerStrength=front=>smooth(.52,.9,front);
export const frontStorm=front=>smooth(.25,.95,front);
export const frontCover=front=>.36+.62*front;

export function frontStrength(sample,u,v,t){
  const a=.26*u+.12*v+.47,b=.08*u-.09*v+.00028*t+.21,c=.28*v-.13*u+.73;
  const moisture=sample(a,b,c,0),curl=sample(a,b,c,1);
  // Each parcel has its own maturity, phase and moisture supply. The
  // .12-wide shoulder gives about 12.5 s of growth and again of decay.
  const phase=t/104+.47*u-.31*v+.78*(moisture-.5)+.35*(curl-.5);
  const growth=1-smooth(.14,.26,Math.abs(phase-Math.floor(phase)-.5));
  const wet=smooth(.29,.59,.7*moisture+.3*curl);
  return .05+.22*wet+growth*(.31+.42*wet);
}
export const weatherFieldGLSL=`
float frontStrength(sampler3D field,vec2 uv,float seconds){
  vec3 xyz=vec3(.26*uv.x+.12*uv.y+.47,.08*uv.x-.09*uv.y+.00028*seconds+.21,
    .28*uv.y-.13*uv.x+.73);
  vec2 n=textureLod(field,xyz,0.).rg;
  float phase=seconds/104.+dot(uv,vec2(.47,-.31))+dot(n-.5,vec2(.78,.35));
  float growth=1.-smoothstep(.14,.26,abs(fract(phase)-.5));
  float wet=smoothstep(.29,.59,dot(n,vec2(.7,.3)));
  return .05+.22*wet+growth*(.31+.42*wet);
}
float showerStrength(float front){return smoothstep(.52,.9,front);}
vec2 stormColumn(float front){
  return vec2(mix(.36,.98,front),smoothstep(.25,.95,front));
}
vec2 cloudFront(sampler3D field,vec2 uv,float seconds,float variable,vec2 preset){
  if(variable<=0.)return preset;
  return mix(preset,stormColumn(frontStrength(field,uv,seconds)),variable);
}
`;
