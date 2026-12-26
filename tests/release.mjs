import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

test('the homepage points to the project repository and displays the packaged version',()=>{
  const root=new URL('../',import.meta.url);
  const pkg=JSON.parse(readFileSync(new URL('package.json',root),'utf8'));
  const home=readFileSync(new URL('dist/index.html',root),'utf8');
  const link=home.match(/<a id="github"[^>]+>/)?.[0]||'';
  const repo=pkg.repository.url.replace(/^git\+/,'').replace(/\.git$/,'');
  assert.equal(repo,'https://github.com/sumohax0r/F16-Fighting-Falcon');
  assert.ok(link.includes('href="'+repo+'"'));
  assert.match(link,/rel="noopener noreferrer"/);
  assert.match(link,/aria-label="[^"]+GitHub/);
  assert.ok(home.includes('class="version">'+pkg.version+' '));
  assert.ok(home.includes('id="feedback"'));
  assert.equal(pkg.license,'MIT');
});
