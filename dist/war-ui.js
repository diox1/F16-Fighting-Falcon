// The rooms of the campaign: who flies, the table, the hangar, the log book.
// The table and the jet are drawn by the engine; this is the paper on top.
import * as war from './campaign.js';
import {flights,flightById} from './war-flights.js';
import {cast} from './war-lines.js';
import {arms} from './war.js';
import {stationsFor} from './war-kit.js';
import {art} from './edition.js';
import {icon} from './icons.js';

const {pilots,shop}=war;
const face=who=>'<img class="face" src="'+art('faces/'+who+'.webp')+'" alt="" width="360" height="360">';
const crowns=n=>n.toLocaleString('en-US');
const sky=['Clear','Evening sun','Storm','Changing','Cold dawn','Night, northern lights'];
const acts=['','The mail still flies','The ice closes','The long night'];
// What hangs under the wings, drawn from the side, nose to the left.
const shape={
  swift:'<path d="M4 20 14 17H92l6-9h7v24h-7l-6-9H14Z"/><path d="M34 17l7-7h6v7M34 23l7 7h6v-7"/>',
  ember:'<path d="M3 20 16 16H94l8-11h6v30h-6l-8-11H16Z"/><path d="M48 16 60 5h7v11M48 24l12 11h7V24"/>',
  longreach:'<path d="M2 20 20 14H98l8-10h5v32h-5l-8-10H20Z"/><path d="M42 14 74 6v8M42 26l32 8v-8"/>',
  rockets:'<path d="M14 9h80l10 5v12l-10 5H14q-6-11 0-22Z"/><circle cx="17" cy="15" r="2.6"/><circle cx="17" cy="25" r="2.6"/><circle cx="24" cy="20" r="2.6"/>',
  light:'<path d="M14 20q12-10 34-10h20l18 7h8l6-9h6v24h-6l-6-9h-8l-18 7H48Q26 30 14 20Z"/>',
  guided:'<path d="M5 20 15 15h10q10-5 20-5h26l16 6 8-10h9v28h-9l-8-10-16 6H45q-10 0-20-5H15Z"/><path d="M15 15v10M25 15v10"/>',
  heavy:'<path d="M8 20Q20 6 46 6h24l20 9 6-11h11v32H96l-6-11-20 9H46Q20 34 8 20Z"/>',
  giant:'<path d="M3 20Q14 3 42 3h32l20 10 6-11h11v36h-11l-6-11-20 10H42Q14 37 3 20Z"/><path d="M42 3v34M74 3v34"/>',
  plates:'<path d="M20 6h60l12 10v10L80 34H20L8 26V16Z"/><path d="M36 6v28M64 6v28"/>',
  plates2:'<path d="M26 4h60l12 9v9l-12 8H26l-12-8v-9Z"/><path d="M14 20l-6 4v6l10 7h56l8-6"/>',
  cooler:'<path d="M6 16h62v8H6Zm62-5h34v18H68Z"/><path d="M76 11v18M84 11v18M92 11v18"/>',
  barrel:'<path d="M3 17h78v6H3Zm78-7h24v20H81Z"/><path d="M14 13v14M30 13v14"/>',
  seeker:'<path d="M30 20a18 18 0 0 1 18-16h42v32H48a18 18 0 0 1-18-16Z"/><path d="M4 8l20 9M2 20h22M4 32l20-9"/>',
  flares:'<path d="M22 6h66v28H22Z"/><path d="M33 13h8v6h-8Zm18 0h8v6h-8Zm18 0h8v6h-8ZM33 23h8v6h-8Zm18 0h8v6h-8Zm18 0h8v6h-8Z"/>',
  guns:'<path d="M24 34h56l-8-10H36Zm14-10 4-9h18l4 9M50 15 92 4M52 20 94 9"/>',
  repair:'<path d="M12 34 48 6h12l36 28M30 34l22-17h4l22 17M54 34v-6"/>'
};
const picture=id=>'<svg viewBox="0 0 112 40" aria-hidden="true">'+shape[id]+'</svg>';
const shelves=[['Under the wings',['swift','ember','longreach','rockets','light','guided','heavy','giant']],['In the jet',['plates','plates2','cooler','barrel','seeker','flares']],['Lantern Field',['repair','guns']]];
const does=id=>{
  const a=arms[id];if(!a)return '';
  return a.type==='missile'?a.rounds+' missiles · reaches '+(a.range/1000).toFixed(1)+' km':a.type==='rocket'?a.rounds+' rockets, '+a.salvo+' at a time':a.rounds+' bombs · '+a.blast+' m blast';
};

