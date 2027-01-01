// What the pilot sees of the war on the glass: marks on the canvas, and around
// it the radio, the gun, what hangs under the wings and the next thing to learn.
import {position,clamp} from './flight.js';
import {lines,cast} from './war-lines.js';
import {art} from './edition.js';

const {min,max,abs,hypot,round,atan2,cos,sin,PI}=Math;
const amber='#ffb867',red='#ff6a4d',mint='#b9ffd8',white='#f4f7ff';
const p=position(0,0,0),q=position(0,0,0);
const keycap=(...names)=>names.map(n=>'<kbd>'+n+'</kbd>').join('');
// One lesson, three hands: keys, thumbs, pad.
export const lessons={
  steer:{key:[['↓ ↑','Climb and dive'],['← →','Bank and turn']],touch:[['Stick','Left thumb flies. Pull down to climb']],pad:[['Left stick','Flies. Pull back to climb']]},
  burner:{key:[['Shift','Hold for the burner']],touch:[['A/B','Hold for the burner']],pad:[['RT','Hold for the burner']]},
  gun:{key:[['Space','Hold to fire the cannon at the ring']],touch:[['GUN','Hold to fire at the ring']],pad:[['X','Hold to fire the cannon at the ring']]},
  special:{key:[['X','Fire when the ring has closed'],['T','Another target']],touch:[['Right button','Fire when the ring has closed']],pad:[['B','Fire when the ring has closed']]},
  low:{key:[['↑','Stay under the river banks. Above them their radar fills up']],touch:[['Stick','Stay under the river banks. Above them their radar fills up']],pad:[['Left stick','Stay under the river banks. Above them their radar fills up']]},
  under:{key:[['↑','Stay close to the water. Under 90 m they cannot see you']],touch:[['Stick','Stay close to the water. Under 90 m they cannot see you']],pad:[['Left stick','Stay close to the water. Under 90 m they cannot see you']]},
  beside:{key:[['Shift','Keep up'],['B','Slow down']],touch:[['A/B','Keep up'],['BRAKE','Slow down']],pad:[['RT','Keep up'],['LT','Slow down']]},
  lantern:{key:[['Q','Lanterns'],['X','Let go over the dark water']],touch:[['Swap','Lanterns'],['Right button','Let go over the dark water']],pad:[['Y','Lanterns'],['B','Let go over the dark water']]},
  bomb:{key:[['Q','Bombs'],['X','Let go when the cross sits on the mark']],touch:[['Swap','Bombs'],['Right button','Let go when the cross sits on the mark']],pad:[['Y','Bombs'],['B','Let go when the cross sits on the mark']]}
};
export function speaker(line,pilot){
  const l=lines[line];if(!l)return null;
  return l.who===pilot&&l.or?{who:l.or[0],text:l.or[1],alt:true}:l.who===pilot?null:{who:l.who,text:l.text,alt:false};
}
// The takes one flight may need, by the names of their files.
const take=(id,alt)=>id.replace('.','-')+(alt?'-or':'');
const calls=w=>{const own=(w.flight.id==='cathedral'?'big':w.flight.id)+'.';return Object.keys(lines).filter(id=>id.startsWith(own)||id.startsWith('any.')).map(id=>[id,speaker(id,w.story.pilot)]).filter(([,s])=>s).map(([id,s])=>take(id,s.alt))};
export function createWarHud(root,voice){
  const el=document.createElement('div');el.id='war';el.hidden=true;
  el.innerHTML='<div class="warRadio" role="status" aria-live="polite" hidden><img alt=""><div><b></b><p></p></div></div>'+
    '<div class="warTeach" hidden></div>'+
    '<div class="warHull"><span>Hull</span><i><u></u></i><b></b><em></em></div>'+
    '<div class="warArms"><div class="warGun"><span>Cannon</span><i><u></u></i></div><button class="warSwap" type="button" aria-label="Swap weapon"><kbd>X</kbd><b></b><small></small></button></div>'+
    '<div class="warEdge"></div>';
  root.append(el);
  const pick=s=>el.querySelector(s),radio=pick('.warRadio'),teach=pick('.warTeach'),hull=pick('.warHull'),gun=pick('.warGun'),swap=pick('.warSwap'),edge=pick('.warEdge');
  const shot=document.getElementById('warShot');let shotKey='',owner=null,line=null,until=0,taught='',shown='',teachAt=0,last={};
  const put=(node,key,value)=>{if(last[key]!==value){last[key]=value;node.textContent=value}};
  function reset(){owner=null;line=null;until=0;taught=shown='';last={};radio.hidden=teach.hidden=true;voice?.stop?.()}
  // The queue belongs to the war, the clock to the flight: a pause holds both.
  function talk(w,dt){
    if(line){
      until-=dt;
      if(until<=0){line=null;radio.classList.remove('on');radio.dataset.rest='.5'}
      return;
    }
    const rest=+(radio.dataset.rest||0)-dt;radio.dataset.rest=max(0,rest);
    if(rest>0||!w.queue.length)return;
    // A take that is still on its way gets a moment.
    const first=w.queue[0],alt=speaker(first.id,w.story.pilot)?.alt;
    if(voice?.coming?.(take(first.id,alt))&&(first.late=(first.late??0)+dt)<2.5)return;
    const next=w.queue.shift(),said=speaker(next.id,w.story.pilot);
    if(!said)return;
    line=next.id;
    const words=said.text.split(/\s+/).length,length=voice?.say?.(take(next.id,said.alt))||0;
    until=max(length+.35,1.5+words*.29);
    const face=cast[said.who];
    radio.hidden=false;radio.dataset.who=said.who;
    const img=radio.querySelector('img');img.src=art('faces/'+said.who+'.webp');
    radio.querySelector('b').textContent=face.call;radio.querySelector('p').textContent=said.text;
    requestAnimationFrame(()=>radio.classList.add('on'));
  }
  function update(f,w,dt,{touch,pad,hide,flip}){
    el.hidden=!w?.war||hide||!!w.rescue||f.crashed;
    root.classList.toggle('warring',!!w?.war);
    if(!w?.war)return;
    if(owner!==w){reset();owner=w;voice?.ready?.(calls(w))}
    talk(w,dt);
    const part=w.hull/w.hullMax,state=part<.28?'low':part<.55?'hurt':'';
    if(last.hull!==round(part*100)){last.hull=round(part*100);hull.querySelector('u').style.transform='scaleX('+part+')';hull.querySelector('b').textContent=Math.ceil(part*100);hull.className='warHull '+state}
    put(hull.querySelector('em'),'flares',w.flaresLeft?'Flares '+'●'.repeat(w.flaresLeft):'No flares');
    gun.querySelector('u').style.transform='scaleX('+w.heat+')';gun.classList.toggle('hot',w.hot);
    put(gun.querySelector('span'),'gun',w.hot?'Too hot':'Cannon');
    const s=w.arms[w.arm];
    put(swap.querySelector('b'),'arm',s?.name??'');
    put(swap.querySelector('small'),'rounds',s?(s.rounds?s.rounds+' of '+s.full:'Empty')+(w.arms.length>1&&!touch?', '+(pad?'Y':'Q')+' swaps':''):'');
    const key=(s?.type??'')+(s?.rounds??0);
    if(shotKey!==key&&shot){shotKey=key;shot.innerHTML='<span>'+({missile:'FIRE',rocket:'FIRE',bomb:'DROP'}[s?.type]??'')+'<small>'+(s?.rounds||'empty')+'</small></span>'}
    shot?.classList.toggle('ready',s?.type==='bomb'?w.onMark:w.ready);
    swap.classList.toggle('ready',w.ready);swap.classList.toggle('empty',!s?.rounds);
    swap.classList.toggle('one',w.arms.length<2);
    put(swap.querySelector('kbd'),'swapKey',pad?'B':'X');
    const ache=max(0,1-(w.time-w.hurtAt)/.55);
    edge.style.opacity=max(ache*.9,part<.28?.28+.12*sin(w.time*5):0);
    const want=w.teach&&!w.won&&!w.lost?w.teach:'',kind=pad?'pad':touch?'touch':'key';
    if(want+kind!==taught){
      taught=want+kind;teachAt=w.time;
      const list=lessons[want]?.[kind];
      teach.hidden=!list;
      // "↓ ↑" are two keys, "Left stick" is one name; who doesn't pull to climb gets the arrows the other way round.
      const caps=k=>{const parts=k.split(' ');return parts.every(x=>x.length===1)?parts:[k]},turn=k=>flip?k.replace(/[↑↓]/g,x=>x==='↑'?'↓':'↑'):k;
      if(list)teach.innerHTML=list.map(([k,t])=>'<span>'+keycap(...caps(kind==='key'?turn(k):k))+t+'</span>').join('');
    }
    teach.classList.toggle('gone',w.time-teachAt>14);
  }
  // Canvas marks. screen() gives x, y and whether the point is ahead.
  function draw(c,W,H,f,w,camera,touch){
    if(!w?.war||f.crashed||w.rescue)return;
    const S=clamp(min(W,H)/720,.72,1.5),mid=W/2;
    const see=v=>{
      q.copy(v).applyMatrix4(camera.matrixWorldInverse);const ahead=q.z<0;
      q.applyMatrix4(camera.projectionMatrix);return [(q.x*.5+.5)*W,(.5-q.y*.5)*H,ahead];
    };
    const line=(pts,color,width=1.8)=>{
      c.beginPath();pts.forEach(([x,y],i)=>i?c.lineTo(x,y):c.moveTo(x,y));
      c.lineWidth=width*S+1.6;c.strokeStyle='#04101c99';c.stroke();c.lineWidth=width*S;c.strokeStyle=color;c.stroke();
    };
    const ring=(x,y,r,color,width=1.8,from=0,to=PI*2)=>{
      c.beginPath();c.arc(x,y,r,from,to);c.lineWidth=width*S+1.6;c.strokeStyle='#04101c99';c.stroke();c.lineWidth=width*S;c.strokeStyle=color;c.stroke();
    };
    const say=(t,x,y,size=15,color=white,align='center')=>{
      c.font='700 '+max(12,round(size*S))+'px Barlow,sans-serif';c.textAlign=align;c.textBaseline='middle';
      c.lineWidth=3.2;c.strokeStyle='#04101cc4';c.lineJoin='round';c.strokeText(t,x,y);c.fillStyle=color;c.fillText(t,x,y);
    };
    c.save();c.lineCap='round';c.lineJoin='round';
    const far=r=>r>=950?(r/1000).toFixed(1)+' km':round(r/10)*10+' m';
    // Friends: a small lamp over their heads, never a target.
    for(const u of w.units){
      if(!u.alive||u.side!=='blue'||u.quiet)continue;
      const r=w.dist(u);if(r>14000)continue;
      p.copy(u.pos);p.y+=u.box[1]+8+r*.012;const [x,y,ok]=see(p);
      if(!ok||x<0||x>W||y<0||y>H)continue;
      c.globalAlpha=r<160?.35:.95;
      c.fillStyle='#04101c99';c.beginPath();c.arc(x,y,4.6*S+1.4,0,PI*2);c.fill();
      c.fillStyle=amber;c.beginPath();c.arc(x,y,4.6*S,0,PI*2);c.fill();
      if(r<9000)say(u.name,x,y-15*S,14,'#ffe2bd');
      if((u.sea||u.tell)&&u.hp<u.hpMax){const k=34*S,v=u.hp/u.hpMax;line([[x-k/2,y+11*S],[x+k/2,y+11*S]],'#ffffff44',3);line([[x-k/2,y+11*S],[x-k/2+k*v,y+11*S]],v<.5?red:amber,3)}
      c.globalAlpha=1;
    }
    // The place or the person the order is about.
    const aim=w.guide;
    if(aim&&!w.won&&!w.lost){
      p.copy(aim.pos);const [x,y,ok]=see(p),r=f.pos.distanceTo(aim.pos);
      if(!ok||x<W*.07||x>W*.93||y<H*.12||y>H*.86){
        q.copy(aim.pos).applyMatrix4(camera.matrixWorldInverse);
        const a=atan2(-q.y,q.x),R=min(W,H)*(touch?.3:.36),ax=mid+cos(a)*R,ay=H/2+sin(a)*R*.86;
        c.save();c.translate(ax,ay);c.rotate(a);line([[-8*S,-11*S],[6*S,0],[-8*S,11*S]],'#ffe2bd',3);c.restore();
        say(aim.name+'  '+far(r),clamp(ax,110*S,W-110*S),ay+(sin(a)>.3?-24:24)*S,14,'#ffe2bd');
      }else if(aim.r){
        const k=clamp(aim.r/max(200,r)*H*.9,16*S,H*.3);c.setLineDash([7*S,9*S]);ring(x,y,k,'#ffd9a0',2);c.setLineDash([]);say(aim.name+'  '+far(r),x,y-k-14*S,15,'#ffe2bd');
      }
    }
    // Everybody else who wants something from us.
    const mark=w.mark;
    for(const t of w.list??[]){
      if(mark&&t.u===mark.u&&t.part===mark.part)continue;
      if(t.range>(w.flight.sight??9000))continue;
      const [x,y,ok]=see(t.pos);if(!ok||x<-20||x>W+20||y<-20||y>H+20)continue;
      const r=clamp(1500/max(300,t.range),.55,1)*(t.part?6:8)*S;
      c.globalAlpha=t.u.kind==='mine'?.9:.72;
      line([[x,y-r],[x+r,y],[x,y+r],[x-r,y],[x,y-r]],red,1.6);c.globalAlpha=1;
    }
    if(mark){
      const [x,y,ok]=see(mark.pos),arm=w.arms[w.arm],out=!ok||x<W*.1||x>W*.9||y<H*.14||y>H*.84;
      const name=mark.part?.label||mark.u.name;
      if(out){
        // An arrow on a ring round the middle: turn this way.
        q.copy(mark.pos).applyMatrix4(camera.matrixWorldInverse);
        const a=atan2(-q.y,q.x),R=min(W,H)*(touch?.27:.31),ax=mid+cos(a)*R,ay=H/2+sin(a)*R*.86;
        c.save();c.translate(ax,ay);c.rotate(a);line([[-9*S,-12*S],[7*S,0],[-9*S,12*S]],amber,3.4);c.restore();
        say(name+'  '+far(mark.range),clamp(ax,110*S,W-110*S),ay+(sin(a)>.3?-26:26)*S,14,'#ffe2bd');
      }else{
        const size=clamp(hypot(mark.u.box[0],mark.u.box[1])*(mark.part?.3:1)/max(60,mark.range)*H*1.15,15*S,H*.16),k=size*.42;
        const color=w.time-(mark.u.hitAt??-9)<.09||w.time-(mark.part?.hitAt??-9)<.09?white:red;
        for(const a of [-1,1])for(const b of [-1,1])line([[x+a*(size-k),y+b*size],[x+a*size,y+b*size],[x+a*size,y+b*(size-k)]],color,2.2);
        say(name+'  '+far(mark.range),x,y-size-14*S,15,'#ffd9cf');
        const life=mark.part?mark.part.hp/mark.part.hpMax:mark.u.hp/mark.u.hpMax;
        if(life<.999){const b=max(36*S,size*1.3);line([[x-b/2,y+size+9*S],[x+b/2,y+size+9*S]],'#ffffff3a',3.4);line([[x-b/2,y+size+9*S],[x-b/2+b*max(0,life),y+size+9*S]],red,3.4)}
        if(arm?.type==='missile'&&arm.rounds&&w.aim>.01){
          ring(x,y,size*1.55+(1-w.aim)*30*S,w.ready?mint:amber,w.ready?3:2.2,-PI/2,-PI/2+PI*2*w.aim);
          if(w.ready)say(touch?'LOCKED':'LOCKED',x,y+size+26*S,15,mint);
        }
      }
    }
    // The ring to shoot through.
    if(w.lead&&mark&&mark.range<1700){
      const [x,y,ok]=see(w.lead);
      if(ok){
        const r=(w.inGun?11:14)*S;ring(x,y,r,w.inGun?mint:amber,w.inGun?3:2);
        if(w.inGun){c.fillStyle=mint;c.beginPath();c.arc(x,y,2.4*S,0,PI*2);c.fill()}
      }
    }
    // Where a bomb would land if it left now.
    if(w.fallsAt&&w.arms[w.arm]?.type==='bomb'){
      p.copy(w.fallsAt.point);p.y+=3;let [x,y,ok]=see(p);
      if(ok){
        const low=y>H*.86;y=min(y,H*.86);x=clamp(x,W*.06,W*.94);
        const color=w.onMark?mint:amber,r=17*S;
        ring(x,y,r,color,w.onMark?3.2:2);for(const [a,b] of [[1,0],[-1,0],[0,1],[0,-1]])line([[x+a*r*.55,y+b*r*.55],[x+a*r*1.55,y+b*r*1.55]],color,2);
        if(w.onMark)say('NOW',x,y-30*S,18,mint);else if(low)say('Falls short',x,y-30*S,13,'#ffe2bd');
        if(mark&&!mark.u.air){const [mx,my,m]=see(mark.pos);if(m&&!w.onMark){c.globalAlpha=.5;c.setLineDash([5*S,7*S]);line([[x,y],[mx,my]],amber,1.5);c.setLineDash([]);c.globalAlpha=1}}
      }
    }
    // A missile on us: where from, and what to do.
    if(w.incoming){
      const s=w.incoming;q.copy(s.pos).applyMatrix4(camera.matrixWorldInverse);
      const a=atan2(-q.y-q.z*.35,q.x),R=min(W,H)*.36,pulse=.65+.35*sin(w.time*16);
      const x=mid+cos(a)*R,y=H/2+sin(a)*R*.86;
      c.globalAlpha=pulse;line([[x-cos(a+.5)*22*S,y-sin(a+.5)*22*S],[x,y],[x-cos(a-.5)*22*S,y-sin(a-.5)*22*S]],red,5);c.globalAlpha=1;
      say('MISSILE  '+far(s.range??0),mid,H*.27,21,red);say('Turn hard',mid,H*.27+25*S,16,white);
    }else if(w.flareNote&&w.time-w.flareNote<1.2)say('Flare. It took the bait',mid,H*.27,17,mint);
    if(w.hitAt&&w.time-w.hitAt<.1){const r=9*S;for(const [a,b] of [[1,1],[1,-1],[-1,1],[-1,-1]])line([[mid+a*r,H*.5+b*r],[mid+a*r*1.8,H*.5+b*r*1.8]],white,2)}
    if(w.emptyAt&&w.time-w.emptyAt<1)say('Empty. Swap with '+(touch?'the top button':'Q'),mid,H*.68,16,amber);
    else if(w.waitAt&&w.time-w.waitAt<1)say('No lock yet. Keep it in front of you',mid,H*.68,16,amber);
    const k=w.lastKill;if(k&&w.time-k.time<1.5){c.globalAlpha=clamp((1.5-(w.time-k.time))*2);say(k.name+' down',mid,H*.34,19,amber);c.globalAlpha=1}
    c.restore();
  }
  return {update,draw,reset,swap,el};
}
