// The streets use the same splines for the terrain mask, lot boundaries,
// pavements and cars. Coordinates are east and south in metres. The main
// spine goes around the base and out to the islands along the fjord.
import * as T from './three.module.js';
import {craterShader} from './craters.js';
import {track,connectDamage} from './ruins.js';
export {traceScenery,damageScenery,resetScenery} from './ruins.js';
import {createTraffic,parkedCar,chassis} from './traffic.js';
import {vehicleDamage} from './vehicle-damage.js';
import {harborTrain} from './freight.js';
import {addRoadNetwork,bypassHit,reservedLot} from './gateway.js';
import {lanes,roadCurve,belowRunway,tracks,streetPlan,streetFurniture} from './roads.js';
export {lanes,roadCurve};
import {span,crossingHit,buildLandmarks,plantCrops,reserved,bridgeTraffic} from './landmarks.js';

const {floor,ceil,round,abs,min,max,hypot}=Math;
const sides=[-1,1],stone=0x636360,trim=0xd2cdbd,slate=0x42464a;
const timber=[0x974b3b,0x883e31,0x9b4937,0x713a33,0xb9925b,0xab8051,0xb3b4ab,0xcccdc3,
  0xe2d7bc,0xdccab0,0xd3c6b1,0x526267,0x849397,0x687474,0x45565b,0x536650,0x756450];
const roofing=[0x333b42,0x41454a,0x363a3d,0x474c50,0x62666a,0x665b51,0x7d4334,0x974f3a];
const masonry=[0xb8aaa0,0xb8b8b1,0xb3a290,0x917669,0x8e9592,0xc9c6b9,0x939c9b,0x916359,0xa19785];
const cars=[0xacb0ae,0x34383e,0x993328,0xd2d3c6,0x374957,0xc1c5c9,0x313237];

// Include the wingspan in the broad phase, then resolve each aircraft point
// against the actual oriented walls and pitched roof in the local lot frame.
const buildings=new Map();
export const gardenTrees=[];
function register(x,z,w,d,eaves,rise=0,dx=1,dz=0){
  const house={x,z,dx,dz,w:w/2,d:d/2,eaves,rise};
  const a=(abs(dx)*w+abs(dz)*d)/2+9,b=(abs(dz)*w+abs(dx)*d)/2+9;
  for(let i=floor((x-a)/64);i<=floor((x+a)/64);i++){
    for(let j=floor((z-b)/64);j<=floor((z+b)/64);j++){
      const id=i*65536+j;
      if(!buildings.has(id))buildings.set(id,[]);
      buildings.get(id).push(house);
    }
  }
  return house;
}
function intersects(b,x,y,z){
  const u=abs(x*b.dx+z*b.dz),v=abs(z*b.dx-x*b.dz);
  return u<b.w+.61&&v<b.d+.61&&y<b.eaves+b.rise*max(0,1-v/b.d);
}
export function settlementHit(f){
  if(f.agl>345)return false;
  if(f.agl<18&&bypassHit(f))return 'bridge';
  const {x,y,z}=f.pos;
  if(z<-6400&&z>-7600&&x>1050&&x<2650&&crossingHit(f))return 'bridge';
  if(f.agl>105)return false;
  const cell=buildings.get(floor(x/64)*65536+floor(z/64));
  if(!cell)return false;
  const nose=f.forward,wing=f.right;
  for(const b of cell){
    if(b.destroyed||b.kind==='car'||y>b.eaves+b.rise+8)continue;
    const a=x-b.x,c=z-b.z;
    if(intersects(b,a,y-1.12-.73*(f.gear||0),c))return true;
    for(const sign of sides){
      const r=sign>0?7.3:-6.15,s=sign*4.83;
      if(intersects(b,a+r*nose.x,y+r*nose.y-.46,c+r*nose.z)||
         intersects(b,a+s*wing.x,y+s*wing.y-.24,c+s*wing.z))return true;
    }
  }
  return false;
}

