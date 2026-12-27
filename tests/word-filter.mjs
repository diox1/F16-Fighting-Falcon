import test from 'node:test';
import assert from 'node:assert/strict';
import {compileWordFilter} from '../server/word-filter.mjs';
import {restrictedWords} from '../server/restricted-words.mjs';

const blocked=compileWordFilter(restrictedWords);

test('all curated entries match, and removing a rule takes effect on recompilation',()=>{
  assert.ok(restrictedWords.length>100);
  for(const [i,rule] of restrictedWords.entries())
    assert.equal(blocked(rule),true,'missed starter rule '+i);
  const initial=compileWordFilter(['fogbound','t.me']);
  const removed=compileWordFilter([]);
  for(const text of ['FogBound','https://t.me/example']){
    assert.equal(initial(text),true);
    assert.equal(removed(text),false);
  }
});

test('catch disguised words, spaced phrases and numbered callsigns',()=>{
  const check=compileWordFilter(['fogbound','bandit','bad pilot','ass']);
  for(const text of ['FOGBOUND','ＦｏＧｂｏｕｎｄ','fögboúnd','Fog\u200bbound',
    'f g! f.o.g.b.o.u.n.d!!','f_o_g b - o u.n.d','FFooggbooound','F0gb0und',
    'Flight_b@nd1t_92','123Bandit','B4nD!t','bandit77','a$$','A55','a s s',
    'BAAAD  PI.L.OT','try bad-pilot here','x BadPilot x'])
    assert.equal(check(text),true,text);
  for(const text of ['as','assignment','pass','A-55','B-455','as 5 jets','Fogbounder',
    'Banditry','outbound','pilot bad','a '.repeat(120)])
    assert.equal(check(text),false,text);
});

test('scam and invitation filters allow ordinary chat, official links and callsigns',()=>{
  for(const text of ['D1SC0RD.GG/abc','discord[dot]gg/abc','discord . gg /foo',
    'https://discord.com/invite/abc','https://t.me/invite','t . me /invite',
    'FREE N1TR0','claim your prize','BUY_FOLLOWERS','Join my Discord'])
    assert.equal(blocked(text),true,text);
  for(const text of ['Glacier Pass','carrier landing class','cockpit glass','missiles hit',
    'Black Hawk','Night Shift','Grapple','Scunthorpe','arsenal','Hancock','Dickens',
    'Pilot Scarlett','assists','assault','grass','launching missile no. 3','F-16',
    'AIM-9','B-455','B-125','turn left immediately','As 5 jets','all aircraft',
    'Free Flight','pass 400 knots','Fox Two','Ready at 5','get me back','Press T. Me too.',
    'https://github.com/sumohax0r/F16-Fighting-Falcon','on Discord for voice chat',
    'discord.com/channels','mydiscord.gg','t.meeting','We hit Mach 1.5. Great flight!'])
    assert.equal(blocked(text),false,text);
});
