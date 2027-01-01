// The flights. Each one is a place, a few machines and a handful of phases.
// A phase: {text, teach, enter(w), step(w,dt)} where step answers true for the
// next phase, a number to jump, or 'win'.
import {position,clamp} from './flight.js';
import {along,direction,nearest,passFloor,length as riverLength} from './pass.js';

const V=(x=0,y=0,z=0)=>position(x,y,z);
const {max,min,hypot,atan2,PI}=Math;
// A flown line through points, by distance. Bram's way up the fjord.
export function course(points){
  const p=points.map(a=>V(...a)),at=[0];
  for(let i=1;i<p.length;i++)at.push(at[i-1]+p[i].distanceTo(p[i-1]));
  const spline=(a,b,c,d,t)=>.5*(2*b+(c-a)*t+(2*a-5*b+4*c-d)*t*t+(3*b-a-3*c+d)*t*t*t);
  return {length:at.at(-1),at(s,out=V()){
    s=clamp(s,0,at.at(-1));let i=1;while(i<p.length-1&&at[i]<s)i++;
    const a=p[i-1],b=p[i],z=p[max(0,i-2)],y=p[min(p.length-1,i+1)],t=(s-at[i-1])/(at[i]-at[i-1]);
    return out.set(spline(z.x,a.x,b.x,y.x,t),spline(z.y,a.y,b.y,y.y,t),spline(z.z,a.z,b.z,y.z,t));
  }};
}
// Somebody who flies the line just ahead of the pilot, never out of sight.
function guide(w,line,gap=330,start=0){
  let s=start;const ahead=V(),here=V();
  return (u,dt)=>{
    const r=here.subVectors(u.pos,w.f.pos).dot(w.f.forward);
    const pace=clamp(w.f.speed+(gap-r)*.42,95,330);
    s=min(line.length,s+pace*dt);u.along=s;
    line.at(s,here);line.at(s+60,ahead);
    u.vel.subVectors(here,u.pos).divideScalar(max(.001,dt)).clampLength(0,400);
    u.pos.copy(here);u.dir.subVectors(ahead,here).normalize();
    const h=atan2(u.dir.x,-u.dir.z),turn=Math.atan2(Math.sin(h-(u.was??h)),Math.cos(h-(u.was??h)))/max(.001,dt);u.was=h;
    u.bank+=(clamp(turn*pace/9.81*1.1,-1.3,1.3)-u.bank)*(1-Math.exp(-3*dt));u.pace=pace;
    w.pose(u,Math.asin(clamp(u.dir.y,-1,1)),h,u.bank);
  };
}
const fjord=course([[-250,175,3900],[-260,165,2400],[-480,150,900],[-900,140,-1300],[-800,135,-3100],[40,130,-4700],[1000,130,-6200],[2250,140,-7900],[3120,150,-9500],[3250,160,-11000],[2700,190,-12400],[1100,230,-13500],[-700,260,-14300],[-2600,300,-15600],[-4200,340,-17600]]);
const count=(w,f)=>w.foes(f).length;

