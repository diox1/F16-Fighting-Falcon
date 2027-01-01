// Flies a campaign flight without a picture, like somebody who plays all right
// but not well. node tools/war-bot.mjs [flight] [runs]   Prints who won and how.
import {gunzipSync} from 'node:zlib';
import {readFileSync} from 'node:fs';
import {Flight} from '../dist/flight.js';
import {createWar,cushion} from '../dist/war.js';
import {flights,flightById} from '../dist/war-flights.js';
import {autopilot} from './war-brain.mjs';

// The whole coast at its full 25 metres. The coarse relief of the match server
// would fill the river gorge up.
const grid=(()=>{
  const bytes=gunzipSync(readFileSync(new URL('../dist/fjord.bin',import.meta.url)),{maxOutputLength:48*1024*1024});
  const h=new Int16Array(4096*4096),row=new Int16Array(4096);let i=0;
  for(let z=0;z<4096;z++){let d=0;for(let x=0;x<4096;x++){let v=bytes[i++];if(v===255)v=bytes[i++]|bytes[i++]<<8;d+=(v>>>1)^-(v&1);h[z*4096+x]=row[x]+=d}}
  return h;
})();
export const low=(x,z)=>{
  const u=x/25+1608,v=z/25+2448,i=Math.floor(u),j=Math.floor(v),s=u-i,t=v-j,at=(a,b)=>grid[((b&4095)<<12)+(a&4095)];
  return (at(i,j)*(1-s)+at(i+1,j)*s)*(1-t)+(at(i,j+1)*(1-s)+at(i+1,j+1)*s)*t;
};
export function fly(id,{seed=1,fit={},story={},log=false,skill=1}={}){
  const flight=typeof id==='string'?flightById(id):id;
  const f=new Flight({...flight.start,gear:0},low,()=>{});
  const w=createWar(flight,f,low,()=>{},{arms:flight.bombs?['swift','light']:['swift'],...fit},{pilot:'wick',...story},seed);
  const sore={},hurt=w.hurt;w.hurt=(d,from)=>{const u=from&&w.units.filter(u=>u.side==='red').sort((a,b)=>a.pos.distanceTo(from)-b.pos.distanceTo(from))[0],k=(u?.kind??'?')+(d>20?' missile/ram':d>3?' flak':'');const h=w.hull;hurt(d,from);sore[k]=Math.round((sore[k]??0)+h-w.hull)};
  w.begin();
  const phases=[],think=autopilot(w,low,skill);let was=-1;
  for(let t=0;t<(flight.limit??600);t+=1/30){
    const input=think(1/30);
    const eased=cushion(f,input,low);
    for(let i=0;i<4;i++)f.step(1/120,eased,false,0);
    w.step(1/30,input);
    if(log==='deep'&&Math.round(t*30)%90===0&&w.phase===+(process.env.PHASE??0))console.log(t.toFixed(0),'hull',w.hull|0,'agl',f.agl|0,'spd',f.speed|0,'mark',w.mark?.u.kind,w.mark?.part?.name??'',w.mark?.range|0,'off',w.mark?.off.toFixed(2),'gun',w.inGun,'hp',(w.mark?.part??w.mark?.u)?.hp|0,'arm',w.arms[w.arm].id,w.arms[w.arm].rounds,'at',f.pos.toArray().map(Math.round).join('/'));
    if(w.phase!==was){was=w.phase;phases.push([Math.round(t),w.text])}
    if(w.down||f.failure||f.crashed)break;
    if(w.done)break;
  }
  const result={won:!!w.won&&!w.down,time:Math.round(w.time),hull:Math.round(w.hull),kills:w.kills,earned:w.earned.reduce((n,e)=>n+e[1],0),hits:w.fired?Math.round(100*w.hits/w.fired):0,
    why:w.won?'':w.lost||f.failure||(w.down?'shot down':'time'),phase:w.phase,sore,...flight.finish?.(w)};
  if(log)console.log(JSON.stringify({...result,out:undefined}),phases.map(p=>p.join('s ')).join(' | '));
  return result;
}
if(process.argv[1]?.endsWith('war-bot.mjs')){
  const [,,which,runs='6']=process.argv;
  for(const x of which&&which!=='all'?which.split(','):flights.map(x=>x.id)){
    const all=Array.from({length:+runs},(_,i)=>fly(x,{...flightById(x).test,seed:i+1,log:process.env.PHASE?'deep':+runs<4}));
    const won=all.filter(r=>r.won);
    console.log(x.padEnd(8),'won',won.length+'/'+all.length,'time',all.map(r=>r.time).join(','),'hull',all.map(r=>r.hull).join(','),'earned',all.map(r=>r.earned).join(','),[...new Set(all.map(r=>r.why).filter(Boolean))].join(' / '));
  }
}