// Facades, concrete plinths, timber siding, standing-seam roofs and windows
// are generated in local wall units. The shader softens small details with
// screen-space derivatives, avoiding flicker in the climb and overhead view.
function material(uniforms,common){
  return new T.ShaderMaterial({
    uniforms:{...uniforms,districtRange:{value:11600}},side:T.DoubleSide,vertexColors:true,
    vertexShader:common+`
      uniform float districtRange,halfSize;
      attribute vec3 surface;
      varying vec3 panel,world,basePaint;
      void main(){
        panel=surface;world=position;basePaint=color;
        #ifdef USE_INSTANCING
          world=(instanceMatrix*vec4(position,1.)).xyz;
          #ifdef USE_INSTANCING_COLOR
            if(surface.z==7.)basePaint*=instanceColor;
          #endif
        #else
          // Follow the filtered relief, then sink the roofs gradually
          // before the CPU drops a whole district from the draw list.
          float d=distance(cameraPosition,world);
          if(d>7400.){
            vec2 delta=abs(cameraPosition.xz-world.xz);
            float mip=max(0.,log2(max(1.,max(delta.x,delta.y)/(halfSize*25.)))-.87);
            float baseY=field(world.xz,mip);
            world.y+=clamp(baseY-field(world.xz,0.),-8.,6.)*smoothstep(7400.,9400.,d);
            world.y=mix(world.y,baseY-18.,smoothstep(.78*districtRange,districtRange,d));
          }
        #endif
        gl_Position=projectionMatrix*viewMatrix*vec4(world,1.);
      }`,
    fragmentShader:common+craterShader+`
      varying vec3 panel,world,basePaint;
      void main(){
        vec3 p=world,paint=basePaint;
        vec3 n=normalize(cross(dFdx(p),dFdy(p)));
        vec2 uv=panel.xy,w=fwidth(uv);
        vec3 eye=normalize(cameraPosition-p);
        float kind=panel.z;
        float nearDetail=1.-smoothstep(.08,.52,max(w.x,w.y));
        float shine=0.;
        float dusk=max(storm,gold);
        vec3 lamps=vec3(0.);
        if(kind<-.5){
          vec2 edge=abs(uv-vec2(0.,.5));
          float fine=1.-smoothstep(.018,.1,max(w.x,w.y));
          if(kind< -5.5){
            // Smoked balcony windbreak with upright posts and a metal cap.
            float frame=max(step(.432,edge.y),step(.93,fract(uv.x*5.)));
            paint=mix(paint,haze*.26,.51*uv.y)+.18*frame*nearDetail;
          }else if(kind< -4.5){
            float r=length(vec2((edge.x-.334)*4.23,(uv.y-.37)*.79));
            paint*=.21+.79*smoothstep(.24,.35,uv.y);
            vec3 wheel=mix(vec3(.21),vec3(.016),smoothstep(.132,.177,r));
            paint=mix(paint,wheel,1.-smoothstep(.31,.366,r));
          }else if(kind< -3.5){
            float roller=step(.84,fract(uv.y*22.));
            paint*=.68+.32*uv.y-.36*roller*fine;
            if(abs(uv.y-.69)<.068&&edge.x<.442&&fract(uv.x*4.)<.87)paint=haze*.25;
          }else if(kind< -2.5){
            float r=length(uv-vec2(0.,.5)),fan=1.-smoothstep(.37,.42,r);
            float slats=step(.57,fract(uv.y*14.))*fine;
            paint*=.85-fan*(.67-.23*slats)+.18*step(.42,r);
          }else if(kind< -1.5){
            float gravel=texture2D(earth,p.xz/11.).r;
            float seam=step(.96,fract(uv.x*8.))*fine;
            float rim=smoothstep(.421,.49,max(edge.x,edge.y));
            paint*=.68+.46*gravel-.29*rim-.20*seam;
          }else{
            vec2 module=abs(fract(uv*vec2(4.,2.))-.5);
            float rail=smoothstep(.43,.49,max(module.x,module.y));
            paint+=.132*rail*fine;
            shine=.14;
          }
        }else if(kind>13.5){
          vec3 rock=texture2D(earth,p.xz/10.).rgb-.5;
          float deposit=smoothstep(.27,.74,n.y+.34*rock.x+.17*rock.y);
          paint=mix(vec3(.235,.226,.24),paint,deposit)*(.94+.18*rock.z);
          n=normalize(n*.44+vec3(0.,.56,0.)+rock*.12);
        }else if(kind>12.5){
          float grit=texture2D(earth,p.xz/8.).r;
          float joints=smoothstep(.878,.99,fract(uv.x*4.))*(1.-smoothstep(.01,.1,w.x));
          paint*=.74+.48*grit-.14*joints;
          shine=.008+.077*storm;
        }else if(kind>10.5){
          // Reflect the horizon in bands of curtain wall. The panes pick
          // up different sky brightness and a few offices stay lit at dusk.
          vec2 cell=fract(uv),edge=abs(cell-.5);
          float seed=fract(dot(floor(uv),vec2(.683,.259))+.27+basePaint.r*3.11);
          float light=step(.783,fract(seed*14.7));
          float pane=1.-smoothstep(.41,.475,max(edge.x,edge.y*1.25));
          if(kind>11.5)pane=1.-smoothstep(.29,.349,max(edge.x,edge.y*1.09));
          vec3 reflected=mix(vec3(.021,.04,.05),haze*.42,smoothstep(-.12,.31,reflect(-eye,n).y));
          float windows=mix(kind>11.5?.4:.69,pane,nearDetail);
          float sill=smoothstep(.9,.98,cell.y)*nearDetail;
          float pillars=1.-smoothstep(.0,.032,edge.x);
          float curtains=step(.59,seed)*smoothstep(.43,.65,cell.y);
          float blind=step(.61,seed)*step(1.-fract(seed*8.2)*.54,cell.y);
          vec3 panes=reflected*(.47+.52*seed)+.057*curtains+.08*blind;
          float transom=1.-smoothstep(.009,.027,abs(cell.y-.69));
          panes*=1.-.52*nearDetail*max(pillars,transom);
          float bevel=nearDetail*(.15*smoothstep(.33,.45,edge.x)+.24*step(.78,cell.y));
          paint=mix(paint*(.97-bevel-.27*sill),panes,windows);
          paint+=.046*nearDetail*(1.-smoothstep(.006,.032,abs(cell.y-.146)));
          if(uv.y<.01)paint=vec3(.115,.114,.114);
          else lamps=vec3(.69,.433,.198)*windows*dusk*light*nearDetail;
          shine=windows*.38;
        }else if(kind>.5 && kind<2.5){
          vec2 cell=fract(uv),unit=abs(cell-.5);
          // Window trim, mullions and entry door. Lower courses meet stone.
          float hue=fract(dot(floor(uv),vec2(.317,.639))+basePaint.b*3.7);
          float recess=1.-smoothstep(.20,.235,max(unit.x,unit.y*.83));
          float pane=1.-smoothstep(.15,.201,max(unit.x,unit.y*.81));
          float bar=1.-smoothstep(.006,.026,min(unit.x,unit.y));
          float door=(kind>1.5 && abs(uv.x-.5)<.24 && uv.y<.76)?1.:0.;
          if(uv.y<0.)paint=vec3(.102,.102,.096);
          else{
            bool upright=basePaint.b>basePaint.r*.8;
            float course=upright?uv.x:uv.y;
            float plank=smoothstep(.76,.98,fract(course*17.))*(1.-smoothstep(.014,.044,upright?w.x:w.y));
            float lip=1.-smoothstep(.21,.31,max(unit.x,abs(cell.y-.455)*.83));
            paint*=(.86+.14*cell.y-.23*plank-.25*lip*nearDetail)*(.65+.35*smoothstep(0.,.22,uv.y));
            vec3 wood=mix(paint,vec3(.57,.535,.46),recess);
            vec3 glass=mix(vec3(.012,.021,.034),haze*.29,.11+.47*hue);
            glass+=.06*step(.67,hue)*step(.59,cell.y);
            glass*=.54+.46*smoothstep(.22,.45,cell.y);
            glass+=sunlight*pow(max(0.,dot(eye,reflect(-sun,n))),38.);
            wood=mix(wood,glass,pane*(1.-.49*bar));
            vec3 doorPaint=mix(vec3(.073,.048,.032),glass,step(.414,uv.y)*step(unit.x,.146));
            wood=mix(wood,doorPaint,door);
            paint=mix(paint*.91,wood,nearDetail);
            lamps=vec3(.89,.51,.198)*pane*step(.767,hue)*nearDetail*dusk*(1.-.66*bar)*(1.-door);
          }
        }else if(kind>2.5 && kind<3.5){
          float ribs=fract(uv.x*6.);
          float seam=(smoothstep(.83,.98,ribs)-.7*(1.-smoothstep(.0,.135,ribs)))*(1.-smoothstep(.018,.09,w.x));
          float tiles=step(.032,basePaint.r-basePaint.b)*smoothstep(.77,.99,fract(uv.y*9.))*(1.-smoothstep(.017,.073,w.y));
          paint*=.71+.26*seam-.31*tiles+.39*texture2D(earth,p.xz/13.).r;
          shine=.036+.1*storm;
        }else if(kind>3.5 && kind<4.5){
          // Scale the tree crown colour toward its outer sunlit branches.
          paint*=.58+.54*uv.y;
        }else if(kind>6.5){
          if(kind<7.5){
            paint+=haze*.051*pow(max(0.,1.-abs(dot(eye,n))),3.);
            shine=.12;
          }else if(kind<8.5){
            float sky=smoothstep(-.13,.32,reflect(-eye,n).y);
            float seal=smoothstep(.43,.488,max(abs(uv.x),abs(uv.y-.5)));
            paint=mix(paint,haze*.35,sky*(.21+.58*uv.y));
            paint*=1.-.77*seal*nearDetail;
            shine=.25;
          }
        }else if(kind>4.5){
          float widening=kind>6.3&&kind<6.4?1.-smoothstep(0.,86.,uv.y):0.;
          float lane=kind>5.5?5.05+5.58*widening:3.02;
          float a=abs(uv.x),grit=texture2D(earth,p.xz/9.).r;
          float fine=1.-smoothstep(.14,.79,w.x);
          float dust=texture2D(earth,p.xz/31.).g;
          // The road is a thin overlay. Reveal the excavated mesh through
          // its torn edges, but leave any elevated carriageway above it.
          float burn=craterSample(p.xz).y;
          if(burn>.025&&p.y<field(p.xz,0.)+3.){
            if(burn>.18+.13*(grit-.5))discard;
            paint*=1.-.79*smoothstep(.025,.22,burn);
          }
          if(kind<4.9){
            float rut=1.-smoothstep(.25,.68,abs(a-.91));
            paint=mix(vec3(.116,.135,.074),vec3(.30,.24,.16),.49+.46*rut)*(.69+.63*grit);
          }else{
            bool junction=kind>5.3&&kind<5.5;
            float curb=junction?0.:smoothstep(lane,lane+.09,a);
            float line=junction?0.:1.-smoothstep(.065,.132+w.x*.41,abs(a-lane+.28));
            float marks=0.;
            if(kind>6.4&&uv.x>0.)line*=step(.54,fract(uv.y/4.4));
            if(!junction&&fract(kind)>.09&&fract(kind)<.25){
              float crosswalk=step(.5,uv.y)*step(uv.y,3.2)*smoothstep(.32,.54,fract(uv.x/1.15));
              float stopBar=step(0.,uv.x)*(1.-smoothstep(.15,.25,abs(uv.y-4.25)));
              marks=max(crosswalk,stopBar)*step(a,lane-.48);
            }
            float stripe=kind>5.5&&fract(uv.y/14.)<.39&&marks==0.?1.-smoothstep(.072,.17+w.x*.3,a):0.;
            if(widening>0.){
              line=max(line,step(.68,fract(uv.y/16.))*smoothstep(.34,.78,widening)*
                (1.-smoothstep(.077,.16+w.x*.37,abs(a-lane*.5))));
              stripe=max(stripe,1.-smoothstep(.07,.22+w.x*.32,abs(a-.34*widening)));
            }
            float rut=abs(abs(a-.45*lane)-.82);
            float worn=junction?0.:1.-smoothstep(.18,.58,rut);
            paint*=.64+.39*grit+.26*dust-.117*worn;
            float seam=step(.946,fract(uv.y*.45))*fine;
            float joint=1.-smoothstep(.04,.15,abs(a-lane-.25));
            vec3 sidewalk=vec3(.243,.226,.195)*(.81+.37*grit-.28*seam-.32*joint);
            if(kind>5.5)sidewalk*=1.-.49*smoothstep(lane+.44,lane+1.36,a);
            paint=mix(paint,sidewalk,curb);
            paint=mix(paint,vec3(.68,.671,.598),max(line*.81,marks*.92)*fine);
            paint=mix(paint,vec3(.82,.59,.19),stripe*fine);
            shine=.012+.18*storm;
          }
        }
        float lambert=max(.0,dot(n,sun));
        vec3 lit=paint*(ambient*(.64+.24*n.y)+sunlight*(.06+.77*lambert));
        lit+=sunlight*shine*pow(max(0.,dot(n,normalize(sun+eye))),16.);
        if(kind>8.5&&kind<10.5)lit+=paint*(.09+.78*dusk);
        gl_FragColor=vec4(atmosphere(lit+lamps,p),1.);
        #include <colorspace_fragment>
      }`
  });
}