const mail={
  id:'mail',act:1,n:1,name:'Mail Run',weather:4,pay:250,pin:[0,-4000],
  start:{pos:[-250,190,4250],hdg:0,speed:178,throttle:.62},
  hook:'Learn the jet by flying the old mail route up the fjord.',
  board:[{kind:'bomber',at:[-19000,-3000],to:[-3200,-7500],jet:true,size:3}],
  words:(s,r)=>!r.won?['ferry','You bent my route. Come, we fly it again, I will talk less.']:r.hull<.5?['wick','There are eleven holes in it. I counted twice because I did not like the number.']:['lamp','Two of them, both in the water. I wrote it in the log in pen, so now it happened.'],
  brief:'Bram flies this every morning. Today you go along.',
  new:'Steering, burner, cannon, missiles',
  tokens:1,ease:.55,
  setup(w){
    w.lineUp=fjord;
    const u=w.add('jet',{side:'blue',name:w.story.pilot==='ferry'?'Tove':'Bram',who:w.story.pilot==='ferry'?'wick':'ferry',pos:[-250,175,3900],lamp:true,keep:true});
    u.brain=guide(w,fjord,300);w.leader=u;w.close=0;
  },
  phases:[
    {text:'Follow Bram up the fjord',teach:'steer',enter(w){w.say('mail.1')},
      step(w,dt){
        if(w.dist(w.leader)<620)w.close+=dt;
        w.ratio=.25*clamp(w.close/16);
        return w.close>16;
      }},
    {text:'Light the burner and stay with him',teach:'burner',enter(w){w.say('mail.2');w.fast=0;w.leader.brain=guide(w,fjord,430,w.leader.along)},
      step(w,dt){
        if(w.f.burner>.5)w.fast+=dt;
        w.ratio=.25+.15*clamp(w.fast/3);
        return w.fast>3||w.since>22;
      }},
    {text:'Shoot the mines off the mail route',teach:'gun',enter(w){
        w.say('mail.3');w.quarry=[];
        // Hung in the air ahead of wherever the lesson has got to.
        let s=Math.max(w.leader.along+1500,9500);
        const last=Math.min(fjord.length-300,s+6200);
        for(let i=0;i<7;i++){
          const p=fjord.at(s+(last-s)*i/6);
          w.quarry.push(w.add('mine',{pos:[p.x+w.range(-90,90),max(w.ground(p.x,p.z)+150,p.y+130+w.range(-20,70)),p.z+w.range(-70,70)],brain(u){u.pos.y+=Math.sin(w.time*.8+u.jink)*.02}}));
        }
      },
      step(w){
        const left=w.quarry.filter(u=>u.alive);
        // One the pilot has flown past waits again further on.
        const ring=V(-4700,420,-18600);
        for(const u of left)if(u.pos.distanceTo(w.f.pos)>900&&u.pos.clone().sub(w.f.pos).dot(w.f.forward)<0&&!u.moved){
          u.moved=true;u.pos.set(ring.x+w.range(-500,500),ring.y+w.range(-60,120),ring.z+w.range(-500,500));
        }
        const down=7-left.length;w.text='Shoot the mines off the mail route  '+down+' of 5';
        w.ratio=.4+.25*clamp(down/5);
        return down>=5;
      }},
    {text:'A moment of quiet',enter(w){w.say('mail.4');for(const u of w.quarry)if(u.alive)w.kill(u,'scuttle')},step:w=>w.since>4.5},
    {text:'Two strangers. Lock one and fire a missile',teach:'special',enter(w){
      // Whoever spent them on the mines still gets to learn this.
      const m=w.arms.find(a=>a.type==='missile');if(m)m.rounds=m.full;if(w.arms[w.arm]!==m)w.swap();
        w.say('mail.5');w.leader.brain=null;w.leader.turn=.28;w.leader.slot=-1;
        const p=w.f.pos,h=w.f.heading,at=V(p.x+Math.sin(h)*4200,max(p.y,w.ground(p.x,p.z)+500)+350,p.z-Math.cos(h)*4200);
        w.pair=w.squad(2,'jet',at.toArray(),{hdg:h+PI,hp:24,gap:160,speed:185,turn:.19});
      },
      step(w){
        const left=w.pair.filter(u=>u.alive).length;
        if(left===1){w.say('mail.6');w.text='One left'}
        w.ratio=.65+.35*(1-left/2);
        return left===0;
      }},
    {text:'Both down. Going home',enter(w){w.say('mail.7')},step:w=>w.since>3.5?'win':false}
  ],
  won:'The route is open. So is the war'
};

