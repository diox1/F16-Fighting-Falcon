import test from 'node:test';
import assert from 'node:assert/strict';
import {Match} from '../server/simulation.mjs';
import {frameLine} from '../server/frames.mjs';
import {createMultiplayer,unpackFrame} from '../dist/multiplayer-client.js';
import {airport,carrier,serviceAt} from '../dist/airfields.js';
import {Flight} from '../dist/flight.js';
import {beginRescue,stepRescue} from '../dist/rescue.js';
import {createFormation} from '../dist/formation.js';

const noop=()=>{};
const room=(ground=()=>35,scenario='low',count=2)=>{
  const players=Array.from({length:count},(_,i)=>({id:'p'+i,team:i%2?'red':'blue',name:'Pilot '+i}));
  return new Match({players,mode:'teams',scenario,separation:8000,match:1},ground);
};
function sample(game){
  const frame=game.frame();
  const compressed=unpackFrame(JSON.parse(frameLine(frame,true)).compact);
  assert.deepEqual(compressed,JSON.parse(frameLine(frame,false)).frame);
  return compressed;
}
function pose(a,fields={}){
  return {seq:a.seq+1,life:a.life,pos:a.pos,rot:a.rot,gear:a.gear,speed:a.speed,
    burner:a.burner,crashed:false,recovery:true,...fields};
}
const canopy=(pos,status='descending',deploy=1)=>({pos,status,deploy,heading:0,bank:0});
function send(game,a,r){
  return game.state(a.id,pose(a,{crashed:true,rescue:r}));
}

test('missile loss holds the real canopy until landing, scores once, then relaunches from the team base',()=>{
  for(const index of [0,1]){
    const game=room(()=>35,'high'),pilots=Array.from(game.actors.values());
    const a=pilots[index],enemy=pilots[1-index];
    const net=createMultiplayer();net.id=a.id;
    const f=new Flight(a.spawn,game.ground,noop),m={online:true,rockets:[],flares:[],blastAge:Infinity};
    net.sample=()=>net.frame;
    net.send=(_,target,r)=>{
      assert.equal(target,null);
      if(r)assert.ok(send(game,a,canopy(r.pos.toArray(),r.status,r.deploy)));
    };
    assert.ok(game.state(a.id,pose(a)));
    net.frame=sample(game);
    const formation=createFormation(net);
    game.down(a,enemy);
    for(let i=0;i<500;i++){
      net.frame=sample(game);
      assert.ok(!formation.update(f,m,.1,noop,noop));
      if(i===0){
        assert.equal(f.failure,'Shot down');
        assert.ok(beginRescue(f,m,game.ground));
      }
      if(a.canopy?.status==='safe')break;
      stepRescue(f,m,{},.1,game.ground);
      game.step(.1);
      assert.equal(a.life,1);
      assert.equal(a.alive,false);
    }
    assert.ok(game.time>12&&game.time<50);
    assert.equal(m.rescue.status,'safe');
    assert.equal(a.canopy?.status,'safe');
    assert.equal(game.descending.size,0);
    assert.equal(a.respawn,3);
    assert.equal(enemy.kills,1);
    assert.equal(game.scores[enemy.team],1);
    const terminal=pose(a,{crashed:true,rescue:canopy(a.canopy.pos,'lost')});
    game.step(1);
    game.state(a.id,terminal);
    assert.equal(a.canopy.status,'safe');
    assert.equal(a.respawn,2);
    net.frame=sample(game);
    formation.update(f,m,.1,noop,noop);
    assert.equal(m.respawn,2);
    assert.equal(m.returnBase,index?'Carrier':'Runway 36');
    assert.equal(game.events.filter(e=>e.type==='beacon').length,1);
    game.step(2);
    net.frame=sample(game);
    assert.equal(formation.update(f,m,.1,noop,noop),true);
    const start=net.spawn();
    assert.ok(start.grounded&&start.gear===1&&start.throttle===0&&start.speed===0);
    assert.equal(serviceAt(start),index?'carrier':'airport');
    assert.deepEqual(start.pos,a.pos);
    game.state(a.id,{...terminal,seq:terminal.seq+1});
    assert.ok(a.alive&&a.life===2&&a.canopy===null&&a.ammo===4&&a.deaths===1);
    assert.equal(game.events.filter(e=>e.type==='respawn').length,1);
  }
});

test('hard impacts, water, implausible landings, tall trees and canopy timeouts have longer waits',()=>{
  for(const outcome of ['impact','water','skip','jump','tree','timeout']){
    const game=room(()=>outcome==='water'?0:35);
    const [a]=game.actors.values();
    const [x,,z]=a.pos;
    if(outcome==='impact')assert.ok(game.state(a.id,pose(a,{crashed:true})));
    else if(outcome==='skip')send(game,a,canopy([x,35,z],'safe'));
    else{
      send(game,a,canopy(a.pos));
      if(outcome==='water'){
        game.step(20);send(game,a,canopy([x,0,z],'safe'));
      }
      if(outcome==='jump'){
        game.step(2);send(game,a,canopy([x+2000,35,z],'safe'));
      }
      if(outcome==='tree')send(game,a,canopy([x,49,z],'lost'));
      if(outcome==='timeout')game.step(50);
    }
    assert.ok(!a.alive&&a.respawn===12,outcome);
    assert.equal(game.descending.size,0);
    game.step(11.5);
    send(game,a,canopy([x,35,z],'safe'));
    assert.equal(a.respawn,.5);
    game.step(.5);
    assert.equal(a.life,2);
    assert.equal(serviceAt(a),'airport');
    assert.ok(!game.events.some(e=>e.type==='beacon'));
  }
});

