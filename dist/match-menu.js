// The live room snapshot is authoritative, including when ownership changes.
// Never infer a paused match from an open menu or freeze while a request
// is pending. This also keeps paused matches readable on touch screens.
export function matchOptions(room,id){
  const owner=room.admin===id,paused=!!room.paused;
  return {
    owner,paused,
    notice:paused?(owner?'Match paused. Resume when everyone is ready.':'The server owner has paused the match.'):
      'Match live. Your aircraft keeps flying while this menu is open.',
    actions:owner?[
      paused?['resumeMatch','Resume match','play']:['pauseMatch','Pause match','pause'],
      ['reconfigure','Reconfigure match','restart']
    ]:[]
  };
}

export function canManage(room,id,action){
  if(!room||room.phase!=='playing'||room.admin!==id)return false;
  return action==='lobby'||action===(room.paused?'resume':'pause');
}