const door={
  id:'door',needs:['mail'],act:1,n:2,name:'Under the Door',weather:0,pay:450,pin:[21000,-9500],
  start:{pos:along(13400).toArray(),hdg:atan2(direction(13400).x,-direction(13400).z)*180/PI,speed:190,throttle:.6},
  hook:'Down the river gorge, under their radar, then bomb the dish at its mouth.',
  board:[{kind:'dish',at:[26500,-17500],size:3.2}],
  words:(s,r)=>!r.won?['lamp','The dish is still turning. I can hear it click on the radio all night.']:['tinder','Concrete is only slow water. You hit it well.'],
  brief:'Above the banks they see you. Between them you are only a noise.',
  waits:'Leave it and the dish gets a second battery.',
  new:'Stay low. Then one climb, one bomb',sight:5200,bombs:true,ease:.62,
  setup(w){
    const p=along(riverLength-250),dir=direction(riverLength-250);
    const spot=(ahead,side)=>[p.x+dir.x*ahead-dir.z*side,0,p.z+dir.z*ahead+dir.x*side];
    // The highest ground on either bank near the mouth carries the dish.
    let best=null;
    for(let x=-1500;x<=1500;x+=150)for(let z=-400;z<=1700;z+=150){
      const [u,,v]=spot(z,x),h=w.ground(u,v),slope=hypot(w.ground(u+30,v)-h,w.ground(u,v+30)-h);
      if(h<40||h>420||slope>16)continue;
      const score=h-slope*9-Math.abs(x)*.05;if(!best||score>best.score)best={score,pos:[u,0,v]};
    }
    w.dish=w.add('dish',{pos:best?.pos??spot(600,500),mark:false,hidden:true,onKill(){w.exposure=0}});
    const d=w.dish.pos,guard=(dx,dz,kind,o={})=>w.add(kind,{pos:[d.x+dx,0,d.z+dz],mark:false,hidden:true,...o});
    w.guards=[guard(260,120,'flak'),guard(-230,190,'battery',{launch:{range:3600,every:17}})];
    if(w.story.waited?.door)w.guards.push(guard(90,-280,'battery',{launch:{range:3600,every:15}}));
    // Posts on the bank: they only ever hear you late.
    for(const s of [18200,23400,28600]){const q=along(s),n=direction(s);w.add('flakTruck',{pos:[q.x-n.z*120,0,q.z+n.x*120],speed:0,brain:'still'})}
    w.seen=false;w.peak=0;
  },
  step(w,dt){
    if(!w.dish.alive||w.phase>1)return;
    const height=w.f.pos.y-passFloor(nearest(w.f.pos).station),high=height>250;
    w.radar=true;w.high=high;
    w.exposure=clamp(w.exposure+dt*(high?1/7:-.16));w.peak=max(w.peak,w.exposure);
    if(w.exposure>.35)w.say('door.2');
    if(w.exposure>=1&&!w.seen){
      w.seen=true;const p=w.f.pos,h=w.f.heading;
      w.squad(2,'jet',[p.x-Math.sin(h)*2600,p.y+700,p.z+Math.cos(h)*2600],{hdg:h,speed:215});
    }
    w.code=high?'RADAR':'MASKED';
  },
  phases:[
    {text:'Stay down between the banks',teach:'low',enter(w){w.say('door.1')},
      step(w){
        const s=nearest(w.f.pos).station;
        w.ratio=.6*clamp((s-13400)/(riverLength-15600));
        return s>riverLength-3000||w.dist(w.dish)<3300;
      }},
    {text:'Climb, and bomb the dish',teach:'bomb',enter(w){
        w.say('door.3');for(const u of [w.dish,...w.guards]){u.hidden=false;u.mark=true}
        w.dish.prime=900;w.radar=false;
      },
      step(w){w.ratio=.65+.2*(1-max(0,w.dish.hp)/w.dish.hpMax);return !w.dish.alive}},
    {text:'Get away low over the water',enter(w){
        w.radar=false;w.say('door.4');w.say('door.5');w.from=w.f.pos.clone();w.exit=0;
        const p=w.f.pos,h=w.f.heading;
        w.squad(2,'jet',[p.x-Math.sin(h)*3000,p.y+500,p.z+Math.cos(h)*3000],{hdg:h,missiles:1});
      },
      step(w,dt){
        const away=w.dist(w.dish),jets=count(w,u=>u.kind==='jet');
        w.text='Get away  '+max(0,(7-away/1000)).toFixed(1)+' km  or shoot them down';
        w.ratio=.85+.15*clamp(away/7000);
        if(away>7000||!jets){w.say('door.6');return w.since>3?'win':false}
      }}
  ],
  won:'They are blind in the east'
};

