import test from 'node:test';
import assert from 'node:assert/strict';
import {Match,relief,scenarios,separations,maxAI,aiRespawns} from '../server/simulation.mjs';

function room(separation,scenario='sea',count=1){
  const players=new Map(Array.from({length:count},(_,i)=>[String(i),{id:String(i),name:'Pilot '+i,team:'blue'}]));
  return {match:1,players,scenario,separation,mode:'coop'};
}
function update(game,pilot){
  assert.ok(game.state(pilot.id,{...pilot,seq:pilot.seq+1,crashed:false}));
}

test('all six standoffs clear the real terrain through eight seconds of level flight',()=>{
  const ground=relief(new URL('../dist/fjord.bin',import.meta.url));
  assert.deepEqual(separations,[2000,4000,8000,12000,16000,24000]);
  for(const scenario of Object.keys(scenarios))for(const separation of separations){
    const game=new Match({...room(separation,scenario,10),aiCount:25},ground);
    const actors=game.frame().actors;
    assert.equal(actors.length,35);
    assert.equal(new Set(actors.map(a=>a.pos.join(','))).size,35);
    assert.equal(actors[0].pos[2]-actors.find(a=>a.npc).pos[2],separation);
    for(const {pos:[x,y,z],npc,speed} of actors){
      for(let i=0;i<=80;i++)assert.ok(y-ground(x,z+(npc?1:-1)*speed*i/10)>=200,
        scenario+' at '+separation+' m separation');
    }
  }
});

test('automatic strength matches pilots at launch and explicit counts survive disconnects',()=>{
  assert.equal(maxAI,25);
  for(const count of [1,4,10])for(const aiCount of [undefined,0,1,6,25]){
    const game=new Match({...room(8000,'sea',count),aiCount},()=>0);
    const bandits=()=>game.frame().actors.filter(a=>a.npc).map(a=>a.id);
    const initial=bandits();
    assert.equal(initial.length,aiCount||count);
    assert.equal(game.won,false);
    assert.ok(!('won' in game.frame()));
    game.remove('0');
    assert.deepEqual(bandits(),initial);
  }
  const teams=new Match({...room(8000),mode:'teams',aiCount:25,aiRespawn:0},()=>0);
  assert.equal(teams.actors.size,1);assert.equal(teams.won,false);
});

test('bandits share viable pilots and switch to active targets when their pilot leaves',()=>{
  const game=new Match({...room(4000,'sea',3),aiCount:6},()=>0);
  const pilots=[...game.actors.values()].filter(a=>!a.npc);
  const bandits=[...game.actors.values()].filter(a=>a.npc);
  for(let i=0;i<68;i++){
    for(const pilot of pilots)update(game,pilot);
    game.step(.125);
  }
  for(const pilot of pilots)assert.equal(bandits.filter(a=>a.target===pilot.id).length,2);
  game.remove('0');game.step(.125);
  for(const npc of bandits)assert.ok(['1','2'].includes(npc.target));
});

test('AI delays only affect bandits and every respawning bandit gets fresh grace',()=>{
  assert.deepEqual(aiRespawns,[0,3,5,10,15,30,60,120]);
  for(const aiRespawn of [undefined,...aiRespawns.slice(1)]){
    const game=new Match({...room(2000),aiRespawn},()=>0),[pilot,npc]=game.actors.values();
    game.down(npc,pilot);game.down(pilot);
    assert.equal(npc.respawn,aiRespawn??5);assert.equal(pilot.respawn,5);
    assert.equal(game.won,false);
    game.step((aiRespawn??5)-.25);
    assert.ok(!npc.alive);
    game.step(.25);
    assert.ok(npc.alive&&npc.life===2&&npc.npcReadyAt===game.time+8);
  }
});

test('the final kill cancels pending missiles in either order and pilots can still respawn',()=>{
  const game=new Match({...room(2000),aiCount:2,aiRespawn:0},()=>0);
  const [pilot,npc,wing]=game.actors.values();
  game.down(wing,pilot);
  assert.ok(!game.won&&!wing.alive&&!wing.respawn);
  game.step(10);
  assert.ok(!wing.alive);
  pilot.updated=game.time;
  npc.speed=0;npc.target=pilot.id;npc.lock=1;
  assert.ok(game.fire(npc.id,pilot.id,npc.life));
  pilot.target=npc.id;pilot.lock=1;
  assert.ok(game.fire(pilot.id,npc.id,pilot.life));
  const [incoming,kill]=game.shots;
  kill.age=kill.duration-.1;
  // A second incoming round would hit later in the same tick.
  game.shots.push({...incoming,pos:[...incoming.pos],age:incoming.duration-.1});
  game.step(.125);
  assert.ok(game.won&&game.frame().won);
  assert.deepEqual(game.shots,[]);
  assert.ok(pilot.alive&&!npc.alive&&!wing.alive);
  assert.equal(pilot.kills,2);assert.equal(game.scores.red,0);
  game.down(pilot);game.step(5);game.step(125);
  assert.ok(pilot.alive&&pilot.life===2);
  assert.ok(!npc.alive&&!wing.alive&&game.won);
  assert.deepEqual(game.frame().shots,[]);
});

