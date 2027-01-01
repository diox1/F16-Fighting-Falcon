import {edition,art} from './edition.js';
import {creditsHTML} from './credits.js';
import {beginScore,showScore,leaveScore,lanternPoints} from './scores.js';
import {createPresence} from './presence.js';
import {patchNotice} from './patch-client.js';
import {playerBuild} from './multiplayer-client.js';
import {track} from './analytics.js';
import {createLobby} from './lobby.js';
import {matchOptions,canManage} from './match-menu.js';
import {installEscape} from './escape.js';
import {fullscreenControl} from './fullscreen.js';
import {configure,presets,presetName,capacity,loadBand} from './payload.js';
import {targetType,targetTypes,strikeSelector,weatherStrip,departure} from './free-setup.js';
import {stationDeck} from './bay-controls.js';
import {frameCadence,menuFps,flightRates} from './instrumentation.js';
import {motionBlurPreference} from './profile.js';
import {watchDownloads,preparing,report} from './assets.js';
import {icon} from './icons.js';
import {careerHeader,sortieBadge,briefingReward,settleSortie} from './commendations.js';
import {difficultyNames,difficultyTier} from './difficulty.js';
import {missionSteps,firstMove,prepareTakeoff} from './briefing.js';
import {missions,campaign,locations} from './missions.js';
import {fronts} from './atmosphere.js';
import {createSound} from './sound.js';
import {createWarRoom} from './war-ui.js';
import {FT,NM} from './flight.js';

