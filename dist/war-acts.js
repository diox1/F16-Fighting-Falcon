// Flights four to fourteen. Each has one thing you do that you do nowhere else.
import {V,course,guide,fjord,count,level,lamp,dark,route,wing,clock,flatDistance,warm,fire,cold,signal,clamp,PI,sin,cos,atan2,hypot,max,min} from './war-help.js';

const field=V(2000,35,0);
const gun=(part,o={})=>({part,range:1150,rate:3.4,dmg:1.6,spread:.027,...o});
const unseen=(w,far)=>far*(w.fit.night?1.7:1);

// 4. No marks on the glass: two orange dots are all there is of a bomber.
const night={
  id:'night',needs:['door','boats'],act:1,n:4,name:'Night Mail',weather:5,pay:500,pin:[-1500,-9000],
  start:{pos:[1400,520,-1200],hdg:350,speed:185,throttle:.62},
  hook:'Bombers without lights are coming down the fjord. Find them by their exhaust.',
  board:[{kind:'bomber',at:[-5000,-19500],to:[800,-3500],jet:true,size:3.4},{kind:'bomber',at:[-21000,6000],to:[-2500,1500],jet:true,size:3.4}],
  words:(s,r)=>!r.won?['lamp','I counted the holes in the runway with a torch. Then I stopped counting.']:r.extra?.through?['tinder','One got through. The barn is gone. Nobody liked that barn.']:['ferry','The mail went out on time. At night. Through that. I have told everybody twice.'],
  brief:'No radar tonight, they broke it. I can only tell you what people hear from their doorsteps.',
  waits:'Leave it and they come every night.',
  new:'Look for two small orange dots',ease:.75,tokens:1,
  setup(w){w.through=0;w.say('night.1')},
  step(w,dt){
    for(const u of w.foes(u=>u.kind==='bomber'&&!u.lit)){
      const r=w.dist(u),off=V().subVectors(u.pos,w.f.pos).angleTo(w.f.forward);
      u.watched=clamp((u.watched??0)+dt*(r<unseen(w,1700)&&off<.5?1.2:-.5));
      if(u.watched>=1){
        // Found: a light on a parachute hangs over it, and now everybody can see it.
        u.lit=true;u.hidden=false;w.say('night.2');w.play('locked');
        for(const s of [-1,1])lamp(w,{pos:u.pos.clone().add(V(s*70,110,s*40)),fall:-5,until:w.time+26,size:9,color:[2.5,2.2,1.6]});
      }
    }
    if((w.earAt??-9)<w.time-5){
      w.earAt=w.time;
      const u=w.foes(u=>u.kind==='bomber'&&!u.lit).sort((a,b)=>w.dist(a)-w.dist(b))[0];
      w.guide=u?{name:'Engines heard',pos:u.pos.clone().add(V(w.range(-420,420),w.range(-90,90),w.range(-420,420))),r:620}:null;
    }
    if(w.through>=3)w.lose('Three of them reached Lantern Field');
  },
  phases:[
    {text:'Find the two orange dots',enter(w){w.pack=[bomber(w,[-4300,900,-18300],[[-900,820,-9000],[1300,620,-600]]),bomber(w,[-3300,1020,-20000],[[-300,900,-9000],[1500,700,-600]])]},step:w=>hunt(w,0,.4)},
    {text:'Three more, from the western sea',enter(w){
        w.say('night.3');
        w.pack=[0,1,2].map(i=>bomber(w,[-15500-i*900,1250+i*90,2600-i*1500],[[-7000,1350,1200-i*500],[1300,620,300-i*200]]));
        w.pack.push(w.add('jet',{pos:[-13800,1500,1800],hdg:PI/2,optional:true,missiles:1}));
      },step:w=>hunt(w,.4,1)},
    {text:'Only the lights are left up here',enter(w){w.guide=null;w.say(w.through?'night.5':'night.4')},step:w=>w.since>5?'win':false}
  ],
  finish(w){if(!w.through)w.pay('Nobody got through',200);return {through:w.through}},
  settle(s,r,news){const n=r.extra?.through??0;if(n){s.field=max(5,s.field-n*10);news.push(n===1?'One bomber reached the field':n+' bombers reached the field')}},
  won:'The mail is through'
};
function bomber(w,at,points){
  const u=w.add('bomber',{pos:at,hdg:atan2(points[0][0]-at[0],-(points[0][2]-at[2])),speed:92,hp:125,turn:.09,brain:route(points,(w,u)=>{
    u.alive=false;u.gone=true;w.through++;w.boom(field.clone().add(V(w.range(-300,300),0,w.range(-500,500))),'ground',1.6);w.say('night.6');
  })});
  u.guns[0].range=760;dark(w,u,[[-10.4,.7,4],[10.4,.7,4]]);return u;
}
function hunt(w,from,to){
  const all=w.pack.filter(u=>!u.optional),left=all.filter(u=>u.alive).length;
  w.ratio=from+(to-from)*(1-left/all.length);
  w.text=(left?left+(left>1?' bombers':' bomber')+' in the dark':'Clear')+(w.through?'   '+w.through+' got through':'');
  return !left;
}

// 5. One enormous aircraft between two cliffs, taken apart in the right order.
const anna={
  id:'anna',needs:['night'],act:1,n:5,name:'Grey Anna',weather:3,pay:900,pin:[1500,-8600],
  start:{pos:[700,480,-5600],hdg:25,speed:185,throttle:.62},
  hook:'A flying gunship is coming down the fjord. Guns first, then the bridge, then the magazine.',
  board:[{kind:'gunship',at:[-4200,-17800],to:[400,-3000],jet:true,size:4.6}],
  words:(s,r)=>!r.won?['lamp','She went over the roof so low that the cups are still moving.']:['tinder','Guns, bridge, magazine. In that order. You would do well in a tunnel.'],
  brief:'She is as wide as the church is long, and the fjord is narrow. She cannot turn round. You can.',
  new:'A target with parts',ease:.5,tokens:1,
  setup(w){
    w.lively='13 km from Lantern Field';const s0=fjord.length-7000;
    const a=w.anna=w.add('gunship',{pos:fjord.at(s0).toArray(),hp:520,pay:600,
      parts:{gunL:{at:[-3.4,.6,-5.5],r:6,hp:115,label:'Left guns',pay:90},gunR:{at:[3.4,.6,-5.5],r:6,hp:115,label:'Right guns',pay:90},gunTail:{at:[0,2.1,23.4],r:6,hp:120,label:'Tail gun',pay:90},
        bridge:{at:[0,3.1,-12.8],r:6.5,hp:280,shut:true,label:'Bridge',pay:200},magazine:{at:[0,-4.5,-3.5],r:7,hp:330,shut:true,label:'Magazine',pay:300}},
      guns:[gun('gunL'),gun('gunR'),{part:'gunTail',range:1500,rate:.6,flak:1}],
      brain(u,dt){
        u.s=(u.s??s0)-dt*(u.pace2??46);u.lower=(u.lower??0)+((u.sink??0)-(u.lower??0))*(1-Math.exp(-dt*.4));
        const p=fjord.at(u.s),q=fjord.at(u.s-140);p.y+=300-u.lower;
        u.vel.subVectors(p,u.pos).divideScalar(max(.001,dt)).clampLength(0,120);u.pos.copy(p);u.dir.subVectors(q,p).setY(0).normalize();
        const h=atan2(u.dir.x,-u.dir.z);u.bank+=(clamp(atan2(sin(h-(u.was??h)),cos(h-(u.was??h)))*9,-.25,.25)-u.bank)*(1-Math.exp(-dt));u.was=h;
        w.pose(u,sin(w.time*.5)*.01,h,u.bank);
      }});
    for(const x of [-26,-15,15,26])lamp(w,{u:a,at:[x,1.5,8],color:fire,size:2.2,least:.0012});
    w.say('anna.1');
  },
  step(w){
    const left=w.anna.pos.z*-1+600;w.lively=(max(0,left)/1000).toFixed(1)+' km from Lantern Field';
    if(w.anna.alive&&left<250)w.lose('Grey Anna is over Lantern Field');
  },
  phases:[
    {text:'Shoot off her guns',enter(w){w.say('anna.2')},step(w){
        const n=['gunL','gunR','gunTail'].filter(k=>w.anna.parts[k].alive).length;w.ratio=.4*(1-n/3);
        w.text='Shoot off her guns   '+(3-n)+' of 3   '+w.lively;return !n;
      }},
    {text:'The bridge is open',enter(w){
        w.say('anna.3');w.anna.parts.bridge.shut=false;w.anna.pace2=38;
        const p=w.anna.pos;w.squad(2,'jet',[p.x,p.y+700,p.z-2200],{hdg:PI,missiles:1,optional:true});
      },step(w){const b=w.anna.parts.bridge;w.ratio=.4+.25*(1-max(0,b.hp)/b.hpMax);w.text='Now the bridge   '+w.lively;return !b.alive}},
    {text:'The magazine, from below',enter(w){w.say('anna.4');const a=w.anna;a.parts.magazine.shut=false;a.sink=110;a.pace2=30},
      step(w){const b=w.anna.parts.magazine;w.ratio=.65+.35*(1-max(0,b.hp)/b.hpMax);w.text='The magazine, under her belly   '+w.lively;if(!b.alive){w.kill(w.anna,'you');return true}}},
    {text:'She is coming down',enter(w){w.say('anna.5');w.anna.parts=null;for(let i=0;i<5;i++)w.later=[.4,1,1.7,2.3,3].map(t=>w.time+t)},
      step(w){
        while(w.later.length&&w.time>w.later[0]){w.later.shift();if(!w.anna.gone)w.boom(w.anna.pos.clone().add(V(w.range(-26,26),0,w.range(-20,20))),'air',1.2)}
        return w.since>7?'win':false;
      }}
  ],
  won:'Grey Anna is at the bottom of the fjord'
};

