import test from 'node:test';
import assert from 'node:assert/strict';
import {departure,strikeSelector,targetType,weatherStrip} from '../dist/free-setup.js';
import {catalog,configure,presets,rails} from '../dist/payload.js';
import {fronts} from '../dist/atmosphere.js';

test('Free Flight has an illustrated native radio for each weather preset',()=>{
  for(const [index,front] of fronts.entries()){
    const icons=new Set();
    const html=weatherStrip(fronts,index,key=>{icons.add(key);return '<svg></svg>'});
    assert.equal(icons.size,fronts.length);
    assert.equal(html.match(/name="freeWeather"/g).length,fronts.length);
    assert.equal(html.match(/ checked/g).length,1);
    assert.ok(html.includes('aria-label="'+front.name+'" value="'+index+'" checked'));
  }
});

test('Free Flight keeps the selected category and falls back to all targets on older saves',()=>{
  for(const type of ['mixed','land','sea','bases']){
    const html=strikeSelector(type);
    assert.equal(html.match(/ selected/g).length,1);
    assert.ok(html.includes('value="'+type+'" selected'));
  }
  for(const invalid of [undefined,null,'__proto__','test',-1,['land']])
    assert.equal(targetType(invalid),'mixed');
});

test('the departure warning depends on fitted stores, not the preset name or a saved ammo count',()=>{
  for(const outer of rails.outer){
    const loadout={...presets.Dogfight,outer,bombs:999};
    const hasBomb=catalog[outer].type==='bomb';
    for(const enemies of [true,false])for(const targets of [true,false]){
      const plan=departure({loadout,enemies,targets});
      assert.equal(plan.missingBombs,targets&&!hasBomb);
      assert.equal(plan.missingMissiles,false);
      if(plan.missingBombs)assert.match(plan.help,/No bombs/);
    }
  }
  const empty=departure({loadout:presets.Ultralight,enemies:true,targets:true});
  assert.ok(empty.missingBombs&&empty.missingMissiles);
  const ready=departure({loadout:configure(presets['Bombing run']),enemies:true,targets:true,touch:true});
  assert.match(ready.help,/Tap/);
  assert.ok(!ready.missingBombs&&!ready.missingMissiles);
  assert.match(ready.manifest,/T-47/);
});
