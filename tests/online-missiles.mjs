import test from 'node:test';
import assert from 'node:assert/strict';
import {Flight} from '../dist/flight.js';
import {Match} from '../server/simulation.mjs';
import {duelSkill} from '../dist/difficulty.js';

const ground=()=>0;
function duel(range,coop,difficulty){
  const players=new Map([['blue',{id:'blue',team:'blue',name:'Pilot'}]]);
  if(!coop)players.set('red',{id:'red',team:'red',name:'Red'});
  return new Match({players,match:1,mode:coop?'coop':'teams',scenario:'sea',separation:range,difficulty},ground);
}

// Run flight controls at 120 Hz, quantize poses as on the wire and let the
// server resolve the shot at 20 Hz. Only pre-launch lock time is skipped.
function defend(range,npc,move,delay,interval,angle=0,difficulty){
  const game=duel(range,npc,difficulty),[pilot,foe]=game.actors.values();
  const jet=new Flight({...pilot.spawn,skinSeed:1},ground,()=>{});
  game.time=pilot.updated=foe.updated=10;
  foe.target=pilot.id;foe.lock=1;
  foe.rot=[0,Math.cos(angle/2),0,Math.sin(angle/2)];
  assert.ok(game.fire(foe.id,pilot.id,1));
  for(let i=1;game.shots.length&&i<500;i++){
    const t=i/120-delay;
    const controls=t<0||move==='straight'?{}:move==='gentle'?{roll:.4,pitch:.1}:
      {roll:move==='reverse'&&t>.55?-1:1,pitch:1};
    jet.step(1/120,controls);
    if(i%interval===0)assert.ok(game.state(pilot.id,{...pilot,seq:i,crashed:false,
      speed:jet.speed,pos:jet.pos.toArray().map(x=>Math.round(x*10)/10),
      rot:jet.rot.toArray().map(x=>Math.round(x*10000)/10000)}));
    if(i%6===0)game.step(.05);
  }
  assert.equal(game.shots.length,0);
  return !pilot.alive;
}

test('actual break turns and reversals evade inbound rounds from either kind of opponent',t=>{
  let human;
  for(const npc of [false,true]){
    const hits={straight:0,gentle:0,hard:0,reverse:0,late:0};
    let trials=0;
    for(const range of [1000,1750,2000,2250,2500,2750,3000])for(const delay of [.15,.25,.35])
      for(const interval of [9,12,18]){
        trials++;
        for(const move of Object.keys(hits))
          if(defend(range,npc,move,delay+(move==='late'?.75:0),interval))hits[move]++;
      }
    t.diagnostic(JSON.stringify({attacker:npc?'AI':'pilot',trials,hits}));
    assert.equal(hits.straight,trials);
    assert.ok(hits.gentle>trials*.8);
    assert.ok(hits.hard>0&&hits.hard<trials*.35);
    assert.ok(hits.reverse<trials*.35);
    assert.ok(hits.late>hits.hard+trials*.5);
    if(npc)assert.deepEqual(hits,human);
    else human=hits;
  }
});

test('accurate aim matters more as the range increases, even with a full lock',()=>{
  for(const npc of [false,true]){
    assert.ok(defend(1000,npc,'straight',0,9,.12));
    assert.ok(defend(3000,npc,'straight',0,9,0));
    assert.ok(!defend(3000,npc,'straight',0,9,.12));
  }
});

function attack(range,wait,dt=.05){
  const game=duel(range,true),[pilot,bandit]=game.actors.values();
  const tick=()=>{
    assert.ok(game.state(pilot.id,{...pilot,seq:pilot.seq+1,crashed:false}));
    game.step(dt);
  };
  while(pilot.lock<1&&game.time<2)tick();
  if(pilot.lock<1){
    assert.equal(game.fire(pilot.id,bandit.id,1),false);
    assert.equal(pilot.ammo,4);
    return null;
  }
  for(let i=0;i<wait/dt;i++)tick();
  assert.ok(game.fire(pilot.id,bandit.id,1));
  const turn=bandit.turn;
  while(game.shots.length)tick();
  return {hit:!bandit.alive,turn,final:bandit.turn};
}
test('bandits bank on a radar warning and reverse on launch, with no premature long-range lock',t=>{
  const hits=[];
  for(const range of [1200,1600,2000,2400,2800,3200,4000,5000]){
    const attempts=[];
    for(const dt of [.025,.05,.075,.1,.125])for(const wait of [0,.1,.2,.35,.55])attempts.push(attack(range,wait,dt));
    hits.push(attempts.filter(a=>a?.hit).length);
    if(range>=2800)assert.ok(attempts.every(a=>a===null));
    else assert.ok(attempts.every(Boolean));
    if(range===2000){
      for(const a of attempts.filter((_,i)=>i%5===0)){
        assert.ok(a.hit);
        assert.ok(Math.abs(a.turn)>.1&&Math.abs(a.final)>.3&&a.turn*a.final<0);
      }
    }
  }
  t.diagnostic('Hits per 25 attempts at increasing standoffs '+hits.join(', '));
  assert.ok(hits[0]>=12&&hits[1]>=12&&hits[2]>=12);
  assert.ok(hits[3]<hits[2]);
});

