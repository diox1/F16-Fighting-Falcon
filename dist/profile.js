// Preserve an existing selection. Otherwise follow the system, even if
// an unrelated preference saved the last automatically chosen value.
export function motionBlurPreference(saved,reduced){
  const manual=!saved.autoMotionBlur&&[0,1,2].includes(saved.motionBlur);
  return {motionBlur:manual?saved.motionBlur:reduced?0:2,autoMotionBlur:!manual};
}

// A conservative starting preset, not an FPS estimate. Initial warmup
// draws compile shaders and upload textures. The flight budgets respond
// to frame times once those one-time costs are out of the way.
export function recommendQuality({renderer='',mobile=false,cores=0,memory=0}={}){
  if(/swiftshader|llvmpipe|softpipe|software|basic render|\bwarp\b/i.test(renderer))return 0;
  if((cores>0&&cores<=2)||(memory>0&&memory<=2))return 0;
  const limited=(cores>0&&cores<6)||(memory>0&&memory<6);
  if(mobile||/adreno|mali-|powervr|immortalis/i.test(renderer)){
    const fast=/adreno(?:\s*\(tm\))?\s*(?:7[4-9]\d|8\d\d)\b|immortalis-g\d+|apple m\d+/i;
    // Safari often discloses only a generic label. Give those devices
    // full-size textures before testing the actual frame cadence.
    const masked=mobile&&(!renderer||/Apple (?:GPU|A\d+)|WebKit WebGL|^WebGL/i.test(renderer));
    return masked||!limited&&fast.test(renderer)?1:0;
  }
  if(/intel.*\b(?:uhd|hd) graphics|radeon.*vega [368]\b/i.test(renderer))return 0;
  // Require a positive graphics match for High. A large CPU thread count
  // alone says little about a laptop's graphics or a shared GPU.
  const gaming=/\brtx\s*(?:20[78]0|[345]0[6-9]0)\b|\brx\s*(?:[67][6-9]\d0|90[67]0)\b|apple m\d+ (?:max|ultra)\b/i;
  return !limited&&gaming.test(renderer)?2:1;
}

// Read the game's existing context once. If the browser masks renderer
// details, use its generic label and any available device hints. Only
// the numeric recommendation is retained.
export function startupProfile(canvas,settings,device=globalThis.navigator??{}){
  const ua=device.userAgent||'';
  const mobile=!!(device.userAgentData?.mobile||/android|iphone|ipad|ipod|mobile/i.test(ua)||
    (device.platform==='MacIntel'&&device.maxTouchPoints>1)||
    (!ua&&globalThis.matchMedia?.('(pointer:coarse)').matches));
  let chosen;
  function autoProfile(){
    if(chosen!==undefined)return chosen;
    let renderer='';
    try{
      const gl=canvas.getContext('webgl2');
      const info=gl.getExtension('WEBGL_debug_renderer_info');
      renderer=gl.getParameter(info?.UNMASKED_RENDERER_WEBGL??gl.RENDERER)||'';
    }catch{}
    chosen=recommendQuality({renderer,mobile,cores:device.hardwareConcurrency,memory:device.deviceMemory});
    return chosen;
  }
  autoProfile.mobile=mobile;
  if(settings.autoQuality===true)settings.quality=autoProfile();
  return autoProfile;
}
