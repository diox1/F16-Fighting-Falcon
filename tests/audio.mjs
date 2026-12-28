// Check real Web Audio scheduling against an inert graph. No sound device,
// browser, network, or package dependencies are needed for the default suite.
import test from 'node:test';
import assert from 'node:assert/strict';
import {createSound,receiverCue} from '../dist/sound.js';
import {edition} from '../dist/edition.js';
import {createFormation} from '../dist/formation.js';
import {Vector3} from '../dist/three.module.js';

// None of the original recordings ship. The playback paths stay covered
// for our own files with the same names.
edition.recordings=['turbine','exhaust','ignition','reheat','boom','northcoast'];
edition.music={lobby:'First-Light',flight:'Slipstream'};

async function graph(t,{missingBoom=false}={}){
  const nodes=[],played=[];
  const noop=()=>{};
  const param=()=>({value:1,targets:[],ramps:[],
    setTargetAtTime(...args){this.targets.push(args)},
    linearRampToValueAtTime(...args){this.ramps.push(args)},
    setValueAtTime:noop,exponentialRampToValueAtTime:noop,cancelScheduledValues:noop});
  function node(){
    const n={gain:param(),frequency:param(),Q:param(),playbackRate:param(),pan:param(),
      connect(to){this.to=to},stop(time){this.stopTime=time},
      start(time,offset,duration){
        this.startTime=time;this.offset=offset;this.duration=duration;
        if(this.buffer?.file)played.push({file:this.buffer.file,time,offset,n});
      }};
    nodes.push(n);
    return n;
  }
  function buffer(numberOfChannels,length,sampleRate){
    const data=Array.from({length:numberOfChannels},()=>new Float32Array(length));
    return {numberOfChannels,length,sampleRate,getChannelData:i=>data[i]};
  }
  const context={currentTime:0,sampleRate:48000,state:'running',destination:{},
    createBuffer:buffer,createBufferSource:node,createOscillator:node,createGain:node,
    createBiquadFilter:node,createWaveShaper:node,createStereoPanner:node,
    decodeAudioData:async bytes=>({...buffer(1,24000,8000),file:new TextDecoder().decode(bytes)})};
  const original=globalThis.AudioContext;
  t.after(()=>{if(original)globalThis.AudioContext=original;else delete globalThis.AudioContext});
  globalThis.AudioContext=class{constructor(){return context}};
  t.mock.method(globalThis,'fetch',async url=>{
    const file=url.pathname.split('/').at(-1);
    return new Response(file,{status:missingBoom&&file==='boom.mp3'?404:200});
  });
  const sound=createSound();
  sound.start();
  await new Promise(resolve=>setImmediate(resolve));
  return {sound,nodes,context,played};
}

test('immediate afterburner starts softly once, with no extra ignition on flameout',async t=>{
  const {sound,context,played,nodes}=await graph(t);
  sound.play('launch');
  context.currentTime=.04;
  sound.update(.04,{engine:1,burner:.15,throttle:.92});
  const first=played.find(p=>p.file==='ignition.mp3');
  assert.ok(first);
  const [gain,end]=first.n.to.gain.ramps[0];
  assert.ok(gain>0&&end-first.time>=.12,'ignition should ramp into the recorded transient');
  context.currentTime=3;
  sound.play('flameout');
  for(const engine of [.94,.62,.38,.21,.04,0]){
    context.currentTime+=.1;
    sound.update(.1,{burner:engine,engine,throttle:engine,flameout:true});
  }
  assert.equal(played.filter(p=>p.file==='ignition.mp3').length,1);
  assert.ok(nodes.some(n=>n.gain.targets.some(([v,,lag])=>v===.38&&lag>.04)&&
    n.gain.targets.some(([v,,lag])=>v===0&&lag>.04)),'smooth the engine fade to zero');
});

