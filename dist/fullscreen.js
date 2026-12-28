// Keep the native call in the click or key event so it retains activation.
// A Home Screen launch is already outside the browser's tab interface.
export function fullscreenControl(button,unavailable){
  const app=matchMedia('(display-mode: standalone)');
  const standalone=()=>app.matches||navigator.standalone===true;
  function update(){button.hidden=standalone()}
  app.addEventListener('change',update);
  update();
  return async function fullscreen(){
    if(standalone())return;
    const leaving=!!document.fullscreenElement;
    try{
      if(leaving){await document.exitFullscreen();return}
      if(document.documentElement.requestFullscreen){
        await document.documentElement.requestFullscreen();
        return;
      }
    }catch{}
    const appleMobile=/iPhone|iPad|iPod/.test(navigator.userAgent)||
      navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1;
    unavailable(!leaving&&appleMobile?installSheet:null);
  };
}

import {edition,art} from './edition.js';
const installSheet=`<section class="installSheet">
  <div class="installBrand"><img src="${art('apple-touch-icon.png')}" width="54" height="54" alt="">
    <div><strong>${edition.name}</strong><span>Fly without the Safari toolbar.</span></div></div>
  <ol>
    <li>In Safari, tap <b><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 9H4v12h16V9h-4M12 15V2m-4 4 4-4 4 4"/></svg> Share</b>. Look in the Page Menu if needed.</li>
    <li>Scroll down and tap <b>Add to Home Screen</b>.</li>
    <li>Turn on <b>Open as Web App</b> if shown, then tap <b>Add</b>.</li>
  </ol>
  <div class="installLaunch">Open <b>${edition.name}</b> from your Home Screen to play.</div>
</section>`;