// One indexed mesh per neighbourhood and detail level. Points in a lot are
// defined by frontage (u), height above the floor and setback from the road.
function batch(){
  const xyz=[],tint=[],surface=[],indices=[];
  const parts=[];
  const palette=new Map();
  function face(c,points,type=0,u=1,low=0,high=1,offset=0){
    let col=palette.get(c);
    if(!col){col=new T.Color(c);palette.set(c,col)}
    const start=xyz.length/3;
    for(let i=0;i<points.length;i++){
      const point=points[i];
      xyz.push(point[0],point[1],point[2]);
      tint.push(col.r,col.g,col.b);
      surface.push((i===0||i===3?-.5:.5)*u+offset,i<2?low:high,type);
    }
    indices.push(start,start+1,start+2);
    if(points.length===4)indices.push(start,start+2,start+3);
  }
  function solid(P,x,y,z,w,h,d,col,wall=0,top=col,base=0,lid=0){
    const a=x-w/2,b=x+w/2,u=z-d/2,v=z+d/2;
    const q=[P(a,y,u),P(b,y,u),P(b,y,v),P(a,y,v)];
    const r=[P(a,y+h,u),P(b,y+h,u),P(b,y+h,v),P(a,y+h,v)];
    for(let i=0;i<4;i++){
      const j=(i+1)%4;
      const windows=wall===1||wall===11||wall===12,door=wall===1&&i===0;
      const bays=windows?max(1,round((i%2?d:w)/3.05))|Number(door):1;
      face(col,[q[i],q[j],r[j],r[i]],door?2:wall,
        bays,windows?(y-base)/3:0,windows?(y+h-base)/3:1,windows&&bays%2?.5:0);
    }
    face(top,r,lid);
  }
  // Split each road ribbon against the terrain tile boundaries and the
  // diagonal of each triangle. Every resulting face follows the real slope,
  // even as the road bends across a steep shoreline.
  function pavement(ground,quad,type){
    const offset=.15;
    const polys=[quad];
    for(let axis=0;axis<3;axis++){
      const level=p=>axis===2?p[0]+p[1]:p[axis];
      let lower=Infinity,upper=-Infinity;
      for(const p of quad){const a=level(p);lower=min(lower,a);upper=max(upper,a)}
      for(let line=(floor(lower/25)+1)*25;line<upper;line+=25){
        const count=polys.length;
        for(let i=0;i<count;i++){
          const poly=polys[i],left=[],right=[];
          let prev=poly[poly.length-1],a=level(prev)-line;
          for(const next of poly){
            const b=level(next)-line;
            if(a*b<0){
              const t=a/(a-b),q=[];
              for(let k=0;k<4;k++)q[k]=prev[k]+t*(next[k]-prev[k]);
              left.push(q);right.push(q);
            }
            if(b<=0)left.push(next);
            if(b>=0)right.push(next);
            a=b;prev=next;
          }
          if(left.length>=3&&right.length>=3){polys[i]=left;polys.push(right)}
        }
      }
    }
    for(const poly of polys){
      const start=xyz.length/3;
      for(const [x,z,u,v] of poly){
        // The quay slab projects over the shoreline. Join the terminal
        // road at its actual deck level, then ease down to the survey.
        const quay=x<1075&&x>1000&&abs(z-1100)<12;
        const seat=type===6.36?.07*max(0,1-v/12):0;
        const y=quay?3.15+.11*min(1,(1075-x)/4):ground(x,z)+offset+seat;
        xyz.push(x,y,z);
        tint.push(.086,.086,.082);surface.push(u,v,type);
      }
      for(let i=2;i<poly.length;i++)indices.push(start,start+i-1,start+i);
    }
  }
  function geometry(){
    if(!xyz.length)return null;
    const g=new T.BufferGeometry();
    g.setIndex(indices);
    g.setAttribute('position',new T.Float32BufferAttribute(xyz,3));
    for(const part of parts){
      part.index=g.index;
      if(part.span)part.position=g.attributes.position;
    }
    g.setAttribute('color',new T.Float32BufferAttribute(tint,3));
    g.setAttribute('surface',new T.Float32BufferAttribute(surface,3));
    g.computeBoundingSphere();g.computeBoundingBox();return g;
  }
  function mark(b,start){
    if(start===indices.length)return;
    const part={start,count:indices.length-start};
    b.parts.push(part);
    parts.push(part);
  }
  return {face,solid,pavement,geometry,mark,get cursor(){return indices.length},get vertexCount(){return xyz.length/3}};
}

