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
