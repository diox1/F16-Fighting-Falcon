// What makes this edition ours: nobody else is called, nothing of unclear
// origin ships, the original names stay out of sight and the credit is complete.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,readdirSync} from 'node:fs';
import {edition} from '../dist/edition.js';
import {creditsHTML} from '../dist/credits.js';

const dist=new URL('../dist/',import.meta.url);
const all=readdirSync(dist,{recursive:true}).map(String);
const own=all.filter(f=>/\.(js|html|css|svg|webmanifest)$/.test(f)&&!f.startsWith('three.'));
const read=f=>readFileSync(new URL(f,dist),'utf8');
const source='https://github.com/sumohax0r/F16-Fighting-Falcon';

test('no file names an address of anybody else, except the credit',()=>{
  for(const file of own)for(const [url] of read(file).matchAll(/(?:https?|wss?):\/\/[\w.-]+[^\s"'`)]*/g))
    assert.ok(url.startsWith('https://www.honestapps.io/games/fjordlight')||url.startsWith('http://www.w3.org/')||
      url==='https://ogp.me/ns#'||file==='credits.js'&&url===source,file+' '+url);
  assert.ok(!all.includes('site-tags.js'));
  assert.equal(edition.online,false);
});

test('every server call in the main module waits for the online switch',()=>{
  const main=read('main.js');
  assert.match(main,/presence=!edition\.online\?/);
  assert.match(main,/updates=edition\.online\?/);
  assert.match(main,/if\(!edition\.online\|\|checkingAccess/);
  assert.match(main,/if\(edition\.online&&engine/);
  assert.match(main,/\['multiplayer','feedback'\]\)\$\(id\)\.hidden=!edition\.online/);
});

test('music and radio stay off until they are ours',()=>{
  assert.equal(edition.radio,false);assert.deepEqual(edition.music,{});
  assert.ok(all.filter(f=>/\.(mp3|ogg|wav|m4a)$/.test(f)).every(f=>f.startsWith('sfx/')));
});

test('the maker\'s and the air force\'s names stay out of everything a player sees',()=>{
  const name=/F-?16|F(alcon|ALCON)|V(iper|IPER)|USAF|Air Force|AIR FORCE|Lockheed|\b0837\b/;
  for(const file of own.filter(f=>f!=='credits.js'&&!f.endsWith('.css'))){
    const text=read(file).replace(/^\s*(\/\/|\*|\/\*).*$/gm,'').replace(/loadFalcon|falcon\.css|falcon-build|X-Falcon-\w+/g,'')
      .replace("group.name='F-16C cockpit'",'')
      ;
    const hit=text.split('\n').find(line=>name.test(line));
    assert.equal(hit?.trim().slice(0,120),undefined,file);
  }
});

test('the credits carry the whole licence and every third-party notice',()=>{
  const html=creditsHTML(),flat=s=>s.replace(/\s+/g,' ').trim();
  const text=flat(html.replace(/<[^>]+>/g,' '));
  assert.ok(text.includes(flat(readFileSync(new URL('../LICENSE',import.meta.url),'utf8'))));
  assert.ok(html.includes('href="'+source+'"'));
  for(const file of all.filter(f=>f.endsWith('LICENSE.txt')))assert.ok(html.includes('/'+file+'"'),file);
});

test('the night mission keeps its own sky and shares the fjord route with the day run',async()=>{
  const {missions,sortie,tick,campaign}=await import('../dist/missions.js'),{fronts}=await import('../dist/atmosphere.js');
  const night=missions[12];
  assert.equal(fronts[night.weather].name,'Northern lights');
  assert.ok(!campaign.includes(12));
  const m=sortie(12),day=sortie(2);
  assert.deepEqual(m.path.map(p=>p.toArray()),day.path.map(p=>p.toArray()));
  // Night is read from dim light under a golden sky: true here, false in every other weather.
  for(const [i,w] of fronts.entries())assert.equal(w.gold>.5&&w.sunlight.g<.5,i===night.weather,w.name);
  const {Flight}=await import('../dist/flight.js'),said=[];
  for(const p of m.path){const f=new Flight(night.start,()=>-100,()=>{});f.pos.copy(p);f.alt=p.y;tick(f,m,.02,()=>{},t=>said.push(t),()=>-100)}
  assert.equal(m.done,true);assert.equal(said.filter(t=>/^Harbour \d answers$/.test(t)).length,5);
});

test('Lantern Run points follow the two rules the end screen states',async()=>{
  const {lanternPoints}=await import('../dist/scores.js');
  assert.equal(lanternPoints(150),6667);
  assert.equal(lanternPoints(100),10000);
  assert.equal(lanternPoints(100,1),5000);
  assert.equal(lanternPoints(100,.5),7500);
  for(const bad of [0,-1,NaN,undefined])assert.equal(lanternPoints(bad),0);
  assert.equal(lanternPoints(100,9),5000);
});

test('villages wait in the dark, light up when their harbour answers, and stay lit elsewhere',async()=>{
  const {lanternCalls}=await import('../dist/nightlights.js'),{sortie}=await import('../dist/missions.js');
  const m=sortie(12);
  assert.deepEqual(lanternCalls(m,1).map(c=>c.z),[-1,-1,-1,-1,-1,-1]);
  m.index=1;lanternCalls(m,20);
  assert.deepEqual(lanternCalls(m,23).map(c=>c.z),[3,-1,-1,-1,-1,-1]);
  m.index=5;m.done=true;assert.ok(lanternCalls(m,60).every(c=>c.z>=0));
  assert.equal(lanternCalls(sortie(2),1),null);
  assert.ok(lanternCalls(sortie(12),0).every(c=>c.z===-1),'a restart begins in the dark');
});

test('each of the six harbours lies under its marker and has a shore with open water',async()=>{
  const {harbours,shoreNear}=await import('../dist/nightlights.js'),{route}=await import('../dist/missions.js');
  assert.deepEqual(harbours,route.map(([x,,z])=>[x,z]));
  // A straight coast: land for x below zero, sea beyond it.
  const shore=shoreNear(x=>-x*.1,[300,0]);
  assert.ok(shore&&shore.x<0&&shore.sx>.9);
});

test('the night route warns before its sharp bends and only there',async()=>{
  const {bendAfter,sortie,route}=await import('../dist/missions.js'),m=sortie(12),sharp=[];
  let from={x:0,z:5900};
  for(let i=0;i<route.length;i++){
    m.index=i;m.target=m.path[i];const bend=bendAfter(from,m);
    if(Math.abs(bend)>.55)sharp.push(i+1+(bend<0?' left':' right'));
    from=m.target;
  }
  assert.deepEqual(sharp,['2 right','4 left','5 left']);
});