test('Mach playback rejects duplicate triggers and leaves peak headroom for Thunder',async t=>{
  const {sound,context,played,nodes}=await graph(t);
  sound.play('boom');context.currentTime=.15;sound.play('boom');
  assert.equal(played.filter(p=>p.file==='boom.mp3').length,1);
  const shaper=nodes.find(n=>n.curve),input=nodes.find(n=>n.to===shaper);
  const response=x=>shaper.curve[Math.round((shaper.curve.length-1)*(.5+.5*Math.min(1,x*input.gain.value)))];
  assert.ok(Math.abs(response(.25)-.25)<.001,'normal signals need unity gain');
  const pressure=nodes.find(n=>n.gain.targets.some(([level,time])=>level<.1&&time===0));
  assert.ok(pressure&&pressure.gain.targets.at(-1)[0]===1,'flight noise recovers under the rumble');
  assert.ok(response(1.4)>response(1.2)&&response(1.2)>response(1),'flat-topped pressure pulse');
  assert.ok(response(4)<.75&&response(4)>.7,'reserve reconstruction headroom at full volume');
});

test('Mach 1 uses a single full recording outside and under the canopy, with no synthetic clap',async t=>{
  const {sound,context,played,nodes}=await graph(t);
  function crossing(time,cockpit){
    context.currentTime=time;
    sound.update(.04,{cockpit,mach:1,speed:333,throttle:1,burner:1});
    const first=nodes.length;
    sound.play('boom');
    const starts=nodes.slice(first).filter(n=>n.startTime!==undefined);
    assert.equal(starts.length,1,'no extra oscillators, noise bursts or delayed echoes');
    const [shot]=starts;
    assert.equal(shot.buffer.file,'boom.mp3');
    assert.equal(shot.startTime,time,'the recording already includes its lead-in');
    assert.equal(shot.offset,0);
    assert.equal(shot.playbackRate.value,1);
    assert.equal(shot.loop,false);
    assert.equal(shot.duration,undefined);
    assert.equal(shot.to.gain.ramps.length,0);
    const air=shot.to.to;
    assert.equal(air.type,'lowpass');
    assert.equal(air.to.type,'highpass');
    assert.ok(air.to.to.to.curve,'the master limiter stays in circuit');
    sound.play('mach');
    const radio=played.findLast(p=>p.file==='northcoast.mp3');
    assert.ok(radio.time>time+.9);
    radio.n.onended();
    assert.equal(shot.stopTime,undefined,'radio must not cut off the tail');
    return air.frequency.value;
  }
  const open=crossing(1,false),cabin=crossing(10,true);
  assert.ok(cabin<open);
});

test('a missing Mach recording leaves the engine mix alone and never substitutes a clap',async t=>{
  const {sound,nodes}=await graph(t,{missingBoom:true});
  const first=nodes.length;
  sound.play('boom');
  assert.equal(nodes.length,first);
  assert.ok(!nodes.some(n=>n.gain.targets.some(([level])=>level<.1)));
});

test('mission flyby sweeps right to left on the flight bus with pitch and level synchronized',async t=>{
  const {sound,nodes,context}=await graph(t);
  sound.update(.04,{engine:1,throttle:.91,speed:326});
  const first=nodes.length;
  sound.play('flyby',0);
  assert.equal(nodes.length,first);
  sound.play('flyby',1);
  const starts=nodes.slice(first).filter(n=>n.buffer);
  assert.equal(starts.length,1);
  const [head]=starts,bus=head.to.to,stereo=bus.to,flight=stereo.to;
  assert.ok(nodes.slice(0,first).some(n=>n.loop&&n.buffer===head.buffer));
  assert.ok(head.playbackRate.value>1&&head.playbackRate.ramps.at(-1)[0]<1);
  assert.ok(stereo.pan.value>0&&stereo.pan.ramps.at(-1)[0]<0);
  const abeam=head.startTime+.33;
  assert.deepEqual(stereo.pan.ramps[0],[0,abeam]);
  assert.deepEqual(head.playbackRate.ramps[0],[1,abeam]);
  assert.equal(bus.gain.ramps.at(-1)[1],abeam);
  assert.ok(head.stopTime-abeam>.79&&head.stopTime-abeam<.9);
  context.currentTime+=.35;
  sound.update(.04,{paused:true});
  assert.equal(flight.gain.targets.at(-1)[0],0);
});