// host: {engine() promise, fly(plan), leave(), click(), sound}
export function createWarRoom(host){
  const el=document.createElement('section');el.id='warRoom';el.hidden=true;el.setAttribute('aria-label','Campaign');
  document.body.append(el);
  let save=null,table=null,bay=null,room='',raf=0,last=0,focus=null,pointer=[0,0],turn=0,labels=new Map(),token=0;
  const $=s=>el.querySelector(s);
  const store=()=>war.keep(save);

  // The engine's canvas lies under this page; each room says what is on it.
  function loop(now){
    if(el.hidden)return;
    raf=requestAnimationFrame(loop);
    const dt=Math.min(.08,(now-last)/1000);
    if(document.hidden||now-last<15)return;
    last=now;
    if(room==='hangar')return;
    if(!table)return;
    table.draw(dt,{focus,pointer,quiet:room==='pilots'||room==='story'});
    for(const p of table.pins(innerWidth,innerHeight)){const b=labels.get(p.id);if(b)b.style.transform='translate('+p.xy[0].toFixed(1)+'px,'+p.xy[1].toFixed(1)+'px)'}
  }
  function lay(){
    const open=war.open(save).map(f=>f.id),later=flights.filter(f=>f.act===save.act);
    table?.set({day:save.day,
      pins:later.map(f=>({id:f.id,pin:f.pin,state:save.done[f.id]?'done':open.includes(f.id)?'open':'later'})),
      counters:[...sea(save),...war.open(save).flatMap(f=>(f.board??[]).map((c,i)=>({id:f.id+i,...c})))]});
  }
  // The war that goes on without anybody asking.
  const sea=s=>[
    {id:'flag',kind:'flagship',at:[-27000+s.day*420,33000-s.day*900],size:5.2},
    {id:'esc1',kind:'frigate',at:[-23500+s.day*420,34600-s.day*900],size:3},
    {id:'esc2',kind:'frigate',at:[-29500+s.day*420,29600-s.day*900],size:3}
  ];
  const html=(name,body)=>{room=name;el.dataset.room=name;el.innerHTML=body;labels=new Map();wire()};
  const head=(title,sub,right='')=>'<header><button class="quit" data-do="back">'+icon('back')+'<span>'+(room==='hangar'?'Table':'Menu')+'</span></button><div class="where"><small>'+sub+'</small><h2>'+title+'</h2></div>'+right+'</header>';
  const purse=()=>'<div class="purse" title="Crowns"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 18h18M4 15 3 6l5 4 4-6 4 6 5-4-1 9Z"/></svg><b>'+crowns(save.crowns)+'</b></div>';
  // Ten lamps along the runway. The last one out ends the act.
  const lamps=()=>'<div class="lamps" role="img" aria-label="Lantern Field '+save.field+' of 100"><span>Lantern Field</span><i>'+Array.from({length:10},(_,i)=>'<u class="'+(save.field>i*10?'on':'')+'"></u>').join('')+'</i></div>';

  // A page that is only told: the first evening, a new act, the end.
  const page=(lines,button,more='')=>{
    focus=null;let i=0;
    html('story','<div class="told">'+more+lines.filter(Boolean).map(t=>'<p style="--i:'+(i++)+'">'+t+'</p>').join('')+'<div class="ends" style="--i:'+i+'">'+button+'</div></div>'+
      '<button class="quit alone" data-do="back">'+icon('back')+'<span>'+(save?'Table':'Menu')+'</span></button>');
    lay2();$('.go')?.focus({preventScroll:true});
  };
  const lay2=()=>{if(save)lay()};
  const title=(small,big)=>'<small>'+small+'</small><h2>'+big+'</h2>';
  const gone=()=>save.lost.includes('ferry'),moth=()=>!!save.done.moth?.home;
  function story(){
    page(['Every winter the ice comes down the coast of Veyra and nobody can do a thing about it.','This winter somebody came down with it.','The Concord wants the fjords before they freeze shut. All that is left to say no is one airfield, one lamp and a handful of people who fly.'],'<button class="go" data-do="pilots">Who flies?</button>');
  }
  function newAct(){
    page(save.act===2?[
      'Grey Anna lies at the bottom of the fjord. The children have already named the fish that live in her.',
      'The passage is freezing from both sides. The Concord cannot go home any more, so it has decided to stay.',
      'For that it needs a road, a harbour full of fuel and some quiet. You have been asked to see to all three.'
    ]:[
      'The Cathedral came down on the high ice. People went out with sledges and brought back copper, a church organ and two cooks, all in working order.',
      gone()?'There is an empty chair by the stove. Nobody moves it.':'Bram sits by the stove and tells everybody how cold the water was. It gets colder every evening.',
      moth()?'Moth has found out where the cups are kept. That is how it starts.':'',
      'The sun stays behind the mountain all day now. They have one great ship left, and she is coming for the lamp.'
    ],'<button class="go" data-do="table">To the table</button>',title('Act '+['','one','two','three'][save.act],acts[save.act]));
  }
  function ending(){
    const lit=save.ending==='lit',through=save.done.strait?.freighters??0;
    page(lit?[
      'She went out at four knots, with a lamp on every rock.',
      'For three hundred years a light has stayed on here for any ship in trouble. It turned out that nobody had ever written down whose ship.',
      gone()?'The first mail of the spring flew under Bram’s old number. It was eleven minutes late. He would have been furious.':'Bram took the mail out the next morning. Two bags for Veyra, and one with nine hundred letters going the other way.',
      moth()?'Moth got a card with a foreign stamp. He read it twice and then he washed everybody’s cups.':'There is a lamp on the hill where Moth went down. Nobody will say who climbs up to light it.'
    ]:[
      'She went down at twenty past four, with nine hundred people. It was very quiet afterwards.',
      'Veyra had won. The lamps had been put out for the attack, and that night nobody went to light them again.',
      gone()?'The first mail of the spring flew under Bram’s old number. Nobody on board said a word.':'Bram flew the mail again in spring. He stopped telling the one about the cold water.',
      moth()?'Moth had friends on her. He still comes to supper. He sits by the door.':'There was a list of names in the paper. Moth would have known most of them.'
    ],'<button class="go" data-do="again">Begin another winter</button><span>Crowns, weapons and parts stay yours.'+(save.endings.length||save.winters?'':' The other way out is still there too.')+'</span>',
    title('Day '+save.day,lit?'The lamps are lit':'The lamps are out')+'<div class="table4">'+['wick','ferry','tinder','moth'].map(p=>{const here=p==='moth'?moth():!save.lost.includes(p);return '<span class="'+(here?'':'gone')+'">'+face(p)+'<b>'+pilots[p].call+'</b></span>'}).join('')+'</div>');
    el.querySelector('.told').classList.add('end',lit?'lit':'out');
  }
  function choose(first){
    const list=first?['wick','ferry','tinder']:war.crew(save);
    html('pilots',head(first?'Who flies first?':'Who flies?',first?'You can change before every flight':'The others stay by the radio')+
      '<div class="crew">'+list.map(id=>{
        const p=pilots[id],ok=first||war.fitToFly(save,id);
        return '<button class="pilot" data-pilot="'+id+'" '+(ok?'':'disabled')+' aria-pressed="'+(!first&&save.pilot===id)+'">'+face(id)+'<span class="tag"><b>'+p.call+'</b><em>'+p.name+', '+p.age+'</em><q>'+p.line+'</q><i class="good">'+p.good+'</i><i class="bad">'+(ok?p.bad:'In bed until day '+save.hurt[id])+'</i></span></button>';
      }).join('')+(!first&&(save.missing||gone())?'<div class="pilot away">'+face(save.missing||'ferry')+'<span class="tag"><b>'+pilots[save.missing||'ferry'].call+'</b><em>'+pilots[save.missing||'ferry'].name+'</em><i class="bad">'+(save.missing?'Somewhere out there on the water':'The chair stays where it is')+'</i></span></div>':'')+'</div>');
  }
  function map(pick){
    const open=war.open(save),all=flights.filter(f=>f.act===save.act);
    focus=pick===null?null:pick??(open.length===1?open[0].id:null);
    html('map',head('Act '+['','one','two','three'][save.act]+': '+acts[save.act],'Veyra, day '+save.day,'<div class="state">'+lamps()+purse()+'</div>')+
      '<div class="pins">'+[...all.filter(f=>!save.done[f.id]&&open.includes(f))].map(f=>'<button class="pin" data-pin="'+f.id+'" aria-pressed="'+(focus===f.id)+'"><span>'+f.name+'</span></button>').join('')+'</div>'+
      '<div class="slipHost">'+(focus?slip(flightById(focus)):open.length?'<div class="hint">'+(open.length>1?'Two things are burning. Pick the first one.':'')+'</div>':rest())+'</div>'+
      '<footer><button class="seat" data-do="crew">'+face(save.pilot)+'<span><b>'+pilots[save.pilot].call+'</b><small>Change pilot</small></span></button><button class="bayDoor" data-do="hangar">'+icon('loadout')+'<span><b>Hangar</b><small>'+save.carry.map(x=>arms[x].name).join(' + ')+'</small></span></button></footer>');
    for(const b of el.querySelectorAll('.pin'))labels.set(b.dataset.pin,b);
    lay();
    (el.querySelector('.slip .go')??el.querySelector('.pin')??el.querySelector('.quit'))?.focus({preventScroll:true});
  }
  const slip=f=>{
    const who=save.pilot==='lamp'?'ferry':'lamp',brief=typeof f.brief==='function'?f.brief(save):f.brief;
    return '<article class="slip"><button class="fold" data-do="fold" aria-label="Put the order down">'+icon('close')+'</button><small>Order '+f.n+' · '+sky[f.weather]+'</small><h3>'+f.name+'</h3><p class="what">'+f.hook+'</p>'+
      '<div class="voice">'+face(who)+'<q>'+brief+'</q></div>'+
      '<dl><div><dt>Pays</dt><dd>'+crowns(f.pay)+' crowns</dd></div><div><dt>New</dt><dd>'+f.new+'</dd></div>'+(f.waits&&war.open(save).length>1?'<div class="wait"><dt>If it waits</dt><dd>'+f.waits+'</dd></div>':'')+'</dl>'+
      '<button class="go" data-fly="'+f.id+'">Fly</button></article>';
  };
  const rest=()=>'<article class="slip"><small>Day '+save.day+'</small><h3>The winter is over</h3><p class="what">'+(save.ending==='lit'?'Every harbour has its lamp back, and the sea is empty in the good way.':'The coast is free and dark.')+'</p><div class="voice">'+face('lamp')+'<q>'+(save.ending==='lit'?'I left mine on all night. At my age you are allowed to waste a little oil.':'I lit mine again. Somebody has to be first.')+'</q></div><button class="go" data-do="again">Begin another winter</button><button class="go quiet" data-do="ending">Read the last page</button></article>';

  // The hangar: the real jet on the left, a shelf on the right.
  let shelf=0,held='swift';
  const drawBay=()=>{if(room==='hangar'&&bay)requestAnimationFrame(()=>{if(room==='hangar'&&!el.hidden)bay(stationsFor(save.carry),turn)})};
  function hangar(){
    focus=null;room='hangar';
    const ids=shelves[shelf][1];if(!ids.includes(held))held=ids.find(x=>save.carry.includes(x))??ids[0];
    const item=shop[held],cost=war.price(save,held),arm=item.kind==='arm',have=arm?save.own.includes(held):item.kind==='part'&&save.parts.includes(held),on=arm&&save.carry.includes(held);
    const name=item.name??arms[held].name,line=held==='swift'?'The one everybody learns with.':held==='light'?'Falls where you tell it to. Be quick about telling it.':item.line;
    const state=id=>{const i=shop[id];return save.carry.includes(id)?'On the jet':i.kind==='arm'&&save.own.includes(id)?'In the store':i.kind==='part'&&save.parts.includes(id)?'Fitted':i.needs&&!save.parts.includes(i.needs)?'After the first layer':war.price(save,id)==null?(id==='guns'?'All three built':'Whole'):crowns(i.cost)};
    html('hangar',head('Hangar','Lantern Field, day '+save.day,'<div class="state">'+lamps()+purse()+'</div>')+
      '<div class="turn" aria-label="Drag to turn the jet"></div>'+
      '<div class="store"><nav>'+shelves.map(([n],i)=>'<button data-shelf="'+i+'" aria-pressed="'+(i===shelf)+'">'+n+'</button>').join('')+'</nav>'+
      '<div class="rack">'+ids.map(id=>'<button class="ware '+(save.carry.includes(id)||save.parts.includes(id)?'on ':'')+(war.price(save,id)!=null&&save.crowns<shop[id].cost?'dear':'')+'" data-ware="'+id+'" aria-pressed="'+(id===held)+'">'+picture(id)+'<b>'+(shop[id].name??arms[id].name)+'</b><small>'+state(id)+'</small></button>').join('')+'</div>'+
      '<div class="held"><div><h3>'+name+'</h3><p>'+line+'</p>'+(does(held)?'<small>'+does(held)+'</small>':'')+'</div>'+
      (on?'<button class="go quiet" disabled>On the jet</button>':have?(arm?'<button class="go" data-do="hang">Hang it on</button>':'<button class="go quiet" disabled>Fitted</button>'):
        cost==null?'<button class="go quiet" disabled>'+state(held)+'</button>':save.crowns<cost?'<button class="go quiet" disabled>'+crowns(cost-save.crowns)+' crowns short</button>':'<button class="go" data-do="buy">'+(item.kind==='repair'?'Repair':item.kind==='field'?'Build':'Buy')+' for '+crowns(cost)+'</button>')+'</div></div>');
    const stage=$('.turn');let grab=null;
    stage.onpointerdown=e=>{stage.setPointerCapture(e.pointerId);grab=[e.clientX,turn]};
    stage.onpointermove=e=>{if(grab){turn=grab[1]+(e.clientX-grab[0])*6.28/innerWidth;drawBay()}};
    stage.onlostpointercapture=()=>{grab=null};
    drawBay();
  }
  async function openHangar(){
    hangar();
    if(!bay){el.classList.add('busy');try{const g=await host.engine();bay=await g.hangar()}finally{el.classList.remove('busy')}}
    drawBay();
  }

  // The log book after a flight.
  function log(id,booked,won,why){
    const f=flightById(id),said=f.words?.(booked.before,booked.result)??['lamp',won?'Good. Come in, it is warm here.':'You are back. We can work with that.'];
    const who=said[0]===booked.before.pilot?'lamp':said[0];
    let at=0;
    focus=id;
    html('log','<article class="slip book"><small>Day '+booked.before.day+' · '+pilots[booked.before.pilot].call+'</small><h3>'+f.name+(won?'':', turned back')+'</h3>'+(won?'':'<p class="what">'+why+'</p>')+
      '<div class="voice">'+face(who)+'<q>'+said[1]+'</q></div>'+
      '<ol>'+booked.list.map(([n,c])=>'<li style="--i:'+(at++)+'"><span>'+n+'</span><b>'+crowns(c)+'</b></li>').join('')+(won?'':'<li style="--i:'+(at++)+'"><span>Half pay for a flight that came home early</span><b></b></li>')+'<li class="sum" style="--i:'+at+'"><span>Crowns</span><b>'+crowns(booked.crowns)+'</b></li></ol>'+
      (booked.fell?'<p class="news bad">The last lamp on Lantern Field went out. The act starts again, with what you had then.</p>':booked.news.filter(n=>n!=='New act').map(n=>'<p class="news">'+n+(/[.!]$/.test(n)?'':'.')+'</p>').join(''))+
      '<div class="ends">'+(won||booked.fell?'':'<button class="go" data-fly="'+id+'">Fly it again</button>')+'<button class="go '+(won||booked.fell?'':'quiet')+'" data-do="'+(won&&save.ending&&id==='last'?'ending':booked.news.includes('New act')?'act':'table')+'">'+(won?id==='last'?'Turn the page':booked.news.includes('New act')?'Act '+['','one','two','three'][save.act]:'Back to the table':'To the table')+'</button></div></article>'+
      '<div class="state alone">'+lamps()+purse()+'</div>');
    lay();$('.go').focus({preventScroll:true});
  }

  function wire(){
    el.onclick=e=>{
      const b=e.target.closest('button');if(!b||b.disabled)return;
      host.click();
      const d=b.dataset;
      if(d.fly)return fly(d.fly);
      if(d.pin)return map(focus===d.pin?null:d.pin);
      if(d.pilot){
        if(!save){save=war.fresh(d.pilot);save.mark=structuredClone(save)}
        else save={...save,pilot:d.pilot};
        store();return map();
      }
      if(d.shelf){shelf=+d.shelf;return hangar()}
      if(d.ware){held=d.ware;return hangar()}
      ({back,pilots:()=>choose(true),crew:()=>choose(false),hangar:openHangar,table:()=>map(),act:newAct,ending,again(){save=war.thaw(save);store();map()},fold:()=>map(null),
        hang(){save=war.equip(save,held);store();hangar()},
        buy(){const n=war.buy(save,held);if(n){save=n;store();host.sound?.('reload');hangar()}}})[d.do]?.();
    };
  }
  function back(){
    if(room==='hangar'||room==='log'||room==='pilots'&&save)return map();
    if(room==='pilots')return story();
    if(room==='story'&&save)return map();
    close();host.leave();
  }
  const plan=id=>({flight:flightById(id),id,fit:war.fit(save),story:war.story(save),seed:save.day*977+(save.tries[id]??0)*31+7});
  function fly(id){close();host.fly(plan(id))}
  async function show(next){
    const t=++token;
    el.hidden=false;el.classList.add('busy');document.body.classList.add('atWar');
    if(!el.innerHTML)el.innerHTML='<p class="wait">Unrolling the chart</p>';
    const game=await host.engine();
    if(t!==token||el.hidden)return;
    game.resize();
    table??=await game.table();
    if(t!==token||el.hidden)return;
    last=performance.now();
    el.classList.remove('busy');next();
    if(!save)table.set({day:1,pins:[],counters:sea({day:1})});
    cancelAnimationFrame(raf);raf=requestAnimationFrame(loop);
  }
  function open(){save=war.load();return show(()=>save?map():story())}
  function close(){token++;document.body.classList.remove('atWar');el.hidden=true;el.innerHTML='';room='';cancelAnimationFrame(raf)}
  // A flight is over: book it, save it, then talk about it.
  function result(id,f,m){
    const won=!!m.won&&!f.failure,extra=(won&&m.flight.finish?.(m))||{},before=save??war.load()??war.fresh(m.story.pilot);
    const result={won,earned:m.earned,hull:Math.max(0,m.hull/m.hullMax),kills:m.kills,down:!won&&!!f.failure,extra,war:m};
    const booked={...war.settle(before,id,result),before,result};
    save=booked.save;store();
    return show(()=>log(id,booked,won,typeof m.lost==='string'?m.lost:f.failure||'The jet did not come back.'));
  }
  el.addEventListener('pointermove',e=>{if(e.pointerType==='mouse')pointer=[e.clientX/innerWidth*2-1,e.clientY/innerHeight*2-1]});
  addEventListener('resize',()=>{if(!el.hidden)host.engine().then(g=>{g.resize();drawBay()})});
  const again=plan=>host.fly({...plan});
  return {open,close,back,result,plan,again,get showing(){return !el.hidden},get room(){return room}};
}