const $=id=>document.getElementById(id),sound=createSound();
const coarse=matchMedia('(pointer:coarse)').matches||navigator.maxTouchPoints>0;
const motion=matchMedia('(prefers-reduced-motion: reduce)');
const settings={theme:0,menuSound:0,...motionBlurPreference({},motion.matches),loadout:configure(),enemies:false,difficulty:0,targets:false,autoQuality:true,stats:false,nativeResolution:true,flightLimit:0,adaptiveScenery:true,adaptiveClouds:true,touch:coarse,location:0,weather:0,volume:.30,musicVolume:.10,lobbyMusic:true,flightMusic:true,mute:false,assist:false,invert:true,radio:true,shake:true,quality:coarse?0:1,view:0,hints:true,records:{}};
const storage='fjordlight-v1';
try{
  const saved=localStorage.getItem(storage);
  const previous=JSON.parse(saved??'{}');
  // Weather is a choice for this session. Always join the Fair loading
  // frame on a fresh visit, including upgrades from a saved storm.
  Object.assign(settings,previous,motionBlurPreference(previous,motion.matches),{weather:0});
  settings.loadout=configure(settings.loadout);
}catch{}
// A flight cap is opt-in per browser. The former boolean default
// was also stored by unrelated settings changes in the previous build.
delete settings.limit60;
settings.difficulty=difficultyTier(settings.difficulty);
settings.targetType=targetType(settings.targetType);
if(!Number.isInteger(settings.flightLimit)||settings.flightLimit<0||settings.flightLimit>=flightRates.length)settings.flightLimit=0;
const looks=['Graphite','Field','Ice','Amber'];
function applyLook(){
  document.documentElement.dataset.theme=(looks[settings.theme]||looks[0]).toLowerCase();
}
applyLook();
function save(){try{localStorage.setItem(storage,JSON.stringify({...settings,weather:0}))}catch{}}
let engine=null,active=false,dialog='',gamePromise=null,currentId=0,loading=false,generation=0,finished=false,exitDialog=null;
let lastFocus=null;
function score(){
  const enabled=active?settings.flightMusic:settings.lobbyMusic;
  const audible=enabled&&!settings.mute&&settings.volume>0&&!document.hidden;
  sound.music(active?'flight':'lobby',audible?settings.musicVolume:0);
}
function audio(){
  score();
  sound.volume(settings.mute?0:settings.volume);
  sound.radio(settings.radio);
  $('volumeMenu').innerHTML=$('mute').innerHTML=icon(settings.mute||!settings.volume?'mute':'volume');
  const vol=Math.round(settings.volume*100);
  $('quickVolume').value=vol;
  $('volumeReadout').textContent=settings.mute?'Off':vol+'%';
  if($('soundLevel'))$('soundLevel').textContent=vol+'%';
  if($('musicLevel'))$('musicLevel').textContent=Math.round(settings.musicVolume*100)+'%';
  if($('hearClick'))$('hearClick').disabled=settings.mute||!vol||settings.menuSound===3;
  $('mute').title=settings.mute?'Enable sound':'Mute sound';
  $('mute').setAttribute('aria-label',$('mute').title);
}
function select(){sound.start();sound.play('menu',settings.menuSound)}
// Record intentional navigation at entry points. Rendering a modal, restoring
// a parent screen and moving focus through the roster are not new visits.
const menuOpen=menu=>track('menu_open',{menu});
const slug=key=>key.replace(/[A-Z]+/g,s=>'_'+s.toLowerCase());
function loadError(stage,error){
  track('load_error',{stage,error_kind:/webgl/i.test(error?.message)?'webgl':'asset'});
}
function weather(){
  const w=fronts[settings.weather];
  $('weather').innerHTML=icon(w.icon)+w.name+icon('down');
  $('weatherOptions').innerHTML=fronts.map((s,i)=>'<button data-weather="'+i+'">'+icon(s.icon)+'<span>'+s.name+'<small>'+s.brief+'</small></span>'+(s===w?icon('check'):'')+'</button>').join('');
}
function weatherMenu(open){
  if(open)menuOpen('weather');
  $('weatherOptions').hidden=!open;
  $('weather').setAttribute('aria-expanded',String(open));
}
function startingPoint(){
  const location=locations[settings.location]||locations[0];
  $('location').innerHTML=icon('pin')+location.name+icon('down');
  $('locations').innerHTML='<div class="briefTag">Free Flight start</div>'+locations.map((s,i)=>
    '<button data-location="'+i+'"><span>'+s.name+'<small>'+s.brief+'</small></span>'+(s===location?icon('check'):'')+'</button>').join('');
}
function locationMenu(open){
  if(open)menuOpen('location');
  $('locations').hidden=!open;
  $('location').setAttribute('aria-expanded',String(open));
}
$('location').onclick=()=>{select();locationMenu($('locations').hidden)};
audio();weather();startingPoint();
// Unlock audio on the first intentional gesture, including a drag on the jet.
function unlockSound(){
  sound.start();
  document.removeEventListener('pointerdown',unlockSound,true);
  document.removeEventListener('keydown',unlockSound,true);
}
document.addEventListener('pointerdown',unlockSound,true);
document.addEventListener('keydown',unlockSound,true);
function mixer(open){
  if(open)menuOpen('mixer');
  $('mixer').hidden=!open;
  $('volumeMenu').setAttribute('aria-expanded',String(open));
}
$('volumeMenu').onclick=()=>mixer($('mixer').hidden);
$('quickVolume').oninput=e=>{settings.volume=+e.target.value/100;settings.mute=false;audio();save()};
$('quickVolume').onchange=()=>{select();settingChanged('volume')};
document.addEventListener('pointerdown',e=>{if(!e.target.closest('#mixer,#volumeMenu'))mixer(false)});
$('mute').onclick=()=>{settings.mute=!settings.mute;audio();save();select();settingChanged('mute')};
$('weather').onclick=()=>{select();weatherMenu($('weatherOptions').hidden)};
document.addEventListener('click',e=>{
  const btn=e.target.closest('[data-weather]');
  if(btn){
    const choice=+btn.dataset.weather;
    if(fronts[choice]&&choice!==settings.weather){settings.weather=choice;settingChanged('weather')}
    select();weather();save();$('weather').focus();
  }
  const place=e.target.closest('[data-location]');
  if(place){
    const choice=+place.dataset.location;
    if(locations[choice]&&choice!==settings.location){settings.location=choice;settingChanged('location')}
    select();startingPoint();save();$('location').focus();
  }
  if(!e.target.closest('#weather'))weatherMenu(false);
  if(!e.target.closest('#location'))locationMenu(false);
});
const fullscreen=fullscreenControl($('expand'),sheet=>{
  if(dialog)return;
  if(sheet){
    if(active&&!inMatch())engine.pause();
    menuOpen('install');
    modal('Play full screen',sheet,active?resume:null);
    $('shade').className='installMode';
  }else if(active)engine.toast('Full screen unavailable');
  else modal('Full screen','<p>This browser restricts full screen. Use your browser’s full screen command to expand the game.</p>');
});
function goBack(){
  if(lobby.dismissChat())return;
  if($('resetKit')?.open){$('keepKit').click();return}
  if($('confirmStrike')?.open){$('confirmStrike').close();return}
  if(!$('replay').hidden){$('closeTape').click();return}
  if(viewer){$('dismiss').click();return}
  if(dialog==='Loadout'&&$('choices')){$('parts').querySelector('[aria-expanded=true]').click();return}
  if(!$('mixer').hidden){mixer(false);$('volumeMenu').focus();return}
  if(loading)cancelLoad();else if(warRoom.showing)warRoom.back();else if(dialog)back();else if(active)pause();else {weatherMenu(false);locationMenu(false)}
}
installEscape(goBack);
$('expand').onclick=()=>{select();fullscreen()};
document.addEventListener('fullscreenchange',()=>{
  track('setting_change',{setting:'fullscreen',option:Number(!!document.fullscreenElement)});
  $('expand').innerHTML=icon(document.fullscreenElement?'shrink':'expand');
  $('expand').setAttribute('aria-label',$('expand').title=document.fullscreenElement?'Exit full screen':'Full screen');
});
function modal(title,html,back=null){
  if(!dialog)lastFocus=document.activeElement;
  mixer(false);
  $('shade').className='';
  $('panelHeading').textContent=dialog=title;$('content').innerHTML=html;$('shade').hidden=false;
  $('panel').scrollTop=0;
  $('menu').inert=$('flight').inert=true;
  if(inMatch())engine.matchOverlay(true);
  exitDialog=back;
  $('close').focus({preventScroll:true});activity();
}
let closeChart;
function hide(){
  closeChart?.();closeChart=null;
  $('shade').hidden=true;dialog='';exitDialog=null;activity();
  $('menu').inert=$('flight').inert=false;
  if(inMatch())engine.matchOverlay(false);
  if(lastFocus && lastFocus.offsetParent)lastFocus.focus({preventScroll:true});
}
function back(){
  if(!dialog)return;
  select();
  if(exitDialog)exitDialog();
  else hide();
}
$('close').onclick=back;
$('shade').addEventListener('click',e=>{if(e.target===$('shade'))back()});
const button=(name,txt,ico,primary=false)=>'<button data-go="'+name+'" class="'+(primary?'primary ':'')+'action">'+(ico?icon(ico):'')+txt+'</button>';
const options=(field,names,auto='')=>'<select id="s-'+field+'" data-set="'+field+'">'+(auto?'<option value="-1">Auto · '+auto+'</option>':'')+names.map((n,i)=>'<option value="'+i+'" '+(i===settings[field]?'selected':'')+'>'+n+'</option>').join('')+'</select>';
const row=(field,title,control,help='')=>'<div class="row"><label for="s-'+field+'">'+title+(help?'<small>'+help+'</small>':'')+'</label>'+control+'</div>';
const toggle=(key,title,help)=>row(key,title,'<input type="checkbox" data-set="'+key+'" id="s-'+key+'" '+(settings[key]?'checked':'')+'>',help);
const difficultyRow=()=>row('difficulty','NPC difficulty',options('difficulty',difficultyNames));
const profiles=['Performance','Balanced','High detail'];
const sections=['Graphics','Flight','Controls','Audio'];
const desc={
  motionBlur:'Speed widens the view and blurs scenery toward the edges. Afterburner adds a brief chase camera pullback. The jet and instruments stay sharp.',
  theme:'Choose the menu palette. Flight symbology and warning colors stay consistent in every style.',
  quality:'Auto checks your device. On phones it tests real flight frames, raises detail when smooth and backs off under load. Manual profiles stay fixed.',
  nativeResolution:'Use your display’s resolution up to 4K. Auto can still adjust detail on phones. Turn this off to let the graphics profile control resolution too.',
  flightLimit:'Uncapped follows your display refresh rate. The menu is limited to '+menuFps+' FPS.',
  adaptiveScenery:'Reduce scenery resolution in complex scenes to protect frame rate. The aircraft and instruments stay sharp.',
  adaptiveClouds:'Reconstruct clouds over successive frames and ease the workload during slow frames.',
  stats:'See frame rate, resolution, draw calls and GPU time when available. Press ~ to toggle the overlay.',
  difficulty:'Easy gives you a wider lock and more time to evade in Free Flight. Harder pilots react sooner and turn faster. The host chooses co-op difficulty.',
  weather:'Choose sunlight, a thunderstorm or moving weather fronts. Changes also apply when you resume a flight.',
  view:'Chase follows slightly to the side. Cycle cameras in flight with C.',
  assist:'Limit bank angle and roll the wings level when you release the controls.',
  shake:'Feel runway texture, wind and high loads through subtle camera motion.',
  touch:'Show the flight stick, throttle buttons and tilt controls. Hold your phone sideways to fly.',
  invert:'Pull back to climb on keyboard, mouse and touch.',
  hints:'Show a short control guide at the start of each flight.',
  volume:'Adjust all sounds including music. The home speaker controls the same mix.',
  musicVolume:'Set the music level relative to the master volume. Radio calls briefly lower the music.',
  lobbyMusic:'Play music in the main menu, hangar and mission briefing.',
  flightMusic:'Play music during flights. Turn both music switches off to hear only the game sounds.',
  mute:'Silence the game without changing the volume level.',
  menuSound:'Choose a click for menus and equipment changes. Select a sound to hear it, or use Preview to listen again. Off leaves flight audio intact.',
  radio:'Hear mission instructions and flight calls.'
};
// Only authored setting keys and bounded choices leave this module. Volume is
// grouped in tens of percent and recorded on change, never while dragging.
function settingChanged(key){
  if(!Object.hasOwn(desc,key)&&!['enemies','targets','targetType','location'].includes(key))return;
  const option=key==='targetType'?Object.keys(targetTypes).indexOf(settings.targetType):key==='quality'&&settings.autoQuality?-1:
    key==='volume'||key==='musicVolume'?Math.round(settings[key]*10):Number(settings[key]);
  if(Number.isInteger(option)&&option>=-1&&option<=Math.max(10,locations.length-1)){
    track('setting_change',{setting:slug(key),option});
  }
}
function outputReadout(){
  if(!$('s-quality'))return;
  const pixels=$('world').width+' × '+$('world').height;
  $('detailReadout').textContent=profiles[settings.quality]+'   /   '+pixels;
  $('s-quality').options[0].textContent='Auto · '+profiles[engine.autoProfile()];
}
// A paused flight can rotate while Graphics is open. Read after the
// renderer has resized so the displayed numbers match its new buffer.
window.addEventListener('resize',()=>{if($('s-quality'))requestAnimationFrame(outputReadout)});
function describe(key){
  if(!$('settingTitle')||!desc[key])return;
  const line=$('s-'+key).closest('.row');
  $('settingTitle').textContent=line.querySelector('label').textContent;
  $('settingInfo').textContent=desc[key];
  $('options').nextElementSibling.querySelector('.scope').classList.toggle('themePreview',key==='theme');
  outputReadout();
  for(const item of $('options').querySelectorAll('.row'))item.classList.toggle('chosen',item===line);
}
function preferences(tab='Graphics',device=settings.touch?'Mouse & touch':'Keyboard'){
  if(dialog!=='Settings')menuOpen(tab==='Controls'?'controls':'settings');
  else if(sections.includes(tab)&&$('tab-'+tab).getAttribute('aria-selected')!=='true')menuOpen(tab.toLowerCase());
  const profile=options('quality',profiles,profiles[engine.autoProfile()]);
  const vol=Math.round(settings.volume*100);
  const settingsHTML={
    Graphics:()=>row('quality','Graphics profile',profile)+toggle('nativeResolution','Native resolution')+
      row('flightLimit','Flight frame rate',options('flightLimit',flightRates.map(hz=>hz?hz+' FPS':'Uncapped')))+
      row('motionBlur','Motion blur',options('motionBlur',['Off','Subtle','Cinematic']))+
      toggle('adaptiveScenery','Adaptive scenery')+toggle('adaptiveClouds','Adaptive clouds')+toggle('stats','Stats for nerds')+
      row('theme','Interface style',options('theme',looks)),
    Flight:()=>difficultyRow()+row('weather','Weather',options('weather',fronts.map(w=>w.name)))+
      row('view','Starting view',options('view',['Chase','Cockpit','Wide chase']))+
      toggle('assist','Bank assist')+toggle('shake','Camera vibration')+toggle('hints','Control hints'),
    Controls:()=>toggle('invert','Invert pitch')+toggle('touch','On-screen controls')+controlGuide(device),
    Audio:()=>row('volume','Master volume','<input id="s-volume" type="range" min="0" max="100" value="'+vol+'" data-set="volume"><output id="soundLevel" for="s-volume">'+vol+'%</output>')+toggle('mute','Mute sound')+
      (!edition.music.lobby&&!edition.music.flight?'':row('musicVolume','Music volume','<input id="s-musicVolume" type="range" min="0" max="100" value="'+Math.round(settings.musicVolume*100)+'" data-set="musicVolume"><output id="musicLevel" for="s-musicVolume">'+Math.round(settings.musicVolume*100)+'%</output>'))+
      (edition.music.lobby?toggle('lobbyMusic','Lobby music'):'')+(edition.music.flight?toggle('flightMusic','In-flight music'):'')+
      row('menuSound','Selection sound','<div class="soundPicker">'+options('menuSound',['Soft tap','Avionics','Toggle switch','Off'])+
        '<button id="hearClick" '+(settings.mute||!vol||settings.menuSound===3?'disabled':'')+'>'+icon('volume')+'Preview</button></div>')+(edition.radio?toggle('radio','Radio calls'):'')
  };
  modal('Settings','<nav class="sectionTabs" role="tablist" aria-label="Settings">'+sections.map(t=>
    '<button id="tab-'+t+'" role="tab" data-section="'+t+'" aria-controls="options" aria-selected="'+(t===tab)+'" tabindex="'+(t===tab?0:-1)+'">'+t+'</button>').join('')+'</nav>'+
    '<div class="settingsGrid"><div role="tabpanel" aria-labelledby="tab-'+tab+'" id="options">'+settingsHTML[tab]()+'</div>'+
    '<aside class="briefing"><div class="scope" aria-hidden="true"><div class="miniMenu"><img src="'+art('logo.webp')+'" alt=""><b>Free flight</b><span>Loadout</span><span>Missions</span>'+(edition.online?'<span>Multiplayer</span>':'')+'<span>Settings</span></div></div><h3 id="settingTitle"></h3><p id="settingInfo"></p><div id="detailReadout"></div></aside></div>'+
    '<div class="configFoot"><button data-go="back"><kbd>Esc</kbd> Back</button><img src="'+art('logo.webp')+'" alt=""></div>',active?pauseMenu:null);
  $('shade').className='settingsMode';
  if($('s-quality')&&settings.autoQuality)$('s-quality').value='-1';
  const show=e=>describe(e.target.closest('.row')?.querySelector('[data-set]')?.dataset.set);
  $('options').onpointerover=show;
  $('options').onfocusin=show;
  describe($('options').querySelector('[data-set]').dataset.set);
  $('tab-'+tab).focus({preventScroll:true});
}
$('content').addEventListener('keydown',e=>{
  const tab=e.target.dataset.section;
  if(!tab||!['ArrowLeft','ArrowRight','Home','End'].includes(e.key))return;
  e.preventDefault();
  const i=e.key==='Home'?0:e.key==='End'?3:(sections.indexOf(tab)+(e.key==='ArrowLeft'?3:1))%4;
  preferences(sections[i]);
});
$('content').addEventListener('input',e=>{
  const el=e.target,k=el.dataset.set;
  if(!k)return;
  if(k==='volume'){settings.volume=+el.value/100;settings.mute=false;if($('s-mute'))$('s-mute').checked=false}
  else if(k==='musicVolume')settings.musicVolume=+el.value/100;
  else if(k==='targetType')settings.targetType=targetType(el.value);
  else if(k==='quality'){
    // Read the recommendation before leaving manual mode. In Auto the
    // readout reports the active, potentially adapted quality instead.
    const useAuto=el.value==='-1';
    settings.quality=useAuto?engine.autoProfile():+el.value;
    settings.autoQuality=useAuto;
  }else settings[k]=el.type==='checkbox'?el.checked:+el.value;
  if(k==='stats')showStats();
  if(k==='motionBlur')settings.autoMotionBlur=false;
  if(k==='theme')applyLook();
  if(['quality','nativeResolution','adaptiveClouds','adaptiveScenery'].includes(k))engine?.resize();
  if(k==='touch')engine?.touchControls();
  if(k==='view'&&active)engine?.view(settings.view);
  if(k==='invert'&&$('guide')){
    const device=$('guide').querySelector('[aria-pressed=true]').dataset.tab;
    $('guide').outerHTML=controlGuide(device);
  }
  if(k==='location')startingPoint();
  if(dialog==='Free Flight')freeSummary();
  if(dialog==='Settings')describe(k);
  audio();weather();save();
});
$('content').addEventListener('change',e=>{
  const key=e.target.dataset.set;
  if(!key)return;
  if(key!=='mute')select();
  settingChanged(key);
});
const controls={
  Keyboard:[['Pitch up / down','↑','↓'],['Bank left / right','←','→'],['Throttle up / down','W','S'],['Rudder left / right','A','D'],['Eject while airborne','Hold E · 1.25 s'],['Afterburner','Hold Shift'],['Airbrake / wheel brakes','Hold B'],['Line up when stopped on carrier','Hold B · 1.5 s'],['Level and recover','Hold Ctrl'],['Freefall · Dive / slow','↑','↓'],['Spread out / chute brake','Hold Shift'],['Skip recovery','Hold X · 1.25 s'],['Landing gear','G'],['Change view','C'],['Free look','Hold L + mouse'],['Fire or record · Hold to follow a weapon','Space'],['Select weapon','Q'],['Toggle strike camera','X'],['Map / HUD','M','H'],['Track or switch targets offline','T'],['Multiplayer chat','T'],['Switch multiplayer target','Y'],['Reload 5 s after firing','R'],['Drop fuel tanks','J'],['Toggle refueling route','N'],['Stats for nerds','~'],['Flight menu / full screen','Esc','F']],
  'Mouse & touch':[['Pitch and bank','Hold left + drag'],['Free look','Hold right + drag'],['Mission action','Arm / Fire / Record'],['Reload 5 s after firing','Reload'],['Phone motion control','Phone tilt'],['Recalibrate','Center'],['Toggle refueling route','Tap fuel'],['Adjust throttle','Scroll'],['Touch steering','Joystick'],['Touch throttle','+','−'],['Touch afterburner','A/B'],['Touch brakes','BRAKE'],['Line up when stopped on carrier','Hold BRAKE · 1.5 s'],['Touch recovery','LEVEL'],['Parachute airbrake','Hold Airbrake'],['Skip recovery','Hold Cut chute · 1.25 s']],
  Gamepad:[['Pitch and bank','Left stick'],['Look around','Right stick'],['Throttle up / down','D-pad ↑','D-pad ↓'],['Rudder','LB','RB'],['Afterburner','RT'],['Brakes','LT'],['Line up when stopped on carrier','Hold LT · 1.5 s'],['Parachute airbrake','Hold LT'],['Skip recovery','Hold B · 1.25 s'],['Landing gear','B'],['Level and recover','Hold A'],['Change view','Y'],['Map','X'],['Switch target','R3'],['Reload weapons','D-pad →'],['Drop tanks','L3'],['Mission action','View'],['Flight menu','Start']]
};
function controlPanel(tab){preferences('Controls',tab)}
function controlGuide(tab){
  const keys=controls[tab].map(pair=>pair[0]==='Pitch up / down'&&settings.invert?[pair[0],'↓','↑']:pair);
  return '<section id="guide"><div class="tabs">'+Object.keys(controls).map(t=>'<button data-tab="'+t+'" aria-pressed="'+(t===tab)+'">'+t+'</button>').join('')+'</div>'+
    keys.map(([name,...keys])=>'<div class="row"><span>'+name+'</span><div class="keys">'+keys.map(k=>'<kbd>'+k+'</kbd>').join('')+'</div></div>').join('')+
    '<p>'+(tab==='Gamepad'?'Use a standard gamepad. Pull back to climb.':tab==='Mouse & touch'?('Hold the left button. Drag '+(settings.invert?'down':'up')+' to climb or sideways to bank. Return to the starting point or release to center the stick. Hold Ctrl to level. Hold L or the right mouse button and drag to look around. Keep the pointer at either side to turn continuously. Release to recenter. Turn your phone sideways and tap Phone tilt while holding it comfortably. Tap Center to recalibrate or Joystick to switch back. Lower an edge to bank or tip the top toward you to climb. Hold the eye button and drag to look around.'):('In supported fullscreen browsers tap Esc to go back or hold it to exit. Use A and D for rudder. Hold L and drag to either edge to keep looking around. Release to recenter. '+(settings.invert?'Press ↓ to climb.':'Press ↑ to climb.')))+' Bank to turn. Add a little pitch up to tighten the turn.</p></section>';
}
function freeSummary(){
  for(const key of ['enemies','targets']){
    const detail=$(key+'Detail');
    detail.hidden=!settings[key];
    detail.querySelector('select').disabled=detail.hidden;
    $('s-'+key).setAttribute('aria-controls',detail.id);
  }
  $('skyName').textContent=fronts[settings.weather].name;
  const plan=departure(settings);
  $('manifest').textContent=plan.manifest;
  $('freeHelp').textContent=plan.help;
  $('freeDeparture').classList.toggle('missingStores',plan.missingBombs||plan.missingMissiles);
}
function freeFlight(){
  if(dialog!=='Loadout')menuOpen('free_flight');
  modal('Free Flight','<div class="freeSetup">'+
    row('location','Start',options('location',locations.map(l=>l.name)))+
    weatherStrip(fronts,settings.weather,icon)+
    toggle('enemies','Enemy aircraft')+
    '<div class="freeDetail" id="enemiesDetail">'+difficultyRow()+'</div>'+
    toggle('targets','Strike targets')+
    '<div class="freeDetail" id="targetsDetail">'+row('targetType','Target type',strikeSelector(settings.targetType))+'</div></div>'+
    '<div id="freeDeparture"><div aria-live="polite"><div id="manifest"></div><p id="freeHelp"></p></div>'+
    '<div class="freeActions"><button data-go="kit">'+icon('loadout')+'Loadout</button>'+
    '<button data-go="launch" data-launch="0" class="primary bevel">Start flight</button></div></div>'+
    '<dialog id="confirmStrike" aria-labelledby="strikePrompt" aria-describedby="strikeWarning">'+
    '<h3 id="strikePrompt">Fly without bombs?</h3>'+
    '<p id="strikeWarning">Strike targets are on, but there are no bombs on your aircraft. Choose the Bombing run preset or add bombs to the outer wings.</p>'+
    '<div><button data-go="kit" class="primary" autofocus>Open loadout</button>'+
    '<button data-go="flyAnyway">Fly anyway</button></div>'+
    '<button data-go="cancelStrike">Back to setup</button></dialog>');
  $('shade').className='freeMode';freeSummary();
}
let turntable=0;
function loadout(backTo=null){
  menuOpen('loadout');
  modal('Loadout',
    '<div id="bayLoad" role="status"><svg class="loadJet" aria-hidden="true" viewBox="0 0 112 68"><use href="#loaderShape"/><use href="#loaderProfile"/></svg><strong>Loading loadout</strong></div>'+
    '<div class="bayStage" id="turntable" aria-label="Drag to rotate aircraft"></div>'+
    '<div id="bayControls" inert aria-busy="true">'+
      '<div class="baySpec">'+
        '<div class="bayModel"><b>'+edition.name+'</b><span id="customKit" hidden>Custom</span></div>'+
        '<dl id="kitSpec" aria-live="polite" aria-atomic="true"></dl>'+
        '<div id="presets" role="group" aria-label="Loadout presets">'+Object.keys(presets).map(name=>'<button data-preset="'+name+'">'+name+'</button>').join('')+'</div>'+
        '<small>'+icon('orbit')+'Drag to rotate</small>'+
      '</div>'+
      '<div class="storeDeck" id="storeDeck"></div>'+
    '</div>'+
    '<dialog id="resetKit" aria-labelledby="kitPrompt"><h3 id="kitPrompt">Replace your custom loadout?</h3><p></p><div>'+
      '<button id="keepKit" autofocus>Keep custom</button><button id="applyKit" class="primary">Apply preset</button></div></dialog>',backTo);
  $('shade').className='bayMode';
  const stage=$('turntable'),deck=$('storeDeck'),prompt=$('resetKit'),loader=$('bayLoad'),controls=$('bayControls');
  let rail='',drag=null,raf=0,draw,chosen='';
  const live=()=>stage.isConnected&&dialog==='Loadout';
  function ready(error){
    if(!live())return;
    if(error){
      loadError('loadout',error);
      console.error(error);
      draw=null;
      stage.textContent='Preview unavailable. You can still change equipment.';
      stage.classList.add('noBay');
    }
    loader.hidden=true;controls.inert=false;controls.setAttribute('aria-busy','false');
  }
  function refresh(){
    if(!draw||raf||!live())return;
    raf=requestAnimationFrame(()=>{
      raf=0;if(!live())return;
      try{
        draw(settings.loadout,turntable);
        if(!loader.hidden)requestAnimationFrame(()=>ready());
      }catch(err){ready(err)}
    });
  }
  function update(redraw=true){
    const kit=settings.loadout,kg=capacity(kit);
    const name=settings.customKit?'Custom':presetName(kit);
    for(const item of $('presets').querySelectorAll('button'))item.setAttribute('aria-pressed',String(item.dataset.preset===name));
    $('customKit').hidden=name!=='Custom';
    if(redraw){
      const {level,mass,maximum}=loadBand(kit);
      $('kitSpec').innerHTML='<dt>Fuel</dt><dd>'+kg.toLocaleString('en-US')+' kg</dd>'+
        '<dt>Load</dt><dd class="fitWeight" data-band="'+level+'"><b>'+level+'</b> '+mass.toLocaleString('en-US')+' kg'+
        '<span class="loadScale" role="meter" aria-label="External load" aria-valuemin="0" aria-valuemax="'+maximum+
        '" aria-valuenow="'+mass+'" aria-valuetext="'+level+', '+mass+' kilograms" style="--filled:'+
        (100*mass/maximum).toFixed(2)+'%"></span></dd>';
    }
    deck.innerHTML=stationDeck(kit,rail);
    if(redraw)refresh();
  }
  function choosePreset(name){
    settings.loadout=configure(presets[name]);settings.customKit=false;rail='';
    track('loadout_preset',{preset:presetName(settings.loadout).toLowerCase().replaceAll(' ','_')});
    save();update();
  }
  $('presets').onclick=e=>{
    const b=e.target.closest('[data-preset]');if(!b)return;
    e.stopPropagation();select();chosen=b.dataset.preset;
    if(presetName(settings.loadout)===chosen){
      if(settings.customKit)choosePreset(chosen);
      return;
    }
    if(settings.customKit||presetName(settings.loadout)==='Custom'){
      prompt.querySelector('p').textContent='The '+chosen+' preset will replace the equipment on all three pairs of stations.';
      prompt.showModal();
    }else choosePreset(chosen);
  };
  prompt.onclick=e=>{
    e.stopPropagation();
    if(!e.target.closest('button'))return;
    select();prompt.close();
    if(e.target.id==='applyKit')choosePreset(chosen);
  };
  function fold(){
    const k=rail;
    if(!k)return;
    rail='';update(false);deck.querySelector('[data-rail="'+k+'"]').focus({preventScroll:true});
  }
  deck.onclick=e=>{
    const b=e.target.closest('[data-rail],[data-option]');if(!b)return;
    e.stopPropagation();select();
    if(b.dataset.rail){
      if(rail===b.dataset.rail)return fold();
      rail=b.dataset.rail;update(false);
      const active=e.detail?deck.querySelector('[aria-expanded=true]'):deck.querySelector('[aria-pressed=true]');
      active.focus({preventScroll:true});
    }else if(rail&&b.dataset.option!==settings.loadout[rail]){
      settings.loadout=configure({...settings.loadout,[rail]:b.dataset.option});
      if(['tip','outer','inner'].includes(rail))track('loadout_change',{rail,store:slug(settings.loadout[rail])});
      settings.customKit=true;save();update();
      deck.querySelector('[aria-pressed=true]').focus({preventScroll:true});
    }
  };
  deck.onkeydown=e=>{
    if(e.altKey||e.ctrlKey||e.metaKey)return;
    const b=e.target.closest('[data-rail],[data-option]');if(!b)return;
    if(e.key==='ArrowLeft'||e.key==='ArrowRight'){
      e.preventDefault();
      const row=b.parentElement;
      const next=e.key==='ArrowLeft'?b.previousElementSibling||row.lastElementChild:b.nextElementSibling||row.firstElementChild;
      next.focus({preventScroll:true});
    }else if(e.key==='ArrowUp'&&b.dataset.rail){
      e.preventDefault();
      if(rail!==b.dataset.rail)b.click();
      else deck.querySelector('[aria-pressed=true]').focus({preventScroll:true});
    }else if(e.key==='ArrowDown'&&b.dataset.option){
      e.preventDefault();deck.querySelector('[aria-expanded=true]').focus({preventScroll:true});
    }
  };
  stage.onpointerdown=e=>{
    if(e.isPrimary){fold();stage.setPointerCapture(e.pointerId);drag=[e.clientX,turntable]}
  };
  stage.onpointermove=e=>{
    if(!drag||!stage.hasPointerCapture(e.pointerId))return;
    turntable=drag[1]+(e.clientX-drag[0])*6.28/innerWidth;refresh();
  };
  stage.onlostpointercapture=()=>drag=null;
  stage.ondblclick=()=>{turntable=0;refresh()};
  const sizeObserver=new ResizeObserver(()=>{if(!live()||!stage.clientWidth)sizeObserver.disconnect();else refresh()});
  sizeObserver.observe(stage);
  update();
  // Paint a complete loading frame before module evaluation, cube capture
  // and first-use shader compilation. Returning to the bay reuses its assets.
  requestAnimationFrame(()=>requestAnimationFrame(async()=>{
    if(!live())return;
    try{
      draw=await engine.hangar();
      if(!live())return;
      refresh();
    }catch(error){ready(error)}
  }));
}
const modes=['','Scramble','Navigation','Identification','Recovery','Intercept','Reconnaissance','Maritime strike','Time trial','Free-fall strike','Laser designation','Bunker strike','Night flight'];
const facts=[
  [],[['Runway','36'],['Alt floor','10,000 FT'],['Hold','8 SEC']],
  [['Signals','06'],['Ceiling','3,600 FT'],['Range','0.36 NM']],
  [['Limit','02:00'],['Hold','3 + 5 SEC'],['Range','0.8 NM']],
  [['Runway','36'],['Approach','145–175 KT'],['Offset','420 M']],
  [['Fire','AT WILL'],['Ceiling','1,000 FT'],['Missiles','04']],
  [['Ingress','450 FT'],['Capture','3 SEC'],['Exit','650 FT']],
  [['Limit','03:35'],['Jammers','02'],['Bombs','02']],
  [['Limit','03:55'],['Ceiling','650 FT'],['Distance','19.7 NM']],
  [['Store','B-125'],['Release','4,000 FT'],['Aim','ANTENNA']],
  [['Store','T-47'],['Release','12,000 FT'],['Aim','BRIDGE']],
  [['Store','B-910'],['Release','28,000 FT'],['Aim','HATCH']],
  [['Harbours','06'],['Ceiling','3,600 FT'],['Range','0.36 NM']]
];
const wingmark='<div class="badge"><img src="'+art('mark.svg')+'" alt="">'+edition.name+'</div>';
let selection=0;
function selectSortie(id){
  const panel=$('preview');
  if(!panel)return;
  selection=id;
  const m=missions[id];
  for(const b of $('content').querySelectorAll('.sortie'))b.setAttribute('aria-pressed',String(+b.dataset.id===id));
  panel.innerHTML='<div class="eyebrow">'+modes[id]+' &nbsp; / &nbsp; '+m.duration+'</div><h3>'+m.name+'</h3><p>'+m.brief+'</p>'+briefingReward(id,settings);
  $('openBrief').dataset.id=id;
}
function listMissions(){
  const render=id=>'<button class="sortie" data-id="'+id+'">'+icon(missions[id].icon)+missions[id].name+
    (sortieBadge(id,settings)||(settings.records[id]?'<span class="completed" aria-label="Completed">'+icon('check')+'</span>':''))+'</button>';
  const complete=campaign.filter(i=>settings.records[i]).length;
  modal('Missions',wingmark+'<div class="operationGrid"><div class="roster"><h3>Missions</h3><div class="eyebrow">'+complete+' / '+campaign.length+' complete</div>'+
    careerHeader(settings,campaign)+'<div class="missionScroll">'+render(12)+'<div class="eyebrow training">Operation Northstar</div>'+campaign.map(render).join('')+'<div class="eyebrow training">Training</div>'+render(8)+'</div></div>'+
    '<div class="highlight"><div id="preview"></div><button class="primary bevel" id="openBrief">Briefing</button></div></div>');
  $('shade').className='dispatch';
  const roster=$('content').querySelector('.roster');
  for(const b of roster.querySelectorAll('button')){
    const choose=()=>selectSortie(+b.dataset.id);
    b.addEventListener('focus',choose);
    b.addEventListener('pointerenter',e=>{if(e.pointerType==='mouse')choose()});
    b.onkeydown=e=>{
      const move={ArrowUp:-1,ArrowDown:1}[e.key];
      if(!move)return;
      e.preventDefault();
      const items=Array.from(roster.querySelectorAll('button'));
      items[(items.indexOf(b)+items.length+move)%items.length].focus();
    };
  }
  selectSortie(selection||campaign.find(id=>!settings.records[id])||1);
  roster.querySelector('[aria-pressed=true]')?.scrollIntoView({block:'nearest'});
}
function selectBriefing(id){
  if(!missions[id])return;
  track('mission_select',{mission_id:id,from_result:Number(finished)});
  briefing(id);
}
function briefing(id){
  selection=id;
  const m=missions[id];
  const coarse=settings.touch;
  const lessons=[
    '',
    coarse?('Hold A/B to accelerate. Move the left stick '+(settings.invert?'down':'up')+' to climb. Tap GEAR to retract the wheels.'):'Hold Shift to accelerate. Press '+(settings.invert?'↓':'↑')+' to climb, then G to raise the gear. Hold Ctrl to level out.',
    coarse?'Steer with the left stick and hold LEVEL to recover.':'Use the arrow keys to steer. Hold Ctrl to recover. M opens the route map.',
    coarse?'Hold A/B to close the gap. Use BRAKE to slow down.':'Hold Shift to close the gap. Use B to slow down.',
    coarse?'Tap the stick gently for small corrections. Hold BRAKE on the runway.':'Use A / D to align. When prompted, briefly tap '+(settings.invert?'↓':'↑')+' to flare, then release. Hold B on the runway.',
    coarse?'A/B on straights, BRAKE before bends. Tap Fire on lock. Wait 4 s between shots or 5 s to tap Reload.':'Hold Shift on straights and B before bends. Press Space on lock. Wait 4 s between shots or 5 s to reload with R.',
    coarse?'Tap Record to start the camera. Use LEVEL for a steady shot.':'Press Space to start the camera. Hold Ctrl for a steady shot.',
    coarse?'Tap Arm, then tap Release when the drop cue turns green.':'Press Space to arm. Press it again when the drop cue turns green.',
    coarse?'Start each turn before you reach the bend.':'Use ← and → to bank. Pull back to tighten your turn.',
    ...Array(3).fill(coarse?'Move the sight with the stick. Hold Level for fine aim. Tap Release on green. Tap Pilot view to check the jet.':
      'Arrows or mouse drag move the sight. Hold Ctrl for fine aim. Space releases on green. X switches views.')
  ];
  const plan=configure(settings.loadout,id);
  const step=campaign.indexOf(id);
  const summary=facts[id].map(([label,value])=>'<div>'+label+'<strong>'+(label==='Missiles'?'0'+plan.missiles:value)+'</strong></div>').join('');
  modal(m.name,wingmark+
    '<div class="sortieBrief"><div class="briefCopy"><div class="eyebrow">'+(id===12?'By night':step<0?'Training':'Northstar')+' &nbsp; / &nbsp; '+modes[id]+'</div>'+
    '<h3>'+m.name+'</h3><p class="story">'+m.story+'</p><div class="flightFacts">'+summary+'</div>'+
    missionSteps(id)+'<p class="flightLesson">'+lessons[id===12?2:id]+'</p>'+briefingReward(id,settings)+
    '<p class="best" id="missionBest" hidden></p></div><div class="briefSetup">'+
    (m.weather?'':row('weather','Weather',options('weather',fronts.map(w=>w.name))))+
    (id===3||id===5?difficultyRow():'')+
    '<button class="missionKit" data-go="kit" data-mission="'+id+'">'+icon('loadout')+
      ((plan.tip!==settings.loadout.tip||plan.outer!==settings.loadout.outer||plan.inner!==settings.loadout.inner)?'Loadout · Required stores added':'Loadout')+'</button>'+
    '<button data-go="launch" data-launch="'+id+'" class="primary bevel">Prepare flight</button></div></div>'+
    '<div class="missionAtlas"><canvas id="briefMap" aria-label="Route for '+m.name+'" width="1280" height="960"></canvas><span>Preparing terrain…</span></div>',listMissions);
  $('shade').className='dispatch plan';
  const map=$('briefMap');
  const record=$('missionBest'),tier=$('s-difficulty');
  const showBest=()=>{
    const time=settings.records[timeKey(id)];
    record.hidden=!time;
    record.textContent=time?'Best time  ·  '+formatTime(time)+(tier?'  ·  '+difficultyNames[settings.difficulty]:''):'';
  };
  showBest();
  Promise.all([getGame(),import('./briefmap.js')]).then(([,module])=>{
    if(!map.isConnected||dialog!==m.name)return;
    const draw=()=>module.briefingMap(map,id,settings.difficulty);
    draw();
    if(tier)tier.addEventListener('change',()=>{
      showBest();
      if(id===3)draw();
    });
    map.parentElement.classList.add('plotted');
  }).catch(error=>{
    loadError('briefing',error);
    map.nextElementSibling.textContent='Map unavailable';
    console.error(error);
  });
}
const presence=!edition.online?{setMode(){},activity(){},close(){}}:createPresence(({total,single,multi})=>{
  $('population').hidden=false;
  for(const [key,value] of [['liveTotal',total],['liveSolo',single],['liveMulti',multi]]){
    const el=$(key);
    if(el.textContent!==String(value))el.textContent=String(value);
  }
  lobby.population(multi);
});
const updates=edition.online?patchNotice(playerBuild):
  {show(){},refresh(){},check(){},receive(){},reload(){},close(){},build:playerBuild,blocked:false,stale:false,state:null};
