// Points for the Lantern Run and the list they go on. The list is the site's
// own (/gamekit/scores.js), so it only exists where the game is at home.
import {edition} from './edition.js';

// Two things count, and the end screen names both: how fast the last harbour
// answered, and how much radio you lost on the way.
export function lanternPoints(seconds,worst=0){
  if(!(seconds>0))return 0;
  return Math.round(1e6/seconds*(1-.5*Math.min(1,Math.max(0,worst))));
}
const home=()=>/(^|\.)honestapps\.io$/.test(globalThis.location?.hostname||'');
let kit=null,run=null,shown=null;
const load=()=>kit??=home()?import(location.origin+'/gamekit/scores.js').then(k=>k.scoresOn()?k:null).catch(()=>kit=null):Promise.resolve(null);
export function beginScore(){
  leaveScore();run=load().then(k=>k?.beginRun(edition.slug)??null).catch(()=>null);
}
export async function showScore(host,score){
  const mine=run;run=null;
  const [k,token]=await Promise.all([load(),mine]).catch(()=>[]);
  if(!k||!host?.isConnected||!(score>0))return;
  shown=k.showWho(host,{game:edition.slug,run:token,score,label:'points',theme:{'--who-accent':'#ffae5e','--who-accent-ink':'#101a2c','--who-bg':'#101a2c','--who-ink':'#fff','--who-panel':'#101a2c','--who-text':'#fff','--who-font':'Barlow,sans-serif'}});
}
export function leaveScore(){try{shown?.leave()}catch{}shown=null}
