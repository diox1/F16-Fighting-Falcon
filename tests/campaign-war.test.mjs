import test from 'node:test';
import assert from 'node:assert/strict';
import * as c from '../dist/campaign.js';
import {flights} from '../dist/war-flights.js';
import {lines,cast} from '../dist/war-lines.js';
import {arms} from '../dist/war.js';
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
  for(const [id,l] of Object.entries(lines)){assert.ok(cast[l.who]&&l.text,id);assert.ok(l.who==='lamp'||l.who==='them'||l.or,id+' needs somebody else when its pilot flies');assert.ok(!/—|!!/.test(l.text),id)}
  for(const f of flights){
    for(const b of typeof f.board==='function'?[]:f.board??[])assert.ok(kinds.includes(b.kind),f.id+' '+b.kind);
    for(const m of (String(f.setup)+f.phases.map(p=>String(p.enter)+String(p.step)).join(' ')).matchAll(/say\('([^']+)'/g))assert.ok(lines[m[1]],f.id+' says '+m[1]);
  }
});
for(const f of flights)test('the test pilot can win '+f.name,()=>{
  const all=[1,2,3].map(seed=>fly(f.id,{seed,...(f.test??{})}));
  assert.ok(all.filter(r=>r.won).length>=2,JSON.stringify(all));
});