function activity(){
  const online=lobby.net.room?.phase==='playing';
  const patchScreen=dialog==='Game update';
  updates.show({online,flight:!patchScreen&&(online||loading||active&&!finished),result:patchScreen||finished});
  presence.setMode(lobby.net.room?'multi':active&&!finished?'single':'menu',active&&!finished&&!dialog&&!loading);
}
const lobby=createLobby({updates,modal,hide,activity,matchState,notify:()=>sound.play('roomReady'),launch:net=>launch(0,net),returnToMenu:()=>menu(true)});
// Keep the draft in memory across Back and network failures. These unnamed
// fields have no form action or submit event for automatic form tracking.
const draft={title:'',description:'',pending:false,error:'',sent:false};
// Mobile keyboards can cover a fixed dialog without resizing the layout.
function sizeFeedback(){
  if(dialog!=='Feedback'||!window.visualViewport)return;
  const {height,offsetTop}=window.visualViewport;
  $('shade').style.setProperty('--feedback-top',offsetTop+'px');
  $('shade').style.setProperty('--feedback-height',height+'px');
  if(document.activeElement?.closest('#feedbackEditor'))document.activeElement.scrollIntoView({block:'nearest'});
}
window.visualViewport?.addEventListener('resize',sizeFeedback);
window.visualViewport?.addEventListener('scroll',sizeFeedback);
function feedback(){
  track('feedback_open');
  const fromPause=active;
  modal('Feedback',`
    <div id="feedbackEditor" role="group" aria-labelledby="panelHeading">
      <div class="feedbackField">
        <label for="feedbackTitle">Title</label><span id="feedbackTitleCount"></span>
        <input id="feedbackTitle" type="text" autocomplete="off" enterkeyhint="next" maxlength="100" required
          aria-describedby="feedbackTitleCount feedbackStatus" placeholder="Summarize your idea or issue">
      </div>
      <div class="feedbackField">
        <label for="feedbackDescription">Description</label><span id="feedbackDescriptionCount"></span>
        <textarea id="feedbackDescription" autocomplete="off" rows="6" maxlength="2000" required
          aria-describedby="feedbackDescriptionCount feedbackStatus" placeholder="What happened, or what would you change?"></textarea>
      </div>
      <div class="feedbackFoot">
        <div id="feedbackStatus" role="status" aria-atomic="true"></div>
        <button type="button" class="primary" id="feedbackSubmit" data-go="sendFeedback">Send feedback</button>
      </div>
    </div>
    <div id="feedbackSent" hidden>
      ${icon('check')}<strong>Feedback sent</strong>
      <p>Thanks for helping improve Fjordlight.</p>
      <button type="button" class="primary" id="feedbackBack" data-go="back">Done</button>
    </div>`,()=>{
    draft.sent=false;
    if(fromPause){
      pauseMenu();
      $('content').querySelector('[data-go="feedback"]').focus({preventScroll:true});
    }else{
      $('content').replaceChildren();hide();
    }
  });
  $('shade').className='feedbackMode';
  sizeFeedback();
  const title=$('feedbackTitle'),description=$('feedbackDescription');
  for(const [key,field] of [['title',title],['description',description]]){
    field.value=draft[key];
    const count=()=>$(field.id+'Count').textContent=field.value.length+' / '+field.maxLength;
    count();
    field.oninput=()=>{
      draft[key]=field.value;count();
      field.removeAttribute('aria-invalid');
      if(draft.error){draft.error='';feedbackState()}
    };
  }
  title.onkeydown=e=>{
    if(e.key==='Enter'&&!e.isComposing){e.preventDefault();description.focus()}
  };
  feedbackState();
  if(!draft.sent&&!draft.pending&&!coarse)title.focus({preventScroll:true});
}
function feedbackState(){
  // A disconnect or Back may replace this dialog while the request is pending.
  if(dialog!=='Feedback')return;
  const editor=$('feedbackEditor'),status=$('feedbackStatus'),send=$('feedbackSubmit');
  if(draft.sent){
    editor.remove();$('feedbackSent').hidden=false;
    $('feedbackBack').setAttribute('aria-label','Feedback sent. Done');
    $('feedbackBack').focus();
    return;
  }
  $('feedbackTitle').readOnly=$('feedbackDescription').readOnly=send.disabled=draft.pending;
  send.textContent=draft.pending?'Sending…':'Send feedback';
  status.classList.toggle('error',!!draft.error);
  status.textContent=draft.error||(draft.pending?'Sending your feedback…':'Both fields are required. Leave out personal details.');
}
async function sendFeedback(){
  if(dialog!=='Feedback'||draft.pending||draft.sent)return;
  const title=$('feedbackTitle'),description=$('feedbackDescription');
  for(const [field,label] of [[title,'title'],[description,'description']]){
    if(!field.value.trim()||field.value.length>field.maxLength){
      draft.error=!field.value.trim()?'Enter a '+label+'.':'Limit the '+label+' to '+field.maxLength+' characters.';
      field.setAttribute('aria-invalid','true');feedbackState();field.focus();return;
    }
  }
  draft.title=title.value;draft.description=description.value;
  draft.error='';draft.pending=true;feedbackState();
  try{
    const response=await fetch('/multiplayer/feedback',{
      method:'POST',mode:'same-origin',credentials:'omit',redirect:'error',signal:AbortSignal.timeout(15000),
      headers:{'Content-Type':'application/json'},
      body:JSON.stringify({title:draft.title.trim(),description:draft.description.trim()})
    });
    if(response.ok){
      const {id}=await response.json();
      if(Number.isSafeInteger(id)&&id>0){draft.sent=true;draft.title=draft.description=''}
    }
    if(!draft.sent){
      draft.error=response.status===429?'Too many reports. Wait a minute and try again.':
        response.status===400?'Check both fields for invalid characters and try again.':
        response.status===413?'Shorten your feedback and try again.':'Feedback is unavailable. Please try again later.';
    }
  }catch{draft.error='Couldn’t confirm delivery. Check your connection and try again.'}
  draft.pending=false;feedbackState();
  track('feedback_submit',{result:draft.sent?'sent':'failed'});
}
$('feedback').onclick=()=>{select();feedback()};
$('games').onclick=()=>{location.href=edition.games};
$('creditLine').onclick=()=>{select();modal('Credits',creditsHTML())};
function inMatch(){
  return active&&!loading&&lobby.net.room?.phase==='playing';
}
let pendingMatchAction;
function matchState(room){
  if(!inMatch())return;
  engine.matchOverlay(!!dialog);
  const notice=$('matchPaused');
  notice.hidden=!room.paused;
  notice.lastElementChild.textContent=room.admin===lobby.net.id?'Open menu to resume':'Waiting for server owner';
  if(dialog==='Multiplayer'||dialog==='Reconfigure match'&&room.admin!==lobby.net.id)pauseMenu();
}
function reconfigure(){
  const net=lobby.net;
  if(!canManage(net.room,net.id,'lobby'))return;
  modal('Reconfigure match','<p id="matchNotice" role="status">End this match and return everyone to the lobby? Scores will reset. Pilots stay connected while you change the teams and settings.</p>'+
    '<div class="stack">'+button('back','Cancel','back',true)+button('lobby','Return everyone to lobby','pilots')+'</div>',pauseMenu);
}
async function manageMatch(action){
  const net=lobby.net,room=net.room;
  if(pendingMatchAction||!inMatch()||!canManage(room,net.id,action))return;
  const token=pendingMatchAction={};
  const current=()=>pendingMatchAction===token&&inMatch()&&room.code===net.room.code&&room.match===net.room.match;
  const control=$('content').querySelector('[data-go="'+({pause:'pauseMatch',resume:'resumeMatch',lobby:'lobby'})[action]+'"]');
  if(control)control.disabled=true;
  try{
    await net[action]();
    if(current()&&action==='resume'&&!net.room.paused&&dialog==='Multiplayer')resume();
  }catch{
    if(current()&&$('matchNotice')){
      $('matchNotice').textContent='The change could not be confirmed. Check the match status and try again.';
      $('matchNotice').classList.add('error');
    }
  }finally{
    if(pendingMatchAction===token)pendingMatchAction=null;
    if(control)control.disabled=false;
  }
}
// The site's own counter: when a flight begins and how it ends, nothing else (public/count.js there).
function run(phase,more){try{(window.haCount||=[]).push(['run',{phase,...more}])}catch{}}
function pauseMenu(){
  if(inMatch()){
    const {paused,actions,notice}=matchOptions(lobby.net.room,lobby.net.id);
    const owner=actions.length?'<div class="ownerActions"><small>Server owner</small>'+
      actions.map(parts=>button(...parts)).join('')+'</div>':'';
    modal('Multiplayer','<p id="matchNotice" role="status">'+notice+'</p><div id="matchMenu" class="stack">'+
      button('resume',paused?'View aircraft':'Back to flight','play',!paused)+owner+
      button('map','Navigation map','map')+button('settings','Settings','cog')+(edition.online?button('feedback','Feedback','feedback'):'')+
      button('menu','Leave server','home')+'</div>',resume);
    return;
  }
  // Our pause: where you are, one big way back, everything else in one tap.
  const sortie=engine.plan?.(),task=sortie?sortie.flight.name:currentId?missions[currentId].name:'Free flight';
  modal('Flight paused','<div class="ourPause"><p class="where">'+task+(currentId&&engine.progress?.()?' · '+engine.progress():'')+'</p>'+
    button('resume','Resume','play',true)+
    (sortie?warKeys():'')+
    '<div class="pair">'+button('restart','Restart','restart')+(sortie?button('warTable','Chart table','map'):button('map','Map','map'))+
    button('settings','Settings','cog')+'<button data-go="sound" class="action" aria-pressed="'+!settings.mute+'">'+icon(settings.mute?'mute':'volume')+(settings.mute?'Sound off':'Sound on')+'</button>'+
    (sortie?button('controls','All controls','joystick'):button('review','Replay','film'))+button('menu','Main menu','home')+'</div>'+
    (edition.online?button('feedback','Feedback','feedback'):'')+
    '<a class="action games" href="'+edition.games+'">'+icon('back')+'All games</a></div>',resume);
  $('shade').className='pauseMode';
}
function pause(manual=true){
  // Fullscreen Escape and a backgrounded tab must settle the victory once.
  if($('missionSkip'))return $('missionSkip').click();
  if(!active||finished||loading||dialog)return;
  if(manual)menuOpen('pause');
  if(!inMatch())engine.pause();
  try{(window.haCount||=[]).push(['pause',true])}catch{}
  pauseMenu();
}
function resume(){
  if(!active||finished)return;
  hide();sound.start();if(!inMatch())engine.resume();
  try{(window.haCount||=[]).push(['pause',false])}catch{}
}
function showMap(){
  if(!active||finished||engine.plan?.())return;
  if(dialog==='Navigation map'){back();return}
  if(!inMatch())engine.pause();
  const tool=(name,title,body)=>'<button data-chart="'+name+'" title="'+title+'" aria-label="'+title+'">'+body+'</button>';
  modal('Navigation map',
    '<div id="chartInfo"><span></span><strong></strong><span></span></div>'+
    '<div id="chartViewport"><canvas id="chart" tabindex="0" aria-label="Navigation chart. Click to place a waypoint, drag to pan, or use arrows to pan and Enter to mark the center."></canvas>'+
    '<nav id="chartTools" aria-label="Map controls">'+tool('in','Zoom in (+)','+')+tool('out','Zoom out (−)','−')+
    tool('aircraft','Center on aircraft',icon('flight'))+tool('fit','Fit route (Home)',icon('expand'))+'</nav></div>'+
    '<div id="chartBar">'+icon('pin')+'<div id="chartStatus" role="status"></div>'+
    '<button id="chartClear" data-chart="clear" aria-label="Clear waypoint" hidden>Clear</button>'+
    '<button class="primary" data-go="back" aria-label="Resume flight">'+icon('play')+'Resume <span>flight</span></button></div>',
    resume);
  $('shade').className='chartMode';
  closeChart=engine.map($('chart'));
  track('map_open',{mission_id:currentId});
}
// Old mission times belong to a different course. Retain their campaign
// completion checks and keep them separate from the revised records.
function timeKey(id,tier=settings.difficulty){
  const version=[1,3,5,6,7].includes(id)?4:id===8?3:2;
  const group=(id===3||id===5)&&tier!==1?'-skill'+tier:'';
  return 'northstar'+version+'-'+id+group;
}
function formatTime(t){return Math.floor(t/60)+':'+String(Math.floor(t%60)).padStart(2,'0')}
function result(f,m){
  finished=true;
  if(m.war){
    const sortie=engine.plan();run('end',{how:m.won&&!f.failure?'won':'lost'});
    menu(false,true);warRoom.result(sortie.id,f,m).catch(warTrouble);return;
  }
  const won=m.done&&!f.failure;
  const awards=settleSortie(f,m,settings);
  const recordKey=timeKey(currentId,m.difficulty),record=settings.records[recordKey];
  const best=won&&(!record||f.time<record);
  track('flight_result',{mission_id:currentId,won:won?1:0});
  if(best){
    settings.records[recordKey]=f.time;settings.records[currentId]??=f.time;
    track('personal_best',{mission_id:currentId,seconds:Math.round(f.time)});
  }
  if(won)save();
  run('end',{how:won?'won':'lost'});
  const stats=[['Flight time',formatTime(f.time)],['Distance',(f.distance/NM).toFixed(1)+' NM'],['Top speed','Mach '+f.maxMach.toFixed(2)],['Peak altitude',Math.round(f.maxAlt*FT).toLocaleString('en-US')+' ft']];
  if(currentId===8)stats[3]=['Gates cleared',m.index+' / '+m.path.length];
  if(currentId===5)stats[3]=['Missiles fired',m.shots];
  if(m.strike)stats[3]=['Bombs released',m.shots+' / 2'];
  if(won&&currentId===4)stats[3]=['Touchdown',Math.round(f.landSpeed*1.944)+' kt'];
  const next=won&&campaign.includes(currentId)&&campaign[campaign.indexOf(currentId)+1];
  const recovery=m.rescue?.status==='safe'?'Pilot recovered':m.rescue?'Recovery failed':'Flight ended';
  const report=m.rescue?m.rescue.status==='safe'?'Rescue beacon received. Your pilot survived, but the aircraft was lost.':
    m.rescue.reason+' Aim for open, level ground and flare just before touchdown.':f.failure;
  if(m.rescue)stats[3]=['Descent',formatTime(m.rescue.time)];
  const lantern=won&&currentId===12?lanternPoints(f.time,m.worst):0;
  modal(won?'Mission complete':recovery,
    '<p>'+(won?missions[currentId].outcome+(best?' Personal best.':''):report)+'</p>'+
    (lantern?'<div class="lantern"><b>'+lantern.toLocaleString('en-US')+' points</b><span>One million divided by your seconds'+(m.worst>.004?', less '+Math.round(50*m.worst)+'% for the radio you lost':', and the radio never dropped')+'.</span><div id="scoreHost"></div></div>'+
      button('restart','Fly again','restart',true)+button('continue','Keep flying','flight'):'')+
    awards+
    '<div class="stats">'+stats.map(([n,v])=>'<div>'+n+'<strong>'+v+'</strong></div>').join('')+'</div>'+
    (next?button('next','Next  ·  '+missions[next].name,'target',true):'')+
    (won&&!lantern?button('continue','Continue in free flight','flight',!next):'')+
    (lantern?'':button('restart',won?'Fly again':'Try again','restart',!won))+(currentId?button('rebrief','Review briefing','map'):'')+button('review','Flight recorder','film')+button('menu','Main menu','home'),menu);
  if(lantern)showScore($('scoreHost'),lantern);
}
function menu(stay=false,toTable=false){
  pendingMatchAction=null;
  $('matchPaused').hidden=true;
  if(active&&!finished)run('end',{how:'quit'});
  if(active&&!finished)engine.endFlight(stay===true?(lobby.net.room?'lobby':'disconnect'):'quit');
  if(stay!==true&&lobby.net.room)lobby.leave();
  generation++;loading=false;active=false;finished=false;score();
  $('menu').hidden=false;$('flight').hidden=true;$('loading').hidden=true;
  engine?.pause();engine?.disableTilt();hide();weather();
  if(toTable){dialog='Campaign';$('menu').inert=true}
  showTitle();$('fly').focus({preventScroll:true});$('fly').blur();
}
watchDownloads((loaded,total)=>{
  const mb=n=>(n/1e6).toFixed(1);
  $('loadBytes').textContent=mb(loaded)+' / '+mb(total)+' MB';
  $('loadProgress').value=loaded/Math.max(1,total);
  if(!$('menu').classList.contains('live')&&$('retryView').hidden){
    $('startSize').textContent=$('loadBytes').textContent;
    $('startProgress').value=$('loadProgress').value;
  }
});
function getGame(){
  report();
  if(!gamePromise)gamePromise=import('./game.js').then(({createGame})=>createGame({settings,sound,pause,result,showMap,requireNewBuild})).then(e=>engine=e);
  return gamePromise;
}
function requireNewBuild(){
  if(!updates.stale)return false;
  if(loading){loading=false;$('loading').hidden=true}
  modal('Game update',button('menu','Main menu','home'),menu);
  return true;
}
async function launch(id,net=null){
  warRoom.close();
  if(loading||!net&&requireNewBuild())return;
  select();sound.play('silence');
  const g=++generation;
  loading=true;hide();currentId=id;finished=false;
  $('loading').hidden=false;$('loadTitle').textContent=$('loadStatus').textContent='';
  try{
    const game=await getGame();
    if(g!==generation)return;
    await preparing('Starting flight systems');
    if(g!==generation||!net&&requireNewBuild())return;
    game.start(id,net);
    if(id===12)beginScore();else leaveScore();
    active=true;loading=false;score();activity();run('play');
    $('menu').hidden=true;$('flight').hidden=false;$('loading').hidden=true;
    $('pause').title=net?'Match menu (Esc)':'Pause (Esc)';
    $('pause').innerHTML=icon(net?'matchMenu':'pause');
    $('pause').setAttribute('aria-label',net?'Match menu':'Pause');
    if(net)matchState(net.room);
    if(!id)offerTilt();
    if(id&&!net){
      // A staged flight renders its actual starting pose with no timer,
      // input or analytics running until the pilot accepts control.
      const spec=missions[id];
      modal('Ready to fly',firstMove(id,spec,modes[id],settings),()=>{menu();briefing(id)});
      $('shade').className='handoff';
      const pane=$('readyFlight');
      prepareTakeoff(pane,()=>{
        if(g!==generation||dialog!=='Ready to fly'||!pane.isConnected||requireNewBuild())return;
        hide();sound.start();game.flyMission();
      },select);
    }
  }catch(err){
    console.error(err);gamePromise=null;
    if(g!==generation)return;
    loadError('flight',err);
    $('loadTitle').textContent='Unable to launch';
    $('loadStatus').textContent=err.message?.includes('WebGL')?'This flight needs WebGL 2. Enable hardware acceleration or try another browser.':'A flight asset failed to load. Check your connection and try again.';
  }
}
// The campaign: its rooms lie over the canvas, its flights use the same jet.
const warKeys=()=>{
  const pairs=settings.touch?[['Left thumb','Fly'],['GUN','Cannon'],['FIRE','Missile or bomb'],['Weapon name','Swap'],['A/B','Burner'],['Two fingers','Look around']]:
    [[settings.invert?'↓ ↑':'↑ ↓','Climb, dive'],['← →','Bank'],['Space','Cannon'],['X','Missile or bomb'],['Q','Swap weapon'],['T','Next target'],['Shift','Burner'],['B','Brake'],['W S','Throttle'],['C','Camera']];
  return '<div class="warKeyList">'+pairs.map(([k,t])=>'<span><kbd>'+k+'</kbd>'+t+'</span>').join('')+'</div>';
};
const warTrouble=error=>{
  console.error(error);warRoom.close();dialog='';$('menu').inert=false;
  modal('The chart table','<p>It could not be lit. Your log book is saved. Reload the page and try again.</p>'+button('menu','Main menu','home'),menu);
};
const warRoom=createWarRoom({
  engine:getGame,click:()=>{sound.start();sound.play('menu',settings.menuSound)},sound:name=>sound.play(name),
  leave(){dialog='';menu()},
  async fly(plan){
    const g=++generation;loading=true;dialog='';finished=false;currentId=0;$('menu').inert=false;
    $('loading').hidden=false;$('loadTitle').textContent=plan.flight.name;$('loadStatus').textContent='';
    try{
      const game=await getGame();if(g!==generation)return;
      await preparing('Starting flight systems');if(g!==generation)return;
      leaveScore();game.startWar(plan);
      active=true;loading=false;score();activity();run('play');
      $('menu').hidden=true;$('flight').hidden=false;$('loading').hidden=true;
      sound.start();game.flyMission();
    }catch(error){if(g===generation){$('loading').hidden=true;loading=false;warTrouble(error)}}
  }
});
function openCampaign(){
  if(loading||active)return;
  select();menuOpen('campaign');dialog='Campaign';$('menu').inert=true;
  warRoom.open().catch(warTrouble);
}
$('campaign').onclick=openCampaign;
for(const [node,act] of [[$('warShot'),m=>{m.action=true}],[document.querySelector('#war .warSwap'),m=>m.swap()]])node?.addEventListener('pointerdown',e=>{e.preventDefault();const m=active&&!dialog&&engine.war?.();if(m)act(m)});
function cancelLoad(){track('load_cancel',{});menu()}
$('cancelLoad').onclick=cancelLoad;
// One tap and you are flying. Everything that can be chosen is behind Free Flight.
$('fly').onclick=()=>launch(0);
$('setup').onclick=()=>{select();freeFlight()};
// Tilt needs a tap before the phone lets us ask, so it is offered in the air, once.
function offerTilt(){
  if(!coarse||settings.tiltOffered||!window.DeviceOrientationEvent||window.isSecureContext===false)return;
  settings.tiltOffered=true;save();
  const offer=$('tiltOffer'),done=()=>{offer.hidden=true};
  offer.hidden=false;
  $('tiltYes').onclick=()=>{done();$('tilt').click()};
  $('tiltNo').onclick=done;
  setTimeout(done,9000);
}
$('loadout').onclick=()=>{select();loadout()};
$('missions').onclick=()=>{select();menuOpen('missions');listMissions()};
$('settings').onclick=()=>{select();preferences()};
$('quickSettings').onclick=$('settings').onclick;
$('multiplayer').onclick=()=>{select();lobby.open()};
// Authority stays in the service. The menu needs just two flags and
// never reads a session cookie or stores credentials.
let checkingAccess=false;
async function portalAccess(){
  if(!edition.online||checkingAccess||document.hidden||active||viewer||$('menu').hidden)return;
  checkingAccess=true;
  const button=$('adminPortal');
  try{
    const r=await fetch('/admin/api/access',{credentials:'same-origin',cache:'no-store',
      redirect:'error',signal:AbortSignal.timeout(5000)});
    const access=r.ok?await r.json():{};
    button.hidden=!(access.pending||access.admin);
    button.title=access.pending?'Set up your admin account':'Admin portal';
  }catch{button.hidden=true}
  finally{checkingAccess=false}
}
window.addEventListener('focus',portalAccess);
document.addEventListener('visibilitychange',portalAccess);
if(edition.online)setInterval(portalAccess,30000);
for(const id of ['multiplayer','feedback'])$(id).hidden=!edition.online;
$('pause').onclick=pause;$('inMap').onclick=showMap;$('view').onclick=()=>engine.cycle();
$('matchPaused').onclick=pause;
$('info').onclick=()=>{if(!inMatch())engine.pause();controlPanel()};
// Read button state before the input handler applies a change. A tilt request
// is a user choice, regardless of the browser's permission decision.
$('touch').addEventListener('click',e=>{
  const id=e.target.closest('button')?.id;
  const tilt=$('tilt'),busy=tilt.getAttribute('aria-busy')==='true',enabled=tilt.getAttribute('aria-pressed')==='true';
  if(id==='tilt'&&!busy&&!enabled)track('mobile_control',{control:'tilt_request'});
  if(id==='joystick'&&(busy||enabled))track('mobile_control',{control:'joystick'});
  if(id==='center'&&enabled)track('mobile_control',{control:'recenter'});
},true);
const tapeActions=new Map([['playTape','playback'],['rate','speed'],['tapeCamera','camera'],['snapshot','photo'],['cleanTape','clean']]);
$('replay').addEventListener('click',e=>{
  const button=e.target.closest('button');
  const action=button?.closest('#marks')?'bookmark':tapeActions.get(button?.id);
  if(action)track('replay_action',{action});
});
$('playhead').addEventListener('change',()=>track('replay_action',{action:'seek'}));
$('content').addEventListener('click',e=>{
  const b=e.target.closest('button');if(!b)return;
  if(dialog==='Free Flight'){
    const prompt=$('confirmStrike');
    if(b.dataset.go==='launch'&&departure(settings).missingBombs){
      select();prompt.showModal();return;
    }
    if(prompt.contains(b)){
      prompt.close();
      if(b.dataset.go==='flyAnyway')return launch(0);
      if(b.dataset.go==='cancelStrike')return select();
    }
  }
  if(b.dataset.go==='back'){back();return}
  if(b.dataset.go!=='launch'&&b.dataset.go!=='restart')select();
  if(b.dataset.go==='kit')return loadout(dialog==='Free Flight'?freeFlight:()=>briefing(+b.dataset.mission));
  if(b.dataset.id)return selectBriefing(+b.dataset.id);
  if(['in','out','aircraft','fit','clear'].includes(b.dataset.chart)){
    track('map_action',{action:b.dataset.chart});
    return;
  }
  if(b.dataset.section)return preferences(b.dataset.section);
  if(b.dataset.tab){
    const guide=['keyboard','mouse_touch','gamepad'][Object.keys(controls).indexOf(b.dataset.tab)];
    if(guide&&b.getAttribute('aria-pressed')!=='true')track('control_guide',{guide});
    $('guide').outerHTML=controlGuide(b.dataset.tab);
    $('guide').querySelector('[aria-pressed=true]').focus({preventScroll:true});return;
  }
  const review=()=>{
    $('shade').hidden=true;
    engine.review(()=>{$('shade').hidden=false;b.focus({preventScroll:true})});
    track('replay_open',{mission_id:currentId,from_result:Number(finished)});
  };
  const actions={
    sound:()=>{settings.mute=!settings.mute;audio();save();pauseMenu();$('content').querySelector('[data-go="sound"]').focus({preventScroll:true})},
    feedback,sendFeedback,review,reconfigure,lobby:()=>manageMatch('lobby'),
    pauseMatch:()=>manageMatch('pause'),resumeMatch:()=>manageMatch('resume'),
    rebrief:()=>{menu();briefing(currentId)},launch:()=>launch(+b.dataset.launch),resume,map:showMap,settings:preferences,controls:()=>controlPanel(),menu,
    warTable:()=>{menu(false,true);warRoom.open().catch(warTrouble)},
    restart:()=>{
      const sortie=engine.plan?.();if(sortie){hide();run('end',{how:'quit'});engine.endFlight('quit');active=false;warRoom.again(sortie);return}
      track('flight_restart',{mission_id:currentId,from_result:Number(finished)});
      launch(currentId);
    },
    next:()=>{
      const n=campaign[campaign.indexOf(currentId)+1];
      track('mission_select',{mission_id:n,from_result:1});
      menu();briefing(n);
    },
    continue:()=>{
      if(requireNewBuild())return;
      track('mission_continue',{mission_id:currentId});
      currentId=0;finished=false;hide();engine.continueFlight();
    }
  };
  actions[b.dataset.go]?.();
});
window.addEventListener('keydown',e=>{
  if(dialog==='Feedback'&&(e.isComposing||!['Escape','Tab'].includes(e.code)))return;
  if(!e.repeat&&!e.isComposing&&!e.altKey&&!e.ctrlKey&&!e.metaKey&&
    (e.code==='Backquote'||e.key==='~'||e.key==='\x60')&&!e.target.isContentEditable&&
    !e.target.matches?.('textarea,input:not([type=checkbox],[type=range])')){
    e.preventDefault();settings.stats=!settings.stats;showStats();save();settingChanged('stats');return;
  }
  if(!$('replay').hidden)return;
  if($('resetKit')?.open||$('confirmStrike')?.open){
    if(e.code==='Escape'){e.preventDefault();goBack()}
    return;
  }
  if(e.code==='Tab'&&dialog){
    const focus=Array.from($('panel').querySelectorAll('button:not([tabindex="-1"]),select,input,textarea')).filter(el=>!el.disabled&&el.getClientRects().length);
    if(document.activeElement===focus.at(-1)&&!e.shiftKey){e.preventDefault();focus[0].focus()}
    else if(document.activeElement===focus[0]&&e.shiftKey){e.preventDefault();focus.at(-1).focus()}
    return;
  }
  if(e.repeat)return;
  if(e.code==='Escape'){
    if(!e.defaultPrevented&&!(CSS.supports('selector(select:open)')&&e.target.matches?.('select:open')))goBack();
  }else if(e.code==='KeyF'&&!dialog&&!e.ctrlKey&&!e.metaKey)fullscreen();
  else if(e.code==='KeyP'&&active){if(dialog==='Flight paused'||dialog==='Multiplayer'&&inMatch())resume();else pause()}
  else if(e.code==='KeyM'&&active&&(!dialog||dialog==='Navigation map'))showMap();
  else if(e.code==='Enter'&&$('menu').classList.contains('live')&&!active&&!viewer&&!dialog&&!loading&&document.activeElement===document.body)freeFlight();
});
document.addEventListener('visibilitychange',()=>{if(document.hidden)pause(false);score()});
window.addEventListener('blur',()=>pause(false));

