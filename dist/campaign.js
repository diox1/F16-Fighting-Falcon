// The campaign between the flights: what is saved, what a flight paid, what a
// crown buys, which flights are open. No page and no picture in here.
import {flights,flightById} from './war-flights.js';
import {arms} from './war.js';

export const storage='fjordlight-war-v1';
export const pilots={
  wick:{name:'Tove Aspen',call:'Wick',age:22,line:'Mechanic’s daughter. Talks too much when she is scared.',good:'Locks faster, cooler cannon',bad:'Thin skin',fit:{lock:1.45,cool:.8,hull:86}},
  ferry:{name:'Bram Okoro',call:'Ferry',age:51,line:'Flew the mail for twenty six years. Hit a mountain once.',good:'Takes more hits, earns a fifth more',bad:'Locks slowly',fit:{hull:130,pay:1.2,lock:.8}},
  tinder:{name:'Sunniva Rask',call:'Tinder',age:36,line:'Blasted tunnels for a living. Says little.',good:'Carries more bombs, bigger blasts',bad:'Cannon runs hot',fit:{bombs:1.5,blast:1.25,power:1.2,cool:1.25}},
  moth:{name:'Cato Vey',call:'Moth',age:29,line:'Was one of theirs until he wasn’t.',good:'Two more flares, sees in the dark',bad:'The others watch him',fit:{flares:5,night:1,lock:1.15}}
};
export const shop={
  swift:{kind:'arm',cost:0},light:{kind:'arm',cost:0},
  rockets:{kind:'arm',cost:600,line:'Twenty four of them, four at a time. For boats, lorries and bad moods.'},
  ember:{kind:'arm',cost:900,line:'Flies further and hits harder than the K-2.'},
  guided:{kind:'arm',cost:1400,line:'Let go roughly above it. It does the rest.'},
  heavy:{kind:'arm',cost:2400,line:'For things made of concrete.'},
  longreach:{kind:'arm',cost:2600,line:'You will not see what you hit.'},
  giant:{kind:'arm',cost:4800,line:'Two bombs. Bring nothing you would like to keep nearby.'},
  plates:{kind:'part',name:'Steel plates',cost:700,line:'A third more jet to shoot at.',fit:{hull:1.33}},
  plates2:{kind:'part',name:'Steel plates, second layer',cost:1700,needs:'plates',line:'And another third.',fit:{hull:1.25}},
  cooler:{kind:'part',name:'Cooled cannon',cost:500,line:'Holds the trigger half as long again.',fit:{cool:.66}},
  barrel:{kind:'part',name:'Longer barrels',cost:1200,line:'Every round hits a third harder.',fit:{gun:1.35}},
  seeker:{kind:'part',name:'Wide seeker',cost:800,line:'Missiles find their mark in half the time.',fit:{lock:1.7}},
  flares:{kind:'part',name:'Flare rack',cost:600,line:'Three more flares. They go by themselves when you break hard.',fit:{flares:3}},
  guns:{kind:'field',name:'Field guns',cost:900,line:'Two more guns round the runway. You will be glad of them in act three.'},
  repair:{kind:'repair',name:'Repair Lantern Field',cost:300,line:'Twenty points of runway, roof and courage.'}
};
export const fresh=(pilot='wick')=>({v:1,pilot,act:1,day:1,crowns:0,field:100,guns:0,done:{},waited:{},own:['swift','light'],parts:[],carry:['swift','light'],
  lost:[],missing:'',skipped:{},winters:0,endings:[],hurt:{},kills:0,tries:{},heard:[],ending:'',mark:null});
