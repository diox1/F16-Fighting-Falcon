// The sample player against an inert Web Audio graph: what plays when, how
// often and how loud. No sound device, browser or network.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,readdirSync} from 'node:fs';
import {createSound,seamless,loops,shots} from '../dist/sound.js';
import {edition} from '../dist/edition.js';

async function graph(t,{missing=[]}={}){
  const played=[],nodes=[],asked=[];
  const param=()=>({value:1,targets:[],setTargetAtTime(...a){this.targets.push(a);this.value=a[0]},
    setValueAtTime(v){this.value=v},linearRampToValueAtTime(){},cancelScheduledValues(){}});
  const node=kind=>()=>{
    const n={kind,gain:param(),frequency:param(),Q:param(),playbackRate:param(),pan:param(),
      threshold:param(),knee:param(),ratio:param(),attack:param(),release:param(),
      connect(to){n.to=to},disconnect(){},stop(at){n.stopped=at},
      start(at=0){played.push({file:n.buffer.file,at,n})}};
    nodes.push(n);return n;
  };
  const buffer=(numberOfChannels,length,sampleRate)=>({numberOfChannels,length,sampleRate,duration:length/sampleRate,
    data:new Float32Array(length),getChannelData(){return this.data}});
  let latest;
  const context={currentTime:0,state:'running',destination:{},createBufferSource:node('source'),createGain:node('gain'),
    createBiquadFilter:node('filter'),createStereoPanner:node('pan'),createDynamicsCompressor:node('limit'),
    createOscillator(){throw Error('nothing may be synthesized')},
    createBuffer:(...a)=>Object.assign(buffer(...a),{file:latest}),
    decodeAudioData:async bytes=>{const file=new TextDecoder().decode(bytes);const audio=Object.assign(buffer(1,80000,8000),{file});
      Object.defineProperty(audio,'sampleRate',{get(){latest=file;return 8000}});return audio}};
  const original=globalThis.AudioContext;
  t.after(()=>{if(original)globalThis.AudioContext=original;else delete globalThis.AudioContext});
  globalThis.AudioContext=class{constructor(){return context}};
  t.mock.method(console,'warn',()=>{});
  t.mock.method(globalThis,'fetch',async url=>{
    const file=new URL(url).pathname.split('/').at(-1).replace('.mp3','');asked.push(file);
    return new Response(file,{status:missing.includes(file)?404:200});
  });
  const sound=createSound();sound.start();
  for(let i=0;i<60;i++)await new Promise(r=>setImmediate(r));
  const count=file=>played.filter(p=>p.file===file).length;
  const fly=(state={},dt=.05)=>{context.currentTime+=dt;sound.update(dt,{speed:210,throttle:.6,...state})};
  // Loops start when loaded: the fader sits behind the tone filter.
  const bed=file=>played.find(p=>p.file===file&&p.n.loop).n;
  return {sound,context,played,count,fly,bed,asked,nodes};
}

test('every listed sound is a real file, every file is listed, and none is silent',()=>{
  const dir=new URL('../dist/sfx/',import.meta.url);
  assert.deepEqual(readdirSync(dir).sort(),[...loops,...shots].map(n=>n+'.mp3').sort());
  for(const name of readdirSync(dir)){
    const data=readFileSync(new URL(name,dir));
    assert.ok(data.length>2000,name);
    assert.ok(data.toString('ascii',0,3)==='ID3'||(data.readUInt16BE()&0xffe0)===0xffe0,name);
  }
});

test('the source list accounts for every shipped sound',()=>{
  const list=JSON.parse(readFileSync(new URL('../tools/sfx/sources.json',import.meta.url),'utf8'));
  assert.deepEqual([...Object.keys(list.new),...Object.values(list.reused).flat()].sort(),[...loops,...shots].sort());
});

test('each file loads once, after the first tap, and a missing one stops nothing',async t=>{
  const {asked,sound,fly,count}=await graph(t,{missing:['engine','boom']});
  assert.equal(asked[0],'ui');
  assert.deepEqual([...asked].sort(),[...loops,...shots].sort());
  sound.start();sound.play('boom');fly();fly({burner:1});
  assert.equal(count('burner-on'),1);
  sound.play('no such cue');
});

test('the engine rises with the throttle and dies with the fuel',async t=>{
  const {fly,bed}=await graph(t),engine=bed('engine'),fader=()=>engine.to.to.gain.value;
  for(let i=0;i<80;i++)fly({throttle:.2});
  const idle=[fader(),engine.playbackRate.value];
  for(let i=0;i<80;i++)fly({throttle:1});
  const full=[fader(),engine.playbackRate.value];
  assert.ok(full[0]>1.8*idle[0]&&full[1]>1.3*idle[1]);
  for(let i=0;i<120;i++)fly({throttle:0,engine:0,flameout:true});
  assert.equal(fader(),0);
});