// Place each building inside its surveyed lot. A local seed decouples
// architectural choices from the placement sequence for adjacent streets.
function dwelling(lot,layers,ground,rand,pick,poles){
  const [shell,yard,street]=layers;
  const {road,shop,block,paint,roof,city}=lot;
  let state=Math.imul(round(lot.x*19),31817)^Math.imul(round(lot.z*17),99181);
  const vary=()=>((state=Math.imul(1664525,state)+1013904223>>>0)/4294967296);
  const w=lot.w*(shop?1:.73+.27*vary()),d=lot.d*(.8+.2*vary());
  const inset=(lot.d-d)*(.75*vary()-.29),front=lot.front+inset;
  const [x,,z]=lot.P((lot.w-w)*(vary()-.5)*.7,0,inset);
  const yaw=(vary()-.5)*(city||shop?.082:.29);
  const dx=lot.dx*Math.cos(yaw)-lot.dz*Math.sin(yaw),dz=lot.dz*Math.cos(yaw)+lot.dx*Math.sin(yaw);
  const y=ground(x,z)+.44,base=lot.y+lot.base-y;
  const P=(u,v,r)=>[x+dx*u-dz*r*lot.sign,y+v,z+dz*u+dx*r*lot.sign];
  const {storeys}=lot,h=3*storeys+.12,e=w*.5,s=d*.5;
  const endOn=!block&&!shop&&vary()<.39;
  const roofH=shop?.78:min(4.5,(endOn?w:d)*(.19+rand()*.157));
  const owner=endOn?register(x,z,d,w,y+h,roofH,-dz,dx):register(x,z,w,d,y+h,block?0:roofH,dx,dz);
  const finish=track(owner,y+base,shop?'shop':block?'apartment':'house',layers);
  const trimPaint=vary()<.37?0x464d50:trim;
  if(!block){
    shell.solid(P,0,base,0,w,h-base,d,paint,1,roof);
    // Cross-gables turn their ridge toward the street. Match the collision
    // frame to the roof direction, including the terrain's shadow footprint.
    const R=endOn?(u,v,r)=>P(r,v,u):P;
    const a=endOn?s:e,b=endOn?e:s,r=a+.44,t=b+.49;
    const ridge=h+roofH,lip=h-.18;
    const hip=!shop&&vary()<.21?r*.42:0;
    for(const k of sides){
      const v=t*k;
      shell.face(roof,[R(-r,lip,v),R(r,lip,v),R(r-hip,ridge,0),R(hip-r,ridge,0)],3,a/1.5,0,b/2);
      yard.face(trimPaint,[R(-r,lip,v),R(r,lip,v),R(r,lip-.19,v),R(-r,lip-.19,v)]);
      if(hip){
        shell.face(roof,[R(k*r,lip,-t),R(k*r,lip,t),R(k*(r-hip),ridge,0)],3,b/1.5,0,a/2);
      }else{
        shell.face(paint,[R(k*a,h,-b),R(k*a,h,b),R(k*a,ridge,0)]);
        if(!shop&&roofH>1.92){
          // Deep-set attic glazing and its projecting sill.
          const u=k*(a+.035);
          yard.face(0x273338,[R(u,h+.42,-.55),R(u,h+.42,.55),R(u,h+1.26,.55),R(u,h+1.26,-.55)],8);
          street.face(trim,[R(u,h+.41,-.68),R(u,h+.41,.68),R(u,h+.27,.68),R(u,h+.27,-.68)]);
        }
      }
    }
    if(!shop){
      const chimney=(rand()-.5)*a*1.18;
      yard.solid(R,chimney,ridge-1.23,.72,.71,2.18,.79,0x69544a);
      street.solid(R,chimney,ridge+.94,.72,.87,.17,.94,slate);
      if(rand()<.36){
        const panel=(u,v)=>R(u,lip+.085+(ridge-lip)*(1-v),-v*t);
        yard.face(0x223444,[panel(-a*.62,.82),panel(a*.27,.82),panel(a*.27,.24),panel(-a*.62,.24)],-1);
      }else if(!hip&&roofH>1.95&&vary()<.43){
        // One asymmetrical dormer, cut into the front slope.
        const u=(vary()-.5)*a*.92,v=-t*.74,top=h+roofH*.76;
        const left=R(u-1.17,top,v),right=R(u+1.17,top,v);
        yard.face(paint,[R(u-1.17,h,v),R(u+1.17,h,v),right,left],1);
        yard.face(roof,[left,right,R(u+1.17,top+.19,-t*.13),R(u-1.17,top+.19,-t*.13)],3);
        for(const k of sides){
          const q=u+k*1.17;
          yard.face(trimPaint,[R(q,h,v),R(q,top,v),R(q,top+.19,-t*.13),R(q,h,-t*.13)]);
        }
      }
      // Narrow corner boards and the shadow beneath the overhanging eaves.
      for(const k of sides){
        const u=e*k;
        street.face(trimPaint,[P(u,0,-s-.035),P(u-k*.19,0,-s-.035),P(u-k*.19,h,-s-.035),P(u,h,-s-.035)]);
      }
    }
  }else{
    const tall=storeys>6,k=vary()>.5?1:-1;
    const glazing=tall&&vary()<.68?11:city||vary()<.54?12:1;
    const stepped=storeys>3&&vary()<.59;
    const terrace=stepped?h-3*(tall?2:1):h;
    const capW=stepped?w*(.61+vary()*.21):w,capD=stepped?d*.81:d;
    const center=k*(w-capW)*.38;
    shell.solid(P,0,base,0,w,terrace-base,d,paint,glazing,roof,0,-2);
    if(stepped)shell.solid(P,center,terrace,0,capW,h-terrace,capD,
      vary()<.5?paint:0x807d77,glazing===11?12:glazing,roof,0,-2);
    // A cast parapet, lift room and paired condenser fans. Vary which
    // service edge is occupied so successive roofs read differently.
    const roofEdge=vary()<.5?slate:0xa7a599;
    for(const i of sides){
      const z=capD*i*.5,u=center+i*capW*.5;
      yard.face(roofEdge,[P(center-capW*.5,h,z),P(center+capW*.5,h,z),P(center+capW*.5,h+.39,z),P(center-capW*.5,h+.39,z)]);
      yard.face(roofEdge,[P(u,h,-capD*.5),P(u,h,capD*.5),P(u,h+.39,capD*.5),P(u,h+.39,-capD*.5)]);
    }
    const lift=center+k*capW*.19;
    if(tall||vary()<.63){
      const height=tall?2.68:1.96;
      yard.solid(P,lift,h,capD*.133,capW*.37,height,capD*.42,0x7e8380,0,0xaaa9a3,0,-2);
      street.solid(P,lift,h+height,capD*.133,capW*.37+.27,.17,capD*.42+.27,slate);
    }
    for(const i of sides)yard.solid(P,center-k*capW*.22,h,capD*.149*i,1.68,.74,1.69,0x888782,0,0xb7b6af,0,-3);
    if(tall||city){
      shell.solid(P,0,base,0,w+.8,3.08-base,d+.76,0x626864,11,0x908e87);
      yard.solid(P,0,3.09,-s-.97,w*.78,.23,2.27,0x544f46);
    }
    if(glazing===11){
      const step=w/4;
      for(let i=-2;i<=2;i++)yard.solid(P,i*(step-.1),3.04,-s-.21,.31,terrace-2.85,.62,0xa19f96);
    }else{
      const a=w*.33,u=-k*w*.217;
      for(let i=1;i*3<terrace-.5;i++){
        const level=i*3;
        street.solid(P,u,level-.19,-s-.59,a,.19,1.39,0x898883);
        street.face(0x283637,[P(u-a*.5,level,-s-1.27),P(u+a*.5,level,-s-1.27),
          P(u+a*.5,level+.94,-s-1.27),P(u-a*.5,level+.94,-s-1.27)],-6);
      }
    }
  }
  // A porch with a canopy and stairs, or full-height industrial doors.
  if(shop){
    for(const i of [-1,0,1]){
      const u=i*w*.28;
      yard.face(0x47505a,[P(u-2,0,-s-.09),P(u+2,0,-s-.09),P(u+2,4.33,-s-.09),P(u-2,4.33,-s-.09)],-4);
    }
    yard.solid(P,0,4.47,-s-.42,w*.91,.26,1,0xad9b80);
  }else{
    street.solid(P,0,base,-s-.8,2.94,.16-base,1.76,stone);
    if(!city||!block)street.solid(P,0,2.45,-s-.78,3.63,.27,1.98,roof);
    for(const j of sides){
      const u=j*1.28;
      street.face(trim,[P(u-.08,0,-s-1.48),P(u+.08,0,-s-1.48),P(u+.08,2.52,-s-1.48),P(u-.08,2.52,-s-1.48)]);
    }
  }

  finish();
  // Fit the driveway and its apron to the same triangular elevation surface
  // as the terrain mesh. Short sections avoid chords over convex slopes.
  const groundPt=(u,v,extra=.086)=>{
    const p=P(u,0,v);p[1]=ground(p[0],p[2])+extra;return p;
  };
  const len=front-s-road+.86;
  const wide=shop?5.67:2.09;
  if(city){
    // Individual sidewalk slabs stop at the slope of the actual verge.
    for(let i=0;i<len;i+=4){
      const v=-s-i,t=-s-min(i+4,len);
      const a=-e-.46,b=e+.46;
      yard.face(block?0x98948d:0x787975,[groundPt(a,v),groundPt(b,v),groundPt(b,t),groundPt(a,t)],13,w/5,0,1);
    }
  }
  for(let i=0;i<len;i+=3){
    const v=-s-i,t=-s-min(i+3,len);
    if(!city)yard.face(shop?0x868482:0xa49c88,[groundPt(-wide,v),groundPt(wide,v),groundPt(wide,t),groundPt(-wide,t)]);
  }
  // Clipped hedges, deciduous crowns, pickets and parked vehicles fill in
  // close to the flight path. Keep the junction clear at the front gate.
  const sign=rand()>.5?1:-1;
  if(!shop&&rand()<.61){
    const u=sign*(e+.94);
    const a=groundPt(u,-s-len*.75),b=groundPt(u,s+.53),q=(p,w,h)=>[p[0]+dx*w,p[1]+h,p[2]+dz*w];
    for(const side of sides){
      const d=side*.53;
      yard.face(0x3c5028,[q(a,d,0),q(b,d,0),q(b,d,1.15),q(a,d,1.15)]);
    }
    yard.face(0x526836,[q(a,-.53,1.15),q(b,-.53,1.15),q(b,.53,1.15),q(a,.53,1.15)]);
  }
  if(!shop&&rand()<.72){
    const px=-sign*(e*.79+.65),pz=-s-len*.43;
    const root=groundPt(px,pz),height=4+rand()*5.6,r=height*.31;
    gardenTrees.push([root[0],root[1],root[2],height,r*2.75,rand()]);
  }
  if(len>6.4&&rand()<.58){
    const v=-s-4.53,[cx,cy,cz]=groundPt(1,v);
    const park=track(register(cx,cz,1.82,4.28,cy+1.47,0,dx,dz),cy,'car',[street]);
    const pitch=(groundPt(1,v+1.58)[1]-groundPt(1,v-1.58)[1])/3.16;
    const bank=(groundPt(1.92,v)[1]-groundPt(.08,v)[1])/1.84;
    const facing=vary()<.52?1:-1;
    parkedCar(street,(u,h,r)=>P(1+facing*u,cy-y+h+facing*(r*pitch+u*bank),v+facing*r),pick(cars));
    park();
  }
  // Streetlamp at the far end of the lot, facing over the pavement.
  if(rand()<.21){
    const q=groundPt(sign*e,-front+road+.36),dy=q[1]-y;
    street.solid(P,sign*e,dy,-front+road+.36,.145,6.9,.145,slate);
    street.solid(P,sign*e,dy+6.78,-front+road-.51,.45,.23,1.98,0x92918c);
    poles.push(P(sign*e,dy+6.91,-front+road-1.22));
  }
}