// Three slow ferries and everything that wants them.
const boats={
  id:'boats',needs:['mail'],act:1,n:3,name:'Slow Boats',weather:1,pay:350,pin:[-5000,20000],
  start:{pos:[-3600,320,13800],hdg:200,speed:180,throttle:.62},
  hook:'Three ferries full of people are crossing. Keep the torpedoes off them.',
  board:[{kind:'ferry',at:[-9000,24500],to:[-2200,11000],side:'blue',size:2.9},{kind:'boat',at:[-1500,35500],to:[-5600,21000],size:2.4},{kind:'torpedo',at:[-26000,20500],to:[-7600,19600],jet:true,size:2.8}],
  words:(s,r)=>!r.won?['lamp','I read the passenger lists out tonight. All of them. It took a while.']:r.extra?.ferries===3||r.war?.saved===3?['lamp','Eleven hundred people are eating all of my biscuits. I have never been so happy about biscuits.']:['ferry','We got most of them over. Most is a word I am going to hate for a while.'],
  brief:'Torpedo planes fly at wave height. Fast boats come from the south.',
  waits:'Leave them and they sail with one ferry already burning.',
  new:'Guard, don’t chase',tokens:1,ease:.8,
  setup(w){
    const names=['Ragna','Old Hanna','Seven Sisters'];
    w.ferries=names.map((name,i)=>w.add('ferry',{name,pos:[-5200+i*260-(i===1?230:0),0,19300+i*330],hdg:.42,hp:100,
      onKill(){w.say('boats.5',0)}}));
    if(w.story.waited?.boats){w.ferries[2].hp=55;w.ferries[2].burning=true}
  },
  step(w){
    const alive=w.ferries.filter(u=>u.alive).length;
    w.saved=alive;if(!alive)w.lose('All three ferries are gone');
  },
  phases:[
    {text:'Fast boats. Sink them before they reach the ferries',enter(w){
        w.say('boats.1');w.say('boats.2');
        w.wave=[0,1,2].map(i=>raider(w,[-7600+i*1300,0,24300+i*260]));
      },step:w=>wave(w,0,.3)},
    {text:'Torpedo planes at wave height',enter(w){
        w.say('boats.3');
        w.wave=[0,1,2].map(i=>bird(w,[-12500-i*240,0,22500+i*420],i));
      },step:w=>wave(w,.3,.6)},
    {text:'Both at once. Choose quickly',enter(w){
        w.say('boats.6');
        w.wave=[...[0,1].map(i=>raider(w,[-3600+i*1100,0,25600])),...[0,1,2].map(i=>bird(w,[-13200-i*260,0,17800+i*460],i)),
          ...w.squad(1,'jet',[-12500,900,20500],{hdg:PI/2,speed:190,optional:true})];
      },step:w=>wave(w,.6,1)},
    {text:'Inside the light',enter(w){w.say(w.saved===3?'boats.7':'boats.8')},step:w=>w.since>4?'win':false}
  ],
  finish(w){const n=w.ferries.filter(u=>u.alive).length;if(n)w.pay(n===3?'All three ferries':n===2?'Two ferries home':'One ferry home',n*130);return {ferries:n}},
  won:'The ferries are home'
};
function wave(w,from,to){
  const left=w.wave.filter(u=>u.alive&&!u.spent&&!u.optional).length,all=w.wave.filter(u=>!u.optional).length;
  w.ratio=from+(to-from)*(1-left/all);
  w.lively='Ferries '+w.ferries.filter(u=>u.alive).length+' of 3';
  return left===0&&w.since>6&&!w.units.some(u=>u.kind==='fish'&&u.alive);
}
const nearestShip=(w,u)=>w.ferries.filter(x=>x.alive).sort((a,b)=>a.pos.distanceToSquared(u.pos)-b.pos.distanceToSquared(u.pos))[0];
// A torpedo runs straight on at the height of the waves and can be shot.
function fish(w,u,target){
  const aim=target.pos.clone().addScaledVector(target.vel,u.pos.distanceTo(target.pos)/42).sub(u.pos);
  const hdg=atan2(aim.x,-aim.z);
  w.say('boats.4');w.play('splashDrone');
  const shot=w.add('boat',{kind:'fish',name:'Torpedo',model:'fish',pos:[u.pos.x+Math.sin(hdg)*30,0,u.pos.z-Math.cos(hdg)*30],hdg,hp:8,guns:[],pay:40,speed:42,box:[2.5,3,5],
    brain(t,dt){
      t.vel.copy(t.dir).multiplyScalar(t.speed);t.pos.addScaledVector(t.vel,dt);t.ran=(t.ran??0)+t.speed*dt;
      for(const s of w.units)if(s.side==='blue'&&s.sea&&s.alive){
        const dx=t.pos.x-s.pos.x,dz=t.pos.z-s.pos.z,c=Math.cos(s.hdg),n=Math.sin(s.hdg);
        if(Math.abs(dx*c+dz*n)<s.box[0]+3&&Math.abs(-dx*n+dz*c)<s.box[2]+3){
          t.alive=false;t.gone=true;w.boom(t.pos.clone().setY(3),'ship',.9);s.burning=true;w.damage(s,52,null,'them');return;
        }
      }
      if(t.ran>2600)t.gone=true,t.alive=false;
    }});
  shot.kind='fish';
}
function raider(w,at){
  return w.add('boat',{pos:at,hdg:0,brain(u,dt){
    const t=nearestShip(w,u);if(!t)return w.brains.sail(u,dt);
    const r=u.pos.distanceTo(t.pos);
    u.goal=r>900&&!u.fired?t.pos:V(u.pos.x+Math.sin(u.hdg+.9)*900,0,u.pos.z-Math.cos(u.hdg+.9)*900);u.rate=.3;
    if(r<1000&&!u.fired){u.fired=w.time;fish(w,u,t)}
    // It turns away, loads again and comes back.
    if(u.fired&&w.time-u.fired>26)u.fired=0;
    w.brains.sail(u,dt);
  }});
}
function bird(w,at,i){
  const u=w.add('torpedo',{pos:[at[0],44,at[2]],hdg:PI/2,brain(u,dt){
    const t=nearestShip(w,u);
    if(!t||u.fired){
      u.out??=V(u.pos.x+u.dir.x*9000,500,u.pos.z+u.dir.z*9000-3000);
      w.steer(u,u.out,dt,u.speed*1.1,40);
      if(w.time-u.fired>9){u.spent=true;if(w.time-u.fired>40)u.gone=true,u.alive=false}
      return;
    }
    const aim=V(t.pos.x,40+Math.sin(w.time+i)*4,t.pos.z);
    w.steer(u,aim,dt,u.speed,30);
    if(hypot(t.pos.x-u.pos.x,t.pos.z-u.pos.z)<820&&aim.sub(u.pos).normalize().dot(u.dir)>.95){u.fired=w.time;u.empty=true;fish(w,u,t)}
  }});
  return u;
}

export const flights=[mail,door,boats];
export const flightById=id=>flights.find(f=>f.id===id);
