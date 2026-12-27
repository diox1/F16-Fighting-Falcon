// Only the curated rules use fuzzy matching. Keep the original spelling
// for chat logs and leave administrator-supplied literal rules alone.
const letter=/\p{L}/u;
const substitutions={
  0:'o',1:'i',3:'e',4:'a',5:'s',7:'t',8:'b','@':'a','$':'s','!':'i','+':'t','|':'i'
};
const normalize=text=>text.normalize('NFKD').toLowerCase().replace(/[\p{M}\p{Cf}]/gu,'');
// A key binding at the end of a sentence can look like a short host
// ('Press T. Me too.'). Still catch a spaced invite with a path.
const hostText=text=>text.replace(/[。｡·]/gu,'.').replace(/\bdot\b/g,'.')
  .replace(/\bt\s*\.\s+me\b(?!\s*\/)/gu,'t me');

// A trie lets each potential start check all matching prefixes in one
// walk. Never interpret a rule as a regular expression. Dotted rules
// require a literal or spoken dot so 't.me' cannot match 'T, me too'.
function add(root,text,host){
  let node=root;
  for(const c of text){
    if(!letter.test(c)&&!(host&&(c==='.'||c==='/')))continue;
    node=node[c]??=Object.create(null);
  }
  if(node!==root)node.end=true;
}

function matches(root,text,host,decode){
  const chars=[...text];
  const letters=chars.map(c=>letter.test(c));
  const keys=chars.map((c,i)=>letters[i]||host&&(c==='.'||c==='/')?c:decode?substitutions[c]:'');
  for(let i=0;i<keys.length;i++){
    if(letters[i-1]||!keys[i]||!root[keys[i]])continue;
    let node=root,previous='',natural=0;
    for(let j=i;j<keys.length;j++){
      const key=keys[j];
      if(!key)continue;
      if(node[key])node=node[key];
      else if(key!==previous)break;
      previous=key;
      if(letters[j])natural++;
      // Check boundaries in the original text. A numeric suffix is
      // allowed on a callsign. Preserve aircraft codes such as B-455
      // and A-55, even when their digits resemble a restricted word.
      if(!node.end||letters[j+1]||!natural)continue;
      if(decode&&natural<=2&&/^[a-z]{1,2}[ -]+[0-9]+$/.test(chars.slice(i,j+1).join('')))continue;
      return true;
    }
  }
  return false;
}

export function compileWordFilter(words){
  const terms=Object.create(null),hosts=Object.create(null);
  let hasHosts=false;
  for(const word of words){
    const text=normalize(word);
    if(text.includes('.')){
      hasHosts=true;
      add(hosts,text,true);
    }else add(terms,text,false);
  }
  return text=>{
    const normalized=normalize(text);
    const decode=/[0134578@$!+|]/.test(normalized);
    if(matches(terms,normalized,false,false)||decode&&matches(terms,normalized,false,true))return true;
    if(!hasHosts)return false;
    const host=hostText(normalized);
    return host.includes('.')&&(matches(hosts,host,true,false)||decode&&matches(hosts,host,true,true));
  };
}
