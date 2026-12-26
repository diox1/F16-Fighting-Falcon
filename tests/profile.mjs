import test from 'node:test';
import assert from 'node:assert/strict';
import {recommendQuality,startupProfile,motionBlurPreference} from '../dist/profile.js';

test('motion blur defaults to Cinematic and automatic profiles follow reduced motion',()=>{
  for(const motionBlur of [undefined,null,-1,3,NaN,'1']){
    const initial=motionBlurPreference({motionBlur},false);
    assert.deepEqual(initial,{motionBlur:2,autoMotionBlur:true});
    const reduced=motionBlurPreference(initial,true);
    assert.deepEqual(reduced,{motionBlur:0,autoMotionBlur:true});
    assert.deepEqual(motionBlurPreference(reduced,false),initial);
  }
  assert.equal(motionBlurPreference({},true).motionBlur,0);
});

test('manual and existing Off, Subtle and Cinematic choices survive system changes',()=>{
  for(const motionBlur of [0,1,2]){
    const saved=motionBlurPreference({motionBlur},false);
    assert.deepEqual(saved,{motionBlur,autoMotionBlur:false});
    assert.deepEqual(motionBlurPreference(saved,true),saved);
  }
});

test('High requires a capable renderer, not just many CPU threads',()=>{
  for(const [renderer,want] of [
    ['ANGLE (Apple, ANGLE Metal Renderer: Apple M3 Pro, Unspecified Version)',1],
    ['Apple GPU',1],['WebKit WebGL',1],['Intel Iris Xe Graphics',1],
    ['ANGLE (Intel, Intel(R) UHD Graphics 620 Direct3D11)',0],
    ['ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero)))',0],
    ['Mesa llvmpipe (LLVM 17.0.0, 256 bits)',0],
    ['NVIDIA GeForce GTX 1650',1],['NVIDIA GeForce RTX 3050 Laptop GPU',1],
    ['ANGLE (NVIDIA, NVIDIA GeForce RTX 4070 Ti Direct3D11)',2],
    ['AMD Radeon RX 7800 XT',2],['Apple M3 Max',2]
  ])assert.equal(recommendQuality({renderer,cores:12,memory:8}),want,renderer);
  assert.equal(recommendQuality(),1);
  assert.equal(recommendQuality({renderer:'RTX 4080',memory:4}),1);
  assert.equal(recommendQuality({memory:2}),0);
});

test('masked and faster phones start at Balanced before the live frame test',()=>{
  for(const renderer of ['', 'Apple GPU','WebKit WebGL'])assert.equal(recommendQuality({renderer,mobile:true,cores:6}),1);
  for(const renderer of ['Adreno (TM) 610','Mali-G57'])
    assert.equal(recommendQuality({renderer,mobile:true,cores:8}),0);
  assert.equal(recommendQuality({renderer:'Adreno (TM) 740',mobile:true,cores:8,memory:8}),1);
  assert.equal(recommendQuality({renderer:'Adreno 740',mobile:true,memory:4}),0);
  assert.equal(recommendQuality({renderer:'Apple M2',mobile:true}),1);
});

test('startup handles missing and privacy-restricted WebGL hints',()=>{
  const masked={getContext:()=>({getExtension:()=>null,RENDERER:3,getParameter:()=> 'WebKit WebGL'})};
  const hidden={getContext(){throw Error('blocked')}};
  for(const [canvas,device,want] of [
    [masked,{userAgent:'Android'},1],[hidden,{userAgentData:{mobile:true}},1],
    [hidden,{platform:'MacIntel',maxTouchPoints:5},1],
    [masked,{userAgent:'Windows',maxTouchPoints:5},1],[hidden,{},1]
  ]){
    const settings={quality:2,autoQuality:true};
    const profile=startupProfile(canvas,settings,device);
    assert.equal(settings.quality,want);
    assert.equal(profile(),want);
  }
});

test('manual startup never overrides the setting or probes until Auto is requested',()=>{
  let reads=0;
  const gl={
    getExtension:name=>name==='WEBGL_debug_renderer_info'?{UNMASKED_RENDERER_WEBGL:17}:null,
    getParameter:key=>{reads++;return key===17?'GeForce RTX 4080':'Unknown'}
  };
  const canvas={getContext:type=>type==='webgl2'?gl:null};
  const settings={quality:0,autoQuality:false};
  const profile=startupProfile(canvas,settings,{userAgent:'Windows'});
  assert.equal(settings.quality,0);
  assert.equal(reads,0);
  assert.equal(profile(),2);
  assert.equal(profile(),2);
  assert.equal(reads,1);
  assert.equal(settings.quality,0);
});
