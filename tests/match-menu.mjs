import test from 'node:test';
import assert from 'node:assert/strict';
import {matchOptions,canManage} from '../dist/match-menu.js';

test('the personal menu never offers a non-owner a room control',()=>{
  const r={phase:'playing',admin:'host'};
  for(const paused of [true,false]){
    r.paused=paused;
    assert.deepEqual(matchOptions(r,'guest').actions,[]);
    assert.equal(matchOptions(r,'guest').paused,paused);
    for(const action of ['pause','resume','lobby'])assert.equal(canManage(r,'guest',action),false);
  }
});
test('match controls follow the current owner and the actual room state',()=>{
  const r={phase:'playing',admin:'host',paused:false};
  assert.deepEqual(matchOptions(r,'host').actions.map(row=>row[0]),['pauseMatch','reconfigure']);
  assert.ok(canManage(r,'host','pause')&&!canManage(r,'host','resume'));
  assert.equal(r.paused,false);
  r.paused=true;
  assert.deepEqual(matchOptions(r,'host').actions.map(row=>row[0]),['resumeMatch','reconfigure']);
  assert.ok(!canManage(r,'host','pause')&&canManage(r,'host','resume'));
  r.admin='guest';
  assert.ok(!canManage(r,'host','lobby')&&canManage(r,'guest','lobby'));
  assert.deepEqual(matchOptions(r,'host').actions,[]);
  r.phase='lobby';
  assert.ok(!canManage(r,'guest','resume'));
});