test('a parked engine starts once on first throttle input and ramps through idle',async t=>{
  const {sound,nodes,context}=await graph(t);
  const frame=(time,throttle)=>{
    context.currentTime=time;
    sound.update(.04,{grounded:true,engine:1,speed:0,throttle});
  };
  const shots=()=>nodes.filter(n=>n.buffer&&n.stopTime);
  const rotor=nodes.find(n=>n.loop&&n.offset===.5);
  assert.equal(nodes.find(n=>n.to===context.destination).gain.value,.30);
  sound.play('launch');
  const initial=shots().length;
  frame(0,0);frame(.4,0);
  assert.equal(shots().length,initial);
  frame(.5,.35);
  const start=shots().length;
  assert.ok(start>initial&&rotor.playbackRate.targets.at(-1)[0]<.2);
  frame(1.3,.35);frame(3,.35);
  assert.ok(rotor.playbackRate.targets.at(-1)[0]>.65);
  frame(4,0);frame(5,.35);
  assert.equal(shots().length,start);
});

test('intermittent restarts follow the relight window and stop when dry',async t=>{
  const {sound,nodes,context,played}=await graph(t);
  const frame=(time,relight,dry=false)=>{
    context.currentTime=time;
    sound.update(.04,{engine:0,alt:15800,flameout:true,relight,dry});
  };
  frame(0,0);
  const shots=()=>nodes.filter(n=>n.buffer&&n.stopTime).length;
  const before=shots();
  frame(.6,.12);frame(1,.47);
  const during=shots();assert.ok(during>before);
  frame(1.5,1.09,true);frame(2,0);assert.equal(shots(),during);
  sound.play('relight');
  assert.equal(played.filter(p=>p.file==='ignition.mp3').length,1);
});

test('gear failure has its own metal rupture and delays the fuel blast',async t=>{
  const {sound,nodes,context,played}=await graph(t);
  function touch(hardness){
    const n=nodes.length;
    sound.play('touchdown',hardness);
    const thud=nodes.slice(n).find(x=>x.buffer);
    return thud.to.to.gain.ramps[0][0];
  }
  const light=touch(.65);
  context.currentTime=.8;assert.ok(touch(5.9)>light*1.8);
  const before=nodes.length;
  sound.play('blowout');
  assert.ok(nodes.slice(before).some(n=>n.stopTime>context.currentTime+.6));
  context.currentTime=2;
  sound.play('collapse');sound.play('impact');
  assert.ok(played.find(p=>p.file==='ignition.mp3').time>2.14);
  assert.ok(nodes.some(n=>n.stopTime>4.5));
  sound.play('splash');
  assert.equal(played.filter(p=>p.file==='ignition.mp3').length,1);
});

test('brake tears and wing skin have independent counts and follow the damaged side',async t=>{
  const {sound,nodes}=await graph(t);
  sound.play('launch');sound.play('panel',1,1);
  sound.play('brakeTear',1,-1);sound.play('brakeTear',1,-1);sound.play('brakeTear',2,-1);
  const tears=nodes.filter(n=>n.buffer&&!n.loop);
  assert.deepEqual(tears.map(n=>Math.sign(n.to.pan.value)),[1,-1,-1]);
  assert.ok(tears[1].playbackRate.value<tears[0].playbackRate.value);
});

test('small panel tears alternate wings, vary, fade cleanly and ignore duplicates',async t=>{
  const {sound,nodes,context}=await graph(t);
  let seed=951;
  const random=Math.random;
  t.after(()=>{Math.random=random});
  Math.random=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
  const shots=()=>nodes.filter(n=>n.buffer&&!n.loop);
  for(let i=1;i<=6;i++){
    context.currentTime=i*.5;
    sound.play('panel',i);
    sound.play('panel');
    context.currentTime+=.3;
    sound.play('panel',i);
    assert.equal(shots().length,i);
    const shot=shots().at(-1),buf=shot.buffer,x=buf.getChannelData(0);
    assert.equal(Math.sign(shot.to.pan.value),i%2?-1:1);
    assert.ok(buf.length/buf.sampleRate<=.25);
    assert.ok(Math.abs(x[0])+Math.abs(x.at(-1))<1e-6);
    const peak=(a,b)=>x.subarray(a*buf.sampleRate,b*buf.sampleRate).reduce((m,v)=>Math.max(m,Math.abs(v)),0);
    const snap=peak(0,.014),rattle=peak(.09,.16);
    assert.ok(snap>.2&&rattle>.02&&rattle<snap&&peak(0,.25)<.65);
    if(i>1)assert.notDeepEqual(x,shots().at(-2).buffer.getChannelData(0));
  }
  sound.play('launch');sound.play('panel',1);
  assert.equal(shots().length,7);
});

