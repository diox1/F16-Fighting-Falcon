import test from 'node:test';
import assert from 'node:assert/strict';
import {Match,relief,scenarios,separations,maxAI,aiRespawns} from '../server/simulation.mjs';
import {packFrame} from '../server/frames.mjs';
import {unpackFrame} from '../dist/multiplayer-client.js';
import {airport,carrier,gearY,serviceAt} from '../dist/airfields.js';
import {coreFuel} from '../dist/payload.js';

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
    let confirmed;
    for(let i=0;i<300&&!game.shots.length;i++){
      update(game,pilot);game.step(.05);
      if(game.time<=8)assert.equal(npc.lock,0);
      if(game.frame().actors.find(a=>a.id===npc.id).lock===1)confirmed??=game.time;
      assert.ok(Math.abs(npc.turn)<=.38);
    }
    const [shot]=game.shots;
    assert.equal(shot?.from,npc.id);
    assert.ok(Math.abs(game.time-confirmed-.55)<.051,'client receives sustained lock before missile');
    return {time:game.time,cooldown:npc.cooldown,error:Math.hypot(...shot.lead)/Math.hypot(...shot.mark.map((x,i)=>x-shot.origin[i]))};
  }
  const runs=[0,1,2,3].map(intercept);
  assert.deepEqual(intercept(undefined),runs[1]);
  for(const key of ['time','cooldown','error'])
    for(let i=1;i<runs.length;i++)assert.ok(runs[i][key]<runs[i-1][key],key+' should fall with skill');
});

test('repeat AI attacks reserve the firm lock for the last 550 ms of reload without slowing fire',()=>{
  for(const difficulty of [0,1,2,3]){
    const game=new Match({...room(2000),difficulty},()=>0),[pilot,npc]=game.actors.values();
    npc.speed=0;
    const tick=()=>{update(game,pilot);game.step(.05)};
    while(!game.shots.length&&game.time<14)tick();
    assert.equal(game.shots[0]?.from,npc.id);
    // Isolate the second approach by removing the first live round.
    game.shots.length=0;
    const start=game.time,reload=npc.cooldown;
    let confirmed;
    while(!game.shots.length&&game.time<start+reload+1){
      tick();
      const lock=game.frame().actors.find(a=>a.npc).lock;
      if(npc.cooldown>=2.4*game.skill.fireDelay)assert.equal(lock,0);
      if(npc.cooldown>.55001)assert.ok(lock<1);
      if(lock===1)confirmed??=game.time;
    }
    assert.equal(game.shots[0]?.from,npc.id);
    assert.ok(Math.abs(game.time-start-reload)<.051);
    assert.ok(Math.abs(game.time-confirmed-.55)<.051);
  }
});

test('terrain breaking a confirmed AI lock requires a fresh track before firing',()=>{
  let ridge=false;
  const game=new Match(room(2000),(x,z)=>ridge&&Math.abs(z-5000)<100?3000:0);
  const [pilot,npc]=game.actors.values();
  npc.speed=0;
  const tick=()=>{update(game,pilot);game.step(.05)};
  while(game.frame().actors[1].lock<1&&game.time<11)tick();
  assert.equal(game.frame().actors[1].lock,1);
  ridge=true;
  for(let i=0;i<15;i++)tick();
  assert.equal(npc.lock,0);
  assert.equal(npc.target,null);
  assert.equal(game.shots.length,0);
  ridge=false;
  for(let i=0;i<47;i++)tick();
  assert.equal(game.shots.length,0);
  tick();tick();
  assert.equal(game.shots[0]?.from,npc.id);
});