// 6. Twelve lorries on a mountain road, and a great deal of snow above it.
const road=course([[-7800,0,17000],[-7914,0,16800],[-8064,0,16600],[-8243,0,16400],[-8414,0,16200],[-8601,0,16004],[-8800,0,15837],[-9000,0,15685],[-9198,0,15499],[-9365,0,15300],[-9511,0,15100],[-9693,0,14901],[-9862,0,14714],[-10030,0,14542],[-10204,0,14350],[-10400,0,14150],[-10600,0,13962],[-10800,0,13821],[-11000,0,13715],[-11200,0,13632],[-11400,0,13591],[-11600,0,13640],[-11800,0,13678],[-12000,0,13662],[-12200,0,13638],[-12400,0,13600]]);
const white={
  id:'white',needs:['anna'],act:2,n:6,name:'White Road',weather:0,pay:600,pin:[-10000,14700],
  start:{pos:[-5200,760,18600],hdg:292,speed:180,throttle:.58},
  hook:'Twelve lorries are climbing to the tunnel. Bomb the snow above the road and bury them.',
  board:[{kind:'truck',at:[-7900,16900],to:[-12000,13700],size:3},{kind:'flakTruck',at:[-8600,16100],size:2.6}],
  words:(s,r)=>!r.won?['tinder','Snow waits for the right moment. So should you.']:['tinder','I have moved mountains for a living. You did it in passing. I am a little jealous.'],
  brief:'Guns for the whole winter are on that road. Once they are in the tunnel we only see them again when they shoot.',
  new:'Bomb the snow, not the lorries',bombs:true,ease:.6,tokens:1,sight:6500,
  setup(w){
    w.slipped=0;w.left=12;w.blocks=[];
    w.column=Array.from({length:12},(_,i)=>{
      const s=900-i*46,p=road.at(s);
      return w.add(i%4===2?'flakTruck':'truck',{pos:[p.x,0,p.z],s,speed:15.5,brain(u,dt){
        const stop=w.blocks.find(b=>b>u.s),go=!stop||stop-u.s>70+(w.column.filter(x=>x.alive&&x.s>u.s&&x.s<stop).length)*17;
        u.pace=(u.pace??15)+((go?u.speed:0)-(u.pace??15))*(1-Math.exp(-dt*1.6));u.s+=u.pace*dt;
        const a=road.at(u.s),b=road.at(u.s+9);a.y=w.ground(a.x,a.z);b.y=w.ground(b.x,b.z);
        u.pos.copy(a);u.dir.subVectors(b,a).normalize();u.vel.copy(u.dir).multiplyScalar(u.pace);
        w.pose(u,Math.asin(clamp(u.dir.y,-1,1)),atan2(u.dir.x,-u.dir.z),0);
        if(u.s>road.length-30){u.alive=false;u.gone=true;w.slipped++}
      }});
    });
    w.slides=[];
    w.shelves=[[-9181,15898,1900],[-9900,15089,2950],[-10596,14350,3900],[-11406,13311,4950],[-12028,13940,5600]].map(([x,z])=>{
      let s=0,near=1e9;for(let k=0;k<road.length;k+=20){const p=road.at(k),d=hypot(p.x-x,p.z-z);if(d<near){near=d;s=k}}
      const p=road.at(s),at=[x+(p.x-x)*.35,0,z+(p.z-z)*.35];
      return w.add('shelf',{pos:at,s,prime:0,onKill(w,u){
        u.gone=true;w.say('white.2');w.slides.push({from:u.pos.clone(),to:road.at(s).setY(w.ground(p.x,p.z)),s,t:0});
      }});
    });
  },
  step(w,dt){
    for(const a of w.slides){
      a.t+=dt/2.6;if(a.t>1)continue;
      if((a.next??0)<w.time){
        a.next=w.time+.11;
        for(const k of [-.5,0,.5]){const p=a.from.clone().lerp(a.to,min(1,a.t*1.15)),q=road.at(a.s+k*150*a.t);p.lerp(q.setY(p.y),a.t*.9);p.y=w.ground(p.x,p.z)+6;w.puff(p,'slide',1,a.to.clone().sub(a.from).multiplyScalar(.14).setY(-4))}
        w.play('flak',w.dist(a.to)+500);
      }
      if(a.t>.82&&!a.hit){
        a.hit=true;w.blocks.push(a.s);let n=0;
        for(const u of w.column)if(u.alive&&Math.abs(u.s-a.s)<115){u.pay*=2;w.damage(u,999);u.gone=true;n++}
        for(const k of [-70,0,70]){const p=road.at(a.s+k);w.add('drift',{side:'none',shielded:true,pos:[p.x,0,p.z]})}
        if(n>2)w.say('white.3');
      }
    }
    const left=w.column.filter(u=>u.alive).length;w.left=left;
    // Point at the shelf the column is about to pass under.
    const front=max(...w.column.filter(u=>u.alive).map(u=>u.s),0),back=min(...w.column.filter(u=>u.alive).map(u=>u.s),1e9);
    for(const u of w.shelves)u.prime=u.alive&&u.s>back-60&&u.s<front+420?1500:u.s<back?-2500:0;
    if(w.slipped>4)w.lose('The column is in the tunnel');
  },
  phases:[
    {text:'Bomb the snow above the road',teach:'bomb',enter(w){w.say('white.1')},step:w=>{told(w);return w.left<9||w.blocks.length>0||w.since>70}},
    {text:'Stop the rest',enter(w){w.say('white.4');const p=w.f.pos;w.squad(2,'jet',[-3800,1500,11500],{hdg:PI*1.35,optional:true,missiles:1})},
      step:w=>{told(w);return !w.left}},
    {text:'The road is quiet',enter(w){w.say(w.slipped?'white.6':'white.5')},step:w=>w.since>5?'win':false}
  ],
  finish:w=>({out:w.slipped}),
  settle(s,r,news){
    if(!s.lost.includes('ferry')&&!s.done.water){s.missing='ferry';news.push('Bram took the mail out this morning and has not come back')}
  },
  won:'The road is closed until spring'
};
function told(w){w.ratio=1-w.left/12;w.text=(w.blocks.length?'Road closed. ':'')+w.left+' lorries left'+(w.slipped?', '+w.slipped+' through':'')}

