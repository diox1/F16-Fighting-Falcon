import {catalog,kitNames,rails} from './payload.js';

const stations={tip:'Wingtips',outer:'Outer wings',inner:'Inner wings'};
const silhouettes={
  missile:'M2 16 17 13 23 8 23 13 73 13 83 4 87 4 86 13 92 13 92 19 86 19 87 28 83 28 73 19 23 19 23 24 17 19Z',
  missileLite:'M13 16 26 13 43 13 50 7 53 7 52 13 69 13 78 6 81 6 80 13 84 13 84 19 80 19 81 26 78 26 69 19 52 19 53 25 50 25 43 19 26 19Z',
  missileHeavy:'M1 16 21 12H41L54 4H58L57 12H74L85 3H90L88 12H94V20H88L90 29H85L74 20H57L58 28H54L41 20H21Z',
  rocketPod:'M13 8H78L82 11V21L78 24H13L11 22V10ZM3 12L10 10V14ZM3 20L10 18V22Z',
  bombLite:'M14 16Q21 11 34 11H55L68 14 76 9H80V23H76L68 18 55 21H34Q21 21 14 16Z',
  bomb:'M6 16 13 13 22 13Q33 8 42 9H64L76 12 87 6V26L76 20 64 23H42Q33 24 22 19L13 19Z',
  bombGlide:'M7 16 19 12 32 11 56 2 62 2 49 11 66 11 75 13 83 8H87V24H83L75 19 66 21 49 21 62 30 56 30 32 21 19 20Z',
  bombHeavy:'M4 16Q14 7 28 7H57L75 12 83 5H90V27H83L75 20 57 25H28Q14 25 4 16Z',
  bombXL:'M1 16 8 11Q15 5 24 5H62L77 11 88 3H93V29H88L77 21 62 27H24Q15 27 8 21Z',
  tankLite:'M14 16 Q35 6 63 12 L81 16 63 20 Q35 26 14 16Z',
  tank:'M3 16 Q34 3 68 12 L91 16 68 20 Q34 29 3 16Z',
  tankXL:'M1 16 Q25 2 63 9 L94 16 63 23 Q25 30 1 16Z',
  recon:'M26 9H73L82 13V19L73 23H26ZM22 9A7 7 0 1 0 22 23Z',
  empty:'M59 16A11 11 0 1 0 37 16A11 11 0 1 0 59 16ZM40 8L56 24'
};
function kitIcon(key){
  return '<svg class="storeSymbol '+key+'" viewBox="0 0 96 32" aria-hidden="true" fill="currentColor" stroke="currentColor"><path d="'+silhouettes[key]+'"/></svg>';
}

function storeLabel(key,pair){
  const name=key==='empty'?'None':kitNames[key];
  const count=pair&&key!=='empty'?'2 × ':'';
  return kitIcon(key)+'<span class="storeName">'+count+name+'</span>'+
    (pair?'':'<span class="storeCode" aria-hidden="true" data-code="'+catalog[key].code+'"></span>');
}

// One shared row follows the stations in tab order. CSS puts it above them
// without moving either the station buttons or Done when the row opens.
export function stationDeck(kit,rail=''){
  const parts=Object.keys(stations).map(k=>
    '<button data-rail="'+k+'" aria-expanded="'+(rail===k)+'"'+(rail===k?' aria-controls="choices"':'')+'>'+
      '<small>'+stations[k]+'</small>'+storeLabel(kit[k],true)+'</button>').join('');
  let choices='';
  if(rail){
    const keys=['empty',...rails[rail].filter(key=>key!=='empty')];
    choices='<div id="choices" class="'+rail+'" role="group" aria-label="'+stations[rail]+' options">'+keys.map(key=>
      '<button data-option="'+key+'" aria-pressed="'+(key===kit[rail])+'" title="'+catalog[key].detail+'">'+
        storeLabel(key,false)+'</button>').join('')+'</div>';
  }
  return '<div id="parts" role="group" aria-label="Mounting stations">'+parts+'</div>'+choices+
    '<button id="kitDone" class="primary bevel" data-go="back">Done</button>';
}
