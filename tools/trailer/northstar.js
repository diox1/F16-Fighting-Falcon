// Offline camera track, exact simulation steps, independent of display Hz.
const p=new URLSearchParams(location.search);
const log=async message=>{
  document.querySelector('output').textContent=message;
  await post('/log',message);
};
async function post(path,body){
  const res=await fetch(path,{method:'POST',headers:{'X-Studio':document.querySelector('meta[name=key]').content},body});
  if(!res.ok) throw Error(path+' '+res.status);
}
const fps=60,scene=document.querySelector('#scene'),mark=document.querySelector('#logo');
const shots=[
  ['sunrise',0,690],['burn',690,129],['compression',819,231],['storm',1050,150],
  ['cross',1200,60],['dogfight',1260,270],['glacier',1530,390],['sensor',1920,570],
  ['night',2490,300],['cockpit',2790,180],['pass',2970,150],['ident',3120,480]
];
const review=p.get('job')!=='render',list=(p.get('clip')||'all').split(',');
const selected=shots.filter(([name])=>list.includes('all')||list.includes(name));
const w=review?960:3840,h=w*9/16;
const deliver=document.createElement('canvas');
deliver.width=review?960:1920;deliver.height=deliver.width*9/16;
const resolve=deliver.getContext('2d',{alpha:false});
resolve.imageSmoothingEnabled=true;resolve.imageSmoothingQuality='high';
// Mission name slates occupy only the empty lower corner. They clear
// the frame before each cut to a missile, pod or falling weapon.
const names={
  glacier:['GLACIER PURSUIT','INTERCEPT',2.86],
  sensor:['DEEP FREEZE','TARGET DESIGNATION',2.43],
  night:['BLACK TIDE','MARITIME STRIKE',1.96]
};
function nameplate(ctx,width,t,clip){
  const title=names[clip];
  if(!title||t>title[2])return;
  const ease=x=>{x=Math.min(1,Math.max(0,x));return x*x*(3-2*x)};
  const enter=ease(t/.32),exit=ease((title[2]-t)/.26);
  ctx.save();ctx.scale(width/1920,width/1920);
  ctx.globalAlpha=enter*exit;
  const shade=ctx.createRadialGradient(200,1010,0,200,1010,580);
  shade.addColorStop(0,'rgba(2,8,14,.65)');shade.addColorStop(1,'rgba(2,8,14,0)');
  ctx.fillStyle=shade;ctx.fillRect(0,380,800,700);
  ctx.translate(106,978+8*(1-enter));
  ctx.shadowColor='#0008';ctx.shadowBlur=5;
  ctx.fillStyle='#ffd083';ctx.fillRect(0,-68,36*enter,3);
  ctx.font='600 22px Cond';ctx.letterSpacing='4px';
  ctx.fillText(title[1],52,-60);
  ctx.fillStyle='#f9fcff';ctx.font='600 54px Cond';ctx.letterSpacing='3px';
  ctx.fillText(title[0],-2,0);
  ctx.restore();
}
const queue=[];
async function capture(canvas,n){
  const file=String(n).padStart(4,'0')+'.jpg';
  const blob=await new Promise(r=>canvas.toBlob(r,'image/jpeg',review?.94:.99));
  if(!blob)throw Error('empty image at '+n);
  queue.push(post((review?'/review/':'/frames/')+file,blob));
  if(queue.length>=3)await queue.shift();
}
async function run(){
  await log('Setting up '+list+' '+w+'x'+h);
  const settings={quality:2,shake:true,weather:0,stats:false,adaptiveScenery:false,adaptiveClouds:false,motionBlur:2,nativeResolution:true};
  let g;
  if(selected.some(([c])=>c!=='ident')){
    const {makeGraphics}=await import('../../dist/visuals.js');
    const {outputSize}=await import('../../dist/instrumentation.js');
    await document.fonts.load('600 17px Cond');
    g=await makeGraphics(scene,settings);
    const [base]=outputSize(w,h,devicePixelRatio||1,2,true);
    g.resize(w/base,w,h);
    if(scene.width!==w||scene.height!==h||!g.planeScene)throw Error('studio viewport or camera mismatch '+scene.width+' '+scene.height);
  }
  for(const [clip,start,count] of selected){
    const logo=clip==='ident',canvas=logo?mark:scene;
    scene.hidden=logo;mark.hidden=!logo;
    if(logo){mark.width=1920;mark.height=1080}
    const mod=await import('./'+(clip==='burn'?'formation':['compression','cross','cockpit','pass','storm'].includes(clip)?'aerial':clip)+'.js');
    const shoot=logo?await mod.createLogo(canvas):mod.create(g,settings,clip);
    const started=performance.now();
    await log('Start '+clip+' '+start);
    for(let i=0;i<count;i++){
      const n=start+i;
      const draw=!review||i%15===0||i===count-1||[6,20,26,28,29,31,33,37,51,73,77,84,117,125,141,146,153,193,202,238,242,263,317,334,345].includes(i);
      let overlay;
      if(logo){if(!draw)continue;shoot(i/fps,i)}
      else{
        const frame=shoot(i/fps,i),{f,m,w,input,view=0,flash=0}=frame;
        overlay=frame.overlay;
        if(!draw)continue;
        g.camera.userData.hideGlass=view!==1;
        if(!i){for(let pre=0;pre<4;pre++)g.draw(f,m,input,0,view,w,flash)}
        g.draw(f,m,input,1/fps,view,w,flash);
        if(scene.getContext('webgl2').isContextLost())throw Error('Lost GPU context');
      }
      const {width:W,height:H}=deliver;
      resolve.drawImage(canvas,0,0,W,H);
      overlay?.(resolve,W,H,i/fps,i);
      nameplate(resolve,W,i/fps,clip);
      const fade=Math.min(n/62,logo?1:(3120-n)/16,1);
      if(fade<1){
        resolve.fillStyle='rgba(0,0,0,'+(1-fade*fade*(3-2*fade))+')';
        resolve.fillRect(0,0,W,H);
      }
      await capture(deliver,n);
      if(i%60===0)await log(clip+' '+n+' / 3600, '+((performance.now()-started)/1000).toFixed(1)+'s');
    }
    await Promise.all(queue.splice(0));
    shoot.dispose?.();
    await log('Finished '+clip);
  }
  await log('Complete '+list+' '+(review?'review':'render'));
  document.title='Done • F-16 trailer';
}
run().catch(e=>log('ERROR '+e+'\n'+e.stack));