// 7. Storm, no radar. Find a red flare by eye, then keep a slow helicopter alive.
const water={
  id:'water',needs:['white'],act:2,n:7,name:'Open Water',weather:2,pay:550,pin:[-2500,27500],
  start:{pos:[-900,520,15500],hdg:188,speed:180,throttle:.6},
  hook:'Somebody is in the water out there, in a storm. Find the red flare. Then guard the helicopter.',
  board:[{kind:'helicopter',at:[1500,2500],to:[-1800,23000],side:'blue',jet:true,size:2.6},{kind:'boat',at:[-7500,35000],to:[-3400,29500],size:2.3}],
  words:(s,r)=>!r.won?['lamp','He is still out there. So is the boat. Go again, please. Go now.']:['ferry','I had one flare left and no biscuits at all. You cut it very fine, and I am never going to complain about it.'],
  brief:'Bram went into the sea out there. He has a raft, and about as long as it takes to drink a pot of tea.',
  waits:'Leave him and there will be nobody to look for.',
  new:'Search by eye',ease:.7,tokens:1,
  setup(w){
    const a=w.range(0,2*PI),r=w.range(1500,2900);w.center=V(-2500,0,26500);
    w.raft=w.add('raft',{name:'Bram',who:'ferry',pos:[w.center.x+sin(a)*r,0,w.center.z+cos(a)*r],hp:170,quiet:true,tell:true,
      onKill(){w.lose('We were too late')}});
    w.cold=190;w.flareNext=5;w.guide={name:'Last heard here',pos:w.center.clone().setY(60),r:3000};
  },
  step(w,dt){
    if(w.phase===0||w.raft.alive&&w.phase<2)if(w.time>w.flareNext&&w.raft.alive){
      w.flareNext=w.time+(w.phase?16:10);w.play('fireworkLaunch',0);
      lamp(w,{pos:w.raft.pos.clone().setY(8),fall:46,until:w.time+6.5,size:7,color:signal,least:.006});
    }
    for(const l of w.lights)if(l.color===signal){l.fall=max(-4,l.fall-dt*11);if(w.random()<dt*12)w.puff(l.pos,'spark',.5)}
  },
  phases:[
    {text:'Look for a red flare over the water',enter(w){w.say('water.1')},step(w,dt){
        w.cold-=dt;w.text='Look for a red flare   '+clock(w.cold)+' left';w.ratio=.35*(1-w.cold/190);
        if(w.time>34)w.say('water.2');
        if(w.time>75)w.guide={name:'Last heard here',pos:w.raft.pos.clone().add(V(500,60,-400)),r:1300};
        if(w.cold<=0)w.lose('We were too late');
        return w.dist(w.raft)<1250&&V().subVectors(w.raft.pos,w.f.pos).angleTo(w.f.forward)<.9||w.dist(w.raft)<700;
      }},
    {text:'Found him. Guard the helicopter',enter(w){
        w.say('water.3');w.raft.quiet=false;w.guide=w.raft;w.play('locked');
        const r=w.raft.pos,from=V(r.x+1900,70,r.z-2300);
        w.heli=w.add('helicopter',{name:'Rescue',pos:from.toArray(),hp:190,speed:52,tell:true,hdg:atan2(r.x-from.x,-(r.z-from.z)),onKill(w){w.lose('The helicopter is down')},brain(u,dt){
          const t=u.home??V(w.raft.pos.x,u.near?16:60,w.raft.pos.z),d=flatDistance(u.pos,t);
          u.near=d<260;const pace=u.home?52:min(52,d*.34);
          const to=V(t.x-u.pos.x,0,t.z-u.pos.z);if(d>6)to.normalize();else to.set(0,0,0);
          u.vel.lerp(to.multiplyScalar(pace),1-Math.exp(-dt*1.3));u.pos.addScaledVector(u.vel,dt);u.pos.y+=(t.y-u.pos.y)*(1-Math.exp(-dt*.7));
          if(u.vel.lengthSq()>9)u.hdg+=clamp(atan2(sin(atan2(u.vel.x,-u.vel.z)-u.hdg),cos(atan2(u.vel.x,-u.vel.z)-u.hdg)),-1,1)*dt*1.4;
          w.pose(u,-min(.2,u.vel.length()*.004),u.hdg,sin(w.time)*.03);
          u.hover=!u.home&&d<14&&u.pos.y<24?(u.hover??0)+dt:u.hover??0;
        }});
        const south=(x,z)=>w.add('boat',{pos:[r.x+x,0,r.z+z],speed:21,hp:44,guns:[{at:[0,4,-6],range:900,rate:4,dmg:1.5,spread:.03,any:1}],brain(u,dt){const d=flatDistance(u.pos,r);u.goal=d>420?r:V(u.pos.x+sin(u.hdg+.8)*400,0,u.pos.z-cos(u.hdg+.8)*400);u.rate=.3;w.brains.sail(u,dt)}});
        w.wolves=[south(-900,2700),south(600,2900),south(-2500,1900)];
      },step(w){
        const n=w.wolves.filter(u=>u.alive).length;w.ratio=.35+.4*clamp((w.heli.hover??0)/9);
        w.text=w.heli.hover>.2?'Lifting him out':n?'Keep the boats off them   '+n+' left':'Wait for the helicopter';
        if(w.since>20&&!w.more){w.more=true;w.say('water.4');w.wolves.push(...w.squad(2,'jet',[w.raft.pos.x-3800,800,w.raft.pos.z+2600],{hdg:PI/3,prey:w.heli}))}
        return w.heli.hover>9;
      }},
    {text:'He is aboard. See them home',enter(w){
        w.say('water.5');w.raft.onKill=null;w.raft.alive=false;w.raft.gone=true;w.guide=w.heli;
        w.heli.home=V(w.raft.pos.x+3600,90,w.raft.pos.z-4200);
      },step(w){
        const far=w.heli.pos.distanceTo(w.heli.home),n=w.foes(u=>u.pos.distanceTo(w.heli.pos)<3500).length;
        w.ratio=.75+.25*clamp(1-far/5500);w.text=n?'See them home   '+n+' behind them':'See them home';
        return far<2600||!n&&w.since>8;
      }},
    {text:'They are inside the light',enter(w){w.say('water.6')},step:w=>w.since>5?'win':false}
  ],
  finish(w){w.pay('One old pilot, wet',300);return {}},
  settle(s){s.missing='';s.hurt.ferry=s.day+2},
  won:'Bram is out of the water'
};