test('the afterburner kicks once per light-up and holds while it burns',async t=>{
  const {fly,bed,count}=await graph(t),fader=()=>bed('burner').to.to.gain.value;
  for(let i=0;i<60;i++)fly({burner:1});
  assert.equal(count('burner-on'),1);assert.ok(fader()>.8);
  for(let i=0;i<10;i++)fly({burner:0});
  assert.equal(fader(),0);
  for(let i=0;i<30;i++)fly({burner:1});
  assert.equal(count('burner-on'),2);
});

test('wind grows with speed and thins out with height',async t=>{
  const {fly,bed}=await graph(t),fader=()=>bed('wind').to.to.gain.value;
  const at=state=>{fly(state);return fader()};
  const slow=at({speed:80}),cruise=at({speed:210}),fast=at({speed:340});
  assert.ok(slow<.5*cruise&&cruise<.7*fast);
  assert.ok(at({speed:340,alt:14000})<.5*fast);
});

test('flares, missiles and the sonic boom play once per event',async t=>{
  const {fly,count,sound,context}=await graph(t);
  fly({flares:undefined});fly({flares:3});fly({flares:3});fly({flares:3});
  assert.equal(count('flares'),1);
  context.currentTime+=1;fly({flares:4.4});
  assert.equal(count('flares'),2);
  sound.play('launch');fly({flares:9});
  assert.equal(count('flares'),2,'an old release must not sound in a new flight');
  sound.play('missile');sound.play('boom');sound.play('boom');
  assert.equal(count('missile'),1);assert.equal(count('boom'),1);
});

test('tracking, lock and an incoming missile are three separate warnings that stop with the threat',async t=>{
  const {fly,bed,count}=await graph(t),tone=()=>bed('lock').to.to.gain.value;
  fly({threat:.2});assert.equal(tone()===0||tone()===.0,true);
  fly({threat:.4});const tracking=tone();
  for(let i=0;i<20;i++)fly({threat:i%2?.3:.33});
  assert.equal(tone(),tracking,'no chatter around the threshold');
  fly({threat:1});assert.ok(tone()>2*tracking);
  for(let i=0;i<40;i++)fly({threat:1,incoming:true});
  assert.equal(tone(),0);assert.ok(count('warn')>=3&&count('warn')<=4);
  const heard=count('warn');
  for(let i=0;i<40;i++)fly({threat:1,incoming:true,crashed:true});
  assert.equal(count('warn'),heard);assert.equal(tone(),0);
});

test('a near explosion is louder and brighter than a far one',async t=>{
  const {sound,played,context}=await graph(t);
  sound.play('blastWave',60,1);context.currentTime+=3;sound.play('blastWave',4000,1);
  const [near,far]=played.filter(p=>p.file==='blast').map(p=>({tone:p.n.to,level:p.n.to.to.gain.value}));
  assert.ok(near.level>2*far.level);assert.ok(near.tone.frequency.value>4*far.tone.frequency.value);
});

test('pause silences the jet, and the ejection cuts the wreck short',async t=>{
  const {sound,fly,nodes,played,context}=await graph(t);
  fly();
  const bus=nodes.find(n=>n.kind==='gain'&&n.gain.targets.some(([v,,lag])=>v===1&&lag===.11));
  fly({paused:true});assert.equal(bus.gain.value,0);
  sound.play('impact');const crash=played.find(p=>p.file==='crash').n;
  context.currentTime+=.2;sound.play('seatRelease');
  assert.ok(crash.stopped>0);
});

test('a loop joins its own beginning without a step',()=>{
  const rate=1000,length=5000,input=Float32Array.from({length},(_,i)=>Math.sin(i/37));
  const make=(c,n)=>({getChannelData:()=>out,length:n});let out;
  const ctx={createBuffer:(c,n)=>{out=new Float32Array(n);return make(c,n)}};
  seamless(ctx,{sampleRate:rate,length,numberOfChannels:1,getChannelData:()=>input});
  assert.ok(Math.abs(out[0]-out.at(-1))<.08);
});

test('music stays silent until the edition has its own, then fades and never stacks',async t=>{
  const {sound,played,asked,context}=await graph(t);
  const settle=async()=>{for(let i=0;i<8;i++)await new Promise(r=>setImmediate(r))};
  sound.music('lobby',.2);await settle();
  assert.equal(asked.length,loops.length+shots.length);
  t.after(()=>{edition.music={}});edition.music={lobby:'calm',flight:'fast'};
  sound.music('lobby',.1);sound.music('lobby',.13);await settle();
  assert.equal(played.filter(p=>p.file==='calm').length,1);
  context.currentTime=4;sound.music('flight',.1);await settle();
  assert.ok(played.find(p=>p.file==='calm').n.stopped>4);
  assert.equal(played.filter(p=>p.file==='fast').length,1);
});