const number=(x,low,high,other)=>Number.isFinite(x)?Math.min(high,Math.max(low,Math.round(x))):other;
// Whatever is in the browser, what comes out can be played.
export function mend(raw){
  if(!raw||typeof raw!=='object'||raw.v!==1)return null;
  const s={...fresh(),...raw};
  s.crowns=number(s.crowns,0,999999,0);s.field=number(s.field,1,100,100);s.day=number(s.day,1,99,1);s.guns=number(s.guns,0,4,0);s.act=number(s.act,1,3,1);
  for(const key of ['done','waited','hurt','tries','skipped'])if(!s[key]||typeof s[key]!=='object'||Array.isArray(s[key]))s[key]={};
  for(const key of ['own','parts','carry','lost','heard','endings'])if(!Array.isArray(s[key]))s[key]=fresh()[key]??[];
  s.own=[...new Set(['swift','light',...s.own.filter(x=>shop[x]?.kind==='arm')])];
  s.parts=[...new Set(s.parts.filter(x=>shop[x]?.kind==='part'))];
  s.carry=carried(s);
  if(!pilots[s.missing])s.missing='';
  if(!pilots[s.pilot]||!crew(s).includes(s.pilot))s.pilot=crew(s)[0];
  return s;
}
export function load(box=globalThis.localStorage){try{return mend(JSON.parse(box.getItem(storage)))}catch{return null}}
export function keep(s,box=globalThis.localStorage){try{box.setItem(storage,JSON.stringify(s));return true}catch{return false}}
// One thing for the air and one for what stands or swims.
function carried(s){
  const air=s.carry?.find(x=>arms[x]?.type==='missile'&&s.own.includes(x))??'swift';
  const low=s.carry?.find(x=>arms[x]&&arms[x].type!=='missile'&&s.own.includes(x))??'light';
  return [air,low];
}
export function equip(s,id){
  if(!s.own.includes(id))return s;
  const missile=arms[id].type==='missile';
  return {...s,carry:missile?[id,carried(s)[1]]:[carried(s)[0],id]};
}
export const crew=s=>Object.keys(pilots).filter(p=>!s.lost.includes(p)&&s.missing!==p&&(p!=='moth'||s.done.moth?.home));
export const fitToFly=(s,p)=>crew(s).includes(p)&&!(s.hurt[p]>s.day);
export const open=s=>flights.filter(f=>!s.done[f.id]&&!s.skipped?.[f.id]&&(f.needs??[]).every(n=>s.done[n]||s.skipped?.[n])&&(f.when?.(s)??true));
export const finished=s=>!open(s).length;
// The next winter starts on day one, with everything that was bought.
export function thaw(s){
  const n={...fresh(s.pilot),crowns:s.crowns,own:s.own,parts:s.parts,carry:s.carry,winters:(s.winters??0)+1,endings:[...new Set([...(s.endings??[]),s.ending].filter(Boolean))],kills:s.kills};
  if(!crew(n).includes(n.pilot))n.pilot=crew(n)[0];
  n.mark=structuredClone(n);return n;
}
export function price(s,id){
  const item=shop[id];if(!item)return null;
  if(item.kind==='arm'&&s.own.includes(id)||item.kind==='part'&&s.parts.includes(id))return null;
  if(item.needs&&!s.parts.includes(item.needs))return null;
  if(item.kind==='field'&&s.guns>=3||item.kind==='repair'&&s.field>=100)return null;
  return item.cost;
}
export function buy(s,id){
  const cost=price(s,id);
  if(cost==null||s.crowns<cost)return null;
  const item=shop[id],n={...s,crowns:s.crowns-cost};
  if(item.kind==='arm')return equip({...n,own:[...s.own,id]},id);
  if(item.kind==='part')return {...n,parts:[...s.parts,id]};
  if(item.kind==='field')return {...n,guns:s.guns+1};
  return {...n,field:Math.min(100,s.field+20)};
}
// What the jet, the pilot and the parts come to, for war.js.
export function fit(s,extra={}){
  const out={arms:carried(s),hull:100,cool:1,lock:1,gun:1,pay:1,bombs:1,blast:1,power:1,flares:3,...extra};
  const add=(part,times)=>{for(const [k,v] of Object.entries(part)){
    if(k==='flares')out.flares=times?out.flares+v:v;
    else if(k==='hull')out.hull=times?out.hull*v:v;
    else if(k==='night')out.night=v;
    else out[k]*=v;
  }};
  add(pilots[s.pilot].fit,false);
  for(const p of s.parts)add(shop[p].fit,true);
  out.hull=Math.round(out.hull);
  return out;
}
export const story=(s)=>({pilot:s.pilot,lost:s.lost,waited:s.waited,done:s.done,field:s.field,guns:s.guns,crew:crew(s),hurt:s.hurt,day:s.day});
// Five mines are one line in the book, not five.
const tally=earned=>{
  const lines=new Map();
  for(const [what,c] of earned){const l=lines.get(what)??[0,0];l[0]++;l[1]+=c;lines.set(what,l)}
  return [...lines].map(([what,[n,c]])=>[n>1?what+' × '+n:what,c]);
};
// Books one flight. result: {won, earned:[[what,crowns]], hull 0..1, extra:{}}
export function settle(s,id,result){
  const flight=flightById(id),n=structuredClone(s),list=tally(result.earned??[]),news=[];
  n.tries[id]=(n.tries[id]??0)+1;
  if(result.won){
    list.push([flight.name,flight.pay]);
    if(result.hull>=.97)list.push(['Not a scratch',150]);
    n.done[id]={day:s.day,by:s.pilot,hull:Math.round(100*(result.hull??1)),...result.extra};
    n.kills+=result.kills??0;
    // What stood open beside it has had another day.
    for(const f of open(s))if(f.id!==id&&!n.done[f.id]){n.waited[f.id]=(n.waited[f.id]??0)+1;if(f.waits)news.push(f.waits.replace(/^Leave (it|them) and /,'').replace(/^./,c=>c.toUpperCase()))}
    flight.after&&typeof flight.after==='function'&&flight.after(n,result);
    flight.settle?.(n,result,news);
  }else{
    n.field=Math.max(0,n.field-14);news.push('Lantern Field takes the blow you didn’t stop');
    if(result.down)n.hurt[s.pilot]=s.day+2;
  }
  n.day=s.day+1;
  const crowns=list.reduce((sum,[,c])=>sum+c,0);
  n.crowns+=result.won?crowns:Math.round(crowns*.5/5)*5;
  // Nobody is ever grounded with nobody left to fly.
  if(!fitToFly(n,n.pilot))n.pilot=crew(n).find(p=>fitToFly(n,p))??crew(n)[0];
  if(crew(n).every(p=>!fitToFly(n,p)))n.hurt={};
  let fell=false;
  if(n.field<=0){fell=true;const back=n.mark?structuredClone(n.mark):fresh(s.pilot);return {save:mend({...back,mark:n.mark,tries:n.tries}),crowns,list,news,fell}}
  const act=Math.max(...[...open(n).map(f=>f.act)].concat(n.act));
  if(act>n.act&&!open(n).some(f=>f.act<act)){n.act=act;n.field=Math.min(100,n.field+25);n.mark=null;n.mark=structuredClone(n);news.push('New act')}
  return {save:n,crowns:result.won?crowns:Math.round(crowns*.5/5)*5,list,news,fell};
}