test('world-space blast starts on arrival and attenuates with distance and yield',async t=>{
  const {sound,nodes,context}=await graph(t);
  function strike(time,range,power){
    const previous=nodes.length;
    context.currentTime=time;
    sound.play('blastWave',range,power);
    const front=nodes.slice(previous).find(n=>n.buffer&&!n.loop&&!n.buffer.file);
    assert.ok(front.startTime-time<.01);
    assert.ok(!nodes.slice(previous).some(n=>n.buffer?.file==='boom.mp3'));
    assert.ok(nodes.slice(previous).some(n=>n.stopTime>time+2.7));
    return front.to.to.gain.value;
  }
  const near=strike(1,100,1);
  const count=nodes.length;
  sound.play('blastWave',100,1);
  assert.equal(nodes.length,count);
  assert.ok(strike(4,1900,1)<near*.6);
  assert.ok(strike(8,100,.36)<near*.4);
});

test('follow-camera blast retains its open-air transient and the distant arrival is filtered',async t=>{
  const {sound,nodes,context}=await graph(t);
  sound.update(.05,{cockpit:true});
  const shot=(...args)=>{
    const offset=nodes.length;
    sound.play(...args);
    const transient=nodes.slice(offset).find(n=>n.buffer&&!n.loop);
    return transient.to.to;
  };
  const close=shot('cameraImpact',.6);
  assert.ok(close.to.frequency.value>11000);
  context.currentTime=4;
  const distant=shot('blastWave',1360,.6);
  assert.ok(distant.to.frequency.value<1800);
  assert.ok(distant.gain.value<close.gain.value*.4);
});

test('rescue effects play after the aircraft bus is muted, with finite one-shot envelopes',async t=>{
  const {sound,nodes,context}=await graph(t);
  sound.update(.05,{paused:true});
  for(const [name,param] of [['seatRelease'],['seatIgnite'],['seatDetach'],['canopyOpen'],['canopyAir',1],['canopyBrake'],['canopyCut'],['pilotLanding',true],['rescueBeacon']]){
    const offset=nodes.length;
    sound.play(name,param,-.25);
    const starts=nodes.slice(offset).filter(n=>n.startTime!==undefined);
    assert.ok(starts.length);
    for(const n of starts){
      assert.ok(n.startTime>=context.currentTime&&n.stopTime>n.startTime&&n.stopTime-n.startTime<2);
      let bus=n;
      while(bus.to)bus=bus.to;
      assert.equal(bus,context.destination);
    }
    context.currentTime+=1;
  }
});

test('ejection fades wreck audio and a full chute uses only soft, smoothly overlapping air',async t=>{
  const {sound,nodes,context,played}=await graph(t);
  sound.play('impact');
  const motor=played.find(p=>p.file==='ignition.mp3').n;
  const wreck=motor.to.to.to;
  assert.equal(wreck.gain.targets.length,0);
  sound.play('seatRelease');
  const [level,start,fade]=wreck.gain.targets[0];
  assert.equal(level,0);
  assert.ok(start<.1&&fade>.05&&fade<.25);
  context.currentTime=3;
  const offset=nodes.length;
  sound.play('canopyAir',1,1);
  const wisps=nodes.slice(offset).filter(n=>n.startTime!==undefined);
  assert.ok(wisps.length&&wisps.length<=2);
  for(const n of wisps){
    const [[peak,crest],[end,finish]]=n.to.to.gain.ramps;
    assert.ok(n.loop&&!n.buffer.file&&n.to.frequency.value>300);
    assert.ok(peak>0&&peak<.08&&crest-n.startTime>.3);
    assert.ok(end===0&&finish-crest>.6&&n.stopTime>finish);
  }
});

test('a dive builds a rush, then inflation smoothly fades it to the same glide at every speed',async t=>{
  const {sound,nodes}=await graph(t);
  function level(cells,sink){
    const first=nodes.length;
    sound.play('canopyAir',cells,0,sink);
    return nodes.slice(first).find(n=>n.buffer).to.to.gain.ramps[0][0];
  }
  assert.ok(level(0,38)<level(0,55)&&level(0,55)<level(0,85));
  assert.ok(level(0,85)<.3&&level(0,85)>level(.5,85)&&level(.5,85)>level(1,85));
  assert.equal(level(1,85),level(1,5));
});

