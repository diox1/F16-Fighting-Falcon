import test from 'node:test';
import assert from 'node:assert/strict';
import {stationDeck} from '../dist/bay-controls.js';
import {catalog,configure,rails} from '../dist/payload.js';

const stations={tip:'Wingtips',outer:'Outer wings',inner:'Inner wings'};
function buttons(html){
  return [...html.matchAll(/<button\b([^>]*)>(.*?)<\/button>/gs)].map(([,attrs,label])=>({
    ...Object.fromEntries([...attrs.matchAll(/([\w-]+)="([^"]*)"/g)].map(([,k,v])=>[k,v])),
    text:label.replace(/<[^>]+>/g,' ').trim().replace(/\s+/g,' '),
    path:label.match(/<path d="([^"]+)"/)?.[1],
    code:label.match(/data-code="([^"]+)"/)?.[1]
  }));
}

test('the closed deck has just three station buttons followed by Done',()=>{
  const html=stationDeck(configure());
  assert.doesNotMatch(html,/choices|<select|aria-expanded="true"/);
  const row=buttons(html),done=row.pop();
  assert.deepEqual(row.map(b=>b['data-rail']),Object.keys(stations));
  assert.equal(done.text,'Done');
  assert.equal(done['data-go'],'back');
});

test('each loadout exposes one shared row with None first and exactly the compatible equipment',()=>{
  const symbols=new Map();
  for(const tip of rails.tip)for(const outer of rails.outer)for(const inner of rails.inner){
    const kit=configure({tip,outer,inner});
    for(const [rail,title] of Object.entries(stations)){
      const html=stationDeck(kit,rail);
      assert.doesNotMatch(html,/<select|undefined/);
      assert.equal(html.match(/id="choices"/g)?.length,1);
      assert.ok(html.includes('aria-label="'+title+' options"'));
      const row=buttons(html);
      assert.equal(row.pop().id,'kitDone');
      const parts=row.splice(0,3);
      for(const [i,station] of Object.keys(stations).entries()){
        const id=kit[station],part=parts[i];
        assert.equal(part['data-rail'],station);
        assert.equal(part['aria-expanded'],String(station===rail));
        assert.equal(part['aria-controls'],station===rail?'choices':undefined);
        assert.equal(part.text,stations[station]+' '+(id==='empty'?'None':'2 × '+catalog[id].name));
      }
      assert.deepEqual(row.map(b=>b['data-option']),['empty',...rails[rail].filter(id=>id!=='empty')]);
      for(const option of row){
        const id=option['data-option'];
        assert.equal(option.text,id==='empty'?'None':catalog[id].name);
        assert.equal(option.code,catalog[id].code);
        assert.equal(option['aria-pressed'],String(id===kit[rail]));
        assert.match(option.path,/^M/);
        if(id===kit[rail])assert.equal(option.path,parts.find(b=>b['data-rail']===rail).path);
        symbols.set(id,option.path);
      }
    }
  }
  assert.equal(new Set(symbols.values()).size,symbols.size,'each store has its own silhouette');
});
