import test from 'node:test';
import assert from 'node:assert/strict';
import {createHealth} from '../server/health.mjs';

const empty={networkAvailable:false,rxDrops:0,txDrops:0,rxErrors:0,txErrors:0,
  rxMbps:0,txMbps:0,disconnects:0,backpressure:0,timeouts:0,opens:0};
const row=(name,rx,tx,rxErrors=0,rxDrops=0,txErrors=0,txDrops=0)=>
  ' '+name+': '+[rx,225,rxErrors,rxDrops,11,4,22,7,tx,262,txErrors,txDrops,51,12,27,13].join(' ');

function fixture(t,initial=[],platform='linux'){
  let ms=0,rows=initial,reads=0;
  const health=createHealth({proc:{platform},now:()=>ms,read:path=>{
    assert.equal(path,'/proc/net/dev');
    reads++;
    if(rows===null)throw new Error('procfs unavailable');
    return ['Inter-| Receive | Transmit',' face |bytes packets errs drop',...rows].join('\n');
  }});
  t.after(health.close);
  return {...health,reads:()=>reads,advance(dt,next=rows){
    ms+=dt;rows=next;
    return health.sample();
  }};
}

test('stream events expire independently at sixty seconds, including bursts without procfs',t=>{
  const h=fixture(t,[],'darwin');
  assert.deepEqual(h.sample(),empty);
  h.event('open');h.event('open');h.event('disconnect');
  h.event('not-an-event');h.event('constructor');h.event('__proto__');
  h.advance(17);
  for(let i=0;i<3000;i++)h.event('backpressure');
  h.event('timeout');
  const expected={...empty,opens:2,disconnects:1,backpressure:3000,timeouts:1};
  assert.deepEqual(h.advance(59982),expected);
  assert.deepEqual(h.advance(1),{...empty,backpressure:3000,timeouts:1});
  assert.deepEqual(h.advance(17),empty);
  assert.equal(h.reads(),0);
});

test('network totals exclude loopback and use current Mbps separately from rolling drops and errors',t=>{
  const h=fixture(t,[row('eth0',150,220,13,99,31,72),row('ens5',140,95),row('lo',42,42)]);
  assert.deepEqual(h.sample(),{...empty,networkAvailable:true});
  const traffic=[row('eth0',1000150,2000220,14,101,35,80),row('ens5',250140,500095,2,4,8,16),
    row('lo',99999999,99999999,90,80,70,60)];
  const measured={...empty,networkAvailable:true,rxMbps:10,txMbps:20,rxErrors:3,rxDrops:6,txErrors:12,txDrops:24};
  assert.deepEqual(h.advance(1000,traffic),measured);
  for(let i=0;i<12;i++)assert.deepEqual(h.sample(),measured);
  assert.equal(h.reads(),2);
  assert.deepEqual(h.advance(1000),{...measured,rxMbps:0,txMbps:0});
  assert.equal(h.advance(58999).rxDrops,6);
  assert.deepEqual(h.advance(1),{...empty,networkAvailable:true});
});

test('device churn, counter resets and more than 53 bits of traffic do not create spikes',t=>{
  const large=2n**60n;
  const h=fixture(t,[row('dev0',large,large),row('dev1',500,900,50,20,100,1)]);
  assert.deepEqual(h.advance(2000,[row('dev0',large+25n,large+50n),row('dev1',1,1),
    row('new0',9999999,5000000,100,100,100,100)]),
    {...empty,networkAvailable:true,rxMbps:.0001,txMbps:.0002});
  assert.deepEqual(h.advance(1000,[row('dev1',1000001,500001,1,2,3,4)]),
    {...empty,networkAvailable:true,rxMbps:8,txMbps:4,rxErrors:1,rxDrops:2,txErrors:3,txDrops:4});
});

test('missing or malformed counters recover from a clean baseline without resetting stream events',t=>{
  const h=fixture(t,[row('lo',87,18),' bad: 42',' eth0: abc']);
  assert.deepEqual(h.sample(),empty);
  h.event('open');
  const active={...empty,opens:1,networkAvailable:true};
  assert.deepEqual(h.advance(1000,[row('virtual0',200,300,70,80)]),active);
  assert.deepEqual(h.advance(1000,null),{...empty,opens:1});
  assert.deepEqual(h.advance(1000,[row('virtual0',9000000,7000000,100,120)]),active);
  assert.deepEqual(h.advance(61000,[row('virtual0',9990000,7500000,104,121)]),{...empty,networkAvailable:true});
});

test('samples contain only aggregate counters and closing stops collection',t=>{
  const h=fixture(t,[row('private-interface',400,500)]);
  h.event('disconnect');
  const snapshot=h.sample();
  assert.deepEqual(snapshot,{...empty,networkAvailable:true,disconnects:1});
  snapshot.opens=400;
  assert.equal(h.sample().opens,0);
  h.close();h.close();
  h.event('open');
  assert.equal(h.advance(1234).opens,0);
  assert.equal(h.reads(),1);
});
