// Every sound is one of our own recordings (tools/sfx/sources.json): nothing
// here is synthesized, only levels, pitch, tone and position follow the jet.
// The files load after the first tap, and a missing one never stops a flight.
import {edition,art} from './edition.js';

const clip=value=>Math.min(1,Math.max(0,value||0));
export const loops=['engine','burner','wind','buffet','tyres','rain','lock','cannon'];
export const shots=['burner-on','missile','flares','warn','gear','chirp','boom','blast','hit','tear','crash','splash','thunder','ui','latch','rush','gate','done','flak','graze','tick','overheat'];

// Cut the encoder's padding and lay the end over the beginning, so a loop has no seam.
export function seamless(ctx,audio,overlap=.6){
  const rate=audio.sampleRate,head=Math.round(.06*rate),seam=Math.min(Math.round(overlap*rate),Math.floor(audio.length*.3));
  const body=audio.length-2*head-seam,out=ctx.createBuffer(audio.numberOfChannels,body,rate);
  for(let c=0;c<audio.numberOfChannels;c++){
    const input=audio.getChannelData(c),output=out.getChannelData(c);
    output.set(input.subarray(head+seam,head+seam+body));
    for(let i=0;i<seam;i++){
      const a=i/seam*Math.PI/2;
      output[body-seam+i]=Math.cos(a)*input[head+body+i]+Math.sin(a)*input[head+i];
    }
  }
  return out;
}