test('status reports reject malformed state, duplicate entitlements and stale rescue traffic',()=>{
  const game=room(),[a,b]=game.actors.values();
  for(const bad of [{status:'rescued'},{pos:[0,1,NaN]},{pos:[0,1,2,3]},{deploy:2},{bank:Infinity},{heading:'0'}]){
    assert.equal(send(game,a,{...canopy(a.pos),...bad}),false);
    assert.ok(a.alive);
  }
  assert.equal(game.state(a.id,pose(a,{rescue:canopy(a.pos)})),false);
  const initial=pose(a,{crashed:true,rescue:canopy(a.pos)});
  assert.ok(game.state(a.id,initial));
  game.step(2);
  assert.ok(game.state(a.id,{...initial,rescue:canopy(a.pos,'lost')}));
  assert.equal(a.canopy.status,'descending');
  game.down(a,b);
  assert.equal(b.kills,0);
  assert.equal(a.deaths,1);
  assert.equal(game.fire(a.id,b.id,a.life),false);
  game.remove(a.id);
  assert.equal(game.descending.size,0);
});

test('new reports cannot keep a chute airborne indefinitely or bypass the timeout penalty',()=>{
  const game=room(),[a]=game.actors.values();
  send(game,a,canopy(a.pos));
  for(let i=0;i<500;i++){
    game.step(.1);
    send(game,a,canopy(a.pos));
    assert.ok(!a.alive);
  }
  if(game.time<50)game.step(.1);
  assert.equal(a.canopy.status,'lost');
  assert.equal(a.respawn,12);
  assert.equal(game.descending.size,0);
  game.step(11.5);
  send(game,a,canopy(a.pos));
  assert.equal(a.respawn,.5);
  game.step(.5);
  assert.equal(a.life,2);
});

test('an aircraft passing through a canopy loses the rescue without scoring the same kill twice',()=>{
  const game=room(),[a,b]=game.actors.values();
  a.pos=[200,500,90];b.pos=[200,500,120];
  send(game,a,canopy(a.pos));
  game.state(b.id,pose(b));
  game.step(.1);
  game.state(b.id,pose(b,{pos:[200,500,60]}));
  assert.equal(a.canopy.status,'lost');
  assert.equal(a.respawn,12);
  assert.equal(b.kills,0);
  assert.equal(a.deaths,1);
  assert.equal(game.descending.size,0);
});

test('a beacon on the flight deck is valid above water and an undamaged canopy cannot skip the descent',()=>{
  const game=room(()=>0);
  const [a,b]=game.actors.values();
  a.pos=[carrier.x,carrier.y+60,carrier.z];b.pos=[0,3000,0];
  send(game,a,canopy(a.pos));
  send(game,b,canopy(b.pos));
  game.step(14);
  send(game,a,canopy([carrier.x,carrier.y,carrier.z],'safe'));
  assert.equal(a.canopy.status,'safe');
  assert.equal(a.respawn,3);
  assert.equal(game.events.at(-1).type,'beacon');
  // The second pilot's position is never a candidate for a weapon lock.
  assert.ok(!game.fire(a.id,b.id,a.life));
  const high=room(()=>35),[c]=high.actors.values();
  c.pos=[0,3000,0];
  send(high,c,canopy(c.pos));
  high.step(1.8);
  for(let y=2000;y>35;y-=4)send(high,c,canopy([0,y,0]));
  send(high,c,canopy([0,35,0],'safe'));
  assert.equal(c.canopy.status,'lost');
  assert.equal(c.respawn,12);
});

test('a passing missile can strike an open canopy between snapshots without a second kill',()=>{
  const game=room(()=>0,'low',3),[a,b,c]=game.actors.values();
  a.pos=[0,350,-500];b.pos=[0,350,-1000];c.pos=[0,350,0];
  game.state(b.id,pose(b));
  game.state(c.id,pose(c));
  send(game,a,canopy(a.pos));
  b.rot=[0,-1,0,0];b.target=c.id;b.lock=1;
  assert.ok(game.fire(b.id,c.id,b.life));
  game.step(.65);
  assert.equal(a.canopy.status,'lost');
  assert.equal(a.deaths,1);
  assert.equal(b.kills,0);
  assert.deepEqual(game.scores,{red:0,blue:0});
});

test('simultaneous grounded respawns have unique positions and adequate takeoff clearance',()=>{
  for(const team of ['blue','red']){
    const game=room((x,z)=>Math.abs(z-airport.z)<2100?airport.y:-100,'low',10);
    let slot=0;
    for(const a of game.actors.values()){
      a.slot=slot++;a.team=team;
      game.state(a.id,pose(a,{crashed:true}));
    }
    game.step(12);
    const actors=sample(game).actors;
    assert.equal(new Set(actors.map(a=>a.pos.join(','))).size,10);
    for(const actor of actors){
      const base=team==='blue'?airport:carrier;
      assert.ok(actor.relaunch&&actor.gear===1&&actor.speed===0);
      assert.equal(serviceAt(actor),team==='blue'?'airport':'carrier');
      const f=new Flight({pos:actor.pos,gear:1,grounded:true,speed:0,throttle:0},game.ground,noop);
      for(let i=0;i<12*120&&f.grounded;i++)f.step(1/120,{burner:1,pitch:f.ias>145?1:0},false);
      assert.ok(!f.crashed&&!f.grounded&&f.pos.z>base.z-(base.halfLength??1600));
    }
  }
});
