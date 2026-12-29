// Plays the Lantern Run from the menu to its end screen with real keys or a
// real thumb, on a QA build:  QA=1 OUT=/tmp/fjqa node tools/site.mjs
//   SITE=/tmp/fjqa node tools/mission.mjs desk|phone <folder>      CLIP=1: also 15 s of picture and sound
//   MISSION=1 plays Sound Barrier instead: take off, gear up, climb, eight seconds past Mach 1
import {createServer} from 'node:http';
import {readFileSync,existsSync,writeFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
import {homedir} from 'node:os';
import {join,extname} from 'node:path';

const {browser,sleep}=await import(pathToFileURL(process.env.QA_PAGE||join(homedir(),'Documents/GitHub/HonestApps/lib/gamekit/qa/page.mjs')));
const [who='desk',out='/tmp']=process.argv.slice(2),phone=who==='phone',id=+(process.env.MISSION||12);
const site=process.env.SITE+'/',base='/games/fjordlight';
const types={'.js':'text/javascript','.html':'text/html; charset=utf-8','.css':'text/css','.json':'application/json','.svg':'image/svg+xml',
  '.webp':'image/webp','.png':'image/png','.jpg':'image/jpeg','.woff2':'font/woff2','.bin':'application/octet-stream','.txt':'text/plain','.mp3':'audio/mpeg'};
const asked=new Map();
const server=createServer((req,res)=>{
  const path=req.url.split('?')[0],name=path===base?'index.html':path.startsWith(base+'/')?path.slice(base.length+1):'';
  const file=join(site,name),ok=name&&!name.includes('..')&&existsSync(file)&&(name==='index.html'||/reader=1/.test(req.headers.cookie||''));
  asked.set(req.method+' '+path+' '+(ok?200:404),1);
  if(!ok)return res.writeHead(404).end();
  res.writeHead(200,{'Content-Type':types[extname(name)],'Cache-Control':'private, no-store',...(name==='index.html'?{'Set-Cookie':'reader=1; Path=/games; HttpOnly'}:{}),
    'Content-Security-Policy':"default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; connect-src 'self' blob:; worker-src 'self' blob:"});
  res.end(readFileSync(file));
}).listen(0,'127.0.0.1');
await new Promise(r=>server.once('listening',r));
const b=await browser();
const give=setTimeout(()=>{console.error('Gave up after 260 s');process.exit(1)},260000);
const wiretap=`(()=>{const connect=AudioNode.prototype.connect;AudioNode.prototype.connect=function(to,...r){
  if(to===this.context.destination){window.tap??=this.context.createMediaStreamDestination();connect.call(this,window.tap)}return connect.call(this,to,...r)}})()`;
try{
  const p=await b.open('http://127.0.0.1:'+server.address().port+base,{...(phone?{w:844,h:390,mobile:true,dpr:1}:{w:1280,h:720}),before:wiretap});
  const press=async selector=>{
    const at=await p.wait(`(()=>{const r=[...document.querySelectorAll(${JSON.stringify(selector)})].find(e=>e.offsetParent)?.getBoundingClientRect();return r&&[r.x+r.width/2,r.y+r.height/2]})()`,15000);
    await p.tap(...at);
  };
  await p.wait("document.getElementById('menu').classList.contains('live')",30000);
  await press('#missions');await press('.sortie[data-id="'+id+'"]');await press('[data-go="launch"]');
  await p.wait("document.querySelector('#readyFlight button')",20000);await press('#readyFlight button');
  await p.wait("window.flightQA&&document.getElementById('shade').hidden",8000);
  if(id===12)console.log('clearance on the straight line to each harbour (m):',await p.eval(`(()=>{const {f,m,ground}=flightQA();let a=f.pos;return m.path.map(b=>{let low=1e9;for(let i=0;i<=100;i++){const t=i/100;low=Math.min(low,a.y+(b.y-a.y)*t-Math.max(0,ground(a.x+(b.x-a.x)*t,a.z+(b.z-a.z)*t)))}a=b;return Math.round(low)}).join(', ')})()`));
  const held=new Set(),codes={ArrowUp:38,ArrowDown:40,ArrowLeft:37,ArrowRight:39,Shift:16,b:66};
  const hold=async(key,on)=>{
    if(on===held.has(key))return;
    on?held.add(key):held.delete(key);
    await p.send('Input.dispatchKeyEvent',{type:on?'keyDown':'keyUp',key,code:key==='Shift'?'ShiftLeft':key==='b'?'KeyB':key,windowsVirtualKeyCode:codes[key]});
  };
  let thumb=false,centre,burn,stop;
  if(phone)[centre,burn,stop]=await p.eval("['#stick','[data-act=burner]','[data-act=brake]'].map(q=>document.querySelector(q)).map(e=>{const r=e.getBoundingClientRect();return [r.x+r.width/2,r.y+r.height/2,r.width/2]})");
  const steer=async(roll,pitch,burner,brake)=>{
    if(!phone){
      await hold('ArrowRight',roll>.3);await hold('ArrowLeft',roll< -.3);
      await hold('ArrowDown',pitch>.25);await hold('ArrowUp',pitch< -.25);await hold('Shift',burner);await hold('b',brake);return;
    }
    const at={x:centre[0]+roll*centre[2]*.8,y:centre[1]+pitch*centre[2]*.8,id:1},other=burner?burn:brake?stop:null,points=other?[at,{x:other[0],y:other[1],id:2}]:[at],kind=burner?2:brake?3:1;
    // Fingers can only leave all together here, so changing a button lifts the thumb for a moment.
    if(thumb>1&&thumb!==kind){await p.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});thumb=0}
    if(!thumb){await p.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:centre[0],y:centre[1],id:1}]});thumb=1}
    if(kind>1&&thumb!==kind){await p.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:points});thumb=kind}
    else await p.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:points});
  };
  const said=[],slow=[];let last='',shots=0,clip=false;
  for(;;){
    const s=await p.eval(`(()=>{const {f,m,ground}=flightQA(),v=a=>[a.x,a.y,a.z];
      // Look where a person looks: is there a mountain in the way, and which way round it is shorter?
      let bend=0;
      if(m.target){
        const want=Math.atan2(m.target.x-f.pos.x,-(m.target.z-f.pos.z)),far=Math.min(2600,Math.hypot(m.target.x-f.pos.x,m.target.z-f.pos.z));
        let best=1e9;
        for(let k=-9;k<=9;k++){
          const a=want+k*.14;let cost=Math.abs(k);
          for(let d=250;d<=far;d+=120)if(ground(f.pos.x+Math.sin(a)*d,f.pos.z-Math.cos(a)*d)>Math.max(f.pos.y,m.target.y)-110)cost+=14*(1-d/3200);
          if(cost<best){best=cost;bend=k*.14}
        }
      }
      return {bend,ias:f.ias,mach:f.mach,grounded:f.grounded,gear:f.gearTarget,feet:f.alt*3.28084,bank:f.bank,pos:v(f.pos),fwd:v(f.forward),up:v(f.up),right:v(f.right),speed:f.speed,t:f.time,target:m.target&&v(m.target),index:m.index,done:m.done,fail:f.failure||f.crashed,text:m.text,worst:m.worst,
      toast:document.getElementById('notice').textContent,over:!document.getElementById('shade').hidden}})()`);
    if(/Slow/.test(s.text)&&s.text!==slow.at(-1)){slow.push(s.text);said.push(s.t.toFixed(0)+' s: '+s.text)}
    if(s.toast&&s.toast!==last){last=s.toast;said.push(s.t.toFixed(0)+' s: '+last)}
    if(s.done||s.fail||s.over){console.log(s.done?'done':'lost: '+s.fail,'after',s.t.toFixed(1),'s, harbour',s.index);break}
    if(process.env.CLIP&&!clip&&s.t>+(process.env.FROM||9)){
      clip=true;
      await p.eval(`(()=>{const v=document.getElementById('world').captureStream(30);window.tap?.stream.getAudioTracks().forEach(t=>v.addTrack(t));
        const r=new MediaRecorder(v,{mimeType:'video/webm;codecs=vp9,opus',videoBitsPerSecond:9e6,audioBitsPerSecond:160000}),parts=[];r.ondataavailable=e=>parts.push(e.data);
        r.onstop=async()=>{const u=new Uint8Array(await new Blob(parts).arrayBuffer());let s='';for(let i=0;i<u.length;i+=32768)s+=String.fromCharCode(...u.subarray(i,i+32768));window.clipDone=btoa(s)};
        r.start(500);setTimeout(()=>r.stop(),15000)})()`);
    }
    if(id===1){
      if(Math.floor(s.t/10)!==shots){shots=Math.floor(s.t/10);console.log(s.t.toFixed(0)+' s:',Math.round(s.ias)+' kt',Math.round(s.feet)+' ft','Mach '+s.mach.toFixed(2),'|',s.text);if(shots===2)await p.shot(join(out,who+'-climb.jpg'))}
      if(!s.grounded&&s.gear&&s.pos[1]>60){
        if(phone){await p.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});thumb=0;await press('[data-tap=gear]')}else await p.key('g',60);
        await sleep(200);continue;
      }
      const up=Math.asin(s.fwd[1]),want=s.grounded?(s.ias>140?.2:0):s.feet<10300?.30:Math.max(-.12,Math.min(.12,(10900-s.feet)/9000)),one=v=>Math.max(-1,Math.min(1,v));
      const off=Math.atan2(s.fwd[0],-s.fwd[2]);
      await steer(s.grounded?0:one((one(-off*2)*.5-s.bank)*1.5),s.grounded&&s.ias<140?0:one((want-up)*5),true,false);
      await sleep(45);continue;
    }
    const [dx,dy,dz]=s.target.map((v,i)=>v-s.pos[i]),flat=Math.hypot(dx,dz);
    let turn=Math.atan2(dx,-dz)+s.bend-Math.atan2(s.fwd[0],-s.fwd[2]);turn=Math.atan2(Math.sin(turn),Math.cos(turn));
    const bank=Math.atan2(-s.right[1],s.up[1]),climb=Math.asin(s.fwd[1]);
    const lean=Math.max(-1.15,Math.min(1.15,turn*2.4)),high=flat>1900?Math.max(s.target[1],960)-s.pos[1]:dy,rise=Math.max(-.26,Math.min(.25,Math.atan2(high,Math.min(flat,1500))));
    const clampOne=v=>Math.max(-1,Math.min(1,v));
    await steer(clampOne((lean-bank)*1.7),clampOne((rise-climb)*5+(1-Math.cos(bank))*1.5),s.t>5&&s.t<13||Math.abs(turn)<.3&&s.speed<190&&!/Slow/.test(s.text),/Slow/.test(s.text)||Math.abs(turn)>.55&&s.speed>180);
    if(s.index===3&&flat<4000&&!shots){shots=1;await p.shot(join(out,who+'-lantern.jpg'))}
    await sleep(45);
  }
  if(!phone)for(const key of [...held])await hold(key,false);
  else if(thumb)await p.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
  await p.wait("!document.getElementById('shade').hidden",20000);await sleep(900);
  await p.shot(join(out,who+'-end.jpg'));
  console.log('end screen:',(await p.eval("document.getElementById('panel').innerText")).replace(/\s+/g,' ').slice(0,700));
  console.log('messages:',said.join(' | '));
  if(clip){
    const data=await p.wait("window.clipDone",20000);writeFileSync(join(out,'clip.webm'),Buffer.from(data,'base64'));
    console.log('clip',(data.length*.75/1e6).toFixed(1),'MB');
  }
  console.log('errors:',p.errors.join(' | ')||'none');
}finally{clearTimeout(give);await b.close();server.close();server.closeAllConnections()}
