// The lobby sends numbers, while native selects return strings. Unknown
// values, including legacy saves with no setting, keep the original AI.
export const difficultyNames=Object.freeze(['Easy','Medium','Hard','Certain Death']);
export function difficultyTier(value){
  if(typeof value==='string'&&/^[0-3]$/.test(value))return Number(value);
  return Number.isInteger(value)&&value>=0&&value<difficultyNames.length?value:1;
}

// Shared by local pilots and the multiplayer simulation. Shorter reaction
// and fire delays mean quicker decisions. The other factors describe how
// well pilots steer, hold a track and commit to an evasive manoeuvre.
const skills=[
  {reaction:1.65,turn:.78, aim:.74, fireDelay:1.35,evade:.68},
  {reaction:1,   turn:1,   aim:1,   fireDelay:1,   evade:1},
  {reaction:.68, turn:1.12,aim:1.18,fireDelay:.85, evade:1.13},
  {reaction:.42, turn:1.22,aim:1.35,fireDelay:.72, evade:1.25}
].map(Object.freeze);
export function pilotSkill(value){return skills[difficultyTier(value)]}

// Free Flight and co-op share this curve. Campaign scripts keep their own
// timing via pilotSkill(). Cone half-angles in degrees, range in metres.
const duelSkills=[
  {reaction:1.8,turn:.80,aim:.69,fireDelay:1.65,evade:.38,missileTurn:13,
    playerLock:1.05,playerCone:12,playerHold:16,playerRange:2750},
  {reaction:1,turn:1,aim:1,fireDelay:1,evade:1,missileTurn:32,
    playerLock:1.52,playerCone:8,playerHold:11,playerRange:2380},
  {reaction:.68,turn:1.12,aim:1.18,fireDelay:.85,evade:1.13,missileTurn:41,
    playerLock:1.66,playerCone:7,playerHold:10,playerRange:2270},
  {reaction:.42,turn:1.22,aim:1.35,fireDelay:.72,evade:1.25,missileTurn:49,
    playerLock:1.82,playerCone:6,playerHold:8.5,playerRange:2167}
].map(Object.freeze);
export function duelSkill(value){return duelSkills[difficultyTier(value)]}

// The last 550 ms of the existing AI firing sequence are spent holding
// a firm track. Keep the initial search chirp and weapon release on time.
export function hostileTrack(progress,seconds){
  const search=.32,acquired=1-.55/seconds;
  if(progress<=search)return progress;
  if(progress>=acquired)return 1;
  return search+(1-search)*(progress-search)/(acquired-search);
}
