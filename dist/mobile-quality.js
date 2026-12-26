// The first three levels match the normal presets. On a high-density
// phone, try two further steps toward native resolution. Stop at the
// physical screen, and keep oversized tablet buffers bounded.
export function mobileScale(width,height,dpr,tier){
  if(tier<2)return 1;
  const ratio=Math.min(dpr,2,2660/Math.max(width,height));
  const pixelRatio=Math.min(dpr,tier===2?ratio:tier===3?2.45:3,2880/Math.max(width,height),
    Math.sqrt(3500000/(width*height)));
  return pixelRatio/ratio;
}

// Measure frames already being drawn. No synchronous GPU readbacks or
// user-agent model tables. Repeatedly missing turns takes priority over
// a high average. Allow brief one-off stalls during asset uploads.
export function mobileQuality(settings,profile){
  const enabled=()=>profile.mobile&&settings.autoQuality;
  let tier=settings.quality,auto=enabled(),maxTier=2,scale=1;
  let width=0,height=0,dpr=1,settle=0,fast=0,debt=0,elapsed=0,spare=0;
  // Track failed steps independently. A slow native pass shouldn't
  // keep a phone at 1x after an unrelated stall on the next level.
  const retryAt=new Float64Array(5),penalty=new Float64Array(5);
  let halfRate=false,quick=0;
  const reset=()=>{settle=.38;fast=debt=spare=0};
  function apply(target){
    tier=Math.max(0,Math.min(maxTier,target));
    settings.quality=Math.min(2,tier);
    scale=settings.nativeResolution?1:mobileScale(width,height,dpr,tier);
    reset();
  }
  function layout(w,h,r){
    const rotated=(w>h)!==(width>height);
    width=w;height=h;dpr=r;
    if(!enabled()){auto=false;scale=1;return 1}
    if(!auto){tier=profile();retryAt.fill(0);penalty.fill(0)}
    auto=true;
    // Native already uses the display pixel ratio. Adjust detail only,
    // skipping the two extra resolution tiers even on high-DPI phones.
    maxTier=2;
    if(!settings.nativeResolution){
      const mid=mobileScale(w,h,r,3),top=mobileScale(w,h,r,4);
      if(mid>1.02)maxTier=top>mid*1.04?4:3;
    }
    if(rotated)for(let i=1;i<=4;i++)retryAt[i]=Math.min(retryAt[i],elapsed+2);
    apply(tier);
    return scale;
  }
  // Some browsers deliver a steady 30 Hz even with no drawing at all.
  // Treat this as the display clock only when the idle sample confirms
  // it. A busy 60 Hz GPU delivering the same times must still step down.
  function calibrate(times,idle=[]){
    if(!enabled()||times.length<7)return;
    halfRate=idle.length>=6&&idle.every(t=>t>.030&&t<.037);
    quick=0;
    const sorted=times.map(interval).sort((a,b)=>a-b);
    const typical=sorted[Math.floor(sorted.length*.5)],slow=sorted[sorted.length-2];
    if(typical>.021||slow>.029){retryAt[tier]=elapsed+12;apply(tier-1)}
    else if(typical<.0179&&slow<.019)apply(tier+1);
  }
  function interval(dt){
    if(!halfRate||!enabled())return dt;
    quick=dt>0&&dt<.023?quick+1:0;
    if(quick>=4){halfRate=false;reset();return dt}
    return dt/2;
  }
  function sample(dt,unscaled=true){
    if(!enabled())return false;
    if(!Number.isFinite(dt)||dt<=0||dt>.2){reset();return false}
    if(settle>0){settle-=dt;return false}
    elapsed+=dt;
    // Let cloud and scenery scaling absorb short bursts first. Require at
    // least 15 missed frames (half a second at 30 Hz) for a screen resize.
    debt=Math.max(0,debt+Math.min(.008,dt-.01755));
    if(debt>=.12&&tier>0){
      penalty[tier]=Math.min(90,penalty[tier]*2+14);
      retryAt[tier]=elapsed+penalty[tier];apply(tier-1);return true;
    }
    // Normal recovery waits for full scenery. A sustained average above
    // 80 FPS can recover even with a reduced scenery budget. Count spare
    // time across uneven refresh intervals, keeping the same minimum run.
    spare=debt>.015?0:Math.max(0,spare+.0125-dt);
    fast=debt>.045||!unscaled&&!spare?0:Math.max(0,fast+(debt>.015?-2:1)*dt);
    if(fast>30)penalty[tier]=0;
    const next=tier+1;
    const surplus=spare>=(tier>=2?1:.6);
    // Only the first failed promotion can bypass the cooldown.
    if(next<=maxTier&&fast>=(tier>=2?5:2.8)&&(unscaled||surplus)&&
       (elapsed>=retryAt[next]||surplus&&penalty[next]<=14)){
      apply(tier+1);return true;
    }
    return false;
  }
  return {layout,calibrate,interval,sample,enabled,get scale(){return scale},get tier(){return tier}};
}
