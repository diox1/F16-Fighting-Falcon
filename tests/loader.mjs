import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const source=name=>readFileSync(new URL('../dist/'+name,import.meta.url),'utf8');

test('startup, flight and loadout share the right-facing, rolling Falcon',()=>{
  const html=source('index.html'),styles=source('style.css');
  const icons=[...(html+source('main.js')).matchAll(/<svg class="loadFalcon"[^>]*>(.*?)<\/svg>/gs)];
  assert.equal(icons.length,3);
  for(const [,icon] of icons){
    const layers=[...icon.matchAll(/<use href="#(\w+)"/g)].map(([,id])=>id);
    assert.deepEqual(layers,['loaderShape','loaderProfile']);
  }
  for(const id of ['loaderShape','loaderProfile']){
    const group=html.split('<g id="'+id+'">')[1].split('</g>')[0];
    assert.match(group,/url\(#loaderWake\)/);
  }
  for(const name of ['rollFalcon','rollProfile']){
    const frames=styles.split('@keyframes '+name+'{')[1].split('}}')[0];
    assert.match(frames,/scaleY\(-1\)/);
    assert.doesNotMatch(frames,/scaleX|rotateY/);
  }
  assert.match(styles,/@media\(prefers-reduced-motion:reduce\)\{[^{}]*\.loadFalcon,\.loadFalcon use[^{}]*\{animation:none/);
});
