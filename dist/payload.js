// Symmetric pairs on the six rails of the game's aircraft. Mass, fuel and
// handling are per store and tuned for short game sessions.
export const catalog={
  missile:{type:'missile',name:'AIM-9 Sidewinder',code:'AIM-9',mass:86,drag:.095,fuel:0,detail:'Longer flight, wider turns'},
  missileLite:{type:'missile',name:'K-2 Swift',code:'K-2',mass:57,drag:.062,fuel:0,detail:'Tighter turns, shorter flight'},
  missileHeavy:{type:'missile',name:'V-6 Longbow',code:'V-6',mass:128,drag:.142,fuel:0,detail:'High speed and reach, wide turns'},
  rocketPod:{type:'missile',name:'P-6 rocket pod',code:'P-6',mass:151,drag:.25,fuel:0,rounds:6,roundMass:19,detail:'6 rockets per pod, loose grouping'},
  bombLite:{type:'bomb',name:'B-125 light bomb',code:'B-125',mass:125,drag:.16,fuel:0,detail:'125 kg, light casing and shallow descent'},
  bomb:{type:'bomb',name:'T-47 guided bomb',code:'T-47',mass:230,drag:.28,fuel:0,detail:'Quick descent, short glide'},
  bombGlide:{type:'bomb',name:'G-8 glide bomb',code:'G-8',mass:295,drag:.36,fuel:0,detail:'Longer reach, slower descent'},
  bombHeavy:{type:'bomb',name:'B-455 heavy bomb',code:'B-455',mass:455,drag:.44,fuel:0,detail:'455 kg, broad impact, steep descent'},
  bombXL:{type:'bomb',name:'B-910 heavy bomb',code:'B-910',mass:910,drag:.72,fuel:0,detail:'910 kg, largest impact, heavy handling'},
  tankLite:{type:'tank',name:'Compact tank',code:'Compact',mass:58,drag:.28,fuel:310,detail:'Low drag for short flights'},
  tank:{type:'tank',name:'Standard tank',code:'Std',mass:90,drag:.485,fuel:530,detail:'Balanced range and handling'},
  tankXL:{type:'tank',name:'Long-range tank',code:'XL',mass:135,drag:.485*880/530,fuel:880,detail:'Maximum fuel, higher drag'},
  recon:{type:'pod',name:'R-3 survey pod',code:'R-3',mass:112,drag:.21,fuel:0,detail:'Extended camera range and zoom'},
  empty:{type:'empty',name:'Empty',code:'None',mass:0,drag:0,fuel:0,detail:'Leave both stations empty'}
};
export const kitNames=Object.fromEntries(Object.entries(catalog).map(([id,item])=>[id,item.name]));
// The first choice in each row is also the fallback for a missing or
// incompatible saved station. Existing saves keep their original IDs.
export const rails={
  tip:['missile','missileLite','missileHeavy','empty'],
  outer:['bomb','bombLite','bombGlide','bombHeavy','bombXL','missile','missileLite','missileHeavy','rocketPod','empty'],
  inner:['tank','tankLite','tankXL','recon','empty']
};
export const presets={
  Ultralight:{tip:'empty',outer:'empty',inner:'empty'},
  Dogfight:{tip:'missile',outer:'missile',inner:'empty'},
  'Bombing run':{tip:'missile',outer:'bomb',inner:'tank'},
  'Long range':{tip:'missile',outer:'empty',inner:'tankXL'}
};
export function presetName(kit){
  return Object.keys(presets).find(name=>Object.keys(rails).every(key=>kit[key]===presets[name][key]))||'Custom';
}
export const coreFuel=3200;
export const lowFuel=900,criticalFuel=400;
// Kilograms per simulation second for Free Flight, multiplayer and AI.
// A clean jet gets 100 seconds in reheat or about 9:23 at 60%.
// Only powered turns add to the flow, so unloading and coasting pay off.
export function fuelFlow(throttle,burner,g=1,engine=1){
  const turn=.4*Math.min(7,Math.max(0,Math.abs(g)-2));
  return engine*(1+(13+turn)*throttle*throttle+18*burner);
}
const missiles={
  missile:{boost:585,life:18,turn:1,spread:0,guidedLife:7},
  missileLite:{boost:630,life:14,turn:1.25,spread:0,guidedLife:5.5},
  missileHeavy:{boost:705,life:22,turn:.84,spread:0,guidedLife:8},
  rocketPod:{boost:425,life:9,turn:.36,spread:.042,guidedLife:4}
};
const power={missileLite:.8,missileHeavy:1.3,rocketPod:.54,bombLite:.72,bombHeavy:1.37,bombXL:1.83};
export const missileSpec=id=>missiles[id]??missiles.missile;
export const damageScale=id=>power[id]??1;
// A repeatable pattern for each pair of tubes. Both sights launch along
// the same dispersed course, so replay and live flight agree.
export function spreadRocket(shot){
  const spread=missileSpec(shot.store).spread;
  if(spread){
    const angle=shot.serial*2.39996323;
    const radius=spread*Math.sqrt((1+shot.serial*7%12)/12);
    const bore=shot.dir.clone();
    shot.dir.set(radius*Math.cos(angle),radius*Math.sin(angle),-1).normalize().applyQuaternion(shot.rot);
    shot.rot.premultiply(shot.rot.clone().setFromUnitVectors(bore,shot.dir));
  }
  return shot;
}
const pairSize=id=>2*(catalog[id].rounds??1);
export function configure(plan={},id=0){
  const fit={};
  for(const [key,choices] of Object.entries(rails))fit[key]=choices.includes(plan?.[key])?plan[key]:choices[0];
  if(id===5){
    if(catalog[fit.tip].type!=='missile')fit.tip='missile';
    if(catalog[fit.outer].type!=='missile')fit.outer='missile';
  }
  if(id===7&&catalog[fit.outer].type!=='bomb')fit.outer='bomb';
  if(id>=9&&id<=11){
    fit.outer=['bombLite','bomb','bombXL'][id-9];
    fit.inner='recon';
  }
  const missiles=(fit.tip==='empty'?0:2)+(catalog[fit.outer].type==='missile'?pairSize(fit.outer):0);
  const bombs=catalog[fit.outer].type==='bomb'?2:0;
  return {...fit,missiles,bombs,extra:2*catalog[fit.inner].fuel,droppedAt:-1};
}
// Tips fire first. An outer missile pair is held in reserve until both
// tips are empty. Derive this from the same totals used by the recorder.
export function remaining(kit,rail,losses=0){
  if(kit[rail]==='empty')return 0;
  // The team battle puts its two bombs on the inner pylons. Fuel tanks
  // are absent in this fit, and either released bomb removes its drag.
  if(rail==='inner'&&kit.inner==='bomb')return Math.max(0,Math.min(kit.bombs,2-losses));
  if(rail==='inner')return kit.droppedAt<0?Math.max(0,2-losses):0;
  const reserve=catalog[kit.outer].type==='missile'?pairSize(kit.outer):0;
  if(rail==='tip')return Math.max(0,kit.missiles-reserve);
  return reserve?Math.min(reserve,kit.missiles):kit.bombs;
}
export function weaponRail(kit,air){
  if(!air)return kit.inner==='bomb'?'inner':'outer';
  return remaining(kit,'tip')||catalog[kit.outer].type!=='missile'?'tip':'outer';
}
export function weaponCode(kit,air){
  if(!kit)return air?'AIM-9':'T-47';
  const item=catalog[kit[weaponRail(kit,air)]];
  if(item.type===(air?'missile':'bomb'))return item.code;
  return air?'MSL':'BOMB';
}
export function weaponLabel(kit,air,separator=' × '){
  const count=kit?.[air?'missiles':'bombs']||0;
  const reserve=air&&kit&&catalog[kit.outer].type==='missile'&&kit.tip!==kit.outer?remaining(kit,'outer'):0;
  return weaponCode(kit,air)+separator+(reserve&&count>reserve?(count-reserve)+'+'+reserve:count);
}
export function manifest(kit){
  const items=[];
  for(const id of new Set([kit.tip,kit.outer,kit.inner])){
    const item=catalog[id];
    if(item.type==='empty'||item.type==='tank')continue;
    const count=Object.keys(rails).reduce((n,key)=>n+(kit[key]===id?remaining(kit,key):0),0);
    if(count)items.push(count+' '+item.code);
  }
  items.push(capacity(kit).toLocaleString('en-US')+' kg fuel');
  return items.join('   /   ');
}
export function capacity(kit,losses=0){
  return coreFuel+kit.extra*remaining(kit,'inner',losses)*.5;
}
// Feed the core and both tanks in proportion to their usable capacities.
// The final reserve stays in the fuselage. This makes the split recoverable
// from a replay's total fuel and fitted stores, even at partial fill.
function tankContents(fuel,limit){
  if(limit<=coreFuel||fuel<=criticalFuel)return 0;
  return (limit-coreFuel)*Math.min(1,(fuel-criticalFuel)/(limit-criticalFuel));
}
export function externalFuel(f){
  return f.loadout?tankContents(f.fuel,capacity(f.loadout,f.losses)):0;
}
function carried(kit,losses,key){
  const outer=catalog[kit.outer],n=remaining(kit,'outer');
  // Both empty launchers remain on the aircraft after firing.
  const mounted=outer.rounds?2*outer[key]-(key==='mass'?outer.roundMass*(2*outer.rounds-n):0):n*outer[key];
  return remaining(kit,'tip')*catalog[kit.tip][key]+mounted+
    remaining(kit,'inner',losses)*catalog[kit.inner][key];
}
export function weight(kit,fuel,losses=0){
  return Math.round(carried(kit,losses,'mass')+tankContents(fuel,capacity(kit,losses)));
}
// Reference trim 1,412 kg. Response begins to drop appreciably above
// 1.9 t, with the slowest handling curve from about 3 t onward.
export function loadBand(kit){
  const mass=weight(kit,capacity(kit));
  const maximum=2*(catalog.missileHeavy.mass+catalog.bombXL.mass+catalog.tankXL.mass+catalog.tankXL.fuel);
  return {mass,maximum,level:mass>=3000?'Heavy':mass>=1900?'Elevated':mass<950?'Light':'Normal'};
}
export function survey(f){
  return f.loadout?.inner==='recon'&&remaining(f.loadout,'inner',f.losses)>0;
}
export function attach(f,m,plan){
  f.loadout=m.loadout=configure(plan,m.id);
  f.missionFuel=!!m.id&&!m.online;
  refuel(f);
}
export function refuel(f){
  f.fuel=f.fuelCapacity=capacity(f.loadout,f.losses);
  f.dry=false;
}
export function jettison(f){
  const kit=f.loadout;
  if(!kit||!kit.extra||kit.droppedAt>=0||f.grounded||f.crashed||f.losses>=2)return false;
  kit.dropPose={pos:f.pos.clone(),rot:f.rot.clone(),speed:f.speed,aoa:f.aoa,yaw:f.yaw,losses:f.losses};
  kit.droppedAt=f.time;
  consume(f,0);
  return true;
}
export function consume(f,dt){
  const kit=f.loadout,previous=f.fuel,limit=capacity(kit,f.losses);
  // A lost tank takes its own share immediately, even after the total
  // drops below internal capacity. Never charge for the same tank twice.
  if(limit<f.fuelCapacity){
    const removed=(f.fuelCapacity-limit)/(f.fuelCapacity-coreFuel);
    f.fuel-=removed*tankContents(previous,f.fuelCapacity);
  }
  f.fuelCapacity=limit;
  // Keep the scripted missions on their original endurance budget.
  const burn=f.missionFuel?f.engine*(.32+1.78*f.throttle*f.throttle+6.5*f.burner):
    fuelFlow(f.throttle,f.burner,f.g,f.engine);
  f.fuel=Math.max(0,Math.min(limit,f.fuel)-dt*burn);
  if(!f.fuel&&!f.dry){f.dry=true;f.queue.push('Out of fuel  ·  Glide to a landing')}
  const mass=weight(kit,f.fuel,f.losses);
  // The reference trim carries standard tanks and two wingtip rounds.
  f.inertia=(mass-1412)/11500;
  f.storeDrag=carried(kit,f.losses,'drag')-1.16;
}
