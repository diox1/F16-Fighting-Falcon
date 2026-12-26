// Legacy GeoIP country records use numeric IDs. Keep their historical
// ordering, folding continent and anonymous-network markers into XX.
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {isIP} from 'node:net';

const countries=(
  'XXXXXXADAEAFAGAIALAMCWAO'+
  'AQARASATAUAWAZBABBBDBEBF'+
  'BGBHBIBJBMBNBOBRBSBTBVBW'+
  'BYBZCACCCDCFCGCHCICKCLCM'+
  'CNCOCRCUCVCXCYCZDEDJDKDM'+
  'DODZECEEEGEHERESETFIFJFK'+
  'FMFOFRSXGAGBGDGEGFGHGIGL'+
  'GMGNGPGQGRGSGTGUGWGYHKHM'+
  'HNHRHTHUIDIEILINIOIQIRIS'+
  'ITJMJOJPKEKGKHKIKMKNKPKR'+
  'KWKYKZLALBLCLILKLRLSLTLU'+
  'LVLYMAMCMDMGMHMKMLMMMNMO'+
  'MPMQMRMSMTMUMVMWMXMYMZNA'+
  'NCNENFNGNINLNONPNRNUNZOM'+
  'PAPEPFPGPHPKPLPMPNPRPSPT'+
  'PWPYQARERORURWSASBSCSDSE'+
  'SGSHSISJSKSLSMSNSOSRSTSV'+
  'SYSZTCTDTFTGTHTJTKTMTNTO'+
  'TLTRTTTVTWTZUAUGUMUSUYUZ'+
  'VAVCVEVGVIVNVUWFWSYEYTRS'+
  'ZAZMMEZWXXXXXXAXGGIMJEBL'+
  'MFBQSSXX'
).match(/../g);

function database(path,edition){
  let bytes;
  try{bytes=readFileSync(path)}catch(error){
    if(error.code==='ENOENT')return null;
    throw error;
  }
  // Ubuntu's geoip-database stores an edition and a 24-bit node count
  // after the footer marker. Reject mismatched or truncated files.
  const end=bytes.length-7;
  const count=end>=6?bytes.readUIntLE(end+4,3):0;
  const meta=end-count*6;
  if(!count||meta<0||meta>128||bytes.readUIntLE(end,3)!==0xffffff||
     bytes[end+3]!==edition||(meta!==0&&(meta<3||bytes.readUIntLE(count*6,3)!==0))){
    throw new Error('Invalid GeoIP country database '+path);
  }
  return bytes.subarray(0,count*6);
}

function addressBytes(address){
  if(typeof address!=='string'||address.length>45||address.includes('%'))return null;
  const family=isIP(address);
  if(!family)return null;
  if(family===4)return Buffer.from(address.split('.').map(Number));

  // Expand a dotted tail before placing the hextets on either side of ::.
  if(address.includes('.')){
    const start=address.lastIndexOf(':')+1;
    const [a,b,c,d]=address.slice(start).split('.').map(Number);
    address=address.slice(0,start)+((a<<8)|b).toString(16)+':'+((c<<8)|d).toString(16);
  }
  const [left,right]=address.split('::');
  const bytes=Buffer.alloc(16);
  const words=left?left.split(':'):[];
  const tail=right?right.split(':'):[];
  for(let i=0;i<words.length;i++)bytes.writeUInt16BE(parseInt(words[i],16),i*2);
  for(let i=0;i<tail.length;i++)bytes.writeUInt16BE(parseInt(tail[i],16),16-2*(tail.length-i));
  if(bytes.readUInt32BE(0)===0&&bytes.readUInt32BE(4)===0&&bytes.readUInt32BE(8)===0xffff)
    return bytes.subarray(12);
  return bytes;
}

function publicAddress(bytes){
  const [a,b,c,d]=bytes;
  if(bytes.length===16)return a>=0x20&&a<0x40&&
    !(a===0x20&&b===1&&c===0x0d&&d===0xb8)&&!(a===0x3f&&b===0xff&&c<16);
  return !(a===0||a===10||a===127||a>=224||a===100&&b>=64&&b<=127||
    a===169&&b===254||a===172&&b>=16&&b<=31||
    a===192&&(b===168||b===0&&(c===0||c===2))||
    a===198&&(b===18||b===19||b===51&&c===100)||a===203&&b===0&&c===113);
}

export function createRegions(directory='/usr/share/GeoIP'){
  const v4=database(join(directory,'GeoIP.dat'),1);
  const v6=database(join(directory,'GeoIPv6.dat'),12);
  function lookup(address){
    const bytes=addressBytes(address);
    if(!bytes||!publicAddress(bytes))return 'XX';
    const tree=bytes.length===4?v4:v6;
    if(!tree)return 'XX';
    // Each node holds two little-endian 24-bit links. The top 256
    // values are terminal IDs. Traversal is bounded by the address width.
    let node=0;
    for(const byte of bytes)for(let bit=7;bit>=0;bit--){
      if(node*6>=tree.length)return 'XX';
      node=tree.readUIntLE(node*6+3*((byte>>bit)&1),3);
      if(node>=0xffff00)return countries[node&255];
    }
    return 'XX';
  }
  return Object.assign(lookup,{ipv4:!!v4,ipv6:!!v6});
}
