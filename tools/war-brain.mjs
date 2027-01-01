// How the test pilot thinks: plays all right, but not well. The bot without a
// picture and the QA build in a browser both fly with it.
import {clamp,position} from '../dist/flight.js';
import {along,nearest,passFloor} from '../dist/pass.js';

const q=position(),to=position();
const inv=(f,p)=>{to.subVectors(p,f.pos);const r=to.length();return {r,x:to.dot(f.right)/r,y:to.dot(f.up)/r,z:to.dot(f.forward)/r}};
// The least height left over the ground if one levelled the wings now and
// pulled; or, with a side, stood on that wing and pulled round.
function clearance(f,ground,side=0,lead=0){
  let x=f.pos.x,y=f.pos.y,z=f.pos.z,least=1e9,a=Math.asin(clamp(f.forward.y,-1,1)),h=Math.atan2(f.forward.x,f.forward.z)-lead*Math.sign(f.bank);
  const roll=Math.abs(f.bank-side*1.25)/3+.25,over=Math.abs(f.bank)>1.5?.5:0;
  for(let t=0;t<7;t+=.2){
    if(t<roll)a-=.2*over;
    else if(side){h-=side*.2*.34;a+=(.08-a)*.12}
    else a=Math.min(.95,a+.2*.36);
    const d=f.speed*.2*Math.cos(a);x+=Math.sin(h)*d;z+=Math.cos(h)*d;y+=f.speed*.2*Math.sin(a);
    least=Math.min(least,y-Math.max(0,ground(x,z)));
  }
  return least;
}
// Stick for a wished point: roll the lift onto it, pull, stay off the hills.
export function stick(f,p,ground,floor=90,calm=false){
  q.copy(p);
  let need=-9;
  for(const t of [1.2,2.4,3.8,5.5]){
    const x=f.pos.x+f.forward.x*f.speed*t,z=f.pos.z+f.forward.z*f.speed*t;
    need=Math.max(need,(Math.max(0,ground(x,z))+floor-f.pos.y)/(f.speed*t));
  }
  // Sinking towards it counts more than where the nose points.
  const sink=f.pos.y+f.forward.y*f.speed*1.9-Math.max(0,ground(f.pos.x+f.forward.x*f.speed*1.9,f.pos.z+f.forward.z*f.speed*1.9));
  if(sink<floor*.55)need=Math.max(need,.3);
  const l=inv(f,q),climb=to.y/Math.max(1,to.length());
  const open=calm==='boats';
  if(calm&&!open)need=Math.max(need,-.52);
  if(climb<need){const h=Math.hypot(to.x,to.z)||1;q.set(f.pos.x+to.x/h*900,f.pos.y+Math.min(.9,need)*900,f.pos.z+to.z/h*900)}
  // The ground is about to win: wings level, pull.
  const room=Math.min(floor*.3,22)+(f.saving?calm?75:20:0),up=clearance(f,ground);
  const soon=Math.abs(f.bank)>.6&&Math.abs(f.bank)<2?Math.min(clearance(f,ground,0,.35),clearance(f,ground,0,.7)):up;
  if(!open&&Math.min(up,soon)<room){
    if(!f.saving||f.held--<0){const a=clearance(f,ground,1),b=clearance(f,ground,-1),best=Math.max(a,b);f.side=up>=best||up>room?0:a>b?1:-1;f.held=12}
    f.saving=true;
    const bank=f.side*1.25-f.bank;
    return {roll:clamp(bank*2.5,-1,1),pitch:Math.abs(bank)<.9?1:.1,yaw:0,throttle:0,burner:0,brake:0,level:0,fireHeld:false,saving:true};
  }
  f.saving=false;
  const g=inv(f,q),off=Math.acos(clamp(g.z,-1,1));
  const want=off<.045?-f.bank*.5:Math.atan2(g.x,g.y>-.05&&g.y<0?.02:g.y);
  const push=g.y<0&&Math.abs(g.x)<.12&&off<.3;
  return {roll:clamp(push?g.x*6-f.bank*.4:want*1.5,-1,1),pitch:push?clamp(g.y*5,-.7,0):clamp(off*3.4,0,1)*clamp(Math.cos(want)*1.4,0,1),
    yaw:0,throttle:0,burner:0,brake:0,level:0,fireHeld:false};
}
const ahead=(f,r,y)=>position(f.pos.x+f.forward.x*r,y??f.pos.y,f.pos.z+f.forward.z*r);
const behind=(w,u,back=650,pace=0)=>({to:position(u.pos.x-u.dir.x*back,u.pos.y+20,u.pos.z-u.dir.z*back).lerp(u.pos,w.dist(u)<1500?.75:.25),pace:w.dist(u)>1500?240:(u.pace??90)+60+pace,floor:80});
const nearest1=(w,list)=>list.sort((a,b)=>w.dist(a)-w.dist(b))[0];
// In under the radar with the cannon, out again over the top.
const bay=position(14900,600,3900);
function low(w,only){
  const f=w.f,t=(w.list??[]).filter(only).sort((a,b)=>a.range-b.range)[0];if(!t)return fight(w);
  if(w.out&&w.time<w.out.until)return {to:w.out.to,pace:220,floor:80};
  if(t.range<300){w.out={until:w.time+6,to:f.pos.distanceTo(bay)>1800?bay.clone():ahead(f,2500,f.pos.y+900)};return {to:w.out.to,pace:220,floor:90}}
  return {to:w.mark?.u===t.u&&w.lead?w.lead:position(t.pos.x,t.pos.y+(t.range>1300?25:0),t.pos.z),pace:200,fire:w.inGun,drop:w.arms[w.arm].type!=='bomb'?w.ready&&t.range<2200:w.ready&&w.time-(w.bombAt??-9)>1&&(w.bombAt=w.time),floor:t.range>1300?54:42};
}
// What somebody who has understood the order does.
const minds={
  night(w){const u=nearest1(w,w.foes(u=>u.hidden));if(!w.foes(u=>!u.hidden&&!u.optional).length&&u)return w.dist(u)<1500?{to:u.pos.clone(),pace:170}:{to:w.guide?.pos??u.pos,pace:240}},
  water(w){
    if(w.phase===0){const red=w.lights.find(l=>l.fall!=null);if(red)w.seenRed=red.pos.clone().setY(260);if(w.seenRed)return {to:w.seenRed,pace:210};const a=w.time*.055;return {to:position(w.center.x+Math.sin(a)*1900,430,w.center.z+Math.cos(a)*1900),pace:200}}
    if(w.heli&&!w.foes(u=>u.pos.distanceTo(w.heli.pos)<5200).length){const a=w.time*.16;return {to:position(w.heli.pos.x+Math.sin(a)*900,320,w.heli.pos.z+Math.cos(a)*900),pace:180}}
  },
  kettle(w){
    if(w.phase===2)return {to:ahead(w.f,3000,300),pace:330,burn:true,floor:110};
    if(w.phase===0)return low(w,t=>t.u.kind==='battery');
    if(w.phase===1)return w.since<9?{to:bay.clone(),pace:190,floor:140}:fight(w,t=>t.u.kind==='fuelTank');
  },
  moth(w){
    if(w.phase<2){const m=w.moth;return {to:m.pos.clone().addScaledVector(m.dir,160).add(position(-m.dir.z*45,10,m.dir.x*45)),pace:(m.pace??185)+(w.dist(m)-95)*.35,floor:60}}
    if(w.phase===2)return w.brave===false?{to:position(2000,600,0),pace:330,burn:true}:fight(w);
  },
  cathedral(w){if(w.phase===2){const u=w.big,t=w.big.parts.core,tail=w.partAt(u,t),from=tail.clone().addScaledVector(u.dir,-1500);const along=position().subVectors(w.f.pos,tail).dot(u.dir);
    if(along>-260||w.round){w.round=along>-1500;const s=position(-u.dir.z,0,u.dir.x);return {to:tail.clone().addScaledVector(u.dir,along>-700?-900:-2600).addScaledVector(s,along>-700?1300:200).setY(tail.y+60),pace:230}}
    return {to:w.lead&&w.mark?.part===t?w.lead:tail,pace:165,fire:w.inGun,drop:w.ready}}},
  lamps(w){
    const u=w.foes(u=>u.raid).sort((a,b)=>Math.hypot(a.pos.x-2000,a.pos.z)-Math.hypot(b.pos.x-2000,b.pos.z))[0];if(!u)return;
    const b=behind(w,u);if(!u.hidden&&w.mark?.u===u){b.fire=w.inGun;b.drop=w.ready}return b;
  },
  ice(w){if(w.sub.hidden){const g=w.guide?.pos;if(g){const r=Math.hypot(g.x-w.f.pos.x,g.z-w.f.pos.z);return r<1500?{to:ahead(w.f,2500,520),pace:190,floor:120}:{to:position(g.x,430,g.z),pace:200,floor:120}}}},
  last(w){
    if(w.phase===1||w.phase>2)return {to:position(-5200+Math.sin(w.time*.1)*2500,700,28500+Math.cos(w.time*.1)*2500),pace:180};
    if(w.phase===2){
      if(w.sinks){while(w.arms[w.arm].id==='lantern')w.swap();return fight(w,t=>t.u===w.meridian)}
      const s=nearest1(w,w.spots.filter(u=>u.alive));if(!s)return;
      while(w.arms[w.arm].id!=='lantern')w.swap();
      const r=Math.hypot(s.pos.x-w.f.pos.x,s.pos.z-w.f.pos.z);
      if(w.out&&w.time<w.out.until)return {to:w.out.to,pace:200};
      if(r<350){w.out={until:w.time+6,to:ahead(w.f,2500,420)};return {to:w.out.to,pace:200}}
      return {to:s.pos.clone().setY(380),pace:180,floor:120,drop:w.fallsAt&&Math.hypot(w.fallsAt.point.x-s.pos.x,w.fallsAt.point.z-s.pos.z)<150&&w.time-(w.bombAt??-9)>1.2&&(w.bombAt=w.time)};
    }
  }
};
export function plan(w){
  const f=w.f,m=w.mark;
  const id=w.flight.id;
  const mind=minds[id]?.(w);if(mind)return mind;
  if(id==='mail'&&w.phase<2)return {to:w.leader.pos,pace:w.leader.pace+(w.dist(w.leader)-300)*.2,burn:w.phase===1};
  if(id==='door'&&w.phase===0){const s=nearest(f.pos).station,p=along(s+620);p.y=passFloor(s+500)+120;return {to:p,pace:205,floor:38}}
  if(id==='door'&&w.phase===2)return {to:position(f.pos.x+f.forward.x*3000,250,f.pos.z+f.forward.z*3000),pace:330,burn:true};
  return fight(w);
}
export function fight(w,only=()=>true){
  const f=w.f,s=w.arms[w.arm];
  let best=null,score=1e9;
  for(const t of w.list??[]){
    if(!only(t))continue;
    const k=t.range+t.off*900+(t.u.kind==='torpedo'&&!t.u.fired?-2500:0)+(t.u.optional?4000:0);
    if(k<score){score=k;best=t}
  }
  if(!best)return {to:position(f.pos.x+f.forward.x*2000,Math.max(400,f.pos.y),f.pos.z+f.forward.z*2000),pace:200};
  const ground=!best.u.air;
  // Too close or a pass is over: fly out and come round again.
  if(w.out&&w.time<w.out.until)return {to:w.out.to,pace:230};
  const huge=best.u.box[0]>100;if(best.range<(huge?460:ground?420:130)){w.out={until:w.time+(ground||huge?5:1.6),to:w.flight.id==='kettle'?bay.clone().setY(500):position(f.pos.x+f.forward.x*2500,f.pos.y+(huge?900:best.u.sea?420:ground?800:60),f.pos.z+f.forward.z*2500)};return {to:w.out.to,pace:230}}
  const bomb=w.arms.findIndex(x=>x.type==='bomb'&&x.rounds>0),miss=w.arms.findIndex(x=>x.type!=='bomb'&&x.rounds>0);
  const tough=ground&&best.u.hpMax>60||best.u.parts;
  const wantArm=ground&&bomb>=0&&(tough||miss<0)?bomb:miss;
  if(wantArm>=0&&w.arm!==wantArm)w.swap();
  const arm=w.arms[w.arm];
  if(ground&&arm?.type==='bomb'&&arm.rounds){
    // Level over it at four hundred metres, let go when the mark says so.
    const over=position(best.pos.x,best.pos.y+380,best.pos.z);
    return {to:over,pace:190,drop:w.ready&&w.fallsAt&&Math.hypot(best.pos.x-w.fallsAt.point.x,best.pos.z-w.fallsAt.point.z)<arm.reach*.8&&w.time-(w.bombAt??-9)>1.2&&(w.bombAt=w.time),floor:120};
  }
  const lead=best===w.mark&&w.lead?w.lead:best.pos;
  return {to:lead,pace:best.u.speed>150?215:best.range<1500?150:230,fire:w.inGun&&best.range<1250,drop:w.ready&&best.range<2600,floor:ground?best.u.sea?45:55:60};
}
// One thought every tenth of a second, held in between: {input} for the jet.
export function autopilot(w,ground,skill=1){
  let think=0,input=null;const f=w.f,calm=['boats','ice'].includes(w.flight.id)&&w.flight.id;
  return dt=>{
    think-=dt;
    if(think<=0){
      think=.1/skill;
      const p=plan(w);
      // A missile in the air: break, like the radio says.
      if(w.incoming&&w.incoming.range<1500){const side=position().copy(f.pos).addScaledVector(f.right,900).addScaledVector(f.up,120);p.to=side;p.hard=true}
      input=stick(f,p.to,ground,p.floor??90,calm);if(p.hard)input.pitch=1;
      const gap=(input.saving?260:p.pace??200)-f.speed;
      input.throttle=clamp(gap*.08,-1,1);input.burner=p.burn||gap>45?1:0;input.brake=gap<-45?1:0;
      input.fireHeld=!!p.fire&&!w.hot;if(p.drop)w.action=true;
    }
    return input;
  };
}
