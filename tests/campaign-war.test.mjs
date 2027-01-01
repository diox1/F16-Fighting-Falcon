import test from 'node:test';
import assert from 'node:assert/strict';
import * as c from '../dist/campaign.js';
import {flights} from '../dist/war-flights.js';
import {lines,cast} from '../dist/war-lines.js';
import {readFileSync} from 'node:fs';
import {arms,createWar} from '../dist/war.js';
import {Flight} from '../dist/flight.js';
import {kinds} from '../dist/war-models.js';
import {fly} from '../tools/war-bot.mjs';

const box=()=>{const d={};return {d,getItem:k=>d[k]??null,setItem(k,v){d[k]=String(v)}}};
const win={won:true,earned:[['Mine',20],['Mine',20],['Fighter',60]],hull:.5,kills:3};

test('a won flight is paid once, closed and saved',()=>{
  const s=c.fresh('ferry'),{save,crowns,list}=c.settle(s,'mail',win),pay=flights[0].pay;
  assert.equal(crowns,100+pay);assert.equal(save.crowns,crowns);assert.equal(save.day,2);assert.ok(save.done.mail);
  assert.deepEqual(list[0],['Mine × 2',40]);
  assert.ok(!c.open(save).some(f=>f.id==='mail'));
  assert.equal(s.crowns,0,'the save before the flight is left alone');
  const b=box();c.keep(save,b);assert.deepEqual(c.load(b),save);
});
test('a lost flight pays half, costs the field, and never leaves nobody to fly',()=>{
  let s=c.fresh();
  const one=c.settle(s,'mail',{won:false,earned:[['Mine',100]],hull:0,down:true});
  assert.equal(one.crowns,50);assert.equal(one.save.field,86);assert.ok(!c.fitToFly(one.save,'wick'));assert.notEqual(one.save.pilot,'wick');
  for(let i=0;i<6;i++){s=c.settle(s,'mail',{won:false,earned:[],hull:0,down:true}).save;assert.ok(c.fitToFly(s,s.pilot))}
});
test('the last lamp out goes back to the start of the act with what was there',()=>{
  const mark={...c.fresh('tinder'),crowns:700,own:['swift','light','rockets']};
  const r=c.settle({...mark,mark,field:5,crowns:20},'mail',{won:false,earned:[],hull:0});
  assert.ok(r.fell);assert.equal(r.save.crowns,700);assert.ok(r.save.own.includes('rockets'));assert.equal(r.save.field,100);assert.ok(r.save.mark);
});
test('the shop takes the price once and never sells what you have',()=>{
  let s={...c.fresh(),crowns:5000};
  const a=c.buy(s,'ember');assert.equal(a.crowns,5000-c.shop.ember.cost);assert.deepEqual(a.carry,['ember','light']);
  assert.equal(c.buy(a,'ember'),null);assert.equal(c.buy({...s,crowns:10},'ember'),null);assert.equal(c.buy(s,'plates2'),null,'second layer needs the first');
  assert.equal(c.buy(s,'repair'),null,'nothing to repair');
  assert.ok(c.fit(c.buy(s,'plates')).hull>c.fit(s).hull);
});
test('a damaged or strange save is mended, a foreign one is refused',()=>{
  assert.equal(c.mend(null),null);assert.equal(c.mend({v:9}),null);
  const m=c.mend({v:1,pilot:'nobody',crowns:'lots',own:['giant','laser'],carry:['laser'],parts:7,field:-4,done:[]});
  assert.ok(c.pilots[m.pilot]);assert.equal(m.crowns,0);assert.ok(m.own.includes('giant')&&!m.own.includes('laser'));assert.deepEqual(m.carry,['swift','light']);assert.equal(m.field,1);
  const b=box();b.d[c.storage]='{broken';assert.equal(c.load(b),null);
});
test('old saves of the game are in other drawers',()=>assert.ok(!['fjordlight-v1'].includes(c.storage)));
test('every arm, line, model and name a flight uses exists',()=>{
  for(const id of Object.keys(c.shop))if(c.shop[id].kind==='arm')assert.ok(arms[id],id);
  for(const [id,l] of Object.entries(lines)){assert.ok(cast[l.who]&&l.text,id);assert.ok(l.who==='lamp'||l.who==='them'||l.or||id.startsWith('moth.')&&l.who==='moth',id+' needs somebody else when its pilot flies');assert.ok(!/—|!!/.test(l.text),id)}
  for(const f of flights){
    for(const b of typeof f.board==='function'?[]:f.board??[])assert.ok(kinds.includes(b.kind),f.id+' '+b.kind);
    for(const m of (String(f.setup)+f.phases.map(p=>String(p.enter)+String(p.step)).join(' ')).matchAll(/say\('([^']+)'/g))assert.ok(lines[m[1]],f.id+' says '+m[1]);
  }
});
// Plays the book of the whole winter: which flight, and what came home with it.
const winter=(order,extra={},s=c.fresh())=>{
  const acts=[];
  for(const id of order){assert.ok(c.open(s).some(f=>f.id===id),id+' is on the table after '+Object.keys(s.done));const r=c.settle(s,id,{...win,extra:extra[id]??{}});if(r.news.includes('New act'))acts.push(r.save.act);s=c.mend(JSON.parse(JSON.stringify(r.save)))}
  return {s,acts};
};
const first=['mail','door','boats','night','anna'],rest=['cathedral','lamps','ice','strait','last'];
test('a whole winter can be played to both ends, and every act is announced once',()=>{
  const a=winter([...first,'white','water','kettle','moth',...rest],{moth:{home:true},last:{lit:true}});
  assert.deepEqual(a.acts,[2,3]);assert.ok(c.finished(a.s));assert.equal(a.s.ending,'lit');assert.ok(c.crew(a.s).includes('moth')&&c.crew(a.s).includes('ferry'));
  const b=winter([...first,'white','kettle','moth',...rest],{moth:{home:false},last:{lit:false}});
  assert.equal(b.s.ending,'out');assert.ok(b.s.lost.includes('ferry')&&!c.crew(b.s).includes('moth'));assert.ok(c.finished(b.s));
});
test('Bram is out on the water until somebody looks for him, and lost when nobody does',()=>{
  const out=winter([...first,'white'],{},c.fresh('ferry')).s;
  assert.equal(out.missing,'ferry');assert.notEqual(out.pilot,'ferry');assert.ok(!c.crew(out).includes('ferry'));
  const found=winter(['water'],{},out).s;assert.equal(found.missing,'');assert.ok(c.crew(found).includes('ferry'));
  const left=winter(['kettle'],{},out).s;assert.equal(left.missing,'');assert.ok(left.lost.includes('ferry'));assert.ok(!c.open(left).some(f=>f.id==='water'));
});
test('the next winter keeps what was bought and starts on day one',()=>{
  const {s}=winter([...first,'white','kettle','moth',...rest],{last:{lit:true}}),rich={...s,crowns:900,own:['swift','light','heavy'],parts:['plates'],carry:['swift','heavy']};
  const n=c.mend(JSON.parse(JSON.stringify(c.thaw(rich))));
  assert.equal(n.crowns,900);assert.ok(n.own.includes('heavy')&&n.parts.includes('plates'));assert.deepEqual(n.carry,['swift','heavy']);
  assert.equal(n.day,1);assert.deepEqual(n.done,{});assert.deepEqual(n.endings,['lit']);assert.equal(n.winters,1);assert.ok(c.crew(n).includes('ferry'));assert.equal(c.open(n)[0].id,'mail');
});
test('a save from the first three flights goes on where it was',()=>{
  const old={v:1,pilot:'wick',act:1,day:4,crowns:620,field:100,guns:0,done:{mail:{day:1},door:{day:2},boats:{day:3}},waited:{},own:['swift','light'],parts:[],carry:['swift','light'],lost:[],hurt:{},kills:9,tries:{},heard:[],ending:'',mark:{v:1,pilot:'wick',act:1,day:1}};
  const s=c.mend(old);assert.equal(s.crowns,620);assert.ok(c.open(s).length);
  const fell=c.settle({...s,field:5},c.open(s)[0].id,{won:false,earned:[],hull:0});assert.ok(fell.fell);assert.deepEqual(fell.save.skipped,{});assert.ok(c.open(fell.save).length);
});
for(const f of flights)test('the test pilot can win '+f.name,()=>{
  const all=[1,2,3].map(seed=>fly(f.id,{seed,...(f.test??{})}));
  assert.ok(all.filter(r=>r.won).length>=2,JSON.stringify(all));
});
test('a flare dropped in the campaign carries all the drawing needs',()=>{
  // Without one of these the picture stopped at the first flare.
  const needs=[...new Set([...readFileSync(new URL('../dist/flares.js',import.meta.url),'utf8').matchAll(/\bevent\.(\w+)/g)].map(x=>x[1]))];
  const f=new Flight({...flights[0].start,gear:0},()=>0,()=>{}),w=createWar(flights[0],f,()=>0,()=>{},{arms:['swift']},{pilot:'wick'},1);
  w.begin();w.launchAt(null,f.pos.clone().addScaledVector(f.forward,-800));f.g=5;w.step(1/30,{});
  assert.equal(w.flares.length,1);
  for(const k of needs)assert.ok(w.flares[0][k]!=null,k);
});
