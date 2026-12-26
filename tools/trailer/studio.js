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
  ['carrier',0,135],['burn',135,129],['boom',264,171],['storm',435,120],['dogfight',555,270],
  ['night',825,300],['glacier',1125,390],['pass',1515,90],['logo',1605,195]
];
const review=p.get('job')!=='render',list=(p.get('clip')||'all').split(',');
const selected=shots.filter(([name])=>list.includes('all')||list.includes(name));
const w=review?960:3840,h=w*9/16;
const deliver=document.createElement('canvas');
deliver.width=1920;deliver.height=1080;
const resolve=deliver.getContext('2d',{alpha:false});
resolve.imageSmoothingEnabled=true;resolve.imageSmoothingQuality='high';
const queue=[];
async function capture(canvas,n){
  if(canvas===scene&&!review){
    resolve.drawImage(scene,0,0,1920,1080);
    canvas=deliver;
  }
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
  if(selected.some(([c])=>c!=='logo')){
    const {makeGraphics}=await import('../../dist/visuals.js');
    const {outputSize}=await import('../../dist/instrumentation.js');
    await document.fonts.load('600 17px Cond');
    g=await makeGraphics(scene,settings);
    const [base]=outputSize(w,h,devicePixelRatio||1,2,true);
    g.resize(w/base,w,h);
    if(scene.width!==w||scene.height!==h||!g.planeScene)throw Error('studio viewport or camera mismatch '+scene.width+' '+scene.height);
  }
  for(const [clip,start,count] of selected){
    const logo=clip==='logo',canvas=logo?mark:scene;
    scene.hidden=logo;mark.hidden=!logo;
    if(logo){mark.width=1920;mark.height=1080}
    const mod=await import('./'+(['carrier','burn','boom','pass'].includes(clip)?'formation':clip)+'.js');
    const shoot=logo?await mod.createLogo(canvas):mod.create(g,settings,clip);
    const started=performance.now();
    await log('Start '+clip+' '+start);
    for(let i=0;i<count;i++){
      const n=start+i;
      const draw=!review||i%15===0||i===count-1||[6,20,73,77,84,193,202,238,242,263,317,334,345].includes(i);
      if(logo){if(draw)shoot(i/fps,i)}
      else{
        const {f,m,w,input,view=0,flash=0}=shoot(i/fps,i);
        if(!draw)continue;
        g.camera.userData.hideGlass=view!==1;
        if(!i){for(let pre=0;pre<4;pre++)g.draw(f,m,input,0,view,w,flash)}
        g.draw(f,m,input,1/fps,view,w,flash);
        if(scene.getContext('webgl2').isContextLost())throw Error('Lost GPU context');
      }
      if(draw)await capture(canvas,n);
      if(i%60===0)await log(clip+' '+n+' / 1800, '+((performance.now()-started)/1000).toFixed(1)+'s');
    }
    await Promise.all(queue.splice(0));
    shoot.dispose?.();
    await log('Finished '+clip);
  }
  await log('Complete '+list+' '+(review?'review':'render'));
  document.title='Done • F-16 trailer';
}
run().catch(e=>log('ERROR '+e+'\n'+e.stack));
