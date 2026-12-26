import test from 'node:test';
import assert from 'node:assert/strict';
import {Flight} from '../dist/flight.js';
import {Match} from '../server/simulation.mjs';

const ground=()=>0;
function duel(range,coop){
  const players=new Map([['blue',{id:'blue',team:'blue',name:'Pilot'}]]);
  if(!coop)players.set('red',{id:'red',team:'red',name:'Red'});
  return new Match({players,match:1,mode:coop?'coop':'teams',scenario:'sea',separation:range},ground);
}

// Run flight controls at 120 Hz, quantize poses as on the wire and let the
// server resolve the shot at 20 Hz. Only pre-launch lock time is skipped.
function defend(range,npc,move,delay,interval,angle=0){
  const game=duel(range,npc),[pilot,foe]=game.actors.values();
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
  for(let i=0;i<wait/dt;i++)tick();
  assert.ok(game.fire(pilot.id,bandit.id,1));
  const turn=bandit.turn;
  while(game.shots.length)tick();
  return {hit:!bandit.alive,turn,final:bandit.turn};
}
test('bandits bank in response to a radar warning, reverse on launch and have less time to evade near shots',t=>{
  const hits=[];
  for(const range of [1200,1600,2000,2400,2800,3200,4000,5000]){
    const attempts=[];
    for(const dt of [.025,.05,.075,.1,.125])for(const wait of [0,.1,.2,.35,.55])attempts.push(attack(range,wait,dt));
    hits.push(attempts.filter(a=>a.hit).length);
    if(range===2000){
      for(const a of attempts.filter((_,i)=>i%5===0)){
        assert.ok(a.hit);
        assert.ok(Math.abs(a.turn)>.1&&Math.abs(a.final)>.3&&a.turn*a.final<0);
      }
    }
  }
  t.diagnostic('Hits per 25 attempts at increasing standoffs '+hits.join(', '));
  assert.ok(hits[0]>=12&&hits[1]>=12&&hits[2]>=12);
  assert.ok(hits.slice(-4).every(n=>n<6));
});