let viewer=false,pan=[0,0,1,0],drag=null,renderShot=0;
const previewCadence=frameCadence();
let previewStart=0;
function inspectDraw(){
  if(renderShot||!viewer)return;
  renderShot=requestAnimationFrame(now=>{
    renderShot=0;
    if(!viewer)return;
    const animated=pan[3]===2&&!motion.matches;
    // Only the separate exhaust inspection runs at display rate up to
    // 240 Hz. The animated main menu retains its 120 FPS ceiling.
    if(!animated||previewCadence.due(now,240))engine.showcase(...pan,animated?Math.max(0,now-previewStart)*.001:0);
    if(animated)inspectDraw();
  });
}
async function inspect(){
  const g=++generation;
  loading=true;$('loading').hidden=false;$('loadTitle').textContent=$('loadStatus').textContent='';
  try{
    const game=await getGame();if(g!==generation)return;
    pan=[0,0,1,0];showAngle(0);game.showcase(...pan);viewer=true;loading=false;
    $('loading').hidden=$('menu').hidden=true;$('showcase').hidden=false;
    menuOpen('aircraft');
  }catch(error){
    gamePromise=null;console.error(error);
    if(g!==generation)return;
    loadError('aircraft',error);
    $('loadTitle').textContent='Unable to open viewer';$('loadStatus').textContent='This view requires WebGL 2.';
  }
}
$('inspect').onclick=inspect;
$('dismiss').onclick=()=>{viewer=false;$('showcase').hidden=true;menu()};
const fingers=new Map();
let pinch=0;
$('showcase').onpointerdown=e=>{
  if(e.target!==$('showcase'))return;
  fingers.set(e.pointerId,e);
  if(fingers.size===2){
    const [a,b]=fingers.values();pinch=Math.hypot(a.clientX-b.clientX,a.clientY-b.clientY)*pan[2]
  }
  drag=[e.clientX,e.clientY,pan[0],pan[1]];$('showcase').setPointerCapture(e.pointerId);
};
$('showcase').onpointermove=e=>{
  if(!drag)return;
  fingers.set(e.pointerId,e);
  if(fingers.size===2){
    const [a,b]=fingers.values();pan[2]=Math.max(.63,Math.min(2.3,pinch/Math.max(5,Math.hypot(a.clientX-b.clientX,a.clientY-b.clientY))));inspectDraw();return;
  }
  pan[0]=drag[2]-(e.clientX-drag[0])*.006;
  pan[1]=Math.max(-1.1,Math.min(1.15,drag[3]+(e.clientY-drag[1])*.004));
  inspectDraw();
};
$('showcase').onlostpointercapture=e=>{fingers.delete(e.pointerId);drag=null};
$('showcase').onwheel=e=>{pan[2]=Math.max(.63,Math.min(2.3,pan[2]*Math.exp(e.deltaY*.001)));inspectDraw()};
function showAngle(angle){
  previewStart=performance.now();previewCadence.reset();pan=[0,0,1,angle];
  for(const b of $('angles').querySelectorAll('button'))b.setAttribute('aria-pressed',String(+b.dataset.angle===angle));
  inspectDraw();
}
$('angles').onclick=e=>{
  const index=+e.target.dataset.angle,angle=['airframe','pilot','exhaust','cockpit'][index];
  if(angle&&index!==pan[3])track('aircraft_view',{angle});
  if(angle)showAngle(index);
};
$('showcase').ondblclick=()=>showAngle(pan[3]);

