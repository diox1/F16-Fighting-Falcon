// Run with node --test tests/startup.mjs. Only read the files served from dist.
import test from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {readFileSync,readdirSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {gunzipSync} from 'node:zlib';
import {flightAssets} from '../dist/assets.js';

const root=new URL('../dist/',import.meta.url),html=readFileSync(new URL('index.html',root),'utf8');
const tree=new Set(readdirSync(root,{recursive:true}));
const tags=[...html.matchAll(/<(link|script|img)\b([^>]*)>/gi)].map(([,tag,attrs])=>({
  tag,...Object.fromEntries([...attrs.matchAll(/\b(\w+)\s*=\s*(["'])(.*?)\2/g)].map(([,k,,v])=>[k,v]))
}));
function local(ref,base=root){
  const url=new URL(ref,base);
  assert.ok(url.href.startsWith(root.href),`${base} requested ${ref} outside dist`);
  url.search=url.hash='';
  // Case-insensitive developer volumes can hide broken URLs on the host.
  assert.ok(tree.has(url.href.slice(root.href.length)),`Missing ${url}`);
  return url;
}

// Link static imports and re-exports without running any DOM or network code.
// Each literal dynamic import starts a new graph, just as it would on launch.
async function linkScripts(){
  const {SourceTextModule}=await import('node:vm');
  const modules=new Map(),entries=[];
  function resolve(spec,base){
    assert.match(spec,/^\.\.?\//,'browser imports need relative URLs');
    return local(spec,base);
  }
  function load(url,source){
    if(!modules.has(url.href)){
      source??=readFileSync(url,'utf8');
      modules.set(url.href,new SourceTextModule(source,{identifier:url.href}));
      for(const [,spec] of source.matchAll(/\bimport\s*\(\s*['"]([^'"]+)['"]/g))
        entries.push(resolve(spec,url));
    }
    return modules.get(url.href);
  }
  for(const {tag,src} of tags)if(tag==='script'&&src)entries.push(local(src));
  for(const [,source] of html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi)){
    if(!source.trim())continue;
    const url=new URL('inline-'+entries.length+'.js',root);
    entries.push(url);
    load(url,source);
  }
  for(const url of entries){
    const mod=load(url);
    if(mod.status==='unlinked')await mod.link((spec,parent)=>load(resolve(spec,parent.identifier)));
  }
  for(const file of ['main.js','game.js','briefmap.js'])
    assert.ok(modules.has(new URL(file,root).href),file+' is unreachable from the homepage');
  for(const {rel,href} of tags)if(rel==='modulepreload')
    assert.ok(modules.has(local(href).href),href+' is preloaded but never imported');
}

if(process.argv[2]==='--link'){
  await linkScripts();
}else{
  test('homepage scripts, module preloads and lazy imports link without a bundler',()=>{
    // Node exposes its actual ES module parser behind a per-process flag.
    execFileSync(process.execPath,['--experimental-vm-modules',fileURLToPath(import.meta.url),'--link'],{stdio:'pipe'});
  });
  test('homepage and stylesheets request local assets without the old concept cover',()=>{
    assert.doesNotMatch(html,/viper\.png/i);
    const css=new Set();
    for(const {tag,src,href,rel} of tags){
      if(tag==='link'&&rel==='canonical')assert.equal(href,'https://f16.martysullens.com/');
      else if(rel==='stylesheet')css.add(local(href).href);
      else if(src||href)local(src||href);
    }
    assert.ok(css.size);
    for(const sheet of css){
      const text=readFileSync(new URL(sheet),'utf8');
      assert.doesNotMatch(text,/viper\.png/i);
      for(const [,ref] of text.matchAll(/(?:url\(\s*|@import\s+)['"]?([^'")\s]+)/gi)){
        if(ref.startsWith('data:')||ref.startsWith('#'))continue;
        const asset=local(ref,sheet);
        if(asset.pathname.endsWith('.css'))css.add(asset.href);
      }
    }
  });
  test('the title uses a native 4K engine plate, responsive variants and a transparent logo',()=>{
    assert.ok(html.includes('<title>F-16 Fighting Falcon</title>'));
    assert.equal(html.includes('VIPER'),false);
    assert.deepEqual([...html.matchAll(/data-icon="[^"]+">(Free Flight|Loadout|Missions|Settings)<\/button>/g)].map(m=>m[1]),['Free Flight','Loadout','Missions','Settings']);
    for(const [key,w,h] of [['title-4k',3840,2160],['title-tablet',1920,1440],['title-portrait',1080,2160]]){
      const data=readFileSync(local(key+'.webp'));
      assert.equal(data.toString('ascii',8,12),'WEBP');
      const tag=data.toString('ascii',12,16);
      const dimensions=tag==='VP8X'?[1+data.readUIntLE(24,3),1+data.readUIntLE(27,3)]:[data.readUInt16LE(26)&16383,data.readUInt16LE(28)&16383];
      assert.deepEqual(dimensions,[w,h]);
    }
    assert.ok(readFileSync(local('falcon-logo.webp')).includes(Buffer.from('ALPH')));
  });
  test('flight manifest matches scenery and audio and the full elevation grid inflates',()=>{
    const files=['fjord.bin','granite.png',
      ...[...tree].filter(name=>/^sfx\/.*\.mp3$/.test(name))];
    assert.deepEqual(Object.keys(flightAssets).sort(),files.sort());
    let bytes;
    for(const file of files){
      const data=readFileSync(local(file));
      assert.equal(data.length,flightAssets[file],file);
      if(file==='fjord.bin')bytes=gunzipSync(data);
      if(file.endsWith('.png')){
        assert.equal(data.toString('hex',0,8),'89504e470d0a1a0a',file);
        assert.equal(data.toString('hex',data.length-8),'49454e44ae426082',file);
      }
      if(file.endsWith('.mp3'))assert.ok(data.toString('ascii',0,3)==='ID3'||(data.readUInt16BE()&0xffe0)===0xffe0,file);
    }
    let i=0;
    for(let n=0;n<4096*4096;n++)i+=bytes[i]===255?3:1;
    assert.equal(bytes.length-i,4*1024*1024,'missing run-off fields after the elevation grid');
  });
}

test('download speed uses asset delivery time and holds its last reading during shader compilation',async()=>{
  const {transferMeter}=await import('../dist/assets.js');
  const sample=transferMeter();
  assert.equal(sample(0,80,null),0);
  assert.equal(sample(1e6,600,100),2e6);
  assert.equal(sample(2e6,1100,100),2e6);
  const fast=sample(5e6,1300,100);
  assert.ok(fast>2e6&&fast<15e6);
  assert.equal(sample(5e6,4100,100),fast);
});