export function createSound(){
  let ctx,master,effects,flight,warnings,duck;
  let level=.3,paused=true,inside=false,rpm=0,lit=false,lastTick=-1,side=1,mode=0,flareTime=null,wreck=null,gunUntil=0,firing=false;
  let scoreName,scoreLevel=0,playing=null,pending=null;
  const buffers={},beds={},last={};
  const gain=(value,to)=>{const n=ctx.createGain();n.gain.value=value;n.connect(to);return n};
  const lowpass=(hz,to)=>{const n=ctx.createBiquadFilter();n.type='lowpass';n.frequency.value=hz;n.Q.value=-3;n.connect(to);return n};
  const pan=(value,to)=>{
    if(!value||!ctx.createStereoPanner)return to;
    const n=ctx.createStereoPanner();n.pan.value=value;n.connect(to);return n;
  };
  const near=(param,value,lag=.08)=>param.setTargetAtTime(value,ctx.currentTime,lag);

  const wanted=new Set();
  async function load(name){
    if(wanted.has(name))return;
    wanted.add(name);
    try{
      const response=await fetch(art('sfx/'+name+'.mp3'));
      if(!response.ok)throw Error('Missing sound '+name);
      const audio=await ctx.decodeAudioData(await response.arrayBuffer());
      buffers[name]=loops.includes(name)?seamless(ctx,audio,name==='lock'?.12:name==='cannon'?.2:.6):audio;
      if(loops.includes(name))bed(name);
    }catch(error){console.warn('Sound unavailable',name,error.message)}
  }
  function bed(name){
    const fader=gain(0,name==='lock'?warnings:flight),tone=lowpass(18000,fader),node=ctx.createBufferSource();
    node.buffer=buffers[name];node.loop=true;node.connect(tone);node.start(0,Math.random()*buffers[name].duration);
    beds[name]={fader:fader.gain,tone:tone.frequency,rate:node.playbackRate};
  }
  // One take. gap: seconds in which the same sound doesn't start again.
  function shot(name,volume=1,{rate=1,at=0,where=0,hz=0,gap=.05,bus=effects,end=0}={}){
    if(!buffers[name]||!(volume>0))return null;
    const now=ctx.currentTime,t=now+at;
    if(t-(last[name]??-10)<gap)return null;
    last[name]=t;
    const out=gain(volume,pan(where,bus)),node=ctx.createBufferSource();
    node.buffer=buffers[name];node.playbackRate.value=rate;node.connect(hz?lowpass(hz,out):out);
    if(end){out.gain.setValueAtTime(volume,t+end*.4);out.gain.linearRampToValueAtTime(0,t+end);node.start(t);node.stop(t+end+.02)}
    else node.start(t);
    node.onended=()=>{node.disconnect();out.disconnect()};
    return node;
  }
  function start(){
    const Audio=globalThis.AudioContext||globalThis.webkitAudioContext;
    if(!Audio)return;
    if(ctx){if(ctx.state!=='running')ctx.resume().catch(()=>{});return}
    try{ctx=new Audio({latencyHint:'interactive'})}catch{return}
    if(ctx.state!=='running')ctx.resume().catch(()=>{});
    master=gain(level,ctx.destination);
    // Several loud takes at once are squeezed instead of clipped.
    const limit=ctx.createDynamicsCompressor();
    limit.threshold.value=-9;limit.knee.value=6;limit.ratio.value=12;limit.attack.value=.003;limit.release.value=.2;
    limit.connect(master);
    effects=gain(1,limit);duck=gain(1,effects);flight=gain(0,duck);warnings=gain(1,effects);
    // The menu click first, then what a flight needs at once, then the rest.
    load('ui').then(()=>Promise.all(['engine','wind','burner','burner-on','gate','latch'].map(load)))
      .then(()=>Promise.all([...loops,...shots].map(load)));
    music(scoreName,scoreLevel);
  }
  function volume(value){level=clip(value);if(master)near(master.gain,level,.016)}

  // Being tracked, being locked, a missile in the air: one tone, three urgencies.
  function warn(threat=0,inbound=false){
    const next=inbound?3:threat>=(mode===2?.95:1)?2:threat>=(mode?.18:.32)?1:0;
    if(next!==mode){
      mode=next;
      if(beds.lock){near(beds.lock.fader,[0,.1,.26,0][mode],.02);near(beds.lock.rate,[1,.78,1,1][mode],.02)}
    }
    if(mode===3)shot('warn',.8,{rate:1.12,gap:.62,bus:warnings});
  }
  function dip(depth,hold=.25){
    const g=duck.gain,t=ctx.currentTime;
    g.cancelScheduledValues(t);g.setTargetAtTime(1-depth,t,.01);g.setTargetAtTime(1,t+hold,.5);
  }
  // How far away it was decides how loud, how dull and how low.
  function explosion(meters=0,scale=1,direct=false){
    const reach=1/(1+Math.max(0,meters)/900),power=clip(scale*(.12+.88*reach));
    if(power<.02)return;
    if(power>.3)dip(.6*power);
    const hz=700+(direct?15000:inside?3200:12000)*reach*reach;
    shot('blast',power,{rate:.72+.2*reach,hz,gap:.07});
    shot('hit',.7*power,{rate:.6,at:.09,hz:hz*.6,where:.4,gap:.07});
  }
  const cues={
    // The campaign: a gun that is held, what it hits and what hits back.
    cannon(){gunUntil=ctx.currentTime+.13;if(!firing&&beds.cannon){firing=true;near(beds.cannon.fader,.62,.012);near(beds.cannon.tone,inside?5200:14000,.02)}},
    gunHot(){gunUntil=0;shot('overheat',.75,{gap:.8})},
    empty(){shot('latch',.45,{rate:1.5,gap:.2})},
    tick(){shot('tick',.5,{rate:.94+.12*Math.random(),gap:.07})},
    scrape2(){shot('graze',.8,{rate:.9+.2*Math.random(),where:Math.random()-.5,gap:.12})},
    flak(meters=60){const near=clip(1-meters/260);shot('flak',.2+.75*near,{rate:.88+.24*Math.random(),hz:1800+13000*near,where:Math.random()*1.2-.6,gap:.09})},
    farHit(meters=0){explosion(meters,.45)},
    silence(){warn()},
    menu(kind){if(kind!==3)shot('ui',.6,{rate:[1,1.35,.75][kind]||1})},
    select(){shot('latch',.8)},
    launch(){
      warn();mode=0;wreck=null;rpm=.4;lit=false;flareTime=null;
      for(const key in last)delete last[key];
      shot('latch',.8);
    },
    boom(){dip(.85,.5);shot('boom',1,{gap:1.4,hz:inside?5200:0})},
    flyby(strength=1){shot('rush',.9*clip(strength),{rate:.85,where:-.3})},
    blastWave(meters,scale){explosion(meters,scale)},
    cameraImpact(scale){explosion(8,.55+.6*Math.sqrt(clip(scale)),true)},
    airBurst(){shot('hit',.55,{rate:1.2,hz:7000})},
    splashDrone(){shot('hit',.7,{rate:.85,hz:inside?2600:6000});shot('blast',.4,{rate:.7,at:.08,hz:2400,where:.3})},
    missile(){side=-side;shot('missile',.8,{where:side*.5,hz:inside?4200:0,gap:.1})},
    storeRelease(){shot('latch',1,{rate:.7});shot('rush',.35,{rate:.6,at:.05,hz:2600})},
    locked(){shot('done',.8,{gap:.6})},
    gate(){shot('gate',.5,{gap:.12})},
    complete(){shot('gate',.6,{gap:.12});shot('done',.5,{at:.22})},
    alert(){shot('warn',.7,{gap:1.4})},
    roomReady(){shot('done',.8)},
    rescueBeacon(){shot('done',.35,{rate:1.3})},
    flameout(){shot('hit',.35,{rate:.6,hz:900});shot('rush',.4,{rate:.5,hz:1800})},
    relight(){shot('burner-on',.6,{rate:.85})},
    panel(_,where=1){shot('tear',.4,{rate:1.2,where:.5*where,gap:.26,bus:flight})},
    brakeTear(_,where=1){shot('tear',.5,{where:.5*where,gap:.26,bus:flight})},
    break(){shot('tear',.65,{rate:.9+.2*Math.random(),where:Math.random()-.5});shot('hit',.45,{rate:1.1,hz:5000})},
    gear(){shot('gear',.8,{gap:.4})},
    touchdown(sink=3){const hard=clip(Math.abs(sink)/6);shot('chirp',.45+.5*hard,{gap:.15});if(hard>.55)shot('latch',.8,{at:.12,rate:.6})},
    blowout(){shot('hit',.7,{rate:1.4});shot('chirp',.8,{rate:.8,at:.05})},
    collapse(){shot('crash',.6,{rate:1.1})},
    scrape(){warn();shot('tear',.8,{rate:.8});shot('crash',.6,{rate:.85,at:.1})},
    impact(){warn();dip(.8,.6);wreck=[shot('crash',.9),shot('blast',1,{rate:.8,at:.06}),shot('tear',.5,{rate:.7,at:.5})]},
    splash(){warn();dip(.8,.6);wreck=[shot('splash',1,{rate:.7}),shot('crash',.5,{hz:2200})]},
    thunder(){shot('thunder',.8,{rate:.85+.3*Math.random(),where:Math.random()-.5,gap:1})},
    seatRelease(){
      warn();for(const node of wreck||[])try{node?.stop(ctx.currentTime+.15)}catch{}
      shot('latch',1,{where:-.6});shot('rush',.7,{at:.03});
    },
    seatIgnite(){shot('missile',.7,{rate:.8,end:1.1})},
    seatDetach(){shot('latch',.8,{rate:.9})},
    canopyOpen(){shot('rush',.7,{rate:.55,hz:3600});shot('hit',.25,{rate:.7,at:.14,hz:700})},
    canopyAir(open=0,bank=0,sink=0){
      const rush=(1-clip(open))*clip(sink/85);
      shot('wind',.16+.4*rush,{rate:.55+.5*rush,where:.4*Math.max(-1,Math.min(1,bank)),end:1.6,gap:.3});
    },
    canopyBrake(){shot('rush',.2,{rate:.7,hz:2400})},
    canopyCut(){shot('latch',.8);shot('rush',.5,{rate:.8,at:.05})},
    pilotLanding(soft){shot('chirp',soft?.25:.5,{rate:.6,hz:1400})}
  };
  // Mission calls by name have no recording yet. They stay on screen as text.
  function play(name,...details){if(ctx&&Object.hasOwn(cues,name))cues[name](...details)}

  function update(dt,state){
    if(!ctx)return;
    voice.hold(!!state.paused);
    if(state.paused||state.crashed||state.failure||state.grounded)warn();
    else warn(state.threat,state.incoming);
    if(paused!==!!state.paused){paused=!!state.paused;near(flight.gain,paused?0:1,paused?.04:.11)}
    if(firing&&(ctx.currentTime>gunUntil||paused)){firing=false;if(beds.cannon)near(beds.cannon.fader,0,.03)}
    if(paused)return;
    inside=!!state.cockpit;
    const {speed=0,throttle=0,burner=0,gear=0,g=1,alt=0,storm=0,rain=0,brake=0,grounded=false,stall=0,engine=1,damage=0}=state;
    const flares=state.flares??-Infinity;
    if(flareTime!==null&&flares>flareTime)shot('flares',.75,{hz:inside?3400:0,gap:.5});
    flareTime=flares;
    const power=clip(throttle)*clip(engine),flame=clip(burner)*clip(engine);
    // A big fan needs a moment to follow the lever.
    rpm+=(power-rpm)*(1-Math.exp(-dt*(power>rpm?2.4:1.4)));
    if(flame>.085&&!lit&&!state.flameout){lit=true;shot('burner-on',.95,{gap:1.2,hz:inside?3600:0})}
    if(flame<.04)lit=false;
    const t=ctx.currentTime;
    if(t-lastTick<.03)return;
    lastTick=t;
    const thin=Math.exp(-Math.max(0,alt)/15400),air=clip(speed/355)*thin,load=clip(Math.abs(g-1)/6.4),glass=inside?.62:1;
    const mach=state.mach??speed/(340-Math.min(11000,alt)*.0038),shock=Math.exp(-(((mach-1)/.074)**2));
    const set=(name,level,rate,hz)=>{
      const b=beds[name];if(!b)return;
      near(b.fader,Math.min(1.2,level));near(b.rate,rate);near(b.tone,hz);
    };
    set('engine',clip(engine)*(.2+.5*rpm**1.4)*glass,.62+.62*rpm+.05*flame,inside?1500+2200*rpm:3200+11000*rpm);
    set('burner',flame*.95*glass,.8+.24*flame,inside?2400:14000);
    // Wind: nothing on the ground, a hiss at cruise, a roar near the sound barrier.
    set('wind',(1.05*air**1.5+.25*load*air+.3*gear*air+.25*clip(brake)*air)*(inside?.75:1),.65+.75*air,900+13000*air);
    set('buffet',.75*load*air+.7*clip(stall)+.5*shock*air+.55*clip(storm)*air+.6*clip(damage)*air+.4*clip(brake)*air,.75+.5*air,1800+4000*air);
    set('tyres',grounded?.7*clip(speed/70):0,.5+.8*clip(speed/80),900+5000*clip(speed/80));
    set('rain',clip(rain)*(inside?.7:.3),.9+.3*air,9000);
  }

  // Music is off until we have our own. One cue at a time, faded, never stacked.
  function music(name,value){
    scoreName=name;scoreLevel=clip(value);
    if(!ctx)return;
    const wanted=scoreLevel>0&&edition.music[name]?name:null,now=ctx.currentTime;
    if(playing&&playing.name!==wanted){near(playing.bus.gain,0,.1);playing.node.stop(now+.8);playing=null}
    if(pending&&pending.name!==wanted){pending.request.abort();pending=null}
    if(!wanted)return;
    if(playing)return near(playing.bus.gain,scoreLevel,.05);
    if(pending)return;
    const load=pending={name,request:new AbortController()};
    fetch(art('music/'+edition.music[name]+'.mp3'),{signal:load.request.signal})
      .then(r=>{if(!r.ok)throw Error('Music unavailable');return r.arrayBuffer()})
      .then(bytes=>pending===load?ctx.decodeAudioData(bytes):null).then(buffer=>{
        if(!buffer||pending!==load)return;
        const bus=gain(0,effects),node=ctx.createBufferSource();
        node.buffer=buffer;node.loop=true;node.connect(bus);node.start();
        near(bus.gain,scoreLevel,.2);playing={name,node,bus};
      }).catch(error=>{if(error.name!=='AbortError')console.warn('Music unavailable')})
      .finally(()=>{if(pending===load)pending=null});
  }
  // The radio: one take per line (dist/vo, recorded with ElevenLabs), the rest
  // of the sky a little quieter while somebody speaks, held with a pause.
  const takes={};let talking=null,radioBus=null;
  const speak=(buffer,from=0)=>{
    radioBus??=gain(1,master);
    const node=ctx.createBufferSource();node.buffer=buffer;node.connect(radioBus);node.start(0,from);
    const now=ctx.currentTime;duck.gain.cancelScheduledValues(now);duck.gain.setTargetAtTime(.5,now,.06);duck.gain.setTargetAtTime(1,now+buffer.duration-from,.3);
    node.onended=()=>{node.disconnect();if(talking?.node===node)talking=null};
    return {node,buffer,at:now-from};
  };
  const hush=()=>{if(talking?.node){talking.node.onended=null;try{talking.node.stop()}catch{}talking.node.disconnect()}};
  const voice={
    ready(names){
      if(!ctx)return;
      for(const key in takes)if(!names.includes(key))delete takes[key];
      for(const name of names)if(!takes[name]){
        const take=takes[name]={state:'coming'};
        fetch(art('vo/'+name+'.mp3')).then(r=>{if(!r.ok)throw Error('Missing');return r.arrayBuffer()}).then(b=>ctx.decodeAudioData(b)).then(b=>{take.buffer=b;take.state='here'}).catch(()=>{take.state='none'});
      }
    },
    coming:name=>takes[name]?.state==='coming',
    say(name){hush();talking=null;const b=takes[name]?.buffer;if(!b||ctx?.state!=='running')return 0;talking=speak(b);return b.duration},
    hold(on){
      if(!talking||on===!talking.node)return;
      if(on){talking.left=ctx.currentTime-talking.at;hush();talking.node=null}
      else if(talking.left<talking.buffer.duration)talking=speak(talking.buffer,talking.left);else talking=null;
    },
    stop(){hush();talking=null;if(ctx)near(duck.gain,1,.1)}
  };
  return {start,play,volume,update,music,voice,radio(){}};
}
