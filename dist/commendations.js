// Local career progression. A pilot's best flying on each course counts
// once. Repeating an easy flight cannot outrank improving another skill.
const ranks=[
  ['Cadet',0],['Wingman',750],['Flight Lead',2200],['Captain',4100],
  ['Major',6100],['Wing Commander',8000],['Ace',10000]
];
const awards=[
  null,
  ['Clean departure','Command gear up within 3 seconds of liftoff.'],
  ['Below the horizon','Collect every signal without lighting up radar.'],
  ['Eyes on','Keep the aircraft in frame after the first half second of contact.'],
  ['Feather touch','Touch down at 145–175 kt with a sink rate of 3 m/s or less.'],
  ['Cold pursuit','Shoot down the drone with at most two missiles.'],
  ['Darkroom','Record without a break and keep radar exposure below 25%.'],
  ['Sea watch','Guide both bombs without losing sight of a ship for over 0.3 s.'],
  ['Ice racer','Clear every gate in 3 min 35 s or less.'],
  ['First pass','Score a direct hit on your first approach.'],
  ['Steady hand','Keep laser guidance for at least 95% of the drop.'],
  ['Dead center','Film the hatch for 6 s after release and hit with at least 50% precision.'],
  ['Lamplighter','Wake all six harbours without losing the radio.']
];
const ids=awards.map((_,id)=>id).slice(1);
const retryTips=[
  '',
  'Build speed on the runway, then fly a shallow climb so the jet keeps accelerating.',
  'Watch the white preview marker. Set up the turn before reaching the amber diamond.',
  'Close the gap first. Ease off the throttle as the aircraft fills the camera.',
  'Line up well before the threshold. Use a brief nose-up input to soften touchdown.',
  'Brake before a tight bend. Save a missile for a straight near the end of the pass.',
  'Roll level before recording. Wait until the dish is centered to start the camera.',
  'After the first impact, bank left and descend before the second radar sweep.',
  'Build speed on the straights and brake early enough to cross each gate near its center.',
  'Center the spinning dish, then wait for the green release cue. The bomb cannot turn.',
  'Move the sight with the ship after release. Keep the bridge under the crosshair.',
  'Build airspeed before the climb. Once the sensor opens, look for the striped roof hatch.',
  'Watch the white preview marker and start the turn early. Dive when the radio starts to fade.'
];
const eligible=m=>!m.online&&Number.isInteger(m.id)&&!!awards[m.id];
const unit=n=>Math.min(1,Math.max(0,n));
const number=n=>Number.isFinite(n)?Math.max(0,n):0;
// Frame intervals that add up to 3 s can fall on either side of an
// exact half point. Quantize only the final conversion, never the samples.
const scoreInt=n=>Math.round(n+1e-7);
const points=n=>n.toLocaleString('en-US');
const grade=score=>score>=950?'S':score>=840?'A':score>=700?'B':'C';
const states=new WeakMap();
function state(m){
  let s=states.get(m);
  if(!s){
    s={risk:0,peak:0,gearTime:0,acquired:false,breaks:0,guidanceLoss:0};
    states.set(m,s);
  }
  return s;
}

// A few accumulated scalars per live mission. Never attach career data
// to the recorder, multiplayer payloads or analytics.
export function sampleSortie(f,m,dt){
  if(!eligible(m)||f.failure||dt<=0)return;
  const s=state(m);
  if(s.closed)return;
  if(!f.grounded&&(f.stall>.24||f.strain>.61||f.load>1||f.flameout))s.risk+=dt;
  if(m.exposure>s.peak)s.peak=m.exposure;
  if(m.id===1&&!f.grounded&&f.gearTarget&&!s.retracted)s.gearTime+=dt;
  if(m.id===1&&!f.gearTarget)s.retracted=true;
  if(m.id===3){
    if(m.silhouette&&!s.silhouette){s.silhouette=true;s.acquired=false}
    if(m.lock>=.5)s.acquired=true;
    else if(s.acquired&&!m.lock){s.breaks++;s.acquired=false}
  }
  if(m.id===7&&m.bomb?.lost>s.guidanceLoss)s.guidanceLoss=m.bomb.lost;
  if(m.done)s.closed=true;
}