test('music is opt-in per scene, fades through the radio and master mix and never stacks',async t=>{
  const {sound,played,context}=await graph(t);
  const spins=()=>new Promise(r=>setImmediate(r));
  const songs=()=>played.filter(p=>['First-Light.mp3','Slipstream.mp3'].includes(p.file));
  sound.music('lobby',0);
  await spins();
  assert.equal(songs().length,0);
  sound.music('lobby',.10);sound.music('lobby',.13);await spins();
  const intro=songs()[0];
  assert.equal(intro.file,'First-Light.mp3');assert.equal(intro.n.loop,true);
  assert.equal(intro.n.to.gain.targets.at(-1)[0],.13);
  sound.music('lobby',.08);sound.play('free');
  assert.ok(intro.n.to.to.gain.targets.some(t=>t[0]===.41));
  assert.equal(intro.n.to.gain.targets.at(-1)[0],.08);
  context.currentTime=4;
  sound.music('flight',.1);await spins();
  assert.equal(songs().length,2);
  assert.equal(songs()[1].file,'Slipstream.mp3');
  assert.equal(intro.n.to.gain.targets.at(-1)[0],0);
  assert.ok(intro.n.stopTime>4);
  sound.music('flight',0);
  assert.equal(songs()[1].n.to.gain.targets.at(-1)[0],0);
  sound.music('lobby',.1);sound.music('flight',0);await spins();
  assert.equal(songs().length,2,'a late lobby response must stay silent');
});

test('a room reservation schedules a short rising two-tone cue independently of music',async t=>{
  const {sound,nodes}=await graph(t);
  sound.music('lobby',0);sound.radio(false);
  const start=nodes.length;
  sound.play('roomReady');
  const notes=nodes.slice(start).filter(n=>n.startTime!=null&&n.stopTime>0);
  assert.equal(notes.length,2);
  assert.ok(notes[1].startTime-notes[0].startTime>.14);
  assert.ok(notes[1].stopTime<.8);
});

const rms=samples=>Math.sqrt(samples.reduce((power,x)=>power+x*x,0)/samples.length);
const receiverNodes=(nodes,first)=>nodes.slice(first).filter(n=>n.loop&&n.to.to.type==='highpass');
const receiverPower=node=>rms(node.buffer.getChannelData(0))*node.to.gain.targets.at(-1)[0];

test('receiver separates sparse search, sustained lock and a five-cycle launch warble',async t=>{
  const {context}=await graph(t);
  const snapshots=[];
  for(const mode of [1,2,3]){
    const {buffer,level}=receiverCue(context,mode);
    const data=buffer.getChannelData(0);
    assert.equal(data[0],0);
    assert.ok(data.every(x=>Math.abs(x*level)<.18));
    const meter=[];
    for(let i=0;i<data.length;i+=240)meter.push(rms(data.slice(i,i+240)));
    const bursts=meter.filter((x,i)=>x>.35&&!(meter[i-1]>.35)).length;
    snapshots.push({bursts,power:rms(data)*level,meter});
    // A held carrier crosses the loop boundary on a zero crossing
    // with the same slope it would have inside a continuous waveform.
    assert.ok(Math.abs(data[1]+data.at(-1))<.001);
  }
  assert.deepEqual(snapshots.map(x=>x.bursts),[2,1,5]);
  const [tracking,locked,inbound]=snapshots;
  assert.ok(tracking.power>.03&&tracking.power<.04);
  assert.ok(locked.power>.05&&locked.power<.07);
  assert.ok(inbound.power>.07&&inbound.power<.09);
  assert.ok(tracking.meter.filter(x=>x===0).length>100);
  assert.ok(Math.min(...locked.meter)>.42);
  assert.ok(Math.max(...inbound.meter)>4*Math.min(...inbound.meter));
});

