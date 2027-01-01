// How the test pilot thinks: plays all right, but not well. The bot without a
// picture and the QA build in a browser both fly with it.
import {clamp,position} from '../dist/flight.js';
import {along,nearest,passFloor} from '../dist/pass.js';

const q=position(),to=position();
const inv=(f,p)=>{to.subVectors(p,f.pos);const r=to.length();return {r,x:to.dot(f.right)/r,y:to.dot(f.up)/r,z:to.dot(f.forward)/r}};
// Stick for a wished point: roll the lift onto it, pull, stay off the hills.
export function stick(f,p,ground,floor=90){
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
  if(climb<need){const h=Math.hypot(to.x,to.z)||1;q.set(f.pos.x+to.x/h*900,f.pos.y+Math.min(.9,need)*900,f.pos.z+to.z/h*900)}
  const g=inv(f,q),off=Math.acos(clamp(g.z,-1,1));
  const want=off<.045?-f.bank*.5:Math.atan2(g.x,g.y>-.05&&g.y<0?.02:g.y);
  const push=g.y<0&&Math.abs(g.x)<.12&&off<.3;
  return {roll:clamp(push?g.x*6-f.bank*.4:want*1.5,-1,1),pitch:push?clamp(g.y*5,-.7,0):clamp(off*3.4,0,1)*clamp(Math.cos(want)*1.4,0,1),
    yaw:0,throttle:0,burner:0,brake:0,level:0,fireHeld:false};
}
export function plan(w){
  const f=w.f,m=w.mark;
  const id=w.flight.id;
  if(w.flight.bot)return w.flight.bot(w);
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
  if(best.range<(ground?420:130)){w.out={until:w.time+(ground?5:1.6),to:position(f.pos.x+f.forward.x*2500,f.pos.y+(ground?420:60),f.pos.z+f.forward.z*2500)};return {to:w.out.to,pace:230}}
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
  return {to:lead,pace:best.u.speed>150?215:best.range<1500?150:230,fire:w.inGun&&best.range<1250,drop:w.ready&&best.range<2600,floor:ground?45:60};
}
// One thought every tenth of a second, held in between: {input} for the jet.
export function autopilot(w,ground,skill=1){
  let think=0,input=null;const f=w.f;
  return dt=>{
    think-=dt;
    if(think<=0){
      think=.1/skill;
      const p=plan(w);
      // A missile in the air: break, like the radio says.
      if(w.incoming&&w.incoming.range<1500){const side=position().copy(f.pos).addScaledVector(f.right,900).addScaledVector(f.up,120);p.to=side;p.hard=true}
      input=stick(f,p.to,ground,p.floor??90);if(p.hard)input.pitch=1;
      const gap=(p.pace??200)-f.speed;
      input.throttle=clamp(gap*.08,-1,1);input.burner=p.burn||gap>45?1:0;input.brake=gap<-45?1:0;
      input.fireHeld=!!p.fire&&!w.hot;if(p.drop)w.action=true;
    }
    return input;
  };
}