// Each mission pays for a different skill. Keep the measured result
// alongside the goal so a missed ribbon always suggests a concrete retry.
function skill(f,m,s){
  const peak=Math.max(s.peak,number(m.peakExposure),number(m.exposure));
  switch(m.id){
    case 1:{
      const delay=s.gearTime;
      return [unit(1-(delay-1)/8),s.retracted&&delay<=3+1e-6,'Gear up in '+delay.toFixed(1)+' s'];
    }
    case 2:return [unit(1-peak),peak===0,'Peak radar '+Math.ceil(peak*100)+'%'];
    case 12:return [unit(1-peak),peak===0,peak?'Radio lost '+Math.ceil(peak*100)+'%':'The radio never dropped'];
    case 3:return [1/(1+.45*s.breaks),!s.breaks,'Contact breaks '+s.breaks];
    case 4:{
      const sink=number(f.landRate),speed=number(f.landSpeed)*1.943844;
      const band=Math.max(0,145-speed,speed-175);
      return [unit(1-Math.max(0,sink-1.5)/9-band/60),sink<=3&&band===0,
        Math.round(speed)+' kt · '+sink.toFixed(1)+' m/s sink'];
    }
    case 5:{
      const shots=number(m.shots),kill=m.droneKill&&shots>0;
      return [kill?unit(1-.1*(shots-1)-.25*peak):0,kill&&shots<=2,
        (kill?shots+' missile'+(shots===1?'':'s'):'No missile kill')+' · '+Math.ceil(peak*100)+'% radar'];
    }
    case 6:{
      const lost=number(m.frameLosses);
      return [unit(1-.18*lost-.6*peak),!lost&&peak<.25,
        'Recording breaks '+lost+' · '+Math.floor(peak*100)+'% radar'];
    }
    case 7:{
      const lost=Math.max(s.guidanceLoss,number(m.guidanceLoss));
      return [unit(1-lost/2),lost<=.3+1e-6,'Longest guidance gap '+lost.toFixed(2)+' s'];
    }
    case 8:{
      const seconds=number(f.time);
      return [unit((235-seconds)/35),seconds<=215,
        Math.floor(seconds/60)+':'+String(Math.floor(seconds%60)).padStart(2,'0')+' · Target 3:35'];
    }
    default:{
      const a=m.strike||{},accuracy=unit(number(a.precision)),tracked=unit(number(a.guidance));
      const passes=number(a.passes),first=passes===1&&!a.misses;
      if(m.id===9)return [unit(.7*accuracy+(first?.3:.1)),a.hits>0&&first,
        'Approaches '+passes+' · '+Math.floor(accuracy*100)+'% precision'];
      if(m.id===10)return [.6*tracked+.4*accuracy,a.hits>0&&tracked>=.95,
        Math.floor(tracked*100)+'% laser guidance'];
      const evidence=unit(number(a.evidence));
      return [.65*accuracy+.35*evidence,a.hits>0&&accuracy>=.5&&evidence>=1,
        Math.floor(accuracy*100)+'% precision · '+(Math.floor(evidence*60)/10).toFixed(1)+' / 6 s filmed'];
    }
  }
}

function best(settings,id){
  const saved=settings.career?.[id];
  // Existing clear times are proof of completion, never proof of a
  // particular grade or a ribbon on the new course.
  const score=Math.min(1000,Math.floor(number(saved?.score)));
  const ribbon=score>=400&&saved?.ribbon===true;
  const credit=score>=400?score:settings.records?.[id]?400:0;
  return {score:score>=400?score:0,ribbon,xp:credit+(ribbon?100:0)};
}
export function careerSummary(settings){
  let xp=0,ribbons=0;
  for(const id of ids){
    const record=best(settings,id);
    xp+=record.xp;
    if(record.ribbon)ribbons++;
  }
  let level=0;
  while(ranks[level+1]?.[1]<=xp)level++;
  const [rank,base]=ranks[level],next=ranks[level+1];
  return {xp,ribbons,level,rank,base,next:next?.[0],remaining:next?next[1]-xp:0};
}