test('threat escalation replaces each cue on its first attack without frame chatter',async t=>{
  const {sound,nodes,context}=await graph(t);
  const frame=(threat,incoming=false)=>{
    context.currentTime+=1/120;
    sound.update(1/120,{threat,incoming,speed:212,throttle:.64});
  };
  const before=nodes.length;
  const voices=()=>receiverNodes(nodes,before);
  frame(.21);
  assert.equal(voices().length,0);
  frame(.33);
  const tracking=voices()[0],trackingPower=receiverPower(tracking);
  assert.ok(trackingPower>0&&tracking.to.gain.targets[0][2]>0);
  for(let i=0;i<240;i++)frame(i%2?.31:.34);
  assert.equal(voices().length,1);
  frame(1);
  const locked=voices()[1],lockedPower=receiverPower(locked);
  assert.ok(lockedPower>trackingPower);
  assert.notEqual(locked.buffer,tracking.buffer);
  assert.equal(locked.offset,0);
  assert.equal(locked.startTime,context.currentTime);
  assert.equal(receiverPower(tracking),0);
  assert.ok(tracking.stopTime>locked.startTime&&tracking.stopTime<locked.startTime+.075);
  for(let i=0;i<240;i++)frame(i%2?.99:1);
  assert.equal(voices().length,2);
  frame(0,true);
  const inbound=voices()[2];
  assert.ok(receiverPower(inbound)>lockedPower);
  assert.notEqual(inbound.buffer,locked.buffer);
  assert.equal(inbound.offset,0);
  assert.equal(inbound.startTime,context.currentTime);
  assert.ok(locked.stopTime>inbound.startTime);
  for(let i=0;i<240;i++)frame(i%2?0:1,true);
  assert.equal(voices().length,3);
  frame(0);
  for(const n of voices()){
    assert.equal(receiverPower(n),0);
    assert.ok(n.to.gain.targets.at(-1)[2]>0,'release is faded');
    assert.ok(n.stopTime>n.startTime);
  }
});

test('direct AI launches, pause, landing, death and room exit fade the warning and reuse its buffer',async t=>{
  const {sound,nodes,context}=await graph(t);
  const inbound={incoming:true,threat:0,cockpit:true};
  const frame=state=>{context.currentTime+=.05;sound.update(.05,state)};
  sound.radio(false);
  const first=nodes.length,voice=()=>receiverNodes(nodes,first).at(-1);
  frame(inbound);
  const cached=voice().buffer;
  for(const stop of [{paused:true},{grounded:true},{crashed:true},{failure:'Shot down'},{}]){
    frame(inbound);
    assert.equal(voice().buffer,cached);
    assert.ok(receiverPower(voice())>0);
    frame(Object.keys(stop).length?{...inbound,...stop}:stop);
    assert.equal(receiverPower(voice()),0);
    assert.ok(voice().stopTime>context.currentTime);
  }
  frame(inbound);
  sound.play('silence');
  assert.equal(receiverPower(voice()),0);
});

test('multiplayer receiver follows hostile lock, launch and immediate AI lock reset',async t=>{
  const {sound,nodes,context}=await graph(t);
  const me={id:'A',team:'blue',alive:true,life:1,pos:[0,1200,0]};
  const enemy={id:'B',name:'Bandit',team:'red',alive:true,life:1,pos:[0,1200,-900],target:'A',lock:1};
  const frame={actors:[me,enemy],shots:[],events:[],time:1};
  const noop=()=>{};
  const formation=createFormation({id:me.id,frame,sample:()=>frame,send:noop});
  const f={pos:new Vector3(...me.pos),forward:new Vector3(0,0,-1),speed:220,time:1,g:1};
  const m={rockets:[],flares:[],blastAge:Infinity};
  const advance=()=>{
    context.currentTime+=.05;frame.time+=.05;f.time+=.05;
    formation.update(f,m,.05,noop,noop);
    sound.update(.05,{...f,threat:m.threat,incoming:!!m.incoming});
  };
  const first=nodes.length;
  advance();
  const voice=()=>receiverNodes(nodes,first).at(-1);
  const level=()=>receiverPower(voice());
  const locked=level();
  assert.ok(locked>.05&&locked<.07);
  const shot={id:1,from:'B',to:'A',pos:[0,1200,-750],rot:[0,1,0,0]};
  enemy.lock=0;frame.shots=[shot];advance();
  assert.ok(level()>locked);
  frame.shots=[];advance();
  assert.equal(level(),0);
  enemy.npc=true;enemy.lock=.8;advance();
  assert.ok(level()>0&&level()<locked);
  enemy.lock=0;frame.shots=[{...shot,id:2}];advance();
  assert.ok(level()>locked);
  frame.won=true;advance();
  assert.equal(level(),0);
  assert.equal(new Set(receiverNodes(nodes,first).map(n=>n.buffer)).size,3);
});
