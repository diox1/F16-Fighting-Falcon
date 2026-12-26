import test from 'node:test';
import assert from 'node:assert/strict';
import {installEscape} from '../dist/escape.js';

function page(t,lock=async()=>{}){
  const doc=new EventTarget(),win=new EventTarget(),calls=[],timers=new Map();
  let now=0,next=0;
  const hint={hidden:true,style:{setProperty(k,v){this[k]=v},removeProperty(k){delete this[k]}}};
  const keyboard={
    lock(keys){calls.push(keys.join(','));return lock()},
    unlock(){calls.push('unlock')}
  };
  const timer=(fn,delay)=>{timers.set(++next,{fn,at:now+delay});return next};
  const clear=id=>timers.delete(id);
  function advance(ms){
    const until=now+ms;
    for(;;){
      const next=[...timers].sort((a,b)=>a[1].at-b[1].at)[0];
      if(!next||next[1].at>until)break;
      now=next[1].at;timers.delete(next[0]);next[1].fn();
    }
    now=until;
  }
  const globals={document:doc,window:win,navigator:{keyboard},setTimeout:timer,clearTimeout:clear,
    requestAnimationFrame:fn=>timer(fn,16),cancelAnimationFrame:clear,performance:{now:()=>now}};
  const original=Object.getOwnPropertyDescriptors(globalThis);
  for(const [k,value] of Object.entries(globals))
    Object.defineProperty(globalThis,k,{value,configurable:true,writable:true});
  function full(value){
    doc.fullscreenElement=value?doc:null;
    doc.dispatchEvent(new Event('fullscreenchange'));
  }
  doc.getElementById=id=>id==='holdExit'?hint:null;
  doc.exitFullscreen=async()=>{calls.push('exit');full(false)};
  function key(type,props={}){
    const event=new Event(type,{cancelable:true});
    Object.assign(event,{key:'Escape',code:'Escape'},props);
    win.dispatchEvent(event);return event;
  }
  const dispose=installEscape(()=>calls.push('back'));
  win.addEventListener('keydown',()=>calls.push('ordinary'));
  t.after(()=>{
    dispose();
    for(const k of Object.keys(globals)){
      if(original[k])Object.defineProperty(globalThis,k,original[k]);
      else delete globalThis[k];
    }
  });
  return {win,doc,full,key,advance,hint,calls,dispose,block:ms=>now+=ms};
}

test('Escape remains ordinary until fullscreen keyboard lock resolves, then a tap goes back once on release',async t=>{
  const {calls,full,key,advance,hint}=page(t);
  key('keydown');key('keyup');
  full(true);await Promise.resolve();
  assert.deepEqual(calls,['ordinary','Escape']);
  assert.ok(key('keydown').defaultPrevented);
  advance(225);key('keydown',{repeat:true});
  assert.ok(hint.hidden);assert.equal(calls.length,2);
  key('keyup');key('keyup');advance(1800);
  assert.deepEqual(calls,['ordinary','Escape','back']);
  full(false);key('keydown');
  assert.deepEqual(calls.slice(-2),['unlock','ordinary']);
});

test('holding displays progress after 300 ms and exits at 1200 ms without backing out or reentering',async t=>{
  const {full,key,advance,hint,calls}=page(t);
  full(true);await Promise.resolve();key('keydown');
  advance(299);assert.ok(hint.hidden);advance(1);assert.ok(!hint.hidden);
  assert.equal(+hint.style['--progress'],.25);
  key('keydown',{repeat:true});advance(899);
  assert.ok(+hint.style['--progress']>.95);assert.ok(!calls.includes('exit'));
  advance(1);key('keyup');advance(2000);
  assert.ok(hint.hidden);assert.deepEqual(calls,['Escape','unlock','exit']);
});

test('blur, pointer actions, hidden documents and unmount all cancel an active press',async t=>{
  const {full,key,advance,hint,calls,win,doc,dispose}=page(t);
  full(true);await Promise.resolve();
  for(const [target,type] of [[win,'blur'],[win,'pointerdown'],[doc,'visibilitychange']]){
    key('keydown');advance(500);target.dispatchEvent(new Event(type));key('keyup');
    advance(1300);assert.ok(hint.hidden);
  }
  key('keydown');dispose();advance(1600);key('keyup');
  assert.deepEqual(calls,['Escape','unlock']);
});

test('a native select consumes Escape without losing default dismissal or navigating',async t=>{
  const {full,key,calls,doc}=page(t);
  full(true);await Promise.resolve();
  let open=true;
  const select={closest:()=>select,matches:()=>open};
  doc.activeElement=select;
  assert.equal(key('keydown').defaultPrevented,false);key('keyup');
  assert.deepEqual(calls,['Escape']);
  open=false;key('keydown');key('keyup');
  assert.deepEqual(calls,['Escape','back']);
});

test('unavailable, denied and synchronous keyboard permission failures preserve ordinary input',async t=>{
  let fail=false;
  const {full,key,calls}=page(t,()=>{if(fail)throw Error();return Promise.reject(Error())});
  for(let i=0;i<3;i++){
    if(i===1)fail=true;
    if(i===2)delete navigator.keyboard;
    full(true);await Promise.resolve();key('keydown');key('keyup');full(false);
  }
  assert.deepEqual(calls,['Escape','ordinary','Escape','ordinary','ordinary']);
});

test('late grants cannot capture Escape outside fullscreen',async t=>{
  let grant;
  const {full,key,calls}=page(t,()=>new Promise(resolve=>grant=resolve));
  full(true);full(false);grant();await Promise.resolve();key('keydown');key('keyup');
  assert.equal(calls.at(-1),'ordinary');assert.equal(calls.at(-2),'unlock');
});

test('a delayed timer cannot turn a long hold into a tap, even if fullscreen exit is denied',async t=>{
  const {doc,key,full,calls,block}=page(t);
  doc.exitFullscreen=async()=>{calls.push('denied');throw Error()};
  full(true);await Promise.resolve();key('keydown');block(1450);key('keyup');
  await Promise.resolve();key('keydown');
  assert.deepEqual(calls,['Escape','unlock','denied','ordinary']);
});