// 8. Under ninety metres the ring is blind. Then one bomb, and run.
const kettle={
  id:'kettle',needs:['white'],act:2,n:8,name:'The Kettle',weather:4,pay:750,pin:[14500,4900],
  start:{pos:[7200,130,7000],hdg:62,speed:185,throttle:.6},
  hook:'Their whole fuel lies in one bay behind three missile batteries. Under 90 metres they are blind.',
  board:[{kind:'fuelTank',at:[14500,5000],size:3},{kind:'battery',at:[12600,3200],size:2.3},{kind:'battery',at:[17600,4200],size:2.3}],
  words:(s,r)=>!r.won?['lamp','I can still see their lamps burning. That is our oil, by the way. They took that too.']:s.done.water?['ferry','I heard it in bed. I thought it was my tea.']:['lamp','It burned all night. I wanted to be glad. I kept looking at Bram’s chair.'],
  brief:'Three batteries in a ring. Fly so low that your shadow gets wet.',
  waits:'Leave it and half the fuel sails away before you come.',
  new:'Stay under 90 metres',bombs:true,ease:.42,tokens:1,sight:7000,
  setup(w){
    const late=w.story.waited?.kettle;
    const ring=[[12700,3700],[18300,4900],[11800,6900]].map(([x,z])=>level(w,x,z,800,{high:110}));
    w.ring=ring.map(p=>w.add('battery',{pos:p,launch:{range:4300,every:14},hp:44}));
    const at=[];w.tanks=[];
    for(let i=0;i<(late?5:8);i++){const p=level(w,14500+(i%3-1)*120,4950+(Math.floor(i/3)-1)*120,420,{from:at,gap:74,high:60});at.push(p)}
    for(const p of at)w.tanks.push(w.add('fuelTank',{pos:p,pay:120,onKill(w,u){w.fuse??=[];for(const t of w.tanks)if(t.alive){const d=t.pos.distanceTo(u.pos);if(d<430)w.fuse.push([w.time+.25+d/260,t])}}}));
    w.heart=w.tanks[0].pos;
    const g=level(w,w.heart.x-320,w.heart.z+160,400,{high:120,from:at,gap:70});w.add('flak',{pos:g});
    w.add('freighter',{pos:[16100,0,4250],hdg:1.2,speed:0});
  },
  step(w,dt){
    const low=w.f.agl<90;w.radar=w.phase<2&&w.ring.some(u=>u.alive);w.code=low?'UNSEEN':'SEEN';
    w.exposure=w.radar?clamp((w.f.agl-60)/50):0;if(!low&&w.radar&&w.time>12)w.say('kettle.2');
    for(const f of w.fuse??[])if(f[1].alive&&w.time>f[0]){w.damage(f[1],999);w.boom(f[1].pos.clone().setY(f[1].pos.y+30),'air',2.2)}
  },
  phases:[
    {text:'Break the missile ring',teach:'under',enter(w){w.say('kettle.1')},step(w){
        const n=w.ring.filter(u=>u.alive).length;w.text='Break the missile ring   '+(3-n)+' of 3';w.ratio=.55*(1-n/3);
        for(const u of w.ring)u.prime=900;
        return !n||w.tanks.some(t=>!t.alive);
      }},
    {text:'One good bomb on the tanks',enter(w){w.say('kettle.3');w.squad(2,'jet',[19500,1400,9500],{hdg:5.3,optional:true,missiles:1});for(const t of w.tanks)t.prime=700},
      step(w){w.ratio=.6;return w.tanks.some(t=>!t.alive)}},
    {text:'Get out of the bay',teach:'burner',enter(w){w.say('kettle.4');w.left=13;w.radar=false},step(w,dt){
        w.left-=dt;const d=hypot(w.f.pos.x-w.heart.x,w.f.pos.z-w.heart.z);
        w.text='Get out of the bay   '+Math.max(0,Math.ceil(w.left))+' s';w.ratio=.65+.3*clamp(d/2400);
        if(w.left>0)return false;
        for(let i=0;i<9;i++)w.boom(w.heart.clone().add(V(w.range(-330,330),w.range(0,120),w.range(-330,330))),i%2?'air':'ground',2.4);
        if(d<2200)w.hurt(95*clamp(1.25-d/2200),w.heart.clone());
        return true;
      }},
    {text:'The kettle has boiled',enter(w){w.say('kettle.5')},step:w=>w.since>5?'win':false}
  ],
  settle(s,r,news){
    if(!s.done.water){s.skipped.water=1;s.missing='';if(!s.lost.includes('ferry'))s.lost.push('ferry');news.push('The search for Bram was called off at dark. His chair stays where it is')}
  },
  won:'Their fleet is on half rations'
};