// Use actual moving contacts at 20 Hz. Vary the encounter phase, the time
// between the lock tone and a shot, and the pilot's alignment to model
// different input devices without granting bonuses to any particular one.
function crossing(difficulty,angle,time,attacking,offset=0){
  const game=duel(attacking?4000:8000,true,difficulty),[pilot,npc]=game.actors.values();
  const r=angle*Math.PI/180,step=.05*pilot.speed;
  game.time=time;pilot.npcReadyAt=npc.npcReadyAt=time+8;
  pilot.rot=[0,-Math.sin(r/2),0,Math.cos(r/2)];
  pilot.pos[0]+=offset;
  function tick(){
    const [x,y,z]=pilot.pos;
    assert.ok(game.state(pilot.id,{...pilot,seq:pilot.seq+1,crashed:false,
      pos:[x+step*Math.sin(r),y,z-step*Math.cos(r)]}));
    game.step(.05);
  }
  return {game,pilot,npc,tick};
}
test('co-op lock cues produce useful shots at every difficulty and incoming hits increase with skill',t=>{
  const outgoing=[],incoming=[];
  for(const tier of [0,1,2,3]){
    let kills=0,losses=0;
    for(const phase of [0,1,2,3,4]){
      for(const angle of [-8,-4,0,4,8])for(const delay of [0,4,8,12,16]){
        const {game,pilot,npc,tick}=crossing(tier,angle,phase,true);
        for(let i=0;pilot.lock<1&&i<160;i++)tick();
        assert.equal(pilot.lock,1);
        assert.ok(Math.hypot(...npc.pos.map((v,i)=>v-pilot.pos[i]))<=duelSkill(tier).playerRange);
        for(let i=0;i<delay;i++)tick();
        assert.ok(game.fire(pilot.id,npc.id,pilot.life));
        while(game.shots.length)tick();
        if(!npc.alive)kills++;
      }
      for(const angle of [0,10,20,30,40,50,60,80])for(const offset of [-600,-300,0,300,600]){
        const {game,pilot,tick}=crossing(tier,angle,phase,false,offset);
        for(let i=0;i<600&&!game.shots.length;i++)tick();
        while(game.shots.length)tick();
        if(!pilot.alive)losses++;
      }
    }
    outgoing.push(kills);incoming.push(losses);
  }
  t.diagnostic('Player hits per 125 approaches '+outgoing.join(', ')+'. Opponent hits per 200 '+incoming.join(', '));
  assert.ok(outgoing[0]>105&&outgoing[1]>75&&outgoing[3]>15);
  assert.ok(incoming[0]>15&&incoming[0]<80&&incoming[3]<195);
  for(let i=1;i<4;i++){
    assert.ok(outgoing[i]<outgoing[i-1]);
    assert.ok(incoming[i]>incoming[i-1]);
  }
});
test('a prompt break still evades most shots on every tier, and room difficulty never biases PvP',()=>{
  for(const tier of [0,1,2,3]){
    let early=0,late=0;
    for(const range of [1000,1750,2200,2650,3000])for(const interval of [9,12,18]){
      if(defend(range,true,'hard',.25,interval,0,tier))early++;
      if(defend(range,true,'hard',1,interval,0,tier))late++;
      assert.equal(defend(range,false,'hard',.25,interval,0,tier),defend(range,false,'hard',.25,interval));
    }
    assert.ok(early<8&&late>early+5);
  }
});