function ribbon(id,earned){
  return '<i aria-hidden="true" class="pilotRibbon ribbon'+id+(earned?' awarded':'')+'"></i>';
}
// The insignia grows a pair of feathers, then a diamond, at each
// promotion. Use paths instead of an external font or a sprite sheet.
function wings(level){
  const feathers=['M0 3h17v3H4z','M5 7h12v3H9z','M10 11h7v3h-3z'];
  const lines=feathers.slice(0,Math.min(3,level+1)).join('');
  const center=level>=3?'M22 1l4 7-4 7-4-7z':'M22 4l3 4-3 4-3-4z';
  const marks=level>=4?'M10 1h7v1h-7zM27 1h7v1h-7z':'';
  const tips=level>=5?'M11 15h6v1h-6zM27 15h6v1h-6z':'';
  const crown=level===6?'M18 0l1.5 2L18 4l-1.5-2zM26 0l1.5 2L26 4l-1.5-2z':'';
  return '<svg class="pilotWings" aria-hidden="true" viewBox="0 0 44 16" fill="currentColor">'+
    '<path d="'+lines+'"/><path transform="translate(44) scale(-1 1)" d="'+lines+'"/>'+
    '<path d="'+center+marks+tips+crown+'"/></svg>';
}
function progress(c){
  const step=c.xp-c.base;
  return '<progress aria-label="Progress to '+(c.next||'Ace')+'" value="'+(c.next?step:1)+
    '" max="'+(c.next?step+c.remaining:1)+'"></progress>';
}
export function careerHeader(settings,campaign=[]){
  const c=careerSummary(settings);
  const complete=campaign.length>0&&campaign.every(id=>best(settings,id).xp);
  return '<div class="pilotCareer" title="Rank counts your best score on each course plus 100 XP per ribbon.">'+
    '<div><b>'+wings(c.level)+c.rank+'</b><span>'+points(c.xp)+' XP</span></div>'+
    progress(c)+'<div><span>'+(complete?'Northstar complete':c.next?points(c.remaining)+' to '+c.next:'Top rank')+
    '</span><span>'+c.ribbons+' / '+ids.length+' ribbons</span></div></div>';
}
export function sortieBadge(id,settings){
  if(!awards[id])return '';
  const b=best(settings,id);
  if(!b.score)return '';
  const letter=grade(b.score);
  return '<span class="pilotBadge" aria-label="Grade '+letter+(b.ribbon?', '+awards[id][0]+' ribbon':'')+
    '">'+(b.ribbon?ribbon(id,true):'')+'<b>'+letter+'</b></span>';
}
export function briefingReward(id,settings){
  if(!awards[id])return '';
  const [title,goal]=awards[id],b=best(settings,id);
  return '<div class="pilotGoal">'+ribbon(id,b.ribbon)+'<div><b>'+title+' · '+
    (b.ribbon?'Ribbon earned':'Optional +100 XP')+'</b><span>'+goal+'</span>'+
    (b.score?'<small>Best '+grade(b.score)+' · '+points(b.score)+' / 1,000</small>':'')+'</div></div>';
}

function breakdown(label,value,limit){
  return '<span>'+label+' <b>'+value+'</b> / '+limit+'</span>';
}

// Return one stable debrief even if the menu is reopened. A lost sortie
// pays no XP. A better score and a first ribbon pay independently so a
// previously mastered course is still worth flying for the special goal.
export function settleSortie(f,m,settings){
  if(!eligible(m))return '';
  const id=m.id,s=state(m),[title,goal]=awards[id];
  if(s.report)return s.report;
  const prior=best(settings,id);
  if(!m.done||f.failure||f.crashed){
    return '<div class="pilotRetry"><b>Next attempt</b><span>'+
      (prior.score?'Best '+grade(prior.score)+' · '+points(prior.score)+' pts':'')+
      '</span><small>'+retryTips[id]+'</small></div>';
  }
  const before=careerSummary(settings);
  const [fraction,earned,measure]=skill(f,m,s);
  const wear=number(f.damage)*250+Math.min(70,number(f.panels)*12)+(f.gearFailure?80:0);
  const control=Math.max(0,250-scoreInt(wear+s.risk*18));
  const precision=scoreInt(fraction*350),score=400+control+precision;
  if(!settings.career||typeof settings.career!=='object'||Array.isArray(settings.career))settings.career={};
  settings.career[id]={score:Math.max(prior.score,score),ribbon:prior.ribbon||!!earned};
  const now=careerSummary(settings),gain=now.xp-before.xp;
  const promoted=now.level>before.level;
  const first=earned&&!prior.ribbon;
  const change=score>prior.score?(prior.score?'New best +'+(score-prior.score):'First score'):'Best '+points(prior.score);
  const next=now.next?points(now.remaining)+' XP to '+now.next:'Top rank reached';
  const result=first?'Ribbon earned +100 XP':earned?'Ribbon retained':'Ribbon challenge';
  const retry=!earned?goal:control<250?'Avoid damage, stalls and overload to improve handling.':
    !gain&&score<1000?'Improve your best score to earn more XP.':'';
  s.report='<section class="pilotDebrief" aria-label="Pilot evaluation">'+
    '<div class="pilotSummary"><div class="pilotGrade" aria-label="Grade '+grade(score)+'">'+grade(score)+'</div>'+
    '<div class="pilotScore"><b>'+points(score)+' <small>/ 1,000</small></b><span>'+change+'</span></div>'+
    '<div class="pilotRank"><b>'+wings(now.level)+(promoted?'Promoted · ':'')+now.rank+'</b><span>'+
      (gain?'+'+points(gain)+' XP · ':'')+next+'</span>'+progress(now)+'</div></div>'+
    '<div class="pilotParts">'+breakdown('Objective',400,400)+breakdown('Handling',control,250)+breakdown('Skill',precision,350)+'</div>'+
    '<div class="pilotGoal'+(first?' firstRibbon':'')+'">'+ribbon(id,earned)+'<div>'+
      '<b>'+title+' · '+result+'</b><span>'+measure+'</span>'+(retry?'<small>'+retry+'</small>':'')+
    '</div></div></section>';
  return s.report;
}