// 9. Guns sealed. Two jets that fly as one shadow. At the end it's yours to decide.
const moth={
  id:'moth',needs:['kettle'],act:2,n:9,name:'Moth',weather:3,pay:400,pin:[12000,-2500],
  start:{pos:[24600,1950,-10300],hdg:215,speed:185,throttle:.62},
  hook:'One of theirs wants to come over. Fly so close that two jets look like one. Do not shoot.',
  board:[{kind:'torpedo',at:[24000,-9000],to:[3000,2000],side:'blue',jet:true,size:2.6},{kind:'torpedo',at:[14000,-9500],to:[13000,2000],jet:true,size:2.4}],
  words:(s,r)=>!r.won?['lamp','Whoever that was, they are not calling any more.']:r.extra?.home?['moth','There is tea. Nobody has hit me yet. I think I like it here.']:['lamp','He held them off so you could go. I did not even get his name right.'],
  brief:'He calls himself Moth. He says he has had enough. I have listened to liars for forty years and he is not one.',
  new:'Hold fire. Stay beside him',ease:.7,tokens:0,
  setup(w){
    w.hold=true;w.line=course([[24300,1950,-10800],[22000,2000,-7800],[19000,1900,-4800],[15500,1850,-2200],[12000,1800,400],[9000,1700,2600],[6000,1500,3600],[2600,1100,2600]]);
    const u=w.moth=w.add('jet',{side:'blue',name:'Moth',who:'moth',pos:[24300,1950,-10800],hp:170,lamp:true,keep:true});
    u.brain=guide(w,w.line,95);w.guide=u;w.alone=0;w.patrols=0;w.next=9;
  },
  step(w,dt){
    if(w.phase>1)return;
    const near=w.foes(u=>u.pos.distanceTo(w.f.pos)<4200),gap=w.dist(w.moth);
    w.radar=near.length>0;w.code=gap<190?'ONE SHADOW':'TWO SHADOWS';
    w.exposure=clamp(w.exposure+dt*(near.length&&gap>190?(gap>420?.3:.16):-.1));
    if(w.exposure>.45)w.say('moth.3');
    if(w.exposure>=1&&!w.caught){w.caught=true;w.say('moth.9');w.go(2)}
    for(const u of near)if(!u.brain.passing)u.brain=pass(w,u);
  },
  phases:[
    {text:'Fly beside Moth, closer than 190 metres',teach:'beside',enter(w){w.say('moth.1')},step(w){
        const gap=w.dist(w.moth);w.text='Beside Moth   '+Math.round(gap/10)*10+' m';w.ratio=.35*clamp((w.moth.along??0)/9000);
        if(w.time>w.next&&!w.patrols){w.patrols=1;w.say('moth.2');patrol(w,1)}
        return (w.moth.along??0)>9000;
      }},
    {text:'They want to know who you are',enter(w){w.say('moth.4');w.say('moth.5');patrol(w,-1)},step(w){
        const gap=w.dist(w.moth);w.text='Beside Moth   '+Math.round(gap/10)*10+' m';w.ratio=.35+.3*clamp(((w.moth.along??0)-9000)/8500);
        return (w.moth.along??0)>17500;
      }},
    {text:'Turn back for Moth, or fly on to Lantern Field',enter(w){
        w.hold=false;w.radar=false;w.say('moth.6');w.say('moth.7');w.text='';
        const m=w.moth;m.brain=null;m.hp=m.hpMax=170;m.turn=.3;
        for(const u of w.foes())u.gone=true,u.alive=false;
        w.hunters=w.squad(w.caught?4:3,'jet',[m.pos.x+m.dir.x*-2600,m.pos.y+500,m.pos.z+m.dir.z*-2600],{hdg:m.hdg??atan2(m.dir.x,-m.dir.z),prey:m,hp:30,turn:.23});
        // He turns into them, so the way home is free for you.
        m.brain=(u,dt)=>{const t=w.hunters.find(x=>x.alive);w.steer(u,t?t.pos:field,dt,190)};
        w.from=w.f.pos.clone();w.guide=m;
      },step(w){
        const left=w.hunters.filter(u=>u.alive).length,home=flatDistance(w.f.pos,field);
        w.text='Turn back for Moth   '+left+' on him    or fly on home   '+(home/1000).toFixed(1)+' km';w.ratio=.7+.3*(1-left/w.hunters.length);
        if(!left){w.home=w.moth.alive;return true}
        if(!w.moth.alive||flatDistance(w.f.pos,w.moth.pos)>6500||home<1800){w.home=false;return true}
      }},
    {text:'',enter(w){w.guide=null;w.text=w.home?'Two lamps on final approach':'One lamp on final approach';w.say(w.home?'moth.8':'moth.10');for(const u of w.foes())u.prey=null},step:w=>w.since>6?'win':false}
  ],
  finish(w){if(w.home)w.pay('Brought Moth home',400);return {home:!!w.home}},
  won:'The ice has closed the northern passage'
};
function patrol(w,side){
  const m=w.moth,f=m.dir,r=V(-f.z,0,f.x),at=m.pos.clone().addScaledVector(f,5200).addScaledVector(r,side*900).setY(m.pos.y+260);
  for(const u of w.squad(2,'jet',at.toArray(),{hdg:atan2(-f.x,f.z),speed:190}))u.brain=Object.assign((u,dt)=>w.steer(u,V(u.pos.x+u.dir.x*3000,u.pos.y,u.pos.z+u.dir.z*3000),dt,190),{});
}
// Comes by, looks, turns in behind for a while and loses interest.
function pass(w,u){
  let t=0;const side=u.jink>4.5?1:-1;
  return Object.assign((u,dt)=>{
    t+=dt;const m=w.moth;
    if(t>30){w.steer(u,V(u.pos.x+u.dir.x*4000,u.pos.y+500,u.pos.z+u.dir.z*4000),dt,240);if(t>48){u.gone=true;u.alive=false}return}
    w.steer(u,m.pos.clone().addScaledVector(m.dir,-620).add(V(side*150,90+side*30,0)),dt,clamp(u.pos.distanceTo(m.pos)*.16,175,290),200);
  },{passing:true});
}

// 10. Something the size of a village, above the clouds.
const cathedral={
  id:'cathedral',needs:['moth'],act:2,n:10,name:'The Cathedral',weather:4,pay:1500,pin:[-5000,8500],
  start:{pos:[-5200,3350,12400],hdg:352,speed:195,throttle:.66},
  hook:'A flying fortress above the clouds. Turrets, engines, then the core at her tail.',
  board:[{kind:'fortress',at:[-23000,9000],to:[-5500,8500],jet:true,size:6.2}],
  words:(s,r)=>!r.won?['lamp','It went dark at noon. That was not a cloud.']:['wick','It had windows! Who puts windows in it? Who cleans them? I have so many questions.'],
  brief:'People on the coast ring me and say there is a building in the sky. I told them to have a lie down. I would like to apologise to them.',
  new:'A target the size of a village',ease:.45,tokens:1,after:10,
  setup(w){
    const parts={};
    [[0,25,-78],[-32,16.5,-45],[32,16.5,-45],[-72,16.2,36],[72,16.2,36],[0,16.8,98]].forEach((at,i)=>parts['turret'+i]={at,r:17,hp:95,label:'Turret',pay:80});
    [[-172,6.5,58],[-132,5,48],[132,5,48],[172,6.5,58]].forEach((at,i)=>parts['engine'+i]={at,r:28,hp:190,shut:true,label:'Engine',pay:160});
    parts.core={at:[0,0,127],r:17,hp:360,shut:true,label:'The core',pay:500};
    w.big=w.add('fortress',{pos:[-5800,3250,6200],hdg:PI*.85,speed:46,parts,pay:1200,
      guns:[0,1,2,3,4,5].map(i=>i%2?gun('turret'+i,{range:1250}):{part:'turret'+i,range:2300,rate:.3,flak:1}),
      brain(u,dt){
        u.hdg+=dt*.011;u.dir.set(sin(u.hdg),0,-cos(u.hdg));const v=u.slow??46;
        u.vel.copy(u.dir).multiplyScalar(v);u.pos.addScaledVector(u.vel,dt);u.list=(u.list??0)+((u.lean??0)-(u.list??0))*(1-Math.exp(-dt*.3));
        w.pose(u,sin(w.time*.21)*.006,u.hdg,.03+u.list);
      }});
    for(const x of [-172,-132,132,172])lamp(w,{u:w.big,at:[x,6,86],color:cold,size:13,least:.0009});
    w.left=330;w.wing=wing(w);w.say('big.1');
  },
  step(w,dt){if(w.big.alive){w.left-=dt;if(w.left<=0)w.lose('The Cathedral is over the harbours')}},
  phases:[
    {text:'Silence four turrets',enter(w){w.say('big.2')},step(w){
        const n=parts(w,'turret',false);w.ratio=.4*min(1,n/4);w.text='Silence four turrets   '+n+' of 4   '+clock(w.left);return n>=4;
      }},
    {text:'Her engines are open',enter(w){
        w.say('big.3');for(const [k,p] of Object.entries(w.big.parts))if(k.startsWith('engine'))p.shut=false;
        const p=w.big.pos;w.squad(3,'jet',[p.x,p.y+120,p.z],{hdg:w.big.hdg+PI,missiles:1,optional:true});
      },step(w){
        const n=parts(w,'engine',false);w.big.slow=46-n*9;w.big.lean=(['engine0','engine1'].filter(k=>!w.big.parts[k].alive).length-['engine2','engine3'].filter(k=>!w.big.parts[k].alive).length)*-.05;
        w.ratio=.4+.3*min(1,n/3);w.text='Three of her engines   '+n+' of 3   '+clock(w.left);return n>=3;
      }},
    {text:'The core, in her wake',enter(w){w.say('big.4');for(const [k,p] of Object.entries(w.big.parts))if(k!=='core')p.shut=true;w.big.slow=24},step(w){
        // It breathes: nine seconds open, four shut.
        const c=w.big.parts.core,open=w.since%13<9;if(c.alive)c.shut=!open;
        w.ratio=.7+.3*(1-max(0,c.hp)/c.hpMax);w.text=(open?'The core is open. From behind':'The core is shut. Stay behind her')+'   '+clock(w.left);
        if(!c.alive){w.kill(w.big,'you');return true}
      }},
    {text:'Get clear of her',enter(w){w.big.parts=null;w.big.vel.multiplyScalar(1.2);w.say('big.5');w.pops=0},step(w){
        if(!w.big.gone&&w.since>w.pops*.5&&w.pops<16){w.pops++;w.boom(w.big.pos.clone().add(V(w.range(-170,170),w.range(-5,25),w.range(-90,110)).applyQuaternion(w.big.rot)),'air',w.range(1.2,2.4))}
        if(w.since>5)w.say('big.6');
        return w.since>10?'win':false;
      }}
  ],
  won:'The sky over Veyra is only sky again'
};
const parts=(w,name,alive)=>Object.entries(w.big.parts).filter(([k,p])=>k.startsWith(name)&&p.alive===alive).length;