test('difficulty changes evasive reaction while the pilot keeps a short lock and the same reload',()=>{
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

test('a wing staggers its launches per pilot and never announces simultaneous firm locks',()=>{
  for(const difficulty of [0,1,2,3]){
    const game=new Match({...room(2000),difficulty,aiCount:4},()=>0);
    const [pilot,...bandits]=game.actors.values();
    for(const a of bandits)a.speed=0;
    const shots=[];
    for(let i=0;i<32*20;i++){
      update(game,pilot);game.step(.05);
      assert.ok(bandits.filter(a=>a.lock>.31).length<=1);
      if(!game.shots.length)continue;
      assert.equal(game.shots.length,1);
      shots.push([game.time,game.shots[0].from]);
      game.shots.length=0; // Isolate cadence independently of evasion.
    }
    assert.ok(shots.length>=3);
    assert.ok(new Set(shots.map(s=>s[1])).size>=2);
    for(let i=1;i<shots.length;i++)assert.ok(shots[i][0]-shots[i-1][0]>2);
  }
});

test('a fleeing contact triggers a finite, fuel-consuming pursuit sprint',()=>{
  const game=new Match(room(4000),()=>0),[pilot,bandit]=game.actors.values();
  pilot.rot=[0,1,0,0];pilot.speed=290;
  for(let i=0;i<100;i++){
    pilot.pos[2]+=pilot.speed*.05;update(game,pilot);game.step(.05);
    assert.ok(bandit.speed<=221+21*(i+1)*.05+.001);
  }
  assert.ok(bandit.burner>.2);
  assert.ok(bandit.speed>300);
  assert.ok(bandit.fuel<coreFuel-50);
});

test('a fourth missile sends a bandit home, exposed to counterattack, and a fresh life clears the old route',()=>{
  const game=new Match(room(2000),()=>0),[pilot,bandit]=game.actors.values();
  bandit.speed=0;
  let count=0;
  for(let i=0;i<35*20&&count<4;i++){
    update(game,pilot);game.step(.05);
    if(!game.shots.length)continue;
    assert.equal(game.shots[0].from,bandit.id);
    game.shots.length=0;count++;
    assert.equal(bandit.ammo,4-count);
  }
  assert.equal(count,4);
  bandit.speed=221;update(game,pilot);game.step(.05);
  assert.equal(bandit.servicePhase,'return');
  assert.ok(game.fire(pilot.id,bandit.id,pilot.life));
  while(game.shots.length){update(game,pilot);game.step(.05)}
  assert.equal(bandit.alive,false);
  assert.equal(pilot.kills,1);
  game.step(5);
  assert.ok(bandit.alive&&bandit.life===2);
  assert.equal(bandit.servicePhase,'');
  assert.equal(bandit.sortie,null);
  assert.equal(bandit.ammo,4);
});

test('a fuel reserve or empty magazine triggers a full, pausable service cycle with no attacks',()=>{
  const ground=relief(new URL('../dist/fjord.bin',import.meta.url));
  for(const field of [carrier,airport]){
    const game=new Match(room(2000,'low'),ground),[pilot,bandit]=game.actors.values();
    if(field===carrier){
      pilot.pos=[carrier.x,800,carrier.z+1300];
      bandit.pos=[carrier.x,800,carrier.z-700];
      bandit.fuel=500;
    }else bandit.ammo=0;
    const phases=[];
    let start;
    for(let i=0;i<220*20;i++){
      update(game,pilot);game.step(.05);
      assert.equal(game.shots.length,0);
      assert.ok(bandit.alive&&bandit.fuel>0);
      if(bandit.servicePhase===phases.at(-1))continue;
      const phase=bandit.servicePhase;
      phases.push(phase);
      const frame=game.frame();
      assert.deepEqual(unpackFrame(packFrame(frame)),frame);
      assert.equal(frame.actors[1].servicePhase,phase||undefined);
      if(!phase)break;
      assert.equal(bandit.lock,0);
      assert.equal(bandit.target,null);
      if(phase==='refuel'){
        start=game.time;
        assert.equal(serviceAt(bandit),field===carrier?'carrier':'airport');
        game.paused=true;game.step(30);
        assert.deepEqual(game.frame(),frame);
        game.paused=false;
      }
      if(phase==='launch'){
        assert.ok(game.time-start>=4.99&&game.time-start<5.1);
        assert.equal(bandit.fuel,coreFuel);
        assert.equal(bandit.ammo,4);
      }
    }
    assert.deepEqual(phases,['return','approach','refuel','launch','rejoin','']);
    assert.ok(bandit.fuel<coreFuel&&bandit.fuel>2000);
    assert.ok(bandit.speed>150&&bandit.gear===0);
  }
});

test('pilots can refuel with a full magazine at either friendly co-op base',()=>{
  for(const field of [airport,carrier]){
    const game=new Match(room(8000),()=>0),[pilot]=game.actors.values();
    pilot.pos=[field.x,field.y+gearY,field.z];pilot.gear=1;pilot.speed=0;
    for(let i=0;i<115;i++){update(game,pilot);game.step(.05)}
    assert.equal(pilot.ammo,4);
    assert.equal(pilot.refills,1);
    assert.equal(game.events.filter(e=>e.type==='resupply').length,1);
  }
});
