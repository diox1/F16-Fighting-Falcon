// Never inject editor content into the admin portal or the game document.
// Validate its envelope here and run custom tags only inside the isolated frame.
function invalid(message){throw Object.assign(new Error(message),{status:400})}
function validate(s){
  if(typeof s!=='string'||Buffer.byteLength(s)>8192||s.includes('\0'))
    invalid('Each tag field must be at most 8,192 bytes.');
  const script=/<script\b([^>]*)>([\s\S]*?)<\/script\s*>/iy;
  const attr=/\s+(?:(async|defer)\b|(src|type|integrity|crossorigin|referrerpolicy)\s*=\s*(?:"([^"]*)"|'([^']*)'))/iy;
  let i=0;
  while(i<s.length){
    if(/\s/.test(s[i])){i++;continue}
    script.lastIndex=i;
    const match=script.exec(s);
    if(!match)invalid('Only complete JavaScript script tags can be saved.');
    i=script.lastIndex;
    const attrs=match[1].trimEnd(),seen=new Set();
    let j=0;
    while(j<attrs.length){
      attr.lastIndex=j;
      const token=attr.exec(attrs);
      if(!token)invalid('Check tag attributes. Quote each script URL.');
      j=attr.lastIndex;
      const name=(token[1]??token[2]).toLowerCase(),value=token[3]??token[4];
      if(seen.has(name))invalid('Duplicate script attribute.');
      seen.add(name);
      if(name==='type'&&!['text/javascript','application/javascript'].includes(value))invalid('Use a classic JavaScript tag.');
      if(name==='src'){
        let parsed;
        try{parsed=new URL(value)}catch{}
        if(!parsed||parsed.protocol!=='https:'||parsed.username||parsed.password||/[\s<>\\]/.test(value))
          invalid('Use an absolute HTTPS script URL.');
      }
    }
    if(seen.has('src')&&match[2].trim())invalid('Use a separate tag for inline code.');
  }
  return s;
}
export function siteTags({measurementId,header,footer}){
  if(typeof measurementId!=='string'||measurementId!==''&&!/^G-[A-Z0-9]{6,16}$/.test(measurementId))
    invalid('Check your GA4 measurement ID.');
  return {measurementId,header:validate(header),footer:validate(footer)};
}
