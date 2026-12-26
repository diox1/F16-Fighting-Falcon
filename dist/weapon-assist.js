// While the pilot is looking away, fly the same stick and throttle as
// Flight.step. There is no attitude reset or position correction on exit.
import {clamp} from './flight.js';
import {crossingLayout,crossingSpecs} from './crossings.js';
import {span} from './landmarks.js';

const {abs,atan2,cos,hypot,max,min,sin}=Math;
const [[ax,az],[bx,bz]]=span,length=hypot(bx-ax,bz-az);
const bridgeX=(bx-ax)/length,bridgeZ=(bz-az)/length;

// Thin cables and bridge decks can fall entirely between terrain samples.
// Project the aircraft corridor onto the crossing's along/across axes and
// include the ends buried in either mountainside.
function crossingRange(x,z,dx,dz,ux,uz,lo,hi,margin){
  const side=x*ux+z*uz,along=x*uz-z*ux;
  const across=dx*ux+dz*uz||1e-9,approach=dx*uz-dz*ux||1e-9;
  const a=(lo-margin-side)/across,b=(hi+margin-side)/across;
  const c=(-margin-along)/approach,d=(margin-along)/approach;
  const enter=max(0,min(a,b),min(c,d)),leave=min(max(a,b),max(c,d));
  return enter<=leave?enter:Infinity;
}

function climbAngle(f,controls){
  const {pos,speed,alt,ground}=f;
  if(alt>4300)return 0;
  // Allow for the turn left in the controls while rolling out, then
  // sample the centreline and both wingtips along the recovery path.
  const heading=f.heading+.28*(9.81*f.g*sin(f.bank)/speed+.137*f.yaw);
  const dx=sin(heading),dz=-cos(heading);
  const range=clamp(speed*9,1150,4700);
  const lag=speed*(1.02+.32*abs(f.bank));
  const floor=alt+min(0,f.forward.y)*lag;
  let slope=0,turn=0,urgency=0;
  // If the view opens immediately under a clear central span, a late
  // pull could put the jet into the truss. Stay level through the gap
  // when the response delay and available lift rule out going over.
  const below=(distance,bottom,top)=>{
    const t=distance/speed,level=alt+max(0,f.climb)*t;
    return level<bottom&&level+24*max(0,t-.23)**2<top;
  };
  const demand=(distance,height)=>{
    if(distance<=range)slope=max(slope,(height-floor)/max(speed*1.5,distance-lag));
  };
  for(let d=12;d<=range;d+=d<600?16:32){
    const x=pos.x+dx*d,z=pos.z+dz*d,w=8+d*.016;
    const left=ground(x+dz*w,z-dx*w),right=ground(x-dz*w,z+dx*w);
    const y=max(ground(x,z),left,right);
    const clearance=y>0?114:55;
    demand(d,max(0,y)+clearance);
    // If even a 6 g recovery after stick travel intersects a wall,
    // steer toward the open side. Weight the first pinch more heavily
    // than cliffs on the far side of the bend.
    const t=d/speed;
    if(t<4){
      const reach=alt+f.climb*t+25*max(0,t-.32)**2;
      const blocked=clamp((y+43-reach)/75)*(1-.21*t);
      turn+=blocked*clamp((left-right)/w,-1,1);
      urgency+=blocked;
    }
  }
  // Skala Bridge suspension towers reach 332 m above the channel.
  if(alt<600){
    const d=crossingRange(pos.x-ax,pos.z-az,dx,dz,bridgeX,bridgeZ,0,length,64);
    if(d<=range){
      const side=(pos.x-ax+dx*d)*bridgeX+(pos.z-az+dz*d)*bridgeZ;
      if(side>560&&side<length-560&&below(d,100,195))return 0;
      demand(d,370);
    }
  }
  for(const spec of crossingSpecs){
    const s=crossingLayout(spec);
    if(!s)continue;
    const wires=s.kind==='power lines',end=wires?140:12;
    const x=pos.x-s.origin.x,z=pos.z-s.origin.z;
    const distance=crossingRange(x,z,dx,dz,
      s.right.x,s.right.z,s.spans[0]-end,s.spans[1]+end,48);
    if(distance>range)continue;
    const h=s.origin.y+s.height;
    const side=(x+dx*distance)*s.right.x+(z+dz*distance)*s.right.z;
    if(side>s.spans[0]+37&&side<s.spans[1]-37&&below(distance,h-(wires?12:34),h+(wires?34:12)))return 0;
    demand(distance,h+(wires?74:54));
    if(distance<speed*1.45&&alt+f.climb*distance/speed<h+(wires?32:13))slope=max(.48,slope);
  }
  controls.yaw=clamp(turn/max(2,urgency*.48),-1,1);
  return atan2(slope,1);
}

// During a live Glacier Pursuit lock, a straight pullout would cross
// the radar ceiling. The mission's lookahead follows the safe crossing
// heights and the bend warnings already shown in the pilot's HUD.
function followPass(f,m,assist){
  const x=m.lead.x-f.pos.x,z=m.lead.z-f.pos.z;
  const side=x*cos(f.heading)+z*sin(f.heading);
  const bank=clamp(atan2(2.16*f.speed*f.speed*side,9.81*(x*x+z*z)),-1.18,1.18);
  const roll=assist?bank/1.19:clamp((bank-f.bank)*1.23,-1,1);
  const path=clamp((m.lead.y-f.alt)*.0009,-.075,.075);
  const error=path-f.elevation-.06*f.pitch;
  const pitch=clamp(error*(4-.97*abs(f.bank))+.026*f.bank*f.bank,-1,1);
  const speed=m.bend||500,brake=!!m.brakeCue;
  const throttle=clamp((speed-f.ias)*.13,-1,1);
  return {roll,pitch,yaw:0,throttle,brake,burner:!m.bend&&!brake&&f.ias<speed-12,level:false};
}

export function weaponAssist(f,input,assist=true,m){
  if(f.grounded||f.settling||f.failure||f.crashed)return input;
  if(m?.id===5&&m.lead&&!m.blast&&m.offset<150&&f.agl>40)return followPass(f,m,assist);
  const {speed,bank,elevation,ias}=f;
  const controls={roll:0,pitch:0,yaw:0,throttle:0,burner:false,brake:false,level:false};
  const target=min(climbAngle(f,controls),.32+.76*clamp((ias-161)/162));
  // Account for the stick and lift response still to come. Unload before
  // reaching level, leaving the pilot a stable path on camera release.
  const authority=clamp(speed/181,.57,1.25)*(1-.64*f.gear)/(1+f.inertia);
  const lift=9.81*authority*(target>=elevation?6.8:4.75);
  const error=(target-elevation)*speed-.17*f.pitch*lift-.13*9.81*(f.g*cos(bank)-cos(elevation));
  // Reserve the full pull for an obstructed turn. A brief bank of up
  // to 24 degrees supports the rudder, then the wings roll level again.
  const load=target>.24?(abs(controls.yaw)>.26?9.1:7.1):5.5;
  const limit=ias<211?.73:min(1,load/(6.8*authority));
  controls.roll=clamp((assist?.76:1)*controls.yaw-(assist?.97:2.4)*bank-.16*f.roll,-1,1);
  controls.pitch=clamp(error*1.83/lift,-.81,limit)*clamp((1.56-abs(bank))/.67);
  controls.burner=ias<196||target>.35&&ias<285;
  controls.throttle=ias>685||f.mach>1.83?-1:ias<255||target>.16&&ias<390?1:0;
  return controls;
}
