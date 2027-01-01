// The rules of the winter war, without a single picture in them: who is where,
// who shoots at whom, what breaks. war-view.js draws it, war-hud.js marks it,
// tools/war-bot.mjs plays it in seconds. Distances in metres, +Y up, north -Z.
import * as T from './three.module.js';
import {clamp,damp,position,RAD} from './flight.js';

const {sin,cos,abs,min,max,hypot,atan2,PI}=Math;
export const WAR=13;
const V=()=>position(0,0,0);
const a=V(),b=V(),c=V(),d=V(),aim=V(),q=new T.Quaternion(),e=new T.Euler(0,0,0,'YXZ');
const north=position(0,0,-1);

// box: half extents of what a round can hit. turn: radians per second.
export const kinds={
  jet:{name:'Fighter',air:1,hp:30,box:[6,2.4,7.5],speed:205,turn:.25,pay:60},
  ace:{name:'Red fin',air:1,hp:70,box:[6,2.4,7.5],speed:225,turn:.3,pay:180},
  bomber:{name:'Bomber',air:1,hp:150,box:[23,3.4,13],speed:118,turn:.05,pay:170,
    guns:[{at:[0,4,10],range:1000,rate:5,dmg:2.1,spread:.024}]},
  torpedo:{name:'Torpedo plane',air:1,hp:48,box:[10,3,8],speed:98,turn:.14,pay:90},
  gunship:{name:'Grey Anna',air:1,hp:520,box:[36,7,26],speed:82,turn:.05,pay:900},
  fortress:{name:'The Cathedral',air:1,hp:1500,box:[200,18,120],speed:60,turn:.01,pay:2200},
  mine:{name:'Mine',air:1,hp:8,box:[4,4,4],speed:0,pay:20},
  ferry:{name:'Ferry',sea:1,hp:100,box:[6.5,11,32],speed:9,side:'blue'},
  boat:{name:'Fast boat',sea:1,hp:36,box:[3.6,5,13],speed:24,pay:70,
    guns:[{at:[0,4,-6],range:1100,rate:5,dmg:1.8,spread:.022}]},
  frigate:{name:'Frigate',sea:1,hp:330,box:[8,13,64],speed:10,pay:320,
    guns:[{part:'gun0',range:2000,rate:.8,flak:1},{part:'gun1',range:1400,rate:5,dmg:2,spread:.02}]},
  freighter:{name:'Freighter',sea:1,hp:210,box:[11,13,75],speed:8,pay:220},
  flagship:{name:'Meridian',sea:1,hp:900,box:[18,24,132],speed:0,pay:2500},
  submarine:{name:'Submarine',sea:1,hp:220,box:[6,8,48],speed:0,pay:420},
  truck:{name:'Lorry',ground:1,hp:14,box:[1.9,2.6,4.4],speed:13,pay:35},
  flakTruck:{name:'Flak lorry',ground:1,hp:24,box:[2.1,2.8,4.6],speed:13,pay:70,
    guns:[{part:'gun',range:1100,rate:3,dmg:1.3,spread:.03}]},
  dish:{name:'Radar',ground:1,hp:150,box:[13,19,13],pay:420},
  battery:{name:'Missile battery',ground:1,hp:46,box:[5,4,5],pay:130,launch:{range:4200,every:15}},
  flak:{name:'Flak',ground:1,hp:34,box:[4,3.4,4],model:'battery',pay:80,guns:[{at:[0,3,0],range:1900,rate:.9,flak:1}]},
  searchlight:{name:'Searchlight',ground:1,hp:16,box:[3,4,3],pay:30},
  fuelTank:{name:'Fuel tank',ground:1,hp:70,box:[18,11,18],pay:150},
  bridge:{name:'Bridge',ground:1,hp:190,box:[65,9,7],pay:300},
  helicopter:{name:'Rescue',air:1,hp:80,box:[4,4,10],speed:46,turn:.3,side:'blue'},
  raft:{name:'Raft',sea:1,hp:60,box:[3,3,3],speed:0,side:'blue'},
  lighthouse:{name:'Light',ground:1,hp:260,box:[7,18,7],side:'blue'},
  shelf:{name:'Snow shelf',ground:1,hp:60,box:[34,12,34],pay:40},
  drift:{name:'Drift',ground:1,hp:1,box:[40,8,26]},
  spot:{name:'Dark water',sea:1,hp:1,box:[60,4,60],model:''},
  fieldGun:{name:'Field gun',ground:1,hp:70,box:[5,3.5,5],side:'blue',guns:[{part:'gun',range:1900,rate:6,dmg:3,spread:.016}]}
};
// What hangs under the wings. Every one is carried again on the next flight.
export const arms={
  swift:{name:'K-2 Swift',type:'missile',rounds:4,dmg:62,speed:660,turn:1.9,range:3400,lock:.75,model:'missileLite',sea:.5},
  ember:{name:'T-12 Ember',type:'missile',rounds:5,dmg:84,speed:690,turn:1.55,range:5200,lock:.8,model:'missile',sea:.6},
  longreach:{name:'V-6 Longreach',type:'missile',rounds:6,dmg:140,speed:820,turn:1.35,range:8200,lock:.9,model:'missileHeavy',sea:.8},
  rockets:{name:'P-6 rockets',type:'rocket',rounds:24,salvo:4,dmg:26,speed:620,range:2100,blast:16,model:'rocketPod'},
  light:{name:'B-125',type:'bomb',rounds:6,dmg:120,blast:42,reach:130,model:'bombLite'},
  guided:{name:'T-47',type:'bomb',rounds:4,dmg:230,blast:50,reach:340,model:'bomb'},
  heavy:{name:'B-455',type:'bomb',rounds:4,dmg:420,blast:86,reach:110,model:'bombHeavy'},
  giant:{name:'B-910',type:'bomb',rounds:2,dmg:900,blast:130,reach:130,model:'bombXL'},
  // Never for sale: what the last flight hangs under the wing.
  lantern:{name:'Lanterns',type:'bomb',rounds:12,dmg:0,blast:1,reach:190,model:'bombLite',lantern:1}
};
const noise=seed=>()=>{seed=seed+0x6d2b79f5|0;let t=Math.imul(seed^seed>>>15,1|seed);t=t+Math.imul(t^t>>>7,61|t)^t;return ((t^t>>>14)>>>0)/4294967296};
export const pose=(u,pitch=0,hdg=0,bank=0)=>u.rot.setFromEuler(e.set(pitch,-hdg,-bank,'YXZ'));

