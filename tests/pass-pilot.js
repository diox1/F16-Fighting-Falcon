// Aim the nose at the white bend cue and modulate speed in the green band.
// The keyboard pilot taps keys every 1/6s and has no access to future bends.
import {clamp} from '../dist/flight.js';
export function passPilot(f,m,keys=false,act=false){
  const p=m.lead;
  if(!p)return keys?[]:{};
  const err=Math.atan2(p.x-f.pos.x,f.pos.z-p.z)-f.heading;
  const bearing=Math.atan2(Math.sin(err),Math.cos(err));
  const pursuit=m.id===5;
  // With four missiles a key tap can leave us at 56° of bank. Allow the
  // 13° tap threshold to be crossed again when the turn keeps tightening.
  const limit=keys&&pursuit?1.24:1.18;
  const bank=clamp(Math.atan(2*f.speed**2*Math.sin(bearing)/(9.81*f.pos.distanceTo(p)))*1.085,-limit,limit);
  const roll=bank-f.bank-.34*f.roll;
  const path=pursuit?clamp((p.y-f.alt)*.00085,-.072,.072):clamp((p.y-f.alt)*.00175,-.16,.16);
  const pitch=(path-f.elevation-.05*f.pitch)*(pursuit?clamp(1-.52*Math.abs(f.bank),.45,1):1)+.007*f.bank*f.bank;
  const goal=m.bend||(pursuit?500:332);
  const throttle=f.ias<goal-6?1:f.ias>goal+6?-1:0;
  const brake=!!m.brakeCue;
  const burner=pursuit&&!m.bend&&!brake&&f.ias<goal-12;
  if(keys)return [Math.abs(roll)>.23&&(roll>0?'ArrowRight':'ArrowLeft'),
    Math.abs(pitch)>(pursuit?.035:.033)&&(pitch>0?'ArrowDown':'ArrowUp'),act&&'Space',
    throttle>0?'KeyW':throttle<0?'KeyS':false,brake&&'KeyB',burner&&'ShiftLeft'];
  return {pitch:clamp(pitch*4,-1,1),roll:bank/1.19,throttle,brake,burner};
}
