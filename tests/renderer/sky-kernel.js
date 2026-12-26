// Shared density, lighting and transmittance for F-16 Fighting Falcon’s WebGPU cloud paths.
export const kernel=`struct Frame {
  rayMatrix: mat4x4f,
  eye: vec3f, clock: f32,
  sun: vec3f, storm: f32,
  sunlight: vec3f, deckStorm: f32,
  haze: vec3f, cloud: f32,
  base: f32, gold: f32, flash: f32, frameOffset: f32,
  size: vec2f, steps: f32, dt: f32,
  previous: mat4x4f,
  shift: vec2f, near: f32, far: f32,
}
@group(0) @binding(0) var<uniform> u: Frame;
@group(0) @binding(1) var noiseTex: texture_3d<f32>;
@group(0) @binding(2) var linearRepeat: sampler;

const frequency=vec3f(.000063,.000066,.000063);
fn noiseAt(uv: vec3f) -> vec4f {
  return textureSampleLevel(noiseTex,linearRepeat,uv,0.0);
}
fn shape(n: vec4f, fronts: vec2f, h: f32) -> f32 {
  let tower=smoothstep(.31,.735,fronts.r+.115*u.deckStorm);
  let foot=(.007+.041*(1.0-tower)+.033*(1.0-fronts.g))*(1.0-.68*u.deckStorm);
  let height=.24+.51*tower+.115*u.deckStorm+.13*fronts.g;
  let field=n.x*.71+n.y*.29+fronts.g*.32-.968+.49*u.cloud+.16*(n.b-.51);
  let profile=smoothstep(foot,foot+.071,h)*(1.0-smoothstep(.24*height,height,h));
  return field*profile-.146*(1.0-profile);
}
fn shadowProbe(uv: vec3f, fronts: vec2f, h: f32, dist: f32) -> f32 {
  let field=noiseAt(uv+u.sun*frequency*dist);
  return shape(field,fronts,h+dist*u.sun.y/5340.0);
}

// A specialized trace uses single, jittered strata. It evaluates the
// shape once at the chosen sample rather than estimating a coarse bin
// and then diverging into 1–3 secondary marches per lane.
override stratified:bool=false;
struct Hit {color: vec4f, moment: f32}
fn integrate(frag: vec2f, ndc: vec2f, limit: f32) -> Hit {
  let d=normalize((u.rayMatrix*vec4f(ndc,1.0,1.0)).xyz);
  let lo=(u.base-u.eye.y)/(d.y+1e-6);
  // With all noise channels at their maximum a sample still has to
  // clear the -.073 cutoff. Bound that point on the falling side of
  // the smoothstep profile. (1-smoothstep(x)) <= 3*(1-x)^2.
  let peak=.352+.49*u.cloud+.16*.49;
  let cap=(.88+.115*u.deckStorm)*(1.-.76*sqrt(.073/(3.*(peak+.146))));
  let hi=(u.base+5340.0*select(1.,cap,stratified)-u.eye.y)/(d.y+1e-6);
  let maxDist=min(50000.0,mix(26400.0,49800.0,u.deckStorm)/max(.41,length(d.xz)));
  let a=max(0.0,min(lo,hi));
  let extent=min(maxDist,max(lo,hi));
  let b=min(limit,extent);
  if(b<=a){return Hit(vec4f(0.0),0.0);}
  var moment=0.0;
  let pair=fract(floor(frag)*.5)*2.0;
  var seed=fract(floor(frag.xyx*.5)*vec3f(.1031,.1030,.0973));
  seed+=vec3f(dot(seed,seed.yzx+vec3f(33.33)));
  let jitter=fract((seed.x+seed.y)*seed.z+u.frameOffset+.5*abs(pair.x-pair.y)+pair.y*.25);
  var t=a;
  var transmittance=1.0;
  var light=vec3f(0.0);
  let phase=max(dot(u.sun,d),0.0);
  let forwardLobe=pow(phase,8.0)+.93*pow(phase,64.0);
  let high=mix(vec3f(.405,.478,.619),vec3f(.32,.305,.413),u.gold);
  let low=mix(vec3f(.087,.122,.193),vec3f(.065,.065,.125),u.gold);
  let drift=vec3f(u.clock*14.0,0.0,u.clock*4.0);
  // Once the camera is above the deck most rays only cross a thin
  // slice. Spend the long-path budget on oblique views.
  let span=extent-a;
  let budget=mix(.56,.86,smoothstep(3700.,20500.,span));
  let steps=select(u.steps,ceil(u.steps*budget),stratified);
  let first=mix(46.0,121.0,smoothstep(0.0,5800.0,a));
  let scale=max(850.0,first*steps*select(.68,1.27,stratified));
  let logStep=log2(1.0+(extent-a)/scale)/steps;
  let shift=fract(jitter+.31*pair.x+.73*pair.y)-.5;

  for(var i=0;i<128;i++){
    if(t>=b||transmittance<.012||f32(i)>=steps){break;}
    let bin=f32(i)+1.0;
    let nextT=select(min(b,a+scale*(exp2(logStep*(bin+shift))-1.0)),b,bin>=steps);
    let dt=nextT-t;
    let offset=select(.5,fract(jitter+.618034*f32(i)),stratified);
    let center=(u.eye+drift+d*(t+offset*dt))*frequency;
    let fronts=noiseAt(center*vec3f(.36,.12,.36)-vec3f(.32)).rg;
    let coarse=shape(noiseAt(center),fronts,(center.y/.000066-u.base)/5340.0);
    if(coarse < select(-.105,-.073,stratified)){t=nextT;continue;}
    let count=select(select(select(1,2,dt>255.0),3,dt>610.0),1,stratified);
    let ds=dt/f32(count);
    for(var k=0;k<3;k++){
      if(k>=count||transmittance<.012){break;}
      let travel=t+ds*(f32(k)+fract(jitter+.618034*f32(i)+.414214*f32(k)));
      let p=u.eye+d*travel;
      let level=(p.y-u.base)/5340.0;
      let uv=(p+drift)*frequency;
      var f=coarse;
      if(!stratified&&dt>=49.0){f=shape(noiseAt(uv),fronts,level);}
      if(f < -.073){continue;}
      let rangeFade=1.0-smoothstep(6700.0,23500.0,travel);
      let flow=(p+drift+vec3f(.36*u.clock,-.58*u.clock,0.0))*.000198;
      let cell=noiseAt(flow);
      let warp=vec3f(cell.y-cell.x,cell.b-.48,cell.g-cell.a);
      let whorl=flow*3.19+.152*warp;
      var curl=vec4f(0.0);
      if(rangeFade>0.0){curl=noiseAt(whorl);}
      let plume=smoothstep(.29,.72,cell.r+.14*fronts.g);
      let rise=(cell.b-.49)*(.069+.076*plume)+.083*(cell.g-.5)+.045*(cell.r-.5);
      let frill=.068*(curl.b-.52)+.032*(curl.a-.51)+.054*(curl.g-.47);
      var lace=vec4f(0.0);
      if(rangeFade>0.0){lace=noiseAt(whorl*4.28+.22*curl.gbr);}
      let fringe=.037*(lace.a-.5)+.039*(lace.r-.5)+.021*(lace.b-.51);
      let edge=rise+rangeFade*(frill+fringe);
      let dense=smoothstep(-.004,.097,f+edge);
      if(dense<.0001){continue;}
      var segment=1.0-exp(-dense*ds*.0091);
      let h=clamp(level*1.54,0.0,1.0);
      let nearLobe=noiseAt(flow+u.sun*.016).b;
      var inner=vec4f(0.0);
      if(rangeFade>0.0){inner=noiseAt(whorl+u.sun*.031);}
      let lip=.125*(nearLobe-.49)+(.063*(inner.b-.52)+.035*(inner.a-.5))*rangeFade;
      let nearShadow=max(0.0,shadowProbe(uv,fronts,level,83.0)+lip);
      let midShadow=max(0.0,shadowProbe(uv,fronts,level,310.0)+.45*rise);
      let farShadow=max(0.0,shadowProbe(uv,fronts,level,940.0));
      let depthSun=nearShadow*11.3+midShadow*13.4+farShadow*19.7;
      let scatter=exp(-depthSun);
      let bounce=exp(-.31*depthSun);
      var relief=(cell.b-nearLobe)*1.65+rangeFade*((curl.b-inner.b)*.99+(curl.a-inner.a)*.59+fringe*4.35);
      relief+=rangeFade*.42*(curl.g-inner.g);
      var indirect=mix(low,high,smoothstep(.015,.853,h)*(.71+.26*bounce));
      indirect*=(.76+.35*bounce+.12*relief)*(1.0-u.storm*.58);
      let powder=1.0-exp(-dense*3.6);
      let rim=(1.0-exp(-depthSun*5.0))*exp(-depthSun*.77);
      var direct=u.sunlight*(.009+.106*bounce+(.069+powder*.68+forwardLobe*.45)*scatter+(.16+forwardLobe*.43)*rim);
      direct*=clamp(1.0+relief+edge*.91,.41,1.63);
      var col=indirect+direct;
      col*=1.0-(u.deckStorm-u.storm)*.62*(1.0-smoothstep(.32,.88,h));
      col+=vec3f(.71,.77,1.0)*u.flash*(.12+scatter*.6);
      col=mix(col,u.haze*.88,1.0-exp(-max(travel-600.0,0.0)*.000031));
      segment*=1.0-smoothstep(maxDist*.59,maxDist,travel);
      moment+=transmittance*segment*travel;
      light+=transmittance*segment*col;
      transmittance*=1.0-segment;
    }
    t=nextT;
  }
  return Hit(vec4f(light*.5,1.0-transmittance),moment);
}
`;
