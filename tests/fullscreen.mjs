import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {fullscreenControl} from '../dist/fullscreen.js';

function setup(t,{userAgent='iPhone',standalone=false,installed=false}={}){
  const mode=Object.assign(new EventTarget(),{matches:installed}),button={},notices=[];
  const document={documentElement:{}};
  const env={document,navigator:{standalone,userAgent},matchMedia:query=>{
    assert.equal(query,'(display-mode: standalone)');return mode;
  }};
  const old=Object.getOwnPropertyDescriptors(globalThis);
  for(const [key,value] of Object.entries(env))Object.defineProperty(globalThis,key,{configurable:true,value});
  t.after(()=>{
    for(const key in env){
      if(old[key])Object.defineProperty(globalThis,key,old[key]);else delete globalThis[key];
    }
  });
  const toggle=fullscreenControl(button,sheet=>notices.push(sheet));
  return {toggle,button,mode,document,notices};
}

test('a native fullscreen gesture is tried immediately and the same control exits',async t=>{
  const {document,toggle,notices,button}=setup(t);
  const root=document.documentElement;
  root.requestFullscreen=()=>{document.fullscreenElement=root};
  document.exitFullscreen=()=>{document.fullscreenElement=null};
  const entering=toggle();
  assert.equal(document.fullscreenElement,root);
  await entering;assert.equal(button.hidden,false);
  await toggle();assert.equal(document.fullscreenElement,null);
  assert.deepEqual(notices,[]);
});

test('missing or rejected page fullscreen on iPhone presents Safari instructions in order',async t=>{
  const {toggle,document,notices}=setup(t);
  await toggle();
  document.documentElement.requestFullscreen=async()=>{throw new Error('Not permitted')};
  await toggle();
  assert.equal(notices.length,2);
  for(const sheet of notices)assert.match(sheet,/Safari.*Share[\s\S]+Add to Home Screen[\s\S]+Open as Web App.*>Add</);
});

test('desktop restriction keeps generic help and installed display mode hides duplicate controls',async t=>{
  const {toggle,button,mode,notices}=setup(t,{userAgent:'Macintosh'});
  await toggle();assert.deepEqual(notices,[null]);
  mode.matches=true;mode.dispatchEvent(new Event('change'));
  await toggle();assert.equal(button.hidden,true);assert.equal(notices.length,1);
  mode.matches=false;mode.dispatchEvent(new Event('change'));assert.equal(button.hidden,false);
});

test('iOS standalone launch needs no browser button or additional prompt',async t=>{
  const {toggle,button,notices}=setup(t,{standalone:true});
  await toggle();assert.ok(button.hidden&&!notices.length);
});

test('Home Screen assets use a relative start, valid local icons and an opaque touch icon',()=>{
  const dist=new URL('../dist/',import.meta.url);
  const html=readFileSync(new URL('index.html',dist),'utf8');
  assert.match(html,/name="apple-mobile-web-app-capable" content="yes"/);
  const manifest=new URL(html.match(/rel="manifest" href="(.+?)"/)[1],dist);
  const app=JSON.parse(readFileSync(manifest,'utf8'));
  assert.equal(app.display,'standalone');
  for(const ref of [app.scope,app.start_url,app.id])assert.equal(new URL(ref,manifest).href,dist.href);
  const touch=html.match(/rel="apple-touch-icon" sizes="180x180" href="(.+?)"/)[1];
  for(const {src,sizes} of [...app.icons,{src:touch,sizes:'180x180'}]){
    const bytes=readFileSync(new URL(src,manifest));
    assert.equal(bytes.toString('ascii',1,4),'PNG');
    assert.equal(bytes.readUInt32BE(16)+'x'+bytes.readUInt32BE(20),sizes);
    assert.equal(bytes[25],2,'RGB image with no alpha channel');
  }
});
