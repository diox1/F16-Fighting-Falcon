import test from 'node:test';
import assert from 'node:assert/strict';
import {missionCard,prefersReducedMotion} from '../dist/mission-card.js';

function playback(t,reduced=false){
  const classes=new Set(),win=new EventTarget();
  let attached=false,skips=0,focused=false;
  const name={},button={style:{},focus(){focused=true}};
  const title={style:{},querySelector:()=>name},black={style:{}};
  const card={focus(){},setAttribute(){},remove(){attached=false},querySelector(selector){
    return {'.missionBlack':black,'.missionStamp':title,'button':button}[selector];
  }};
  const doc={createElement:()=>card,body:{classList:{add:k=>classes.add(k),remove:k=>classes.delete(k)},append(){attached=true}}};
  const globals={document:doc,window:win,matchMedia:()=>({matches:reduced})};
  t.after(()=>reel.dispose());
  for(const [key,value] of Object.entries(globals)){
    const old=Object.getOwnPropertyDescriptor(globalThis,key);
    Object.defineProperty(globalThis,key,{value,configurable:true});
    t.after(()=>old?Object.defineProperty(globalThis,key,old):delete globalThis[key]);
  }
  const reel=missionCard('Sound Barrier',()=>skips++);
  function key(code,opts={}){
    const event=Object.assign(new Event('keydown',{cancelable:true}),{code,...opts});
    win.dispatchEvent(event);
    return event.defaultPrevented;
  }
  return {reel,key,button,name,title,black,skips:()=>skips,focused:()=>focused,
    mounted:()=>attached&&classes.has('inMissionCut')};
}

test('the camera clears to black, then shows the mission name before the report',t=>{
  const {reel,name,title,black,mounted,button}=playback(t);
  assert.ok(mounted());
  assert.equal(name.textContent,'Sound Barrier');
  assert.equal(reel.draw(-.1),false);
  reel.draw(.24);
  assert.equal(black.style.opacity,.5);
  assert.equal(title.style.opacity,0);
  reel.draw(.49);
  assert.equal(black.style.opacity,1);
  assert.equal(title.style.opacity,0);
  assert.equal(reel.draw(1),false);
  assert.equal(title.style.opacity,1);
  assert.equal(reel.draw(2.6),true);
  assert.equal(title.style.opacity,0);
  assert.equal(button.style.opacity,0);
  assert.equal(black.style.opacity,1);
  reel.dispose();
  assert.equal(mounted(),false);
});

test('the trigger held across the cut cannot skip it, a deliberate skip fires only once',t=>{
  const {reel,key,button,focused,skips}=playback(t);
  assert.ok(key('Space',{repeat:true}));
  assert.ok(key('Tab'));
  assert.ok(focused());
  assert.equal(skips(),0);
  assert.ok(key('Enter'));
  key('Escape');button.onclick();
  assert.equal(skips(),1);
  assert.ok(reel.draw(-1));
  reel.dispose();
  assert.equal(key('Enter'),false);
  assert.equal(button.onclick,null);
});

test('a reduced-motion report has no zoom and accepts touch activation',t=>{
  const {reel,title,button,skips}=playback(t,true);
  assert.ok(prefersReducedMotion());
  assert.equal(reel.draw(0),false);
  assert.equal(title.style.opacity,1);
  assert.equal(title.style.transform,undefined);
  assert.ok(reel.draw(1.3));
  button.onclick();
  assert.equal(skips(),1);
});
