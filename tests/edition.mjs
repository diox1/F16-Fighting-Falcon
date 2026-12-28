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

test('no recording ships that the edition does not list',()=>{
  const listed=[...edition.recordings.map(n=>'sfx/'+n+'.mp3'),...Object.values(edition.music).map(n=>'music/'+n+'.mp3')];
  assert.deepEqual(all.filter(f=>/\.(mp3|ogg|wav|m4a)$/.test(f)).sort(),listed.sort());
});

test('the maker\'s and the air force\'s names stay out of everything a player sees',()=>{
  const name=/F-?16|F(alcon|ALCON)|V(iper|IPER)|USAF|Air Force|AIR FORCE|Lockheed|\b0837\b/;
  for(const file of own.filter(f=>f!=='credits.js'&&!f.endsWith('.css'))){
    const text=read(file).replace(/^\s*(\/\/|\*|\/\*).*$/gm,'').replace(/loadFalcon|falcon\.css|falcon-build|X-Falcon-\w+/g,'')
      .replace("group.name='F-16C cockpit'",'')
      .replace('Built on F-16 Fighting Falcon by sumohax0r, MIT','');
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
