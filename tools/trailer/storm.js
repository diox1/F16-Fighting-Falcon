// Two seconds under the western span of Skala Bridge. Use the real
// cockpit and flight controls so the horizon, HUD and pilot move together.
import {Euler} from '../../dist/three.module.js';
import {Flight,RAD,clamp} from '../../dist/flight.js';
import {weather,blendWeather} from '../../dist/atmosphere.js';
import {ground} from '../../dist/terrain.js';
import {attach,presets} from '../../dist/payload.js';
import {sortie} from '../../dist/missions.js';

export function create(g,settings,count=120){
  settings.weather=2;
  const w=weather(2),m=sortie(0),input={orbitX:0,orbitY:0,range:1};
  const span=Math.hypot(1500,1100),c=1500/span,s=1100/span;
  const pos=[1100+362*c-361*s,68,-7550+362*s+361*c];
  const f=new Flight({pos,hdg:33,pitch:-4,speed:256,throttle:1,skinSeed:327},ground,()=>{});
  attach(f,m,presets.Dogfight);
  m.weather=2;m.heard=true;
  // The storm clock puts the forked discharge through the gap between
  // the piers at peak bank, about 2.2 km beyond the cockpit.
  f.time=128+1/60;f.burner=1;f.roll=.15;
  f.rot.setFromEuler(new Euler(-4*RAD,-33*RAD,14*RAD,'YXZ'));
  f.sync();
  w.wet=w.rain=1;w.mist=0;w.condition=w.name;
  if(g.noise)blendWeather(w,2,15,f,g.noise);

  // Sample the 120 Hz simulation once. Repeated frame requests during
  // shader warm-up and still previews must not advance the flight.
  const frames=[];
  for(let i=0;i<count*2;i++){
    if(i%2===0){
      if(g.noise)blendWeather(w,2,1/60,f,g.noise);
      const state={pos:f.pos.clone(),rot:f.rot.clone()};
      for(const [key,value] of Object.entries(f))if(typeof value==='number')state[key]=value;
      frames.push({state,rain:w.rain,wet:w.wet});
    }
    const bank=i<94?1.11:-.21;
    const roll=clamp(2.63*(bank-f.bank)-.22*f.roll,-1,1);
    const pitch=.14+.39*clamp((i/120-.95)/.5);
    f.step(1/120,{roll,pitch,burner:1},false,w.storm);
  }
  return (t,frame=Math.round(t*60))=>{
    const {state,rain,wet}=frames[clamp(frame,0,count-1)];
    Object.assign(f,state);
    f.sync();
    w.rain=rain;w.wet=wet;
    const age=(frame-45)/60;
    return {f,m,w,input,view:1,flash:age<0?0:Math.exp(-7*age)};
  };
}