// 11. The field's guns only hit what you light up for them.
const lamps={
  id:'lamps',needs:['cathedral'],act:3,n:11,name:'Hold the Lamps',weather:5,pay:800,pin:[2000,-300],
  start:{pos:[1900,420,2600],hdg:180,speed:180,throttle:.6},
  hook:'They come for Lantern Field from two sides, without lights. Get behind them: your lamp shows our gunners where to shoot.',
  board:[{kind:'torpedo',at:[-3000,23000],to:[1500,4500],jet:true,size:2.8},{kind:'bomber',at:[-4200,-19000],to:[1700,-4200],jet:true,size:3.4}],
  words:(s,r)=>!r.won?['lamp','There is one lamp left. I am sitting on it.']:(r.extra?.field??100)>80?['lamp','Every lamp is still burning. I went round and counted them by hand, because I wanted to.']:['tinder','We have a runway. It has more corners than before.'],
  brief:'Our gunners are two bakers and a schoolteacher. They are very good. They just cannot see in the dark.',
  new:'You are the searchlight',ease:.7,tokens:1,
  setup(w){
    w.field=max(40,w.story.field??100);w.say('lamps.1');
    const n=2+(w.story.guns??0);
    w.guns=Array.from({length:n},(_,i)=>w.add('fieldGun',{name:'Field gun',hp:400,pos:level(w,i%2?2350:1650,[900,-900,1500,-1500,200][i]??0,260,{high:80}),guns:[{part:'gun',range:2300,rate:7,dmg:6,spread:.011,lit:1}]}));
    for(const [x,z] of [[2000,-1500],[2000,1500],[1400,0],[2600,0]])lamp(w,{pos:V(x,w.ground(x,z)+14,z),size:7,color:warm});
    w.lit=p=>w.units.some(u=>u.pos===p&&u.litUntil>w.time);w.wing=null;
  },
  step(w,dt){
    for(const u of w.foes(u=>u.raid)){
      const r=w.dist(u),on=r<unseen(w,1100)&&V().subVectors(u.pos,w.f.pos).angleTo(w.f.forward)<.55;
      if(on){if(!(u.litUntil>w.time)){w.say('lamps.2');if(!u.shown){u.shown=true;w.play('locked')}}u.litUntil=w.time+3.5}
      const lit=u.litUntil>w.time;u.hidden=!lit;
      if(lit&&!u.glow)u.glow=lamp(w,{u,at:[0,3,0],color:[2,1.9,1.6],size:u.box[0]*.8,least:.003});
      if(!lit&&u.glow){u.glow.end=true;w.lights=w.lights.filter(l=>l!==u.glow);u.glow=null}
    }
    const next=w.foes(u=>u.raid&&u.hidden).sort((a,b)=>flatDistance(a.pos,field)-flatDistance(b.pos,field))[0];
    if((w.earAt??-9)<w.time-3){w.earAt=w.time;w.guide=next?{name:'Engines heard',pos:next.pos.clone().add(V(w.range(-250,250),w.range(-40,60),w.range(-250,250))),r:420}:null}
    if(w.field<=0)w.lose('The last lamp on Lantern Field is out');
  },
  phases:[
    {text:'From the south, low',enter(w){w.raid=[0,1,2].map(i=>raid(w,'torpedo',[-900+i*900,120,11800+i*700],8))},step:w=>hold(w,0,.3)},
    {text:'From the north, high',enter(w){w.say('lamps.3');w.raid=[0,1,2].map(i=>raid(w,'bomber',[-2600+i*900,850,-10500-i*900],14));w.squad(1,'jet',[-1000,1100,-9000],{hdg:PI,missiles:1,optional:true})},step:w=>hold(w,.3,.6)},
    {text:'Both sides at once',enter(w){w.say('lamps.4');
        w.raid=[...[0,1,2].map(i=>raid(w,'torpedo',[200+i*900,120,12500+i*600],8)),...[0,1].map(i=>raid(w,'bomber',[-2600+i*1200,900,-12500-i*700],14))];
        w.add('ace',{pos:[-6000,1200,2000],hdg:PI/2,optional:true,missiles:1})},step:w=>hold(w,.6,1)},
    {text:'The lamps are still lit',enter(w){w.guide=null;w.say(w.field>60?'lamps.5':'lamps.6')},step:w=>w.since>5?'win':false}
  ],
  finish:w=>({field:w.field}),
  settle(s,r){s.field=max(10,min(s.field,r.extra?.field??s.field))},
  won:'Morning. The field is still here'
};
function raid(w,kind,at,harm){
  const u=w.add(kind,{raid:true,pos:at,hdg:atan2(field.x-at[0],-(field.z-at[2])),speed:kind==='bomber'?88:92,hp:kind==='bomber'?110:44,turn:.1,floor:60,
    brain:route([[field.x+w.range(-250,250),at[1],field.z]],(w,u)=>{
      u.alive=false;u.gone=true;w.field=max(0,w.field-harm);w.say('lamps.7');
      for(let i=0;i<3;i++)w.boom(field.clone().add(V(w.range(-260,260),0,w.range(-700,700))),'ground',1.4);
    })});
  if(u.guns[0])Object.assign(u.guns[0],{range:430,dmg:.5,rate:3});
  dark(w,u,kind==='bomber'?[[-10.4,.7,4],[10.4,.7,4]]:[[0,0,7]]);return u;
}
function hold(w,from,to){
  const left=w.raid.filter(u=>u.alive).length;w.ratio=from+(to-from)*(1-left/w.raid.length);
  w.text=(left?left+' coming in':'Quiet')+'   Lantern Field '+Math.round(w.field);return !left;
}