// Chasing something at wave height is no fun when the waves win. In the last
// second before the ground the jet helps to pull; everything else is the pilot's.
export function cushion(f,u,ground){
  if(f.grounded||f.settling||f.gearTarget||f.crashed||abs(f.bank)>1.5)return u;
  let help=0;
  for(const t of [.5,1,1.5]){
    const r=f.speed*t,h=f.pos.y+f.forward.y*r-max(0,ground(f.pos.x+f.forward.x*r,f.pos.z+f.forward.z*r));
    help=max(help,clamp((26-h)/30)*(1.25-t*.35));
  }
  return help>.02?{...u,pitch:max(u.pitch||0,min(1,help*1.5)),roll:(u.roll||0)*(1-.5*help)-f.bank*.5*help}:u;
}
// fit: {arms:['swift','light'],hull,cool,flares,lock,pay,extra,blast,touch} from campaign.js
export function createWar(flight,f,ground,play,fit={},story={},seed=7){
  const random=noise(seed),range=(lo,hi)=>lo+(hi-lo)*random();
  const w={id:WAR,war:true,flight,name:flight.name,text:'',ratio:0,weather:flight.weather??0,story,fit,
    units:[],rounds:[],stores:[],puffs:[],smoke:[],impacts:[],flares:[],lights:[],guide:null,said:new Set(),queue:[],
    time:0,phase:0,since:0,random,range,ground,play,f,
    hullMax:fit.hull??100,hull:fit.hull??100,hurtAt:-9,heat:0,hot:false,heard:true,firing:false,tokens:flight.tokens??2,
    arms:(fit.arms??['swift']).map(id=>({id,...arms[id],rounds:Math.round(arms[id].rounds*(arms[id].type==='bomb'?fit.bombs??1:1)),full:0})),arm:0,
    aim:0,mark:null,lead:null,inGun:false,threat:0,incoming:null,flaresLeft:fit.flares??3,
    earned:[],kills:0,hits:0,fired:0,done:false,
    networkFrame:{actors:[]},playerId:'you',team:'blue',button:'',ready:false,until:0,transmission:'',
    // fields other parts of the game read on every mission
    shots:0,rockets:[],blast:null,blastAge:Infinity,exposure:0,path:[],index:0,lastAlert:-9};
  for(const s of w.arms)s.full=s.rounds;
  w.lantern=arms.lantern;let serial=0;

  w.add=(kind,o={})=>{
    const k=kinds[kind],u={id:kind+serial++,kind,name:k.name,model:k.model??kind,side:k.side??'red',
      air:k.air,sea:k.sea,ground:k.ground,hp:k.hp,box:k.box,speed:k.speed??0,turn:k.turn??0,pay:k.pay??0,launch:k.launch,
      pos:V(),vel:V(),dir:position(0,0,-1),rot:new T.Quaternion(),bank:0,alive:true,gone:false,mark:true,born:w.time,
      hitAt:-9,coolAt:0,mode:'hunt',modeAt:0,jink:random()*9,fade:0,...o};
    if(Array.isArray(o.pos)){
      u.pos=position(...o.pos);
      if(u.ground&&!o.fixed)u.pos.y=ground(u.pos.x,u.pos.z);
      if(u.sea)u.pos.y=0;
      if(u.air&&o.agl!=null)u.pos.y=max(0,ground(u.pos.x,u.pos.z))+o.agl;
    }
    u.hp=u.hpMax=(o.hp??k.hp)*(u.side==='red'&&!o.hp?w.flight.tough??1:1);
    u.guns=(o.guns??k.guns??[]).map(g=>({...g,at:g.at?position(...g.at):null,next:random()*2,burst:0}));
    if(o.parts)u.parts=Object.fromEntries(Object.entries(o.parts).map(([n,p])=>[n,{name:n,alive:true,hp:p.hp,hpMax:p.hp,r:p.r,at:position(...p.at),shut:!!p.shut,pay:p.pay??80,label:p.label??''}]));
    u.hdg=o.hdg??atan2(u.dir.x,-u.dir.z);
    u.dir.set(sin(u.hdg),0,-cos(u.hdg));pose(u,0,u.hdg);
    w.units.push(u);return u;
  };
  w.squad=(n,kind,at,o={})=>Array.from({length:n},(_,i)=>{
    const s=(i%2?1:-1)*Math.ceil(i/2),hdg=o.hdg??0,gap=o.gap??70,back=o.back??45;
    return w.add(kind,{...o,pos:[at[0]+cos(hdg)*s*gap-sin(hdg)*abs(s)*back,at[1]+range(-8,8),at[2]+sin(hdg)*s*gap+cos(hdg)*abs(s)*back]});
  });
  w.foes=(filter=()=>true)=>w.units.filter(u=>u.side==='red'&&u.alive&&filter(u));
  w.friends=(filter=()=>true)=>w.units.filter(u=>u.side==='blue'&&u.alive&&filter(u));
  w.partAt=(u,p,out=V())=>out.copy(p.at).applyQuaternion(u.rot).add(u.pos);
  w.dist=u=>f.pos.distanceTo(u.pos??u);
  // One radio voice at a time. A line is said once, however often it's asked for.
  w.say=(id,gap=.5)=>{if(!w.said.has(id)){w.said.add(id);w.queue.push({id,gap})}};
  w.pay=(what,crowns)=>{crowns=Math.round(crowns*(fit.pay??1)/5)*5;if(crowns)w.earned.push([what,crowns]);return crowns};
  w.go=n=>{const p=flight.phases[n];w.phase=n;w.since=0;w.text=p?.text??'';w.teach=p?.teach??null;p?.enter?.(w)};
  w.pose=pose;
  w.win=()=>{if(!w.won&&!w.lost){w.won=true;w.wonAt=w.time;w.text=flight.won??'Done. Well flown';w.ratio=1;play('complete')}};
  w.lose=why=>{if(!w.won&&!w.lost){w.lost=why;w.lostAt=w.time;w.text=why}};
  w.boom=(pos,kind='air',scale=1)=>w.impacts.push({pos:pos.clone(),kind,sea:kind==='water'||kind==='ship',hostile:kind==='air',serial:serial++,time:f.time,scale,store:'bomb'});
  const puff=w.puff=(pos,kind,size=1,vel=null)=>{w.puffs.push({pos:pos.clone(),kind,size,vel:vel?.clone(),time:w.time});if(w.puffs.length>260)w.puffs.shift()};

  // Damage
  w.hurt=(dmg,from)=>{
    if(w.won||w.lost||f.crashed||w.safe)return;
    w.hull=max(0,w.hull-dmg*(flight.ease??1));w.hurtAt=w.time;w.hurtBy=from;
    if(dmg>1)play('scrape2');
    if(!w.hull)w.down=true;
    else if(w.hull<w.hullMax*.28)w.say('any.low');else if(w.hull<w.hullMax*.58)w.say('any.hurt');
  };
  w.kill=(u,by)=>{
    if(!u.alive)return;
    u.alive=false;u.deadAt=w.time;u.hp=0;u.by=by;
    if(by==='you'){
      w.kills++;if(u.pay)w.pay(u.name,u.pay);
      w.lastKill={name:u.name,time:w.time};
    }
    const size=min(2.4,.6+hypot(...u.box)/40);
    if(u.air){
      w.boom(u.pos,'air',size);
      u.fall=u.kind==='mine'||random()<.35&&u.box[0]<12?0:1;
      if(!u.fall)u.gone=true;
      u.spin=range(-2.4,2.4);
    }else w.boom(u.pos.clone().setY(u.pos.y+u.box[1]*.6),u.sea?'ship':'ground',size);
    u.onKill?.(w,u);flight.killed?.(w,u);
  };
  w.damage=(u,dmg,part,by='you',at=u.pos)=>{
    if(!u.alive)return;
    if(part){
      if(!part.alive||part.shut)return;
      part.hp-=dmg;part.hitAt=w.time;
      if(part.hp<=0){
        part.alive=false;w.boom(w.partAt(u,part,c),'air',.8+part.r/20);
        if(by==='you')w.pay(part.label||u.name,part.pay);
        u.onPart?.(w,u,part);
      }
      return;
    }
    if(u.parts&&!u.soft)dmg*=.04;
    u.hp-=dmg;u.hitAt=w.time;u.hitBy=by;
    if(u.hp<=0)w.kill(u,by);
  };
  // Segment p→p+v against the hull, in the hull's own frame. Returns 0..1 or null.
  function through(u,p,v,pad){
    q.copy(u.rot).invert();
    const s=a.subVectors(p,u.pos).applyQuaternion(q),t=b.copy(v).applyQuaternion(q);
    let lo=0,hi=1;
    for(const [i,k] of [[0,'x'],[1,'y'],[2,'z']]){
      const h=u.box[i]+pad,o=s[k]-(u.sea&&k==='y'?u.box[1]*.5:0),r=t[k];
      if(abs(r)<1e-6){if(abs(o)>h)return null;continue}
      const n=(-h-o)/r,m=(h-o)/r;
      lo=max(lo,min(n,m));hi=min(hi,max(n,m));
      if(lo>hi)return null;
    }
    return lo;
  }
  function near(p,v,point,r){
    const t=clamp(a.subVectors(point,p).dot(v)/max(1e-6,v.lengthSq()));
    return b.copy(p).addScaledVector(v,t).distanceToSquared(point)<r*r?t:null;
  }
  // First thing of the other side on this stretch of air.
  function struck(shot,step,pad){
    let best=null,when=2;
    for(const u of w.units){
      if(!u.alive||u.side===shot.side||u.shielded)continue;
      const reach=hypot(...u.box)+pad+step.length()+30;
      if(u.pos.distanceToSquared(shot.pos)>reach*reach)continue;
      const rel=d.copy(step);
      if(u.parts)for(const p of Object.values(u.parts)){
        if(!p.alive||p.shut)continue;
        const t=near(shot.pos,rel,w.partAt(u,p,c),p.r+pad*.6);
        if(t!=null&&t-.02<when){when=t-.02;best={u,part:p,t}}
      }
      const t=through(u,shot.pos,rel,pad);
      if(t!=null&&t<when){
        when=t;best={u,part:null,t};
        // The hull is hollow where something on it was aimed at.
        if(u.parts){
          const long=V().copy(rel).setLength(hypot(...u.box)*2);let close=Infinity;
          for(const p of Object.values(u.parts)){
            if(!p.alive||p.shut)continue;
            const k=near(shot.pos,long,w.partAt(u,p,c),p.r+pad*.6);
            if(k!=null&&k<close){close=k;best={u,part:p,t}}
          }
        }
      }
    }
    return best;
  }
  w.splash=(pos,dmg,radius,by='you')=>{
    for(const u of [...w.units]){
      if(!u.alive||u.side==='blue'&&by==='you')continue;
      // Distance to the hull's box, not to its middle: a bomb at the bow counts.
      a.subVectors(pos,u.pos).applyQuaternion(q.copy(u.rot).invert());
      const gap=hypot(max(0,abs(a.x)-u.box[0]),max(0,abs(a.y)-u.box[1]*1.6),max(0,abs(a.z)-u.box[2]));
      if(u.parts)for(const p of Object.values(u.parts)){
        const r=w.partAt(u,p,c).distanceTo(pos)-p.r;
        if(p.alive&&!p.shut&&r<radius)w.damage(u,dmg*clamp(1.15-max(0,r)/radius),p,by);
      }
      if(gap<radius)w.damage(u,dmg*clamp(1.15-gap/radius),null,by);
    }
  };
  // Where to point so a round of this speed meets the target.
  const intercept=w.intercept=(from,own,target,vel,speed,out=V())=>{
    let t=0;
    for(let i=0;i<4;i++)t=out.copy(vel).sub(own).multiplyScalar(t).add(target).distanceTo(from)/speed;
    return out.copy(vel).sub(own).multiplyScalar(t).add(target);
  };

  // The pilot's own guns and stores
  const gunSpeed=1000,still=V();
  function candidates(list){
    for(const u of w.units){
      if(!u.alive||u.side!=='red'||u.shielded||u.hidden)continue;
      if(u.parts&&!u.soft){for(const p of Object.values(u.parts))if(p.alive&&!p.shut)list.push({u,part:p,pos:w.partAt(u,p)})}
      else list.push({u,part:null,pos:u.sea?u.pos.clone().setY(u.box[1]*.45):u.ground?u.pos.clone().setY(u.pos.y+u.box[1]*.5):u.pos});
    }
    return list;
  }
  function choose(dt){
    const list=candidates([]);w.list=list;
    const reach=flight.sight??9000;
    let best=null,score=Infinity;
    for(const t of list){
      const r=a.subVectors(t.pos,f.pos).length(),off=Math.acos(clamp(a.dot(f.forward)/r,-1,1));
      t.range=r;t.off=off;
      if(r>reach)continue;
      const same=w.mark&&w.mark.u===t.u&&w.mark.part===t.part;
      const s=off*(off>1.2?2600:1900)+r*.55-(same?520:0)-(t.u.prime??0);
      if(s<score){score=s;best=t}
    }
    if(w.switchTarget){
      w.switchTarget=false;w.pin=null;
      const order=list.filter(t=>t.range<reach&&t.off<1.5).sort((x,y)=>x.off-y.off);
      const i=order.findIndex(t=>t.u===w.mark?.u&&t.part===w.mark?.part);
      if(order.length){best=order[(i+1)%order.length];w.pin={u:best.u,part:best.part,until:w.time+9}}
    }
    if(w.pin){
      const held=list.find(t=>t.u===w.pin.u&&t.part===w.pin.part);
      if(held&&w.time<w.pin.until)best=held;else w.pin=null;
    }
    if(best?.u!==w.mark?.u||best?.part!==w.mark?.part)w.aim=0;
    w.mark=best;
  }
  const own=V();
  function guns(dt,u){
    own.copy(f.forward).multiplyScalar(f.speed);
    w.lead=null;w.inGun=false;
    let guide=null,tight=fit.touch?.125:.085;
    for(const t of w.list??[]){
      if(t.range>1900||t.off>.5)continue;
      const p=intercept(f.pos,own,t.pos,t.u.vel,gunSpeed,V()),off=a.subVectors(p,f.pos).angleTo(f.forward);
      if(t===w.mark)w.lead=p;
      const wide=tight+min(.06,hypot(t.u.box[0],t.u.box[1])*.35/t.range);
      if(off<wide&&off<(guide?.off??9))guide={off,p,t};
    }
    w.inGun=!!guide&&guide.t.range<1500;
    const want=!!u.fireHeld&&!f.grounded&&!f.crashed&&!w.hot&&!w.lost&&!w.hold;
    w.firing=want;
    w.heat=clamp(w.heat+dt*(want?.235*(fit.cool??1):w.hot?-.42:-.5));
    if(w.heat>=1){w.hot=true;play('gunHot')}
    if(w.hot&&w.heat<.25)w.hot=false;
    if(!want){w.gunClock=0;return}
    w.gunClock=(w.gunClock??0)+dt;
    while(w.gunClock>0){
      w.gunClock-=1/22;
      const side=w.fired++%2?1:-1,pos=position(side*1.15,-.1,-4.5).applyQuaternion(f.rot).add(f.pos);
      const dir=guide?V().subVectors(guide.p,pos).normalize():f.forward.clone();
      dir.x+=range(-.0032,.0032);dir.y+=range(-.0032,.0032);dir.z+=range(-.0032,.0032);dir.normalize();
      w.rounds.push({pos,vel:dir.multiplyScalar(gunSpeed).add(own),side:'blue',by:'you',dmg:4.2*(fit.gun??1),age:0,life:1.9});
    }
    play('cannon');
  }
  // Same falling curve for the mark on the glass and for the bomb itself.
  function fall(pos,vel,dt){vel.y-=9.81*dt;vel.multiplyScalar(1-.018*dt);pos.addScaledVector(vel,dt)}
  function predict(){
    const p=c.copy(f.pos),v=d.copy(f.forward).multiplyScalar(f.speed);v.y-=4;
    for(let t=0;t<16;t+=.08){
      fall(p,v,.08);
      const h=max(0,ground(p.x,p.z));
      if(p.y<=h)return {point:p.clone().setY(h),time:t,range:hypot(p.x-f.pos.x,p.z-f.pos.z)};
    }
    return null;
  }
  function store(dt){
    const s=w.arms[w.arm];w.ready=false;w.fallsAt=null;w.onMark=false;
    if(!s)return;
    const t=w.mark;
    if(s.type==='missile'){
      const ok=t&&!t.u.cold&&t.range<s.range&&t.range>220&&t.off<.3&&s.rounds>0;
      const before=w.aim;
      w.aim=clamp(w.aim+dt*(ok?(fit.lock??1)/s.lock:-2));
      if(before<1&&w.aim>=1)play('locked');
      w.ready=w.aim>=1&&ok;
    }else if(s.type==='rocket'){
      w.aim=0;w.ready=!!t&&t.range<s.range&&t.off<.14;
    }else{
      w.aim=0;w.fallsAt=predict();
      if(w.fallsAt&&w.list)for(const t of w.list){
        if(t.u.air)continue;
        const r=hypot(t.pos.x-w.fallsAt.point.x,t.pos.z-w.fallsAt.point.z);
        if(r<s.reach+max(t.u.box[0],t.u.box[2])*.5){w.ready=w.onMark=true}
      }
    }
    if(w.action){
      w.action=false;
      if(f.grounded||f.crashed||w.hold||w.lost)return;
      if(s.rounds<=0){play('empty');w.emptyAt=w.time;return}
      if((w.storeAt??-9)>w.time-.28)return;
      if(s.type==='missile'&&!w.ready){w.waitAt=w.time;play('empty');return}
      w.storeAt=w.time;
      const n=min(s.salvo??1,s.rounds);s.rounds-=n;
      for(let i=0;i<n;i++){
        const side=(s.rounds+i)%2?1:-1,pos=position(side*3.5,-.6,1).applyQuaternion(f.rot).add(f.pos);
        const vel=f.forward.clone().multiplyScalar(f.speed);
        if(s.type==='bomb'){vel.addScaledVector(f.up,-4);w.stores.push({pos,vel,arm:s,side:'blue',by:'you',age:0,rot:f.rot.clone(),guide:w.fallsAt?steerTo(s):null})}
        else{
          const dir=f.forward.clone();
          if(s.type==='rocket'){
            if(t&&t.off<.14)dir.copy(intercept(f.pos,still,t.pos,t.u.vel,s.speed+f.speed*.5,aim)).sub(f.pos).normalize();
            dir.x+=range(-.012,.012);dir.y+=range(-.009,.009);dir.z+=range(-.012,.012);dir.normalize();
          }
          w.stores.push({pos,vel,dir,speed:f.speed,arm:s,side:'blue',by:'you',age:-i*.07,rot:f.rot.clone(),target:s.type==='missile'?t.u:null,part:t?.part});
        }
      }
      if(s.type==='missile')w.aim=0;
      play(s.type==='bomb'?'storeRelease':'missile');
    }
  }
  function steerTo(s){
    let best=null,gap=s.reach+60;
    for(const t of w.list)if(!t.u.air){const r=hypot(t.pos.x-w.fallsAt.point.x,t.pos.z-w.fallsAt.point.z);if(r<gap){gap=r;best=t.u}}
    return best;
  }
  const step=V();
  function flyStores(dt){
    for(const s of w.stores){
      s.age+=dt;if(s.age<0){s.pos.copy(f.pos).addScaledVector(f.up,-1);continue}
      let end=false;
      if(s.arm.type==='bomb'){
        if(s.guide?.alive){
          // A guided bomb slides onto its mark, it never flies there by itself.
          a.subVectors(s.guide.pos,s.pos);const left=max(.5,a.y<0?-a.y/max(20,-s.vel.y):1);
          s.vel.x+=clamp((a.x/left-s.vel.x),-60,60)*dt*1.8;s.vel.z+=clamp((a.z/left-s.vel.z),-60,60)*dt*1.8;
        }
        step.copy(s.pos);fall(s.pos,s.vel,dt);step.subVectors(s.pos,step);
        s.rot.setFromUnitVectors(north,a.copy(s.vel).normalize());
        const h=max(0,ground(s.pos.x,s.pos.z)),hit=struck({pos:a.copy(s.pos).sub(step).clone(),side:s.side},step,2);
        if((hit||s.pos.y<=h)&&s.arm.lantern){end=true;s.pos.y=h;flight.landed?.(w,s.pos.clone())}
        else if(hit||s.pos.y<=h){
          end=true;if(!hit)s.pos.y=h;
          w.boom(s.pos,hit?hit.u.sea?'ship':hit.u.air?'air':'ground':h>0?'ground':'water',.9+s.arm.blast/80);
          const before=w.kills;
          if(hit)w.damage(hit.u,s.arm.dmg*.5,hit.part,s.by);
          w.splash(s.pos,s.arm.dmg*(fit.power??1),s.arm.blast*(fit.blast??1),s.by);
          w.lastBomb={time:w.time,good:!!hit||w.kills>before};
        }
      }else{
        const top=s.arm.speed;s.speed+=(top-s.speed)*(1-Math.exp(-dt*2.2));
        const t=s.target;
        if(t?.alive&&!s.fooled){
          const p=s.part?.alive?w.partAt(t,s.part,c):c.copy(t.pos);
          intercept(s.pos,still,p,t.vel??still,s.speed,aim).sub(s.pos);
          const miss=aim.angleTo(s.dir);
          if(miss>1.9&&s.age>1)s.target=null;
          else s.dir.lerp(aim.normalize(),min(1,s.arm.turn*dt/max(.001,miss))).normalize();
        }
        step.copy(s.dir).multiplyScalar(s.speed*dt);
        s.rot.setFromUnitVectors(north,s.dir);
        const hit=s.side==='blue'?struck(s,step,s.arm.type==='rocket'?4:7):null;
        if(s.side==='red'){
          const t=s.target===f||s.target==='you';
          if(t||s.target===null){}
        }
        s.pos.add(step);
        const h=max(0,ground(s.pos.x,s.pos.z));
        if(hit){
          end=true;s.pos.addScaledVector(step,hit.t-1);
          puff(s.pos,'flash',2);play('farHit',w.dist(s.pos));
          w.damage(hit.u,s.arm.dmg*(hit.u.sea||hit.u.ground?s.arm.sea??1:1),hit.part,s.by);
          if(s.arm.blast)w.splash(s.pos,s.arm.dmg*.6,s.arm.blast,s.by);
        }else if(s.pos.y<=h){
          end=true;puff(s.pos.setY(h+1),h>0?'dirt':'spray',s.arm.blast?1.6:1.2);
          if(s.arm.blast)w.splash(s.pos,s.arm.dmg*.8,s.arm.blast,s.by);
        }else if(s.age>9)end=true;
      }
      s.end=end;
    }
    if(w.stores.some(s=>s.end))w.stores=w.stores.filter(s=>!s.end);
  }
  // Missiles at us. They can be fooled with a flare or out-turned with a hard break.
  w.launchAt=(from,pos,speed=520)=>{
    w.stores.push({pos:pos.clone(),vel:V(),dir:V().subVectors(f.pos,pos).normalize(),speed:170,side:'red',age:0,rot:new T.Quaternion(),
      target:{alive:true,pos:f.pos,get vel(){return own}},hunts:true,arm:{type:'missile',speed,turn:.62,dmg:34,model:'missile'}});
    play('alert');if(!w.queue.length)w.say('any.miss');
  };
  function hunted(dt){
    w.incoming=null;let closest=Infinity;
    for(const s of w.stores){
      if(!s.hunts)continue;
      const r=s.pos.distanceTo(f.pos);
      if(!s.fooled&&r<closest){closest=r;w.incoming=s;s.range=r}
      if(r<26&&!s.fooled){s.end=true;w.boom(s.pos,'air',.7);w.hurt(s.arm.dmg,s.pos.clone())}
      if(!s.fooled&&s.age>.6&&a.subVectors(f.pos,s.pos).dot(s.dir)<0){s.fooled=true;w.dodged=(w.dodged??0)+1}
      if(s.fooled&&s.age>6)s.end=true;
    }
    w.stores=w.stores.filter(s=>!s.end);
    const s=w.incoming,hard=abs(f.g)>4.2;
    if(s&&closest<1700&&hard&&w.flaresLeft>0&&w.time-(w.flareAt??-9)>1.6){
      w.flareAt=w.time;w.flaresLeft--;
      w.flares=[...w.flares.slice(-3),{time:f.time,pos:f.pos.clone(),vel:own.clone(),forward:f.forward.clone(),right:f.right.clone(),up:f.up.clone(),serial:w.dodged??0}];
      s.fooled=true;w.dodged=(w.dodged??0)+1;w.flareNote=w.time;
    }
    if(s&&closest<900&&abs(f.g)>6)s.arm={...s.arm,turn:.3};
  }
  function flyRounds(dt){
    for(const r of w.rounds){
      r.age+=dt;step.copy(r.vel).multiplyScalar(dt);
      if(r.fuse!=null){
        r.pos.add(step);r.fuse-=dt;
        if(r.fuse<=0){
          r.end=true;puff(r.pos,'flak',1);
          const gap=r.pos.distanceTo(f.pos);
          if(r.side==='red'&&gap<48)w.hurt(9*clamp(1.15-gap/48),r.pos.clone());
          play('flak',gap);
        }
        continue;
      }
      if(r.side==='blue'||r.at){
        const hit=struck(r,step,r.by==='you'?3.2+min(5,r.age*4):2);
        if(hit){
          r.end=true;r.pos.addScaledVector(step,hit.t);
          puff(r.pos,hit.part||!hit.u.parts||hit.u.soft?'spark':'clang',1);
          w.damage(hit.u,r.dmg,hit.part,r.by);
          if(r.by==='you'){w.hits++;w.hitAt=w.time;play('tick')}
          continue;
        }
      }
      if(r.side==='red'&&!f.crashed){
        const t=near(r.pos,d.copy(step).addScaledVector(own,-dt),f.pos,6.5);
        if(t!=null){r.end=true;puff(f.pos,'spark',1,own);w.hurt(r.dmg,r.from?.clone());continue}
      }
      r.pos.add(step);
      const h=max(0,ground(r.pos.x,r.pos.z));
      if(r.pos.y<h){r.end=true;if(r.by==='you'||random()<.3)puff(r.pos.setY(h+.5),h>0?'dirt':'spray',.45)}
      else if(r.age>r.life)r.end=true;
    }
    w.rounds=w.rounds.filter(r=>!r.end);
  }
  function shoot(u,g,from,target,vel,you){
    const speed=g.flak?620:820;
    intercept(from,still,target,vel,speed,aim);
    if(g.flak){
      const r=range(14,78)*(flight.ease??1>0?1:1);a.set(range(-1,1),range(-1,1),range(-1,1)).normalize().multiplyScalar(r);aim.add(a);
      const dir=V().subVectors(aim,from),far=dir.length();
      w.rounds.push({pos:from.clone(),vel:dir.multiplyScalar(speed/far),side:u.side,age:0,life:9,fuse:far/speed,from:from.clone()});
    }else{
      const s=g.spread??.02,dir=V().subVectors(aim,from).normalize();
      dir.x+=range(-s,s);dir.y+=range(-s,s);dir.z+=range(-s,s);dir.normalize();
      w.rounds.push({pos:from.clone(),vel:dir.multiplyScalar(speed),side:u.side,by:u.id,at:!you,dmg:g.dmg,age:0,life:(g.range*1.25)/speed,from:from.clone()});
    }
    u.shotAt=w.time;
  }
  function gunners(u,dt){
    for(const g of u.guns){
      const part=g.part&&u.parts?.[g.part];
      if(g.part&&u.parts&&!part?.alive)continue;
      const from=part?w.partAt(u,part,V()):g.at?V().copy(g.at).applyQuaternion(u.rot).add(u.pos):V().copy(u.pos).setY(u.pos.y+u.box[1]);
      let target=null,vel=null,you=false,best=g.range;
      if(u.side==='red'&&!f.crashed&&!w.won){const r=from.distanceTo(f.pos);if(r<best){best=r;target=f.pos;vel=own;you=true}}
      for(const t of w.units)if(t.alive&&t.side!==u.side&&!t.hidden&&(u.side==='blue'?t.air:g.any)){const r=from.distanceTo(t.pos);if(r<best){best=r;target=t.pos;vel=t.vel;you=false}}
      if(!target)continue;
      if(u.side==='blue'&&g.lit&&!w.lit?.(target))continue;
      g.next-=dt;
      if(g.next>0)continue;
      if(!g.burst)g.burst=g.flak?1:Math.round(range(7,13));
      shoot(u,g,from,target,vel,you);
      g.next=--g.burst?1/(g.flak?g.rate:g.rate*2.2):(g.flak?1/g.rate:range(.9,1.9));
    }
    if(u.launch&&u.side==='red'&&!w.won&&!f.crashed){
      const r=w.dist(u);
      u.reload=(u.reload??range(2,6))-dt*(w.seen===false?.2:1);
      if(r<u.launch.range&&r>700&&f.agl>90&&u.reload<0&&!w.incoming){u.reload=u.launch.every;w.launchAt(u,a.copy(u.pos).setY(u.pos.y+5))}
    }
  }

  // Flying. Every aircraft points its nose at a wish and obeys its turn rate.
  const wish=V(),flat=V();
  w.steer=(u,to,dt,speed=u.speed,floor=130)=>{
    wish.subVectors(to,u.pos);
    if(wish.lengthSq()<1)wish.copy(u.dir);
    wish.normalize();
    const look=u.pos.x+u.dir.x*u.speed*4,lz=u.pos.z+u.dir.z*u.speed*4;
    const ceil=max(0,ground(look,lz),ground(u.pos.x,u.pos.z),ground(u.pos.x+u.dir.x*u.speed*2,u.pos.z+u.dir.z*u.speed*2));
    if(u.pos.y<ceil+floor)wish.y=max(wish.y,clamp((ceil+floor-u.pos.y)/(u.speed*2),.02,.75));
    wish.y=clamp(wish.y,-.7,.75);wish.normalize();
    const off=wish.angleTo(u.dir),most=u.turn*dt;
    const side=u.dir.x*wish.z-u.dir.z*wish.x;
    if(off>1e-4){
      if(off>3)wish.addScaledVector(flat.set(-u.dir.z,0,u.dir.x),.3).normalize();
      u.dir.lerp(wish,min(1,most/off)).normalize();
    }
    const lean=u.box[0]>18?.35:1.25;
    u.bank=damp(u.bank,clamp(side*5,-1,1)*lean*clamp(off*3),2.6,dt);
    u.pace=damp(u.pace??u.speed,speed,.8,dt);
    u.vel.copy(u.dir).multiplyScalar(u.pace);
    u.pos.addScaledVector(u.vel,dt);
    const floorNow=max(0,ground(u.pos.x,u.pos.z))+min(14,floor*.5);
    if(u.pos.y<floorNow)u.pos.y=floorNow;
    pose(u,Math.asin(clamp(u.dir.y,-1,1)),atan2(u.dir.x,-u.dir.z),u.bank);
  };
  const point=V();
  function fighter(u,dt){
    u.modeAt+=dt;u.cool=(u.cool??0)-dt;
    const mine=u.side==='red';
    let t=u.prey;
    if(!t||t!==f&&!t.alive){
      t=null;let best=u.sight??9000;
      if(mine){
        const friends=w.friends(x=>x.air);
        const on=w.units.filter(x=>x.alive&&x!==u&&x.side==='red'&&x.prey===f).length;
        if(on<w.tokens&&!f.crashed)t=f;
        else for(const x of friends){const r=u.pos.distanceTo(x.pos);if(r<best){best=r;t=x}}
        t??=on<w.tokens+1?f:null;
      }else for(const x of w.units)if(x.alive&&x.side==='red'&&x.air&&!x.hidden&&x.kind!=='mine'){const r=u.pos.distanceTo(x.pos)+(x===w.mark?.u?900:0);if(r<best){best=r;t=x}}
      u.prey=t;
    }
    if(!t){
      // Nothing to fight: blue flies beside the pilot, red circles wide.
      if(!mine){
        const s=u.slot??1;point.copy(f.pos).addScaledVector(f.right,s*62).addScaledVector(f.forward,-38).addScaledVector(f.up,6);
        const gap=a.subVectors(point,u.pos).dot(f.forward);
        point.addScaledVector(f.forward,260);
        w.steer(u,point,dt,clamp(f.speed+gap*.35,90,330),90);
      }else w.steer(u,point.copy(f.pos).add(a.set(cos(w.time*.12+u.jink)*2100,500,sin(w.time*.12+u.jink)*2100)),dt,u.speed*.9);
      return;
    }
    const pos=t.pos,vel=t===f?own:t.vel,r=u.pos.distanceTo(pos);
    a.subVectors(pos,u.pos).normalize();const facing=a.dot(u.dir);
    // Somebody is on the tail: break.
    const tail=mine&&!f.crashed&&w.mark?.u===u&&w.mark.off<.3&&w.mark.range<1000&&b.copy(u.dir).dot(f.forward)>.2;
    if(tail&&u.mode!=='break'&&u.modeAt>2.5){u.mode='break';u.modeAt=0;u.jink=random()<.5?-1:1}
    if(u.mode==='break'){
      point.copy(u.pos).addScaledVector(u.dir,400).addScaledVector(flat.set(-u.dir.z,0,u.dir.x),u.jink*420*cos(w.time*1.1)).setY(u.pos.y+120*sin(w.time*.9+u.jink));
      w.steer(u,point,dt,u.speed*.94);
      if(u.modeAt>3.4){u.mode='hunt';u.modeAt=0}
      return;
    }
    if(u.mode==='extend'){
      w.steer(u,u.out,dt,u.speed*1.12);
      if(u.modeAt>u.long||u.pos.distanceTo(u.out)<500){u.mode='hunt';u.modeAt=0}
      return;
    }
    if(r<260||facing<-.4&&r<900){
      u.mode='extend';u.modeAt=0;u.long=range(2.6,4.6);
      u.out=V().copy(u.pos).addScaledVector(u.dir,1500).add(a.set(range(-700,700),range(100,420),range(-700,700)));
      return;
    }
    intercept(u.pos,still,pos,vel,820,point);
    w.steer(u,point,dt,r>1800?u.speed*1.15:u.speed);
    if(w.won||w.hold)return;
    b.subVectors(point,u.pos).normalize();
    if(r<(mine?900:1000)&&b.dot(u.dir)>.985&&u.cool<0){
      u.burst=(u.burst??0)||Math.round(range(7,12));
      shoot(u,{spread:mine?.019:.016,dmg:mine?2.3:1.3,range:1100},V().copy(u.pos).addScaledVector(u.dir,9),pos,vel,t===f);
      u.cool=--u.burst?.075:range(1.3,2.6);
    }
    if(mine&&u.missiles&&t===f&&r>1000&&r<3200&&b.dot(u.dir)>.95){
      u.track=(u.track??0)+dt/2.6;
      if(u.track>=1&&!w.incoming&&(w.launchedAt??-9)<w.time-7){u.track=0;u.missiles--;w.launchedAt=w.time;w.launchAt(u,V().copy(u.pos).addScaledVector(u.dir,12))}
    }else if(u.track)u.track=max(0,u.track-dt);
  }
  const brains={
    jet:fighter,
    still(){},
    // Straight on, with an even speed: bombers, ferries, ships.
    run(u,dt){
      if(u.goal)w.steer(u,u.goal,dt,u.speed,u.floor??130);
      else{u.pace=u.speed;u.vel.copy(u.dir).multiplyScalar(u.speed);u.pos.addScaledVector(u.vel,dt)}
    },
    sail(u,dt){
      if(u.goal){
        const want=atan2(u.goal.x-u.pos.x,-(u.goal.z-u.pos.z)),off=atan2(sin(want-u.hdg),cos(want-u.hdg));
        u.hdg+=clamp(off,-1,1)*dt*(u.rate??.12);
      }
      u.dir.set(sin(u.hdg),0,-cos(u.hdg));
      u.vel.copy(u.dir).multiplyScalar(u.speed);u.pos.addScaledVector(u.vel,dt);
      const roll=sin(w.time*.7+u.born+u.pos.x)*.018;
      pose(u,sin(w.time*.55+u.pos.z)*.008+(u.speed>18?.05:0),u.hdg,roll);
    }
  };
  w.brains=brains;
  function wreck(u,dt){
    const age=w.time-u.deadAt;
    if(u.air){
      u.vel.y-=9.81*.9*dt;u.vel.multiplyScalar(1-.05*dt);u.pos.addScaledVector(u.vel,dt);
      u.rot.multiply(q.setFromAxisAngle(a.set(0,0,1),u.spin*dt*(u.box[0]>18?.16:1)));
      if(u.box[0]>18)u.rot.multiply(q.setFromAxisAngle(a.set(1,0,0),-.05*dt));
      const h=max(0,ground(u.pos.x,u.pos.z));
      if(u.pos.y<h+2||age>24){u.gone=true;u.pos.y=max(u.pos.y,h);if(age<24)w.boom(u.pos,h>0?'ground':'water',min(2.2,.8+u.box[0]/18));u.onCrash?.(w,u)}
    }else if(u.sea){
      u.fade=clamp(age/(u.box[2]>40?26:9));
      u.pos.addScaledVector(u.vel,dt*max(0,1-age*.2));
      u.pos.y=-u.fade*u.fade*(u.box[1]*2.2);
      u.rot.multiply(q.setFromAxisAngle(a.set(.35,0,1),dt*.018*(u.fade<.9?1:0)));
      if(age>28)u.gone=true;
    }
  }

  w.begin=()=>{flight.setup?.(w);w.go(0)};
  w.step=(dt,input={})=>{
    if(!dt)return;
    w.time+=dt;w.since+=dt;
    own.copy(f.forward).multiplyScalar(f.speed);
    if(!w.won&&!w.lost&&!f.crashed){
      const next=flight.phases[w.phase]?.step?.(w,dt);
      if(next==='win')w.win();else if(Number.isInteger(next))w.go(next);else if(next===true)w.go(w.phase+1);
      flight.step?.(w,dt);
    }
    for(const u of w.units){
      if(u.gone)continue;
      if(!u.alive){wreck(u,dt);continue}
      (typeof u.brain==='function'?u.brain:brains[u.brain??(u.kind==='jet'||u.kind==='ace'?'jet':u.sea?'sail':u.speed&&u.air?'run':'still')])(u,dt,w);
      if(u.guns.length||u.launch)gunners(u,dt);
      // Flying into something solid hurts both.
      if(u.side==='red'&&!f.crashed&&!f.grounded&&through(u,f.pos,a.copy(own).multiplyScalar(dt).clone(),2)!=null&&w.time-(u.bumpAt??-9)>1){
        u.bumpAt=w.time;
        if(u.kind==='mine')w.kill(u,'bump');
        w.hurt(u.kind==='mine'?28:45,u.pos.clone());
      }
    }
    choose(dt);guns(dt,input);store(dt);flyStores(dt);hunted(dt);flyRounds(dt);
    w.units=w.units.filter(u=>!u.gone||u.keep);
    for(const l of w.lights){if(l.fall)l.pos.y+=l.fall*dt;if(l.u&&(l.u.gone||!l.u.alive)||l.until<w.time)l.end=true}
    if(w.lights.some(l=>l.end))w.lights=w.lights.filter(l=>!l.end);
    let track=0;for(const u of w.units)if(u.alive)track=max(track,u.track??0);
    w.threat=w.incoming?1:track>.15?.2+.7*track:0;
    w.impacts=w.impacts.filter(i=>f.time-i.time<6.2);
    w.puffs=w.puffs.filter(p=>w.time-p.time<7);
    if(w.flares.length&&f.time-w.flares[0].time>5)w.flares=w.flares.filter(p=>f.time-p.time<5);
    const actors=w.networkFrame.actors=[];
    for(const u of w.units)if((u.kind==='jet'||u.kind==='ace')&&!u.gone)actors.push({id:u.id,alive:true,pos:u.pos.toArray(),rot:u.rot.toArray(),
      team:u.side,gear:0,burner:u.alive&&(u.pace>u.speed*1.05)?.8:u.alive&&u.lamp?.35:0});
    if(w.down&&!f.failure)f.failure='Shot down';
    if(w.won&&w.time-w.wonAt>(flight.after??4.2))w.done=true;
    if(w.lost&&w.time-w.lostAt>4&&!f.failure)f.failure=w.lost;
  };
  w.swap=()=>{if(w.arms.length>1){w.arm=(w.arm+1)%w.arms.length;w.aim=0;play('select')}};
  return w;
}
