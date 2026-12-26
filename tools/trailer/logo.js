// The title cut is seekable. All exposure samples and motes derive from
// clip time, including on a single-frame render or a resumed export.
const W=1920,H=1080,impact=6/60;
const {exp,sin,cos,hypot}=Math;
const smooth=(a,b,t)=>{
  const v=Math.min(1,Math.max(0,(t-a)/(b-a)));
  return v*v*(3-2*v);
};
function layer(w,h){
  const canvas=document.createElement('canvas');
  canvas.width=w;canvas.height=h;
  return canvas.getContext('2d');
}
function glow(c,x,y,w,h,color){
  c.save();c.translate(x,y);c.scale(w,h);
  const g=c.createRadialGradient(0,0,0,0,0,1);
  g.addColorStop(0,color);g.addColorStop(.23,color.slice(0,7)+'45');
  g.addColorStop(1,color.slice(0,7)+'00');
  c.fillStyle=g;c.fillRect(-1,-1,2,2);c.restore();
}
export async function createLogo(canvas){
  const mark=new Image();
  mark.src='/dist/falcon-logo.webp';
  await mark.decode();
  const c=canvas.getContext('2d'),w=mark.width,h=mark.height;
  // The transparent padding on this mark is asymmetric.
  const cx=1087,cy=370,scale=1250/w;
  const base=layer(w,h),metal=layer(w,h),exposure=layer(W,H),sky=layer(W,H),back=layer(W,H);
  let seed=17016;
  const random=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);

  // Soft steel-blue bounce in the centre. Very fine dither keeps the
  // gradient out of visible bands when compressed to limited-range video.
  const plate=sky.createImageData(W,H);
  for(let y=0,p=0;y<H;y++)for(let x=0;x<W;x++){
    const u=(x-940)/690,v=(y-500)/397;
    const falloff=exp(-u*u-v*v),grain=(random()+random()-1)*2;
    plate.data[p++]=1.5+9*falloff+grain;
    plate.data[p++]=3.6+20*falloff+grain;
    plate.data[p++]=8+31*falloff+grain;
    plate.data[p++]=255;
  }
  sky.putImageData(plate,0,0);
  base.drawImage(mark,0,0);
  const grade=base.createLinearGradient(0,0,0,h);
  grade.addColorStop(0,'#19345009');grade.addColorStop(.57,'#0c1e331d');
  grade.addColorStop(.77,'#071c3538');grade.addColorStop(1,'#15314d12');
  base.globalCompositeOperation='source-atop';
  base.fillStyle=grade;base.fillRect(0,0,w,h);
  const motes=Array.from({length:183},()=>{
    const a=random()*Math.PI*2,depth=random(),fast=random()**2;
    return {x:cos(a)*(382+224*random()),y:sin(a)*(90+85*random()),
      dx:cos(a)*(135+430*fast)+60*(random()-.5),dy:sin(a)*(70+360*fast)+75*(random()-.5),
      radius:.8+1.48*depth**3,phase:random()*7,life:.53+2.34*random(),warm:random()<.28};
  });
  function dust(c,age){
    if(age<=0)return;
    const travel=1-exp(-5.8*age),blur=.047*(1-travel);
    c.save();c.globalCompositeOperation='lighter';c.lineCap='round';
    for(const m of motes){
      if(age>=m.life)continue;
      const x=960+m.x+m.dx*travel+age*8,y=540+m.y+m.dy*travel+age*age*9;
      const sparkle=Math.max(0,sin(11*age+m.phase))**10;
      c.globalAlpha=Math.min(1,(.21+.81*sparkle+.79*exp(-age*12))*(1-smooth(.05,m.life,age))/
        (1+blur*hypot(m.dx,m.dy)*.14));
      c.strokeStyle=m.warm?'#ffd6a1':'#bee5ff';
      c.lineWidth=m.radius;
      c.beginPath();c.moveTo(x-m.dx*blur,y-m.dy*blur);c.lineTo(x+.45,y+.23);c.stroke();
    }
    c.restore();
  }
  function face(age,flash){
    const x=-530+(age-.25)*2130;
    if((x< -360||x>w+h*.4+360)&&flash<.005)return base.canvas;
    metal.globalCompositeOperation='copy';metal.drawImage(base.canvas,0,0);
    metal.globalCompositeOperation='source-atop';
    if(flash>.005){
      metal.fillStyle='rgba(231,248,255,'+(.49*flash)+')';
      metal.fillRect(0,0,w,h);
    }
    // The reflection traverses the silver face at the angle of its bevels.
    const light=metal.createLinearGradient(x-330,-132,x+330,132);
    for(const [offset,tint] of [[0,'#071c3500'],[.19,'#071c3526'],[.34,'#abcfff00'],
      [.45,'#d9eeff54'],[.505,'#ffffffc5'],[.54,'#ffffff61'],[.65,'#d9efff14'],
      [.68,'#e7f6ff44'],[.72,'#d7eaff12'],[1,'#d7eaff00']])light.addColorStop(offset,tint);
    metal.fillStyle=light;metal.fillRect(0,0,w,h);
    return metal.canvas;
  }
  return (t,i)=>{
    t??=i/60;
    c.save();
    c.setTransform(canvas.width/W,0,0,canvas.height/H,0,0);
    c.fillStyle='#000';c.fillRect(0,0,W,H);
    if(t>=3.14){c.restore();return}
    const age=t-impact,flash=age<0?0:exp(-age*15);
    back.drawImage(sky.canvas,0,0);
    if(flash>.003){
      back.globalAlpha=.77*flash;
      glow(back,960,525,1200,625,'#95d6ffff');
      back.globalAlpha=1;
    }
    dust(back,age);
    // Average full-colour samples to preserve the brushed metal. Summing
    // low-alpha copies instead would quantize the silver into colour bands.
    const source=face(age,flash);
    const samples=age<0?47:age<.21?11:age<.43?5:1;
    for(let j=0;j<samples;j++){
      // At contact expose only the damped recoil.
      const s=age+((j*17%samples+.5)/samples-.5)*.009;
      const a=age>=0?Math.max(0,s):s;
      const shock=a<0?0:exp(-11*a);
      const size=scale*(a<0?.964*exp(-14.4*a):1-.036*shock*cos(64*a));
      const dx=shock*(3.7*sin(123*a)+1.3*sin(81*a));
      const dy=shock*(9.5*sin(94*a)+2.2*sin(161*a));
      const roll=a<0?.38*a:.0036*shock*sin(86*a);
      const u=size*cos(roll),v=size*sin(roll);
      exposure.drawImage(back.canvas,0,0);
      exposure.save();
      exposure.globalAlpha=.21+.79*smooth(-.105,-.022,age);
      exposure.setTransform(u,v,-v,u,960+dx,540+dy);
      exposure.drawImage(source,-cx,-cy);
      exposure.restore();
      c.globalAlpha=1/(j+1);
      c.drawImage(exposure.canvas,0,0);
    }
    c.globalAlpha=1;
    // Restrained lens glints only at actual corners crossed by the sweep.
    if(age>.3&&age<1.84){
      const x=-530+(age-.25)*2130;
      c.globalCompositeOperation='lighter';
      for(const [px,py,warm] of [[187,52],[630,311,true],[1486,52],[2141,52]]){
        const amount=exp(-(((x-px-.4*py)/67)**2));
        if(amount<.005)continue;
        const X=960+(px-cx)*scale,Y=540+(py-cy)*scale;
        const tint=warm?'#ffd698ff':'#c3e9ffff';
        c.globalAlpha=.66*amount;
        glow(c,X,Y,38,38,tint);glow(c,X,Y,123,1.85,tint);
      }
      c.globalCompositeOperation='source-over';
    }
    if(t>2.60){c.globalAlpha=smooth(2.60,3.14,t);c.fillRect(0,0,W,H)}
    c.restore();
  };
}
