// The room process owns one registry. Store explicit public identifiers only.
// Authentication, invitation PINs and live stream objects stay in memory.
import {DatabaseSync} from 'node:sqlite';
import {closeSync,existsSync,mkdirSync,openSync} from 'node:fs';
import {dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {isIP} from 'node:net';
import {compileWordFilter} from './word-filter.mjs';

const limits={word:80,user:128,ip:45,region:64,server:32};
const clean=(s,n)=>typeof s==='string'?s.replace(/[\x00-\x1f\x7f]/g,' ').trim().slice(0,n):'';
const fold=s=>s.normalize('NFKC').toLowerCase().replace(/\p{Cf}/gu,'').replace(/\s+/gu,' ').trim();
function address(s){
  if(isIP(s)===4)return s;
  if(isIP(s)!==6||s.includes('%'))return '';
  const ip=new URL('http://['+s+']/').hostname.slice(1,-1);
  const mapped=/^::ffff:([0-9a-f]+):([0-9a-f]+)$/.exec(ip);
  if(!mapped)return ip;
  const a=parseInt(mapped[1],16),b=parseInt(mapped[2],16);
  return [a>>8,a&255,b>>8,b&255].join('.');
}
function invalid(message,status=400){
  throw Object.assign(new Error(message),{status});
}
const feedbackStates=['new','reviewing','planned','done','closed'];
function feedbackText(value,label,max,{multiline=false,optional=false}={}){
  if(typeof value!=='string'||!value.isWellFormed())invalid('Invalid '+label+'.');
  const text=value.replace(/\r\n?/g,'\n');
  if(text.length>max)invalid('Limit the '+label+' to '+max+' characters.');
  if(/[\x00-\x08\x0b-\x1f\x7f-\x9f\u202a-\u202e\u2066-\u2069]/u.test(text)||
     (!multiline&&/[\n\t\u2028\u2029]/u.test(text)))invalid('Invalid characters in '+label+'.');
  if(!optional&&!fold(text))invalid('Enter a '+label+'.');
  return text.trim();
}
const schema=`
  PRAGMA foreign_keys=ON;
  PRAGMA busy_timeout=3000;
  PRAGMA journal_mode=WAL;
  CREATE TABLE IF NOT EXISTS rooms (
    id INTEGER PRIMARY KEY, code TEXT NOT NULL, title TEXT NOT NULL,
    mode TEXT NOT NULL, private INTEGER NOT NULL, at INTEGER NOT NULL,
    closedAt INTEGER, reason TEXT NOT NULL DEFAULT ''
  ) STRICT;
  CREATE UNIQUE INDEX IF NOT EXISTS live_code ON rooms(code) WHERE closedAt IS NULL;
  CREATE TABLE IF NOT EXISTS visits (
    id INTEGER PRIMARY KEY, room INTEGER NOT NULL REFERENCES rooms(id),
    pilot TEXT NOT NULL, user TEXT NOT NULL, name TEXT NOT NULL,
    at INTEGER NOT NULL, leftAt INTEGER, reason TEXT NOT NULL DEFAULT ''
  ) STRICT;
  CREATE UNIQUE INDEX IF NOT EXISTS live_seat ON visits(room,pilot) WHERE leftAt IS NULL;
  CREATE INDEX IF NOT EXISTS room_visits ON visits(room,leftAt);
  CREATE INDEX IF NOT EXISTS visitors ON visits(user,at);
  CREATE TABLE IF NOT EXISTS connections (
    id INTEGER PRIMARY KEY REFERENCES visits(id),
    ip TEXT NOT NULL, agent TEXT NOT NULL, region TEXT NOT NULL
  ) STRICT;
  CREATE TABLE IF NOT EXISTS messages (
    id INTEGER PRIMARY KEY, at INTEGER NOT NULL, room INTEGER NOT NULL REFERENCES rooms(id),
    pilot TEXT NOT NULL, name TEXT NOT NULL, text TEXT NOT NULL, blocked INTEGER NOT NULL,
    channel TEXT NOT NULL, team TEXT NOT NULL
  ) STRICT;
  CREATE INDEX IF NOT EXISTS room_messages ON messages(room,blocked,id);
  CREATE INDEX IF NOT EXISTS message_counts ON messages(blocked,at);
  CREATE TABLE IF NOT EXISTS rules (
    id INTEGER PRIMARY KEY AUTOINCREMENT, type TEXT NOT NULL, value TEXT NOT NULL,
    normalized TEXT NOT NULL, reason TEXT NOT NULL, at INTEGER NOT NULL,
    UNIQUE(type,normalized)
  ) STRICT;
  CREATE TABLE IF NOT EXISTS word_imports (
    normalized TEXT PRIMARY KEY, rule INTEGER UNIQUE REFERENCES rules(id) ON DELETE SET NULL
  ) STRICT;
  CREATE TABLE IF NOT EXISTS settings (
    id INTEGER PRIMARY KEY CHECK(id=1),roomLimit INTEGER NOT NULL CHECK(roomLimit BETWEEN 0 AND 128)
  ) STRICT;
  CREATE TABLE IF NOT EXISTS site_tags (
    id INTEGER PRIMARY KEY CHECK(id=1), measurementId TEXT NOT NULL, header TEXT NOT NULL, footer TEXT NOT NULL
  ) STRICT;
  CREATE TABLE IF NOT EXISTS audit (
    id INTEGER PRIMARY KEY, at INTEGER NOT NULL, actor TEXT NOT NULL,
    action TEXT NOT NULL, detail TEXT NOT NULL
  ) STRICT;
  CREATE TABLE IF NOT EXISTS feedback (
    id INTEGER PRIMARY KEY, title TEXT NOT NULL, description TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'new' CHECK(status IN ('new','reviewing','planned','done','closed')),
    note TEXT NOT NULL DEFAULT '', createdAt INTEGER NOT NULL, updatedAt INTEGER NOT NULL
  ) STRICT;
  CREATE INDEX IF NOT EXISTS feedback_status ON feedback(status,id);
`;

export function createRegistry(path=':memory:',defaults=[]){
  if(path instanceof URL)path=fileURLToPath(path);
  if(path!==':memory:'){
    mkdirSync(dirname(path),{recursive:true,mode:0o700});
    if(!existsSync(path))closeSync(openSync(path,'wx',0o600));
  }
  const db=new DatabaseSync(path);
  function transaction(fn){
    db.exec('BEGIN IMMEDIATE');
    try{const result=fn();db.exec('COMMIT');return result}
    catch(error){db.exec('ROLLBACK');throw error}
  }
  try{
    db.exec(schema);
    // No live room or socket can survive the owner process restarting.
    transaction(()=>{
      const at=Date.now();
      // One import per spelling. Deleting a rule leaves a null reference
      // so that a moderator's decision survives restarts and upgrades.
      if(defaults.length){
        const known=db.prepare('SELECT 1 FROM word_imports WHERE normalized=?');
        const insert=db.prepare(`INSERT INTO rules(type,value,normalized,reason,at)
          VALUES('word',?,?,'Game defaults',?) ON CONFLICT(type,normalized) DO NOTHING RETURNING id`);
        const remember=db.prepare('INSERT INTO word_imports(normalized,rule) VALUES(?,?)');
        for(const word of defaults){
          const key=fold(word);
          if(!key||word.length>limits.word)invalid('Invalid default word rule');
          if(!known.get(key))remember.run(key,insert.get(word,key,at)?.id??null);
        }
      }
      db.prepare("UPDATE visits SET leftAt=?,reason='restart' WHERE leftAt IS NULL").run(at);
      db.prepare("UPDATE rooms SET closedAt=?,reason='restart' WHERE closedAt IS NULL").run(at);
    });
  }catch(error){db.close();throw error}

  const findRoom=db.prepare('SELECT id FROM rooms WHERE code=? AND closedAt IS NULL');
  const addRoom=db.prepare('INSERT INTO rooms(code,title,mode,private,at) VALUES(?,?,?,?,?)');
  const addVisit=db.prepare('INSERT INTO visits(room,pilot,user,name,at) VALUES(?,?,?,?,?)');
  const connect=db.prepare('INSERT INTO connections(id,ip,agent,region) VALUES(?,?,?,?)');
  const endVisit=db.prepare('UPDATE visits SET leftAt=?,reason=? WHERE room=? AND pilot=? AND leftAt IS NULL');
  const endAll=db.prepare('UPDATE visits SET leftAt=?,reason=? WHERE room=? AND leftAt IS NULL');
  const endRoom=db.prepare('UPDATE rooms SET closedAt=?,reason=? WHERE id=? AND closedAt IS NULL');

  // A six-letter code can be assigned again. Bind a live object to its own
  // opening so a delayed disconnect cannot close a later room with that code.
  const openings=new WeakMap();
  function opening(room){
    const id=findRoom.get(room.code)?.id;
    return !openings.has(room)||openings.get(room)===id?id:undefined;
  }
  function openRoom(room){
    const id=addRoom.run(room.code,room.title,room.mode||'coop',Number(!!(room.private||room.pin)),Date.now()).lastInsertRowid;
    openings.set(room,id);
    return id;
  }
  function closeRoom(room,reason='closed'){
    const id=opening(room);
    if(!id)return false;
    return transaction(()=>{
      const at=Date.now(),why=clean(reason,160);
      endAll.run(at,why,id);endRoom.run(at,why,id);
      return true;
    });
  }
  function join(room,player,identity={}){
    const id=opening(room);
    if(!id)invalid('Room is closed');
    return transaction(()=>{
      const visit=addVisit.run(id,player.id,clean(identity.user,128)||player.id,player.name,Date.now()).lastInsertRowid;
      connect.run(visit,address(clean(identity.ip,45)),clean(identity.agent,512),clean(identity.region,64));
      return visit;
    });
  }
  function leave(room,player,reason='left'){
    const id=opening(room);
    return !!id&&!!endVisit.run(Date.now(),clean(reason,160),id,player.id).changes;
  }
  const latestVisit=db.prepare('SELECT user,name FROM visits WHERE user=? ORDER BY at DESC,id DESC LIMIT 1');
  function findUser(user){
    if(typeof user!=='string'||!user||user.length>128)return null;
    const row=latestVisit.get(user);
    return row?{...row}:null;
  }

  const addChat=db.prepare(`INSERT INTO messages(at,room,pilot,name,text,blocked,channel,team)
    VALUES (?,?,?,?,?,?,?,?)`);
  const fields='m.id,m.at,r.code,m.pilot,m.name,m.text,m.blocked,m.channel,m.team';
  const recent=db.prepare(`SELECT ${fields} FROM messages m JOIN rooms r ON r.id=m.room
    WHERE r.id=? AND m.blocked=0 AND (m.channel='global' OR m.team=?)
    ORDER BY m.id DESC LIMIT ?`);
  const message=row=>({...row,blocked:!!row.blocked});
  function chat(room,player,text,blocked=false,channel='global',team=''){
    const id=opening(room);
    if(!id)invalid('Room is closed');
    if(channel==='global')team='';
    else if(channel!=='team'||!['red','blue'].includes(team))invalid('Invalid chat channel');
    const at=Date.now(),pilot=player.id,name=player.name;
    const result=addChat.run(at,id,pilot,name,text,Number(!!blocked),channel,team);
    return {id:result.lastInsertRowid,at,code:room.code,pilot,name,text,blocked:!!blocked,channel,team};
  }
  function history(code,limit=50,team=''){
    const id=findRoom.get(code)?.id;
    if(!id)return [];
    const count=Number.isSafeInteger(limit)?Math.max(0,Math.min(limit,200)):50;
    return recent.all(id,team==='blue'||team==='red'?team:'',count).reverse().map(message);
  }

  const allRules=db.prepare('SELECT id,type,value,reason,at,normalized FROM rules ORDER BY at DESC,id DESC');
  const upsert=db.prepare(`INSERT INTO rules(type,value,normalized,reason,at) VALUES(?,?,?,?,?)
    ON CONFLICT(type,normalized) DO UPDATE SET value=excluded.value,reason=excluded.reason,at=excluded.at
    RETURNING id,type,value,reason,at`);
  const remove=db.prepare('DELETE FROM rules WHERE id=?');
  const lookup=new Map(Object.keys(limits).map(type=>[type,new Map()]));
  const imported=db.prepare('SELECT rule FROM word_imports WHERE rule IS NOT NULL');
  let restricted;
  function refresh(){
    for(const map of lookup.values())map.clear();
    const ids=new Set(imported.all().map(row=>row.rule)),words=[];
    for(const row of allRules.all()){
      if(row.type==='word'&&ids.has(row.id))words.push(row.value);
      else lookup.get(row.type).set(row.normalized,row.reason||'Access restricted');
    }
    restricted=compileWordFilter(words);
  }
  refresh();
  function addRule(type,value,reason=''){
    if(typeof type!=='string'||!lookup.has(type))invalid('Unknown rule type');
    if(typeof value!=='string'||!value.trim()||value.trim().length>limits[type])invalid('Invalid rule value');
    if(typeof reason!=='string'||reason.trim().length>160)invalid('Reason must be at most 160 characters');
    value=clean(value,limits[type]);
    const key=type==='ip'?address(value):type==='user'?value:fold(value);
    if(!key)invalid(type==='ip'?'Enter a valid IP address':'Invalid rule value');
    const row=upsert.get(type,value,key,clean(reason,160),Date.now());
    refresh();return {...row};
  }
  function removeRule(id){
    if(!Number.isSafeInteger(id)||id<=0)invalid('Invalid rule ID');
    const deleted=!!remove.run(id).changes;
    if(deleted)refresh();
    return deleted;
  }
  function check(identity={}){
    return lookup.get('user').get(clean(identity.user,128))||
      lookup.get('ip').get(address(clean(identity.ip,45)))||
      lookup.get('region').get(fold(clean(identity.region,64)))||
      lookup.get('server').get(fold(clean(identity.server||identity.title,32)))||
      lookup.get('server').get(fold(clean(identity.code,32)))||'';
  }
  function blocked(text){
    const s=fold(text);
    for(const word of lookup.get('word').keys())if(s.includes(word))return true;
    return restricted(s);
  }

  const readTags=db.prepare('SELECT measurementId,header,footer FROM site_tags WHERE id=1');
  const saveTags=db.prepare('INSERT OR REPLACE INTO site_tags(id,measurementId,header,footer) VALUES (1,?,?,?)');
  function getTags(){return readTags.get()??{measurementId:'',header:'',footer:''}}
  function setTags({measurementId,header,footer}){saveTags.run(measurementId,header,footer)}
  const readLimit=db.prepare('SELECT roomLimit FROM settings WHERE id=1');
  const saveLimit=db.prepare(`INSERT INTO settings(id,roomLimit) VALUES(1,?)
    ON CONFLICT(id) DO UPDATE SET roomLimit=excluded.roomLimit`);
  function getLimit(){return readLimit.get()?.roomLimit??null}
  function setLimit(value){
    if(!Number.isInteger(value)||value<0||value>128)invalid('Room limit must be an integer from 0 to 128');
    saveLimit.run(value);return value;
  }

  const addAudit=db.prepare('INSERT INTO audit(at,actor,action,detail) VALUES(?,?,?,?)');
  const events=db.prepare('SELECT at,actor,action,detail FROM audit ORDER BY id DESC LIMIT 200');
  // Log only explicit descriptions. Never serialize a request or authentication object.
  function auditText(value,length){
    const text=clean(value,length);
    return /\b(?:bearer\s+|(?:authorization|cookie|password|passphrase|token|pin|secret|api[_-]?key)["']?\s*[:=])/i.test(text)?'[redacted]':text;
  }
  function audit(actor,action,detail=''){
    addAudit.run(Date.now(),auditText(actor,128),auditText(action,80),auditText(detail,512));
  }

  // No membership, browser identifier or connection record is needed for feedback.
  const addFeedback=db.prepare('INSERT INTO feedback(title,description,createdAt,updatedAt) VALUES(?,?,?,?)');
  function submitFeedback(body){
    if(Object.keys(body).some(k=>k!=='title'&&k!=='description'))invalid('Unexpected feedback field.');
    const title=feedbackText(body.title,'title',100);
    const description=feedbackText(body.description,'description',2000,{multiline:true});
    const now=Date.now();
    return {id:addFeedback.run(title,description,now,now).lastInsertRowid};
  }
  const feedbackFields='id,title,description,status,note,createdAt,updatedAt';
  function listFeedback({status='all',page=1,limit=20,q=''}={}){
    if(status!=='all'&&!feedbackStates.includes(status))invalid('Unknown feedback status.');
    if(!/^[1-9]\d*$/.test(page)||!/^[1-9]\d*$/.test(limit)||Number(limit)>100||
       !Number.isSafeInteger(Number(page)*Number(limit)))invalid('Invalid feedback page or page size.');
    page=Number(page);limit=Number(limit);
    const query=feedbackText(q,'search',100,{optional:true});
    const clauses=[],args=[];
    if(query){
      // Literal substrings keep percent and underscore in bug reports searchable.
      clauses.push('(instr(lower(title),lower(?)) OR instr(lower(description),lower(?)) OR instr(lower(note),lower(?)))');
      args.push(query,query,query);
    }
    const where=()=>clauses.length?' WHERE '+clauses.join(' AND '):'';
    const counts={all:0,new:0,reviewing:0,planned:0,done:0,closed:0};
    for(const row of db.prepare('SELECT status,count(*) AS n FROM feedback'+where()+' GROUP BY status').all(...args)){
      counts[row.status]=row.n;counts.all+=row.n;
    }
    if(status!=='all'){clauses.push('status=?');args.push(status)}
    const rows=db.prepare('SELECT '+feedbackFields+' FROM feedback'+where()+' ORDER BY id DESC LIMIT ? OFFSET ?');
    const items=rows.all(...args,limit,(page-1)*limit).map(row=>({...row}));
    return {items,total:counts[status],page,limit,counts};
  }
  const findFeedback=db.prepare('SELECT '+feedbackFields+' FROM feedback WHERE id=?');
  const saveFeedback=db.prepare('UPDATE feedback SET status=?,note=?,updatedAt=? WHERE id=? RETURNING '+feedbackFields);
  function updateFeedback(body,actor){
    const {id,status,note,updatedAt}=body;
    if(Object.keys(body).some(k=>!['id','status','note','updatedAt'].includes(k))||
       !Number.isSafeInteger(id)||id<1||(status===undefined&&note===undefined)||
       (updatedAt!==undefined&&(!Number.isSafeInteger(updatedAt)||updatedAt<0)))invalid('Invalid feedback update.');
    if(status!==undefined&&!feedbackStates.includes(status))invalid('Unknown feedback status.');
    const text=note===undefined?undefined:feedbackText(note,'note',1000,{multiline:true,optional:true});
    return transaction(()=>{
      const old=findFeedback.get(id);
      if(!old)invalid('Feedback not found.',404);
      if(updatedAt!==undefined&&updatedAt!==old.updatedAt)invalid('Feedback changed. Refresh before saving.',409);
      const item=saveFeedback.get(status??old.status,text??old.note,Math.max(Date.now(),old.updatedAt+1),id);
      audit(actor,'feedback','#'+id+' '+item.status);
      return {...item};
    });
  }

  // Recent logs always include live seats. Sensitive connection metadata is
  // joined into the administrator's connections view only.
  const rooms=db.prepare(`SELECT r.*,
      (SELECT count(*) FROM visits WHERE room=r.id) AS players,
      (SELECT count(*) FROM visits WHERE room=r.id AND leftAt IS NULL) AS active
    FROM rooms r WHERE r.closedAt IS NULL OR r.id IN (SELECT id FROM rooms ORDER BY id DESC LIMIT 200)
    ORDER BY r.id DESC`);
  const visitFields='v.id,v.at,r.code,v.pilot,v.user,v.name,v.leftAt';
  const current='WHERE v.leftAt IS NULL OR v.id IN (SELECT id FROM visits ORDER BY id DESC LIMIT 200) ORDER BY v.id DESC';
  const players=db.prepare(`SELECT ${visitFields},v.reason FROM visits v JOIN rooms r ON r.id=v.room ${current}`);
  const connections=db.prepare(`SELECT ${visitFields},c.ip,c.agent,c.region FROM visits v
    JOIN rooms r ON r.id=v.room JOIN connections c ON c.id=v.id ${current}`);
  const messages=db.prepare(`SELECT ${fields} FROM messages m JOIN rooms r ON r.id=m.room
    ORDER BY m.id DESC LIMIT 200`);
  const roomCounts=db.prepare(`SELECT count(*) AS total,count(*) FILTER(WHERE at>=?) AS today,
    count(*) FILTER(WHERE closedAt IS NULL) AS active FROM rooms`);
  const visitCounts=db.prepare(`SELECT count(*) AS total,count(*) FILTER(WHERE at>=?) AS today,
    count(*) FILTER(WHERE leftAt IS NULL) AS active FROM visits`);
  const userCounts=db.prepare(`SELECT count(DISTINCT user) AS total,
    count(DISTINCT user) FILTER(WHERE at>=?) AS today,
    count(DISTINCT user) FILTER(WHERE leftAt IS NULL) AS active FROM visits`);
  const chatCounts=db.prepare(`SELECT count(*) AS total,count(*) FILTER(WHERE at>=?) AS today,
    count(*) FILTER(WHERE blocked=1) AS blocked,
    count(*) FILTER(WHERE blocked=1 AND at>=?) AS blockedToday FROM messages`);
  function dashboard(){
    const midnight=Math.floor(Date.now()/86400000)*86400000;
    return {
      summary:{
        servers:{...roomCounts.get(midnight),banned:lookup.get('server').size},
        players:{...userCounts.get(midnight)},connections:{...visitCounts.get(midnight)},
        chat:{...chatCounts.get(midnight,midnight)}
      },
      servers:rooms.all().map(row=>({...row,private:!!row.private})),
      players:players.all().map(row=>({...row})),
      connections:connections.all().map(row=>({...row})),
      chat:messages.all().map(message),
      audit:events.all().map(row=>({...row})),
      rules:allRules.all().map(({normalized,...rule})=>rule)
    };
  }
  function close(){if(db.isOpen)db.close()}
  return {openRoom,closeRoom,join,leave,findUser,chat,history,check,blocked,dashboard,addRule,removeRule,
    getLimit,setLimit,getTags,setTags,submitFeedback,listFeedback,updateFeedback,audit,close};
}