// 12. It comes up through the ice for twenty seconds at a time.
const leads=[[-5350,-18400,170],[-4100,-17000,165],[-3200,-19300,170],[-4700,-20300,160],[-5400,-16200,0],[-3300,-15600,175],[-4300,-18500,150]].filter(l=>l[2]);
const ice={
  id:'ice',needs:['lamps'],act:3,n:12,name:'Cold Iron',weather:0,pay:900,pin:[-4200,-18000],
  start:{pos:[-2300,620,-12600],hdg:338,speed:180,throttle:.58},
  hook:'A submarine hides under the ice and comes up to shoot at the harbours. Bomb the black water when it shows.',
  board:[{kind:'submarine',at:[-4200,-18600],size:3}],
  words:(s,r)=>!r.won?['lamp','Two harbours have no roofs tonight. It is still down there. You can hear it knock.']:['moth','I served on one of those. Three weeks. You start to hear the ice talk. Thank you for not making me go back.'],
  brief:'Watch the holes in the ice. When the water starts to boil you have about ten seconds to be somewhere useful.',
  waits:'Leave it and it shoots at Lantern Field every night.',
  new:'Be there before it is',bombs:true,ease:.62,tokens:1,sight:9000,
  setup(w){
    w.ice={at:[-4200,-18200],size:5200,holes:leads};w.ups=0;w.launched=0;w.spot=-1;
    for(const a of w.arms)if(a.type==='bomb')a.rounds=a.full=Math.ceil(a.full*1.7);
    w.sub=w.add('submarine',{pos:[leads[1][0],0,leads[1][1]],hp:430,hidden:true,shielded:true,launch:{range:4500,every:13},guns:[{at:[0,10,-4],range:1100,rate:4,dmg:1.6,spread:.03}],
      brain(u,dt){
        const up=w.up?1:0;u.deep=(u.deep??16)+((up?0:17)-(u.deep??16))*(1-Math.exp(-dt*1.5));
        u.pos.y=-u.deep;u.vel.set(0,0,0);u.hidden=u.shielded=u.deep>7;w.pose(u,u.deep>1.5&&up?.12*min(1,u.deep/9):0,u.hdg,0);
      }});
    w.say('ice.1');surface(w);
  },
  step(w,dt){
    if(!w.sub.alive||w.phase>0)return;
    w.clock-=dt;
    if(!w.up){
      if(w.random()<dt*14){const l=leads[w.spot];w.puff(V(l[0]+w.range(-70,70),1,l[1]+w.range(-70,70)),'spray',1.5)}
      if(w.clock<=0){w.up=true;w.clock=21;w.sub.reload=5;w.boom(w.sub.pos.clone().setY(0),'water',1.5);w.say('ice.2')}
    }else if(w.clock<=0){
      w.up=false;w.launched++;
      const l=lamp(w,{pos:w.sub.pos.clone().setY(20),fall:170,until:w.time+6,size:11,color:fire,least:.005});w.play('missile');w.puff(l.pos,'flash',2);
      for(let i=0;i<5;i++)w.puff(w.sub.pos.clone().setY(10+i*22),'flak',.8);
      w.say('ice.3');
      if(w.launched>=5)return w.lose('The harbours are burning');
      surface(w);
      if(w.launched===2){w.say('ice.4');w.squad(2,'jet',[-900,1300,-12000],{hdg:5.8,optional:true,missiles:1})}
    }
  },
  phases:[
    {text:'Watch the black water',enter(){},step(w){
        const left=w.sub.hp/w.sub.hpMax;w.ratio=1-left;
        w.text=(w.up?'It is up. Bomb it   ':'The water is moving   ')+Math.max(0,Math.ceil(w.clock))+' s'+(w.launched?'   '+w.launched+' of 5 shots gone':'');
        return !w.sub.alive;
      }},
    {text:'The ice is closing over it',enter(w){w.guide=null;w.say('ice.5')},step:w=>w.since>6?'win':false}
  ],
  finish:w=>({shots:w.launched}),
  settle(s,r){s.field=max(10,s.field-(r.extra?.shots??0)*4)},
  won:'Nothing moves under the ice'
};
function surface(w){
  let n;do n=Math.floor(w.range(0,leads.length-.001));while(n===w.spot);
  w.spot=n;w.up=false;w.clock=w.ups++?11:20;const l=leads[n],u=w.sub;
  u.pos.x=l[0];u.pos.z=l[1];u.hdg=w.range(0,6.2);u.deep=17;u.pos.y=-17;
  w.guide={name:'Water moving',pos:V(l[0],8,l[1]),r:l[2]};
}

// 13. More ships than bombs, and two minutes. What gets through is there tomorrow.
const strait={
  id:'strait',needs:['lamps'],act:3,n:13,name:'The Strait',weather:1,pay:900,pin:[-1000,26500],
  start:{pos:[-900,900,21000],hdg:180,speed:185,throttle:.62},
  hook:'Nine ships, one strait, and then fog. You cannot stop them all. Choose.',
  board:[{kind:'frigate',at:[-1600,34500],to:[-900,24500],size:3},{kind:'freighter',at:[-300,36000],to:[200,26500],size:3.2},{kind:'freighter',at:[-2700,36000],to:[-1900,27000],size:3.2}],
  words:(s,r)=>!r.won?['lamp','They went past my window all night. I counted to seven and turned the lamp to the wall.']:['tinder',(r.extra?.frigates??0)?'You left '+['none','one frigate','two frigates','all three frigates'][r.extra.frigates]+'. We will meet again tomorrow, in the dark.':'No frigates left. Somebody over there is now alone in the ice.'],
  brief:'Frigates will guard the flagship tomorrow. Freighters will feed it. You have bombs for some of them. I am sorry, love. Choose.',
  waits:'Leave it and two more frigates’ worth of steel reaches the flagship.',
  new:'Choose what you sink',bombs:true,ease:.5,tokens:1,
  setup(w){
    w.through={frigate:0,freighter:0};w.sunk=0;w.fog=22300;
    const late=w.story.waited?.strait?700:0;
    const spots=[['frigate',-700],['freighter',-1350],['freighter',-50],['frigate',-1900],['freighter',-950],['freighter',350],['frigate',-700],['freighter',-1500],['freighter',150]];
    w.convoy=spots.map(([kind,x],i)=>w.add(kind,{name:kind==='frigate'?'Frigate':'Supply ship',hp:kind==='frigate'?230:150,pos:[x,0,25400-late+Math.floor(i/3)*820+(i%3)*120],hdg:0,speed:15.5,
      guns:kind==='frigate'?[{part:null,at:[0,9,-38],range:1700,rate:.35,flak:1},{at:[0,11,29],range:1000,rate:3.2,dmg:1.5,spread:.028}]:[],
      onKill(){w.sunk++},brain(u,dt){w.brains.sail(u,dt);if(u.pos.z<w.fog){u.alive=false;u.gone=true;w.through[kind]++}}}));
    w.wing=wing(w);w.say('strait.1');
  },
  step(w,dt){
    if((w.mist??0)<w.time){w.mist=w.time+.24;w.puff(V(w.range(-3600,2400),w.range(10,70),w.fog-w.range(100,700)),'fog',1)}
  },
  phases:[
    {text:'Nine ships. Choose',enter(w){w.say('strait.2')},step(w){
        const left=w.convoy.filter(u=>u.alive),gone=w.through.frigate+w.through.freighter,first=left.length?min(...left.map(u=>u.pos.z)):0;
        w.ratio=w.sunk/9;w.text='Sunk '+w.sunk+'   in the fog '+gone+(left.length?'   next in '+clock((first-w.fog)/15.5):'');
        if(w.since>60&&!w.more){w.more=true;w.say('strait.3');w.squad(2,'jet',[5500,1400,24500],{hdg:PI*1.5,optional:true,missiles:1})}
        if(gone>6)w.lose('The convoy is through');
        return !left.length;
      }},
    {text:'The rest is in the fog',enter(w){w.say(w.through.frigate?'strait.4':'strait.5')},step:w=>w.since>5?'win':false}
  ],
  finish:w=>({...w.through,frigates:w.through.frigate,freighters:w.through.freighter}),
  won:'The strait is ours'
};

