import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

test('the homepage credits the original game and displays the packaged version',()=>{
  const root=new URL('../',import.meta.url);
  const pkg=JSON.parse(readFileSync(new URL('package.json',root),'utf8'));
  const home=readFileSync(new URL('dist/index.html',root),'utf8');
  assert.ok(home.includes('Built on F-16 Fighting Falcon by sumohax0r, MIT'));
  assert.ok(home.includes('class="version">'+pkg.version+' '));
  assert.ok(home.includes('id="feedback"'));
  assert.equal(pkg.license,'MIT');
});