// Each district is culled separately. The skyline stays in view while close
// details such as vehicles and streetlights are limited to the nearest blocks.
function district(x,z){
  if(z>3400&&x>1500)return z>5200?'South crofts':z>4320?'Vesterport heights':'Vesterport';
  if(x<0)return 'West shelf';
  if(z<-6100)return 'North channel';
  if(z<-3170)return 'Ridge road';
  if(x>2550)return z<0?'East terrace':'East landing';
  if(z>1800)return x<1950?'South point':'Harbour heights';
  if(z>-850)return 'Port road';
  if(z<-2490)return 'High pastures';
  if(x<680)return 'Old quay';
  if(x<1150)return z>-1850?'Westbank':'West ridge';
  return 'Market bend';
}

export function settlements(scene,ground,uniforms,common,roads){
  buildings.clear();gardenTrees.length=0;
  for(let j=0;j<9;j++){
    const z=735-143*j;
    register(1305,z,44,76,ground(1305,z)+10);
  }
  for(const z of [1150,1310,1370])register(1041,z,36,49,15.8);
  for(const [x,z] of [[-1125,1750],[25,-1680],[1390,-7570],[2090,-9500]])
    register(x,z,9,9,ground(x,z)+41);
  let seed=312925;
  const rand=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
  const pick=list=>list[floor(rand()*list.length)];
  const groups=new Map(),cells=new Map(),poles=[];
  const {data,width}=uniforms.street.value.image;
  const index=(x,z)=>floor((x+4100)/5)+floor((z+11800)/5)*width;
  const roadAt=(x,z)=>data[2*index(x,z)]>85;
  function zone(key){
    if(!groups.has(key))groups.set(key,[batch(),batch(),batch()]);
    return groups.get(key);
  }
  const layers=(x,z)=>zone(district(x,z));
  function stamp(x,z,r,level){
    const x0=(x+4100)/5-.5,z0=(z+11800)/5-.5,s=r*.2;
    for(let i=floor(z0-s);i<=z0+s;i++)for(let j=floor(x0-s);j<=x0+s;j++){
      const u=(j-x0)**2+(i-z0)**2;
      if(u>s*s)continue;
      const p=2*(i*width+j),val=level*(1-.67*u/(s*s));
      if(val>data[p])data[p]=val;
    }
  }
  function clear(x,z,r){
    const u=floor(x/40),v=floor(z/40);
    for(let i=u-1;i<=u+1;i++)for(let j=v-1;j<=v+1;j++){
      const list=cells.get(i*10000+j);
      if(!list)continue;
      for(const p of list)if((p.x-x)**2+(p.z-z)**2<(p.r+r)**2)return false;
    }
    const id=u*10000+v;
    if(!cells.has(id))cells.set(id,[]);
    cells.get(id).push({x,z,r});
    return true;
  }
  function develop(a,b,dx,dz,sign,local){
    const city=a>1600&&b>3400&&b<5130;
    const farms=a>680&&b<-3060&&b>-5180||a>1650&&b>5200;
    const busy=city||a>780&&a<1660&&b<-1420&&b>-2490;
    const fishing=a<680||b>2050||b<-3100;
    const sparse=a<0||b<-4400;
    if(rand()<(farms?.87:sparse?.36:busy?.093:fishing?.23:.156))return;
    const shop=(busy||a>2600||a>1000&&abs(b)<970)&&rand()<.115;
    const block=!shop&&!sparse&&(busy||a>2620)&&rand()<(city?.83:busy?.52:.126);
    const w=shop?18+rand()*7:block?17+rand()*4:8.45+rand()*6.6;
    const d=shop?13+rand()*4:block?10.5+rand()*4:7.31+rand()*4.45;
    const road=local?4.6:9.65,front=road+d/2+8.5+rand()*5.8;
    const x=a-dz*sign*front,z=b+dx*sign*front;
    if(reserved(x,z)||reservedLot(x,z)||belowRunway(x,z,35))return;
    // Reserve both ends of the runway, the terminal, approach lights, and
    // the existing quays and lighthouses. The road stays outside every lot.
    if(x>1408&&x<2583&&abs(z)<1950||abs(x-2000)<144&&abs(z)<2510||
      x>1254&&x<1403&&z>-550&&z<844||x<1150&&x>850&&z>940&&z<1520||
      x>0&&x<150&&z<-1540&&z>-1750||x<0&&x>-1210&&abs(z-1750)<66||
      abs(x-1390)<45&&abs(z+7570)<45||abs(x-2090)<49&&abs(z+9500)<49)return;
    const mid=ground(x,z);
    if(mid<4.4||mid>220||roadAt(x,z))return;
    const y=mid+.46;
    const P=(u,v,r)=>[x+dx*u-dz*r*sign,y+v,z+dz*u+dx*r*sign];
    let lo=y,hi=y;
    for(const i of sides)for(const j of sides){
      const [u,,v]=P(i*(w/2+1.2),0,j*(d/2+1.1)),q=ground(u,v);
      if(q<2.8||roadAt(u,v))return;
      lo=min(lo,q);hi=max(hi,q);
    }
    if(hi-lo>(sparse?4.74:3.7)||abs(ground(a,b)-mid)>.226*front)return;
    if(!clear(x,z,hypot(w,d)*.5+2.55))return;
    const rise=city&&x>2140&&b<4700?14:busy?6:3;
    const storeys=shop?2:block?2+floor(rand()**1.32*rise):1+Number(rand()<(busy?.68:.37));
    const paint=shop?pick([0x96948b,0xc7c1ae,0x7b888b]):pick(block&&(city||floor(x)%3)?masonry:timber);
    const roof=shop||block?pick([slate,0x73777a,0x6b6e6b]):pick(roofing);
    stamp(x,z,hypot(w,d)*.5+9,city&&block?139:84);
    // A graded apron recorded in the terrain mask remains at long range.
    for(let k=d/2;k<front-road;k+=3.3){
      const p=P(0,0,-k);stamp(p[0],p[2],shop?7.2:5.36,145);
    }
    dwelling({P,x,z,dx,dz,sign,road,front,w,d,y,base:lo-y-1.25,storeys,shop,block,paint,roof,city},layers(x,z),ground,rand,pick,poles);
  }

  const plan=streetPlan(),streets=new Map();
  for(const road of [...roads,...lanes]){
    if(road===span)continue;
    const curve=roadCurve(road);
    plan.survey(road,curve);streets.set(road,curve);
  }
  // Allocate lots from the public right of way outwards. Use actual arc
  // length so the tighter bends have the same frontage as straight roads.
  for(const [road,curve] of streets){
    const local=lanes.includes(road),length=curve.getLength();
    const p=new T.Vector3(),t=new T.Vector3();
    if(!tracks.includes(road))for(const sign of sides){
      for(let s=11+rand()*7;s<length-3;s+=20+rand()*10){
        curve.getPointAt(s/length,p);curve.getTangentAt(s/length,t);
        develop(p.x,p.z,t.x,t.z,sign,local);
      }
    }
    if(!local){
      // Slender road lamps alternate verges along the arterial roads. Blue
      // directional panels mark the approaches, outside the runway corridor.
      for(let s=44,j=0;s<length-26;s+=79,j++){
        curve.getPointAt(s/length,p);curve.getTangentAt(s/length,t);
        if(belowRunway(p.x,p.z,30)||reservedLot(p.x,p.z)||p.x<0||p.z< -3520||p.z>2580||abs(p.x-2000)<211)continue;
        const side=j%2?1:-1,rx=-side*t.z,rz=side*t.x;
        const x=p.x+rx*9.08,z=p.z+rz*9.08,y=ground(x,z);
        if(y<3||abs(ground(p.x,p.z)-y)>2.7||plan.obstructed(x,z,road))continue;
        const P=(u,v,d)=>[x+rx*u+t.x*d*side,y+v,z+rz*u+t.z*d*side];
        const signs=layers(x,z)[2],metal=0x757575;
        if(j%7){
          signs.solid(P,0,-.32,0,.17,8.42,.17,metal);
          signs.solid(P,-1.05,7.88,0,2.32,.19,.29,metal);
          signs.solid(P,-2.04,7.68,0,.9,.2,.53,0xbeb7a7);
          poles.push(P(-2.04,7.79,0));
        }else{
          signs.solid(P,0,-.28,0,.14,2.99,.14,metal);
          signs.solid(P,0,1.92,0,2.28,1.13,.1,trim);
          signs.solid(P,0,1.98,-.068,2.16,1.01,.07,0x23547a);
          const arrow=(u,v)=>P(u,v,-.112);
          signs.face(trim,[arrow(-.79,2.29),arrow(-.79,2.62),arrow(-.28,2.455)]);
          for(const y of [2.29,2.57])signs.face(trim,[arrow(-.12,y),arrow(.81,y),arrow(.81,y+.071),arrow(-.12,y+.071)]);
        }
      }
    }
  }
  plan.emit((poly,type,tile)=>layers(tile.x0,tile.z0)[2].pavement(ground,poly,type));
  streetFurniture(plan,ground,layers,register);
  addRoadNetwork({ground,zone,register,gardenTrees,stamp,poles,parkedCar});
  buildLandmarks({ground,zone,register,gardenTrees,stamp,poles,tracks,roadCurve});
  plantCrops(data,width,ground,gardenTrees,zone);
  // The green channel of the street atlas stores roof height, including
  // industrial buildings. The ground shader projects this in the direction
  // of the current sun. No additional scene render or shadow map is needed.
  const plotted=new Set();
  for(const group of buildings.values())for(const b of group){
    if(plotted.has(b))continue;
    plotted.add(b);
    if(b.kind==='car')continue;
    if(b.x< -4050||b.x>6090||b.z< -11750||b.z>8630)continue;
    const y=ground(b.x,b.z);
    const x=(b.x+4100)/5-.5,z=(b.z+11800)/5-.5,r=ceil(hypot(b.w,b.d)/5)+1;
    for(let i=floor(x-r);i<=x+r;i++)for(let j=floor(z-r);j<=z+r;j++){
      const a=(i-x)*5,c=(j-z)*5;
      const u=abs(a*b.dx+c*b.dz),v=abs(c*b.dx-a*b.dz);
      if(u>b.w+.3||v>b.d+.3)continue;
      const h=b.eaves-y+b.rise*max(0,1-v/b.d);
      const n=2*(j*width+i)+1;
      data[n]=max(data[n],min(255,round(255*h/24)));
      if(b.parts)(b.shadow??=[]).push(n);
    }
  }
  uniforms.street.value.needsUpdate=true;
  const mat=material(uniforms,common),zones=[];
  const settlements=new T.Group();settlements.name='Coastal settlements';
  scene.add(settlements);
  for(const [name,parts] of groups)for(const [level,b] of parts.entries()){
    const g=b.geometry();if(!g)continue;
    const mesh=new T.Mesh(g,mat);
    mesh.name=name+' · '+['houses','yards','street detail'][level];
    mesh.visible=false;settlements.add(mesh);
    zones.push({mesh,level,bounds:g.boundingBox});
  }
  const moving=vehicleDamage(settlements,batch,mat);
  const traffic=createTraffic(settlements,ground,uniforms,roads,lanes,roadCurve,batch,mat,poles,moving);
  const crossing=bridgeTraffic(settlements,batch,mat,chassis,moving);
  const train=harborTrain(settlements,batch,mat,moving);
  const updateDamage=connectDamage(buildings,settlements,ground,uniforms,common,batch,mat);
  return (camera,worldTime=0,startTime=0)=>{
    const time=worldTime-startTime;
    crossing(camera,time);
    traffic(camera,time);
    train(camera,time);
    moving.update(camera,time);
    updateDamage(camera,time);
    const q=uniforms.quality.value;
    const districtRange=q===0?11600:q===1?15800:20400;
    mat.uniforms.districtRange.value=districtRange;
    for(const {mesh,level,bounds} of zones){
      const range=level===0?districtRange:level===1?(q===0?935:q===1?2030:2290):(q===0?430:q===1?960:1100);
      mesh.visible=bounds.distanceToPoint(camera.position)<range;
    }
  };
}