// 14. She is beaten. Then her captain asks for a lamp.
const ship=V(-5200,0,26400),out=course([[-5200,0,26400],[-5000,0,27300],[-4300,0,28300],[-3900,0,29500],[-4300,0,30800],[-5200,0,32000],[-5600,0,33600]]);
const harbours=[[1700,3800],[900,-4200],[3800,8200],[-9500,18500],[2600,12500],[-7600,17600],[-2600,-15300]];
const last={
  id:'last',needs:['ice','strait'],act:3,n:14,name:'Last Light',weather:5,pay:2000,pin:[-5200,26400],
  start:{pos:[-3600,520,18600],hdg:190,speed:180,throttle:.6},
  hook:'The flagship Meridian is caught in the ice. Silence her guns. Then listen.',
  board:[{kind:'flagship',at:[-5200,26400],size:5.4}],
  words:(s,r)=>!r.won?['lamp','She is still out there with all her lights on. She looks like a town.']:r.extra?.lit?['lamp','I have kept that rule for forty one years. Tonight was the first time it was difficult.']:['lamp','It is very quiet. You did what I asked. I have not lit the lamp tonight. I do not know why.'],
  brief:'This is the last one. Whatever happens out there, I will be on the radio the whole time.',
  new:'Listen to the radio',bombs:true,ease:.45,tokens:1,after:7,
  setup(w){
    const s=w.story.done?.strait??{};
    w.ice={at:[-4900,28200],size:9000,holes:[[ship.x,ship.z,210],...Array.from({length:11},(_,i)=>{const p=out.at(420+i*590);return [p.x,p.z,185+i%3*25]})]};
    const P=(at,hp=120)=>({at,r:15,hp,label:'Main guns',pay:150});
    w.meridian=w.add('flagship',{pos:[ship.x,0,ship.z],hdg:PI*.93,hp:700+(s.freighters??0)*30,parts:{turret0:P([0,10.2,-88]),turret1:P([0,13.1,-62]),turret2:P([-12.2,15.5,38]),turret3:P([12.2,15.5,38])},
      guns:[{part:'turret0',range:2300,rate:.35,flak:1},gun('turret1',{range:1250}),gun('turret2',{range:1250}),{part:'turret3',range:2300,rate:.35,flak:1}],
      brain(u,dt){
        if(u.sail!=null){u.sail=min(out.length,u.sail+dt*min(26,(w.time-u.freed)*3));const p=out.at(u.sail),q=out.at(u.sail+60);u.vel.subVectors(p,u.pos).divideScalar(max(.001,dt)).clampLength(0,30);u.pos.copy(p);const want=atan2(q.x-p.x,-(q.z-p.z));u.hdg+=atan2(sin(want-u.hdg),cos(want-u.hdg))*(1-Math.exp(-dt*.25))}
        w.pose(u,0,u.hdg,sin(w.time*.4)*.006);
      },onKill(w){w.sank=true}});
    for(const at of [[0,44,-14],[0,20,-120],[0,18,120],[-16,22,0],[16,22,0]])lamp(w,{u:w.meridian,at,size:3.4,color:warm,least:.0016});
    w.guard=Array.from({length:s.frigates??0},(_,i)=>w.add('frigate',{hp:200,pos:[ship.x+[-520,520,0][i],0,ship.z-[300,360,620][i]],hdg:.3+i,speed:0,guns:[{at:[0,9,-38],range:1700,rate:.3,flak:1},{at:[0,11,29],range:1000,rate:3,dmg:1.4,spread:.028}]}));
    w.wing=wing(w);w.say('last.1');w.squad(2,'ace',[ship.x+900,1300,ship.z+2200],{hdg:0,missiles:1,optional:true});
  },
  // A lantern that comes down on dark water stays there and burns.
  landed(w,pos){
    lamp(w,{pos:pos.clone().setY(3),size:5,color:warm,least:.0022});
    const spot=(w.spots??[]).filter(u=>u.alive).sort((a,b)=>flatDistance(a.pos,pos)-flatDistance(b.pos,pos))[0];
    if(spot&&flatDistance(spot.pos,pos)<230){spot.alive=false;spot.gone=true;w.play('locked');lamp(w,{pos:spot.pos.clone().setY(4),size:12,color:warm,least:.0036});w.lamps++;if(w.lamps===1)w.say('last.5')}
  },
  phases:[
    {text:'Silence her guns',enter(w){w.say('last.2')},step(w){
        const n=Object.values(w.meridian.parts).filter(p=>!p.alive).length;w.ratio=.5*n/4;w.text='Silence her guns   '+n+' of 4';return n===4;
      }},
    {text:'Hold your fire a moment',enter(w){
        w.hold=true;w.safe=true;w.meridian.guns=[];w.meridian.parts=null;w.meridian.shielded=true;
        for(const u of w.foes(u=>u.kind!=='flagship')){u.prey=null;u.side='none';u.shielded=true;u.guns=[];u.hidden=true;if(u.air)u.brain=(x,dt)=>w.steer(x,V(x.pos.x+x.dir.x*5000,2600,x.pos.z+x.dir.z*5000),dt,240)}
        w.say('last.3');w.say('last.4');
      },step(w){w.ratio=.55;return w.since>15&&!w.queue.length||w.since>32}},
    {text:'Sink her, or light her the way out',teach:'lantern',enter(w){
        w.hold=false;w.lamps=0;w.meridian.shielded=false;w.meridian.hp=w.meridian.hpMax=600;
        w.spots=[650,1700,2800,4000,5300].map((s,i)=>{const p=out.at(s);return w.add('spot',{name:'Dark water '+(i+1),pos:[p.x,0,p.z],shielded:false,prime:500-i*40})});
        for(const a of w.arms)if(a.type==='bomb')a.rounds=max(a.rounds,Math.ceil(a.full*.67));
        w.arms.push({id:'lantern',...w.lantern,full:12});w.arm=w.arms.length-1;
      },step(w){
        if(w.sank)return 4;
        const n=w.lamps;w.ratio=.6+.3*n/5;
        w.text=n?'Light her the way out   '+n+' of 5':'Sink her, or light her the way out';
        return n>=5;
      }},
    {text:'Follow the lamps',enter(w){
        w.lit14=true;w.safe=true;w.hold=true;w.meridian.sail=0;w.meridian.freed=w.time;w.meridian.side='blue';w.meridian.name='Meridian';w.meridian.pay=0;
        w.say('last.6');w.say('last.7');w.say('last.8');
        w.more=harbours.map(([x,z],i)=>({at:w.time+3+i*2.1,x,z}));
      },step(w){
        w.ratio=.9+.1*clamp(w.since/22);
        while(w.more.length&&w.time>w.more[0].at){const h=w.more.shift();for(let i=0;i<5;i++){const x=h.x+w.range(-240,240),z=h.z+w.range(-240,240);lamp(w,{pos:V(x,max(4,w.ground(x,z)+8),z),size:10,color:warm,least:.0034})}w.play('select')}
        return w.since>24?'win':false;
      }},
    {text:'She is going down',enter(w){w.safe=true;w.spots.forEach(u=>{u.alive=false;u.gone=true});w.queue.length=0;w.say('last.9');w.say('last.10');w.pops=0},step(w){
        if(w.since>w.pops*1.3&&w.pops<8){w.pops++;w.boom(w.meridian.pos.clone().add(V(w.range(-20,20),14,w.range(-110,110))),'ship',1.8)}
        if(w.since>7)w.lights=w.lights.filter(l=>l.u!==w.meridian);
        return w.since>15?'win':false;
      }}
  ],
  finish:w=>({lit:!!w.lit14}),
  settle(s,r){s.ending=r.extra?.lit?'lit':'out'},
  won:'The winter is over'
};
const kit={2:{arms:['ember','light'],hull:133,cool:.7,lock:1.3},3:{arms:['ember','guided'],hull:166,cool:.66,gun:1.35,lock:1.6,flares:6}};
for(const f of [white,water,kettle,moth,cathedral,lamps,ice,strait,last])f.test={fit:kit[f.act],story:{crew:['wick','ferry','tinder'],done:{strait:{frigates:1,freighters:2}},field:90,guns:1}};
export const second=[night,anna,white,water,kettle,moth,cathedral,lamps,ice,strait,last];
