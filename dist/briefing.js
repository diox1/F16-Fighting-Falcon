// Each pair is an observable cue and a pilot action. Navigation uses the
// real surveyed route, while these short notes explain what changes there.
const plans=[
  [],
  [['Launch','Use afterburner on runway 36. At 145 kt lift the nose, then raise the gear.'],
   ['Intercept','Hold a 15° climb. Above 10,000 ft, level off and pass Mach 1.'],
   ['Transmit','Stay level and supersonic for eight seconds to establish the link.']],
  [['Navigate','Steer for each amber diamond. The white diamond previews the next bend.'],
   ['Receive','Pass within 0.36 NM of each signal and within 400 ft of the marked altitude.'],
   ['Stay hidden','Collect all six in order. Dive below 3,600 ft if the radar meter fills.']],
  [['Intercept','Use afterburner to get within 0.8 NM. Watch your closing speed.'],
   ['Identify','Match its turns. Keep the aircraft centered for three seconds to capture its outline.'],
   ['Confirm','Hold the final shot for five continuous seconds before it escapes the bay.']],
  [['Line up','You start left of the runway. Ease right, then straighten onto heading 360°.'],
   ['Descend','Keep the wheels down. Hold 145–175 kt and follow the glide cue.'],
   ['Touch down','Raise the nose gently over the threshold. Brake to a full stop on runway 36.']],
  [['Pursue','Bank left at entry. Use afterburner on straights and brake before sharp bends. Stay under 1,000 ft.'],
   ['Lock','Keep the drone in the sight through its turns. You can fire from the start.'],
   ['Intercept','The drone tires with each escape. Save a missile for a straight before the exit.']],
  [['Approach','Stay below 450 ft for at least 15 seconds. Climb to 1,400–2,100 ft on cue.'],
   ['Photograph','Center the dish and record for three steady seconds. Clear the ridge above 1,300 ft.'],
   ['Transmit','Descend below 650 ft. Hold level at both receivers for five seconds each. Cross the exit.']],
  [['First pass','Arm and stay below 400 ft for 12 seconds. Climb to 900–1,600 ft on cue.'],
   ['Guide','Center the steering bar, release on green and keep the ship ahead until impact.'],
   ['Second pass','Turn left. Fly below 500 ft for 10 seconds, re-arm and climb to 1,650–2,300 ft. Destroy both in 3 min 35 s.']],
  [['Enter','Turn left into the gorge. Stay under 650 ft and between the amber markers.'],
   ['Race','Build to 330 kt on straights. Brake before tight bends and pull through the turn.'],
   ['Finish','Pass under the wires and above the bridge. Clear 16 gates within 3 min 55 s.']],
  [['Ingress','Cross the three amber gates at 4,000, 2,000 and 4,000 ft. The last gate engages autopilot.'],
   ['Free fall','Find the spinning radar in the video. Center the antenna and release on green. The bomb cannot turn.'],
   ['Extract','Watch the impact. If you miss, follow the retry cue. Fly to the exit at 5,500 ft.']],
  [['Ingress','Stay below 1,800 ft between the first two markers, then climb through 6,000 to 12,000 ft.'],
   ['Laser guide','On autopilot, find the moving ship. Center its bridge. Release on green and track the bridge until impact.'],
   ['Extract','One spare bomb is fitted. When the jammer goes dark, fly north to the exit at 7,000 ft.']],
  [['Climb','Cross the first ridge at 12,000 ft. Follow the marks up to 28,000 ft using afterburner.'],
   ['Penetrate','Autopilot holds the run. Center the striped roof hatch, release on green and wait for the buried charge.'],
   ['Confirm','Keep the sight on the hatch to record the blast. Cross the exit ridge at 22,000 ft.']],
  [['Find them','Steer for each amber diamond. The white diamond previews the next bend.'],
   ['Fly past','Pass within 0.36 NM of each harbour and within 400 ft of the marked altitude.'],
   ['Stay low','Visit all six in order. Dive below 3,600 ft if the radio meter fills.']]
];
export function missionSteps(id){
  return '<ol class="briefInstructions missionPlan">'+plans[id].map(([title,action])=>
    '<li><strong>'+title+'</strong><span>'+action+'</span></li>').join('')+'</ol>';
}

export function firstMove(id,spec,mode,settings){
  const climb=settings.invert?'↓':'↑';
  const controls=settings.touch?
    ['','Hold A/B  ·  Stick '+(settings.invert?'down':'up')+' at 145 kt','Stick to steer  ·  Level to recover','A/B to close  ·  Brake to slow',
      'Steer right  ·  Brake on the ground','Bank left  ·  Fire on lock','Level for a steady shot  ·  Tap Record','Tap Arm  ·  Release on green','Bank left  ·  Brake for bends']:
    ['','Shift for afterburner  ·  '+climb+' to climb  ·  G for gear','← → bank  ·  ↑ ↓ pitch  ·  M for map','Shift to close  ·  B to slow',
      'A / D align  ·  W / S throttle  ·  B to brake','← bank left  ·  B brake  ·  Space fire','Ctrl to level  ·  Space to record','Space to arm  ·  Space to release','← bank left  ·  B to brake'];
  const lead=controls[id===12?2:id]||(settings.touch?'Fly the markers  ·  Stick to aim on autopilot':'Fly the markers  ·  Arrows to aim on autopilot');
  return '<section id="readyFlight"><div class="eyebrow">'+mode+' &nbsp; / &nbsp; '+spec.duration+'</div>'+
    '<h3>'+spec.name+'</h3><p>'+plans[id][0][1]+'</p><div class="entryControls">'+lead+'</div>'+
    '<button class="primary bevel" type="button">Take control</button>'+
    '<div class="entryClock" role="status" aria-live="polite">Flight paused until you’re ready</div></section>';
}

// The countdown owns no simulation time. Detaching the pane cancels it,
// and hiding the page leaves the pilot in control of when to restart.
export function prepareTakeoff(pane,fly,select){
  const button=pane.querySelector('button'),clock=pane.querySelector('.entryClock');
  let start=null,last=0,done=false;
  function finish(){
    if(done||!pane.isConnected||document.hidden)return;
    done=true;fly();
  }
  function count(now){
    if(done||!pane.isConnected||start===null)return;
    if(document.hidden||!document.hasFocus()){
      reset();return;
    }
    const n=Math.ceil(3-(now-start)/1000);
    if(n<=0)return finish();
    if(last!==n){last=n;clock.textContent='Control in '+n;select()}
    requestAnimationFrame(count);
  }
  function reset(){
    start=null;last=0;button.textContent='Take control';
    clock.textContent='Flight paused until you’re ready';
  }
  const cancel=()=>{if(pane.isConnected&&!done)reset()};
  const cleanup=()=>{
    window.removeEventListener('blur',cancel);
    document.removeEventListener('visibilitychange',cancel);
    observer.disconnect();
  };
  const observer=new MutationObserver(()=>{if(!pane.isConnected||pane.closest('[hidden]')){done=true;cleanup()}});
  observer.observe(pane.closest('#shade'),{childList:true,subtree:true,attributes:true,attributeFilter:['hidden']});
  window.addEventListener('blur',cancel);
  document.addEventListener('visibilitychange',cancel);
  button.onclick=()=>{
    if(start!==null)return finish();
    start=performance.now();button.textContent='Fly now';count(start);
  };
  button.focus({preventScroll:true});
}