test('NPCs fly immediately, wait eight seconds after loading and still need a full 2.4 second lock',()=>{
  const game=new Match(room(4000),()=>0),[pilot,npc]=game.actors.values();
  game.step(11); // Pilot is still loading.
  const start=npc.pos[2];
  for(let i=0;i<64;i++){
    update(game,pilot);game.step(.125);
    assert.equal(npc.target,null);assert.equal(npc.lock,0);
    assert.equal(game.shots.length,0);
  }
  assert.ok(npc.pos[2]>start+1500);
  for(let i=0;i<19;i++){update(game,pilot);game.step(.125)}
  assert.equal(npc.target,pilot.id);
  assert.ok(npc.lock>.98&&npc.lock<1);assert.equal(game.shots.length,0);
  update(game,pilot);game.step(.125);
  assert.equal(game.shots[0].from,npc.id);assert.equal(npc.cooldown,6);
});

for(const victim of ['pilot','bandit'])test('hostile lock grace renews after a '+victim+' respawn',()=>{
  const game=new Match(room(2000),()=>0),[pilot,npc]=game.actors.values();
  // Hold the bandit in the launch envelope, including across its reset.
  npc.speed=npc.spawn.speed=0;
  for(let i=0;i<72;i++){update(game,pilot);game.step(.125)}
  assert.ok(npc.lock>0);
  game.down(victim==='pilot'?pilot:npc);
  for(let i=0;i<40;i++){update(game,pilot);game.step(.125)}
  assert.equal((victim==='pilot'?pilot:npc).life,2);
  for(let i=0;i<64;i++){
    update(game,pilot);game.step(.125);
    assert.equal(npc.lock,0);assert.equal(npc.target,null);assert.equal(game.shots.length,0);
  }
  update(game,pilot);game.step(.125);
  assert.ok(npc.lock>0&&npc.lock<.06);
});

test('human pilots can acquire and fire during the initial awareness interval',()=>{
  const game=new Match(room(2000),()=>0),[pilot,npc]=game.actors.values();
  for(let i=0;i<7;i++){update(game,pilot);game.step(.125)}
  assert.equal(npc.lock,0);
  assert.equal(pilot.lock,1);
  assert.ok(game.fire(pilot.id,npc.id,pilot.life));
});

test('higher skill settles the sight and fires sooner without skipping spawn protection',()=>{
  function intercept(difficulty){
    const game=new Match({...room(4000),difficulty},()=>0),[pilot,npc]=game.actors.values();
    // The same stationary contact and the server's normal 20 Hz tick.
    for(let i=0;i<300&&!game.shots.length;i++){
      update(game,pilot);game.step(.05);
      if(game.time<=8)assert.equal(npc.lock,0);
      assert.ok(Math.abs(npc.turn)<=.38);
    }
    const [shot]=game.shots;
    assert.equal(shot?.from,npc.id);
    return {time:game.time,cooldown:npc.cooldown,error:Math.hypot(...shot.lead)/Math.hypot(...shot.mark.map((x,i)=>x-shot.origin[i]))};
  }
  const runs=[0,1,2,3].map(intercept);
  assert.deepEqual(intercept(undefined),runs[1]);
  for(const key of ['time','cooldown','error'])
    for(let i=1;i<runs.length;i++)assert.ok(runs[i][key]<runs[i-1][key],key+' should fall with skill');
});

test('difficulty changes evasive reaction while the pilot keeps the same lock and reload',()=>{
  const runs=[0,1,2,3].map(difficulty=>{
    const game=new Match({...room(2000),difficulty},()=>0),[pilot,npc]=game.actors.values();
    for(let i=0;i<17;i++){update(game,pilot);game.step(.05)}
    assert.equal(pilot.lock,1);
    assert.ok(game.fire(pilot.id,npc.id,pilot.life));
    assert.equal(pilot.cooldown,3);
    const delay=npc.breakAt-game.time;
    for(let i=0;i<26;i++){update(game,pilot);game.step(.05)}
    return {delay,survived:npc.alive};
  });
  for(let i=1;i<runs.length;i++)assert.ok(runs[i].delay<runs[i-1].delay);
  assert.equal(runs[0].survived,false);
  assert.equal(runs[3].survived,true);
});