window.addEventListener('resize',inspectDraw);
// The title shares the real aircraft, terrain and renderer with gameplay.
const zone=$('orbitZone');
let titleLoop=0;
const orbit={x:0,y:0,held:false,reduced:motion.matches};
motion.addEventListener('change',()=>{
  orbit.reduced=motion.matches;
  if(!settings.autoMotionBlur)return;
  Object.assign(settings,motionBlurPreference(settings,motion.matches));
  const control=$('s-motionBlur');
  if(control)control.value=settings.motionBlur;
});
zone.onpointerdown=e=>{
  if(!e.isPrimary||e.button!==0||dialog||loading||viewer||active)return;
  zone.setPointerCapture(e.pointerId);
  orbit.x=orbit.startYaw=orbit.yaw||0;orbit.y=orbit.startTilt=orbit.tilt||0;
  orbit.startX=e.clientX;orbit.startY=e.clientY;
  orbit.held=true;
};
zone.onpointermove=e=>{
  if(!orbit.held||!zone.hasPointerCapture(e.pointerId))return;
  orbit.x=orbit.startYaw+(orbit.startX-e.clientX)*6.28/Math.min(innerWidth,innerHeight*1.3);
  orbit.y=Math.max(-.7,Math.min(.62,orbit.startTilt+(orbit.startY-e.clientY)*1.5/innerHeight));
};
zone.onlostpointercapture=zone.onpointerup=zone.onpointercancel=e=>{if(e.isPrimary)orbit.held=false};
function titleError(error){
  loadError('title',error);
  console.error('Could not display the 3D view',error);
  $('menu').classList.remove('live');
  $('startStatus').textContent=error?.message?.includes('WebGL')?'WebGL 2 unavailable. Enable graphics acceleration and reload.':'The 3D view could not load. Check your connection and reload.';
  $('startSize').textContent='';
  $('startProgress').hidden=true;
  $('retryView').hidden=false;
}
$('world').addEventListener('webglcontextlost',()=>{
  if(!active&&!loading&&!viewer){
    cancelAnimationFrame(titleLoop);
    titleError(new Error('WebGL context lost'));
  }
});
function showStats(){
  $('telemetry').hidden=!settings.stats;
  if(!settings.stats)engine?.stats.hide();
  if($('s-stats'))$('s-stats').checked=settings.stats;
}
$('statsClose').onclick=()=>{settings.stats=false;showStats();save();settingChanged('stats')};
showStats();
async function showTitle(){
  cancelAnimationFrame(titleLoop);
  portalAccess();
  const title=$('menu');
  orbit.held=false;
  if(!engine)title.classList.remove('live');
  $('retryView').hidden=true;$('startProgress').hidden=false;
  const token=generation;
  let game;
  try{game=await getGame()}catch(error){
    if(token===generation){gamePromise=null;titleError(error)}
    return;
  }
  if(token!==generation||active||viewer||loading)return;
  try{game.resize()}catch(error){titleError(error);return}
  const cadence=frameCadence();
  let last=null;
  const loop=now=>{
    if(token!==generation||active||viewer||loading)return;
    // Orbit drags and the idle flyby share one ceiling. The flight
    // loop has its own clock, independent of the last menu frame.
    if(!document.hidden&&(last===null||!dialog||dialog==='Missions'||dialog==='Free Flight')&&cadence.due(now,menuFps)){
      try{game.titleFrame(last!==null?Math.max(0,Math.min(.08,(now-last)*.001)):0,dialog==='Missions',orbit)}
      catch(error){titleError(error);return}
      if(last===null){title.classList.add('live')}
      last=now;
    }
    titleLoop=requestAnimationFrame(loop);
  };
  loop(performance.now());
}
if(location.hash==='#aircraft')inspect();else showTitle().then(()=>{
  if(edition.online&&engine&&!active&&!dialog&&location.hash.startsWith('#join='))lobby.open(location.hash);
});
