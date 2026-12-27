// Recovery is built on first use. Distances are metres from the pilot's feet.
// All of the moving hard parts, straps and lines use three shared batches.
import * as T from './three.module.js';
import {ground} from './terrain.js';
import {onDeck,carrier} from './airfields.js';

const {sin,cos,exp,abs,max,min,PI,hypot}=Math;
const V=()=>new T.Vector3(), Y=V().set(0,1,0);
const sides=[-1,1];
const sat=x=>max(0,min(1,x));
function ease(x){x=sat(x);return x*x*(3-2*x)}
const fabric=()=>new T.MeshStandardMaterial({vertexColors:true,roughness:.83,side:T.DoubleSide});
const canvas=0x626947,olive=0x414b35,strap=0x252c22,web=0x9f986d,parker=0x353c3b;
const trim=0xdcdccc,steel=0x767e7e,ebony=0x151b1e,amber=0xf9b52d,orange=0xea4b13;

// A seven-cell ram-air wing. Both skins bow away from the rib tapes.
// Leave the cell mouths open and join the two skins at the trailing edge.
const cells=7;
function wing(across=8,along=12){
  const xyz=[],rgb=[],index=[],bend=[],stitches=[],color=new T.Color();
  const stride=along+1,row=(across+1)*stride;
  const stitch=(a,b,c,d)=>index.push(a,b,d,b,c,d);
  for(let cell=0;cell<cells;cell++){
    const start=xyz.length/3;
    for(let skin=0;skin<2;skin++){
      for(let i=0;i<=across;i++){
        // The first two stations form the folded nose of the upper skin.
        const section=.5-.5*cos(PI*i/across),u=2*(cell+section)/cells-1,tip=u*u;
        const crown=sin(PI*section)**.65;
        for(let j=0;j<=along;j++){
          const v=.5-.5*cos(PI*j/along);
          const chord=(v-.48)*(3.42-.51*tip)+.43*tip;
          const pressure=(.9+.2*sin(v*PI))*(1-v**1.7);
          const foil=skin?-.11-.092*crown:
            .13+.28*sin(PI*v)**.58+.116*crown;
          const seamTension=(1-.67*crown)*sin(23*v+7*u)*.015;
          const y=8.25-1.82*tip-.19*v*v+foil*pressure+seamTension;
          const x=u*(4.34+(skin?0:.19)*pressure);
          const k=xyz.length/3;
          xyz.push(x,y,chord);
          const seam=i===0||i===across;
          const pigment=cell===0||cell===6?0x34444b:cell===2||cell===4?0xe8e5da:0xf45c21;
          // Reinforced edges and the alternating panels stay legible even
          // at a distance where the small folds are less than one pixel.
          color.setHex(j===along||j===0?0x453934:pigment);
          const fold=1+.038*sin(29*v+9*u)+.044*cos(63*u+v*11);
          color.multiplyScalar((skin?.64:1)*(seam?.27:.68+.34*crown)*(.91+.08*cos(PI*v))*fold);
          rgb.push(color.r,color.g,color.b);
          bend.push(u,v);
          if(i&&j){
            if(skin)stitch(k-stride-1,k-1,k,k-stride);
            else stitch(k-stride-1,k-stride,k,k-1);
          }
        }
      }
    }
    for(const i of [0,across]){
      for(let j=1;j<=along;j++){
        const k=start+i*stride+j;
        if(i)stitch(k-1,k,k+row,k+row-1);
        else stitch(k-1,k+row-1,k+row,k);
      }
      const k=start+row+i*stride;
      stitches.push([k+Math.round(along*.28),k+Math.round(along*.57),k+along]);
    }
  }
  const geo=new T.BufferGeometry();
  geo.setAttribute('position',new T.Float32BufferAttribute(xyz,3));
  geo.setAttribute('color',new T.Float32BufferAttribute(rgb,3));
  geo.setIndex(index);
  geo.computeVertexNormals();
  geo.computeBoundingSphere();
  return {geo,xyz:new Float32Array(xyz),bend:new Float32Array(bend),stitches};
}

function sail(group){
  const {geo,xyz,bend,stitches}=wing();
  const mesh=new T.Mesh(geo,fabric());
  mesh.name='Recovery canopy';
  mesh.frustumCulled=false;
  group.add(mesh);
  const pos=geo.attributes.position.setUsage(T.DynamicDrawUsage),pts=pos.array;
  // A single shared simulation bends the skin and its actual attachment
  // vertices. Pulling one brake curls only that side of the trailing edge.
  function deform(r,fall,t){
    mesh.visible=r.deploy>.001&&fall<.999;
    if(!mesh.visible)return;
    const brake=r.flare||0,steer=r.steer||0;
    const opening=ease((r.deploy-.13)/.85);
    const width=(.048+.952*opening)*(1-fall*.39);
    const rise=ease(r.deploy*2.1);
    const flutter=.028+.20*(1-opening)+.21*fall;
    const puff=sin(6*t),wind=cos(4.1*t),roll=(r.bank||0)*.42*opening;
    for(let j=0,k=0;j<pts.length;j+=3,k+=2){
      const u=bend[k],v=bend[k+1];
      const drag=brake*.7+max(0,u*steer)*.78;
      const curl=drag*v*v*v;
      const ripple=flutter*(sin(16*u+7*t+3*v)+.44*sin(31*u-10*t))*v;
      const x=xyz[j]*width;
      const up=(xyz[j+1]-1.57)*rise+.09+puff*.032+wind*u*.043;
      pts[j]=x+up*roll*(1-fall)+ripple*.23;
      pts[j+1]=1.57+(up-x*roll-curl+ripple)*(1-fall)-1.3*fall;
      pts[j+2]=xyz[j+2]*(.22+.78*opening)+.3*(1-rise)+
        .13*wind+.6*brake-.33*curl+fall*(3.4+.64*sin(5*u));
    }
    pos.needsUpdate=true;
  }
  return {deform,mesh,stitches,pts};
}

// Reused for the suit, harness, seat, risers and branching suspension lines.
// No per-frame geometry creation or scene-graph traversal per buckle.
function fittings(group){
  const material=new T.MeshStandardMaterial({roughness:.69,metalness:.11});
  const matrix=new T.Matrix4(),orientation=new T.Quaternion(),scale=V(),v=V(),p=V();
  const color=new T.Color(),euler=new T.Euler();
  let frame=null;
  function batch(geometry,capacity,label){
    const mesh=new T.InstancedMesh(geometry,material,capacity);
    mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
    mesh.name=label;mesh.frustumCulled=false;
    mesh.palette=[];group.add(mesh);
    return mesh;
  }
  const round=batch(new T.SphereGeometry(.5,12,8),60,'Flight suit');
  const square=batch(new T.BoxGeometry(),100,'Seat and webbing');
  const rod=batch(new T.CylinderGeometry(.5,.5,1,5),64,'Suspension lines');
  const batches=[round,square,rod];
  function put(mesh,c,x,y,z,w,h,d){
    const i=mesh.count++;
    matrix.compose(p.set(x,y,z),orientation,scale.set(w,h,d));
    if(frame)matrix.premultiply(frame);
    mesh.setMatrixAt(i,matrix);
    if(mesh.palette[i]!==c){
      mesh.setColorAt(i,color.setHex(c));mesh.palette[i]=c;
      mesh.instanceColor.needsUpdate=true;
    }
  }
  function box(c,x,y,z,w,h,d,rx=0,ry=0,rz=0){
    orientation.setFromEuler(euler.set(rx,ry,rz));
    put(square,c,x,y,z,w,h,d);
  }
  function ball(c,x,y,z,w,h,d,rx=0,rz=0){
    orientation.setFromEuler(euler.set(rx,0,rz));
    put(round,c,x,y,z,w,h,d);
  }
  function join(mesh,c,x,y,z,a,b,d,width,depth=width){
    v.set(a-x,b-y,d-z);
    const length=v.length();
    orientation.setFromUnitVectors(Y,v.normalize());
    put(mesh,c,(a+x)*.5,(b+y)*.5,(d+z)*.5,width,length+(mesh===round?width*.69:0),depth);
  }
  const limb=(...args)=>join(round,...args);
  const line=(...args)=>join(rod,...args);
  const band=(...args)=>join(square,...args);
  return {ball,box,limb,line,band,
    transform(matrix){frame=matrix},
    begin(){for(const mesh of batches)mesh.count=0},
    end(){for(const mesh of batches){mesh.visible=!!mesh.count;mesh.instanceMatrix.needsUpdate=true}}
  };
}

function seat(g,t,agl){
  const {box,ball,line}=g;
  if(t>2.7)return;
  // Guide rails, head box, pack, oxygen cylinder and yellow leg restraints.
  box(parker,0,1.18,.254,.48,.91,.18);
  box(ebony,0,.77,-.078,.48,.127,.53);
  box(olive,0,.845,-.086,.443,.073,.46);
  box(ebony,0,1.7,.276,.39,.371,.25);
  box(0x434c42,0,1.684,.13,.346,.3,.09);
  box(0x56604f,0,1.29,.37,.38,.48,.125);
  box(steel,0,1.717,.405,.24,.117,.012);
  box(ebony,0,1.732,.413,.207,.065,.008);
  for(const s of sides){
    box(steel,.206*s,1.25,.354,.042,1.112,.05);
    box(parker,.242*s,.876,-.007,.056,.211,.53);
    box(amber,.251*s,.91,-.136,.047,.046,.142);
    line(ebony,.172*s,.76,.276,.172*s,1.33,.28,.073);
    ball(steel,.205*s,1.68,.395,.032,.056,.05);
    box(ebony,.133*s,.72,-.122,.137,.07,.339);
    if(t<.46&&agl>2){
      const plume=(1-t/.46)*(.58+.085*cos(84*t));
      ball(0xffe1a1,.133*s,.654-plume*.28,-.097,.074,.58*plume,.087);
    }
  }
}

function pilot(g,r,sail,t,fall){
  const {ball,box,line,limb,band}=g;
  const tension=ease((r.time-.65)/.86),seated=1-tension;
  const lift=tension*(1-ease((16-r.agl)/16))*(1-fall);
  const stand=sat(fall*1.4);
  const lean=.104*lift;
  // Jacket, buoyancy collar, head shell, visor, regulator and pack.
  ball(olive,0,1.215,0,.47,.65,.316,lean);
  ball(canvas,0,1.337,.006,.505,.398,.327,lean);
  ball(olive,0,.94,-.023,.423,.26,.304);
  box(strap,0,1.012,0,.418,.084,.29);
  ball(0x282c29,0,1.515,.018,.361,.162,.294);
  ball(0x85897d,0,1.688,.022,.308,.349,.348);
  ball(0xb1b1a3,0,1.745,.015,.297,.25,.36);
  ball(0x0c1923,0,1.691,-.077,.303,.204,.266);
  ball(0x343c38,0,1.601,-.143,.165,.156,.137);
  box(strap,0,1.71,.186,.16,.062,.02,.1);
  box(0xefdd9f,0,1.713,.199,.101,.024,.005,.1);
  line(ebony,0,1.58,-.19,-.08,1.405,-.251,.042);
  line(ebony,-.08,1.405,-.251,-.18,1.18,-.136,.042);
  box(0x383e2c,0,1.278,.16,.355,.439,.174,lean);
  box(web,0,1.314,.236,.305,.21,.064,lean);
  box(olive,0,1.159,.228,.308,.097,.055,lean);
  box(ebony,0,1.346,.272,.21,.057,.013);
  box(trim,0,1.346,.28,.121,.022,.007);
  box(steel,0,1.123,-.174,.079,.073,.024);
  const steer=r.steer||0,flare=r.flare||0;
  for(const s of sides){
    ball(parker,.145*s,1.672,.009,.043,.151,.143);
    box(steel,.158*s,1.693,-.031,.018,.052,.077,.2);
    box(trim,.085*s,1.777,.153,.034,.108,.016,-.52);
    ball(0x777750,.173*s,1.442,-.017,.121,.241,.345,-.33);
    band(strap,.179*s,1.488,.075,.167*s,1.012,.151,.054,.046);
    band(strap,.178*s,1.464,-.127,.037*s,1.126,-.172,.063,.027);
    band(web,.177*s,1.447,-.142,.053*s,1.147,-.182,.032,.022);
    box(steel,.155*s,1.39,-.174,.068,.049,.027,0,0,-.31*s);
    box(olive,.219*s,1.021,.019,.066,.143,.184);
    band(ebony,.145*s,1.014,-.112,.095*s,.864,.091,.073,.063);
    band(ebony,.128*s,1.456,.242,.13*s,1.119,.247,.025,.044);
    // Knees tuck up until the final flare. Boots extend on short final.
    const kick=(.5+.5*sin(3.13*t+s))*lift;
    const thigh=seated*1.43+lift*.84+.17*kick;
    const shin=-.27*lift+.11*kick;
    const hip=.112*s,kx=(.129+.052*lift)*s,ky=.941-.463*cos(thigh),kz=-.46*sin(thigh)-.03+.039*s*stand;
    const ax=kx-.029*s,ay=ky-.413*cos(shin),az=kz-.413*sin(shin);
    limb(canvas,hip,.933,-.02,kx,ky,kz,.226,.227);
    limb(olive,kx,ky,kz,ax,ay,az,.158,.163);
    ball(0x393e31,kx,ky,kz-.059,.157,.203,.114);
    box(0x6e7257,hip+.092*s,(.93+ky)*.5,(kz-.03)*.5,.052,.192,.134,thigh);
    ball(ebony,ax,ay+.063,az,.144,.206,.161);
    ball(0x282c29,ax,ay+.009,az-.059,.154,.133,.267);
    box(0x151918,ax,ay-.049,az-.048,.147,.037,.267,0,-.07*s);
    // A pulled toggle shortens the control stroke on the same side as
    // the trailing-edge deflection above. Lower both arms at touchdown.
    const pull=flare*.55+max(0,steer*s)*.51;
    const reach=tension*(1-stand);
    const ex=s*(.299+.133*reach),ey=1.183+.29*reach-.11*pull,ez=-.015-.046*reach;
    const gx=s*(.289+.063*reach),gy=1.01+.738*reach-.34*pull,gz=-.173-.066*reach;
    limb(canvas,.215*s,1.423,.011,ex,ey,ez,.158,.164);
    limb(olive,ex,ey,ez,gx,gy,gz,.135,.129);
    ball(strap,gx,gy,gz,.104,.138,.142);
    const sleeveX=(ex*.39+.215*s*.61)+.073*s;
    ball(strap,sleeveX,1.33+.11*reach,-.015,.03,.109,.095,0,-.45*s);
    ball(s===1?0xbf8349:web,sleeveX+.009*s,1.335+.11*reach,-.014,.03,.059,.064,0,-.45*s);
    if(reach>.1)box(amber,gx,gy+.025,gz-.018,.16,.021,.034,0,0,-.1*s);
    if(!sail.mesh.visible)continue;
    const rx=.32*s,ry=1.555+.63*reach,rz=-.15;
    band(0x39342a,.178*s,1.432,-.128,rx,ry,rz,.043,.022);
    ball(steel,rx,ry,rz,.045,.066,.048);
    const {pts,stitches}=sail;
    // Four lower lines on each side fork at a cascade fitting. Each line
    // ends on the underside rib even while cloth is opening or deflating.
    for(let j=0;j<4;j++){
      const rib=stitches[s>0?7+j*2:6-j*2];
      const q=rib[0]*3;
      const mx=rx+(pts[q]-rx)*.39,my=ry+(pts[q+1]-ry)*.39,mz=rz+pts[q+2]*.15;
      line(parker,rx,ry,rz,mx,my,mz,.021);
      for(let branch=0;branch<3;branch++){
        const k=rib[branch]*3;
        if(branch===2&&j<2)continue;
        const brake=branch===2;
        line(brake?0xcc8638:0xb5ac8f,brake?gx:mx,brake?gy:my,brake?gz:mz,pts[k],pts[k+1],pts[k+2],.016);
      }
    }
  }
}

function beacon(group){
  const data=new Uint8Array(64*64*4);
  for(let y=0,k=0;y<64;y++)for(let x=0;x<64;x++){
    const u=(x-31.5)/32,v=(y-31.5)/32,d=hypot(u,v);
    const halo=exp(-5*d)*.82+exp(-118*d*d)+.14*exp(-54*abs(v)-1.65*abs(u));
    data[k++]=255;data[k++]=150+105*exp(-112*d*d);data[k++]=66+189*exp(-90*d*d);
    data[k++]=Math.round(255*sat(halo)*(1-ease((d-.76)/.24)));
  }
  const tex=new T.DataTexture(data,64,64);
  tex.minFilter=tex.magFilter=T.LinearFilter;tex.needsUpdate=true;
  const glow=new T.Sprite(new T.SpriteMaterial({map:tex,transparent:true,blending:T.AdditiveBlending,
    depthWrite:false,toneMapped:false}));
  glow.name='Beacon flash';glow.position.set(.224,1.464,.148);
  group.add(glow);
  const exhaust=sides.map(s=>{
    const flare=new T.Sprite(glow.material.clone());
    flare.name='Seat motor';flare.position.set(.132*s,.5,-.071);
    group.add(flare);return flare;
  });
  return (r,g)=>{
    for(const flare of exhaust){
      flare.visible=r.time<.46&&r.agl>2&&r.status==='descending';
      if(!flare.visible)continue;
      const strength=1-r.time/.46;
      flare.material.opacity=strength*(.95+.05*cos(r.time*54));
      flare.scale.set(.69,2*strength,.7);
    }
    glow.visible=r.status==='safe';
    if(!glow.visible)return;
    g.box(ebony,.224,1.435,.14,.063,.109,.052);
    g.ball(orange,.224,1.47,.162,.05,.067,.047);
    g.line(ebony,.217,1.476,.132,.27,1.859,.18,.009);
    const phase=r.elapsed%1.23;
    const flash=exp(-11*phase)+exp(-26*abs(phase-.25));
    glow.material.opacity=.15+.85*flash;
    glow.scale.setScalar(.52+1.85*flash);
  };
}

// A small contact patch offers a final height cue as the boots approach
// the surface. Sample in world space so the falloff lies against the hill.
const floorAt=(x,z)=>onDeck(x,z)?carrier.y:max(0,ground(x,z));
function footprint(group){
  const geo=new T.PlaneGeometry(2,2,6,6).rotateX(-PI/2);
  const pos=geo.attributes.position.setUsage(T.DynamicDrawUsage),base=pos.array.slice();
  const rgb=[];
  for(let k=0;k<base.length;k+=3){
    const radius=base[k]*base[k]+base[k+2]*base[k+2];
    rgb.push(0,0,0,sat(1-radius)**3);
  }
  geo.setAttribute('color',new T.Float32BufferAttribute(rgb,4));
  const mat=new T.MeshBasicMaterial({vertexColors:true,transparent:true,depthWrite:false,
    polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-2});
  const shadow=new T.Mesh(geo,mat);
  shadow.frustumCulled=false;shadow.name='Pilot contact';
  group.add(shadow);
  return r=>{
    shadow.visible=r.agl<5&&r.pos.y>0&&r.status!=='lost';
    if(!shadow.visible)return;
    const size=.61+.37*r.agl;
    const a=cos(r.heading),b=sin(r.heading);
    for(let k=0;k<base.length;k+=3){
      const x=base[k]*size,z=(base[k+2]*1.2-.24)*size;
      const y=floorAt(r.pos.x+a*x-b*z,r.pos.z+b*x+a*z);
      pos.setXYZ(k/3,x,y+.027-r.pos.y,z);
    }
    pos.needsUpdate=true;
    mat.opacity=.6*(1-ease(r.agl/5))**2;
  };
}

function localRig(scene){
  const rig=new T.Group();
  rig.name='Ejected pilot';scene.add(rig);
  const g=fittings(rig),cloth=sail(rig),lamp=beacon(rig),shadow=footprint(rig);
  const aim=V(),eye=V(),falling=new T.Matrix4(),turn=new T.Euler();
  const update=(r,camera)=>{
    rig.visible=!!r;
    if(!r)return;
    const t=r.time+r.elapsed,depart=max(0,t-.64);
    const landed=r.status!=='descending';
    const settle=landed?ease(r.elapsed/1.6):0;
    const time=ease((t-.48)/1.11);
    rig.position.copy(r.pos);rig.rotation.y=-r.heading;
    // Water takes the harness below the surface. If a tree or structure
    // arrests the descent, leave the lines under partial tension.
    const fall=landed&&r.agl>4 ? .24*settle : settle;
    if(r.status==='lost'&&r.pos.y<=.01)rig.position.y-=1.58*settle;
    cloth.deform(r,fall,t);shadow(r);
    g.begin();pilot(g,r,cloth,t,fall);lamp(r,g);
    if(t<2.7&&!landed){
      // Cast the empty seat behind and to port, retaining the initial
      // motion through separation before air drag pulls it away.
      falling.makeRotationFromEuler(turn.set(-2.86*depart,.37*depart,-1.38*depart));
      falling.setPosition(-1.67*depart-.77*depart*depart,-4.9*depart*depart,2.7*depart*depart);
      g.transform(falling);seat(g,t,r.agl);g.transform(null);
    }
    g.end();
    // Track heading rather than velocity. At altitude the vertical part
    // of the glide is compressed, which would point a velocity rig down.
    // Leave room for a full brake turn on tall phone screens.
    const ratio=max(1,1.02/camera.aspect);
    const end=landed?ease(r.elapsed/2):0;
    const yaw=1.17*(1-time)+end*2.17+(r.bank||0)*.12;
    const range=(4.28+8.49*time-8.4*end)*ratio;
    const height=(2.76+8.7*time-9.5*end)*ratio;
    const y=1.18+2.08*time-2.24*end;
    eye.set(sin(yaw)*range,height,cos(yaw)*range).applyQuaternion(rig.quaternion).add(r.pos);
    // Raise the eye if the pilot banks along a cliff or a deck edge.
    let correction=0;
    for(let i=1;i<=4;i++){
      const k=i/4;
      const x=r.pos.x+(eye.x-r.pos.x)*k,z=r.pos.z+(eye.z-r.pos.z)*k;
      const floor=floorAt(x,z);
      correction=max(correction,(floor+.72-r.pos.y-y)/k+y-height);
    }
    eye.y+=correction;
    camera.position.copy(eye);
    aim.copy(r.pos);aim.y+=y;
    camera.up.copy(Y);camera.lookAt(aim);
    camera.fov=43+6*time-8*end;camera.near=1.15;camera.far=72000;
    camera.userData.speedRush=0;
    camera.updateProjectionMatrix();camera.updateMatrixWorld();
  };
  return update;
}

// Simplified silhouette for remote players. Keep boots, helmet, backpack
// and both brake arms identifiable when flying past an ejected teammate.
function distantPilot(){
  const p=[],rgb=[],idx=[],color=new T.Color();
  const unit=new T.SphereGeometry(.5,7,5);
  const vertices=unit.attributes.position;
  function part(c,x,y,z,w,h,d,angle=0){
    const start=p.length/3;
    color.setHex(c);
    for(let i=0;i<vertices.count;i++){
      const dx=vertices.getX(i)*w,dy=vertices.getY(i)*h;
      p.push(x+cos(angle)*dx-sin(angle)*dy,y+cos(angle)*dy+sin(angle)*dx,z+vertices.getZ(i)*d);
      rgb.push(color.r,color.g,color.b);
    }
    for(const k of unit.index.array)idx.push(k+start);
  }
  part(olive,0,1.19,0,.49,.79,.37);
  part(trim,0,1.668,0,.302,.359,.338);
  part(ebony,0,1.682,-.09,.302,.218,.22);
  part(web,0,1.221,.132,.382,.482,.247);
  for(const s of sides){
    part(canvas,.145*s,.714,-.098,.207,.63,.3,.15*s);
    part(olive,.165*s,.351,-.125,.168,.42,.19);
    part(ebony,.163*s,.141,-.179,.173,.218,.28);
    part(canvas,.296*s,1.454,0,.161,.334,.164,-1.13*s);
    part(olive,.38*s,1.626,-.056,.14,.374,.169,.28*s);
    part(ebony,.335*s,1.784,-.083,.123,.132,.131);
  }
  const geo=new T.BufferGeometry();
  geo.setAttribute('position',new T.Float32BufferAttribute(p,3));
  geo.setAttribute('color',new T.Float32BufferAttribute(rgb,3));
  geo.setIndex(idx);geo.computeVertexNormals();
  return geo;
}

// Network actors share three draws for the entire room. Their camera and
// local controls are untouched.
function remoteRigs(scene){
  const {geo}=wing(3,6);
  const mesh=new T.InstancedMesh(geo,fabric(),10);
  const bodies=new T.InstancedMesh(distantPilot(),mesh.material,10);
  const cords=new T.InstancedMesh(new T.CylinderGeometry(.012,.012,1,3),
    new T.MeshBasicMaterial({color:0x6c664c}),40);
  mesh.name='Remote recovery canopies';bodies.name='Remote pilots';cords.name='Remote risers';
  const parts=[mesh,bodies,cords];
  for(const p of parts){
    p.instanceMatrix.setUsage(T.DynamicDrawUsage);
    p.frustumCulled=false;scene.add(p);
  }
  const matrix=new T.Matrix4(),q=new T.Quaternion(),rotation=new T.Euler(),scale=V();
  const point=V(),head=V(),end=V(),diff=V(),link=new T.Quaternion();
  function draw(r){
    const amount=r.deploy;
    point.fromArray(r.pos);
    q.setFromEuler(rotation.set(0,-r.heading,-r.bank*.17,'YXZ'));
    matrix.compose(point,q,scale.setScalar(1));
    bodies.setMatrixAt(bodies.count++,matrix);
    if(amount<.08||r.status!=='descending')return;
    head.copy(point);head.y+=1.43;
    point.y+=(1-amount)*1.57;
    q.setFromEuler(rotation.set(0,-r.heading,-r.bank*.42,'YXZ'));
    matrix.compose(point,q,scale.set(max(.08,amount),amount,amount));
    mesh.setMatrixAt(mesh.count++,matrix);
    for(const x of [-4.3,-1.79,1.79,4.3]){
      end.set(x,8.13-.098*x*x,-.24).applyMatrix4(matrix);
      diff.subVectors(end,head);
      const len=diff.length();
      link.setFromUnitVectors(Y,diff.normalize());
      cords.setMatrixAt(cords.count++,matrixForLink.compose(end.lerp(head,.5),link,scale.set(1,len,1)));
    }
  }
  const matrixForLink=new T.Matrix4();
  return {draw,begin(){for(const p of parts)p.count=0},end(){
    for(const p of parts){p.visible=!!p.count;if(p.visible)p.instanceMatrix.needsUpdate=true}
  }};
}

export function createRescueRig(landscape){
  let local,remote;
  return (r,camera,dt,frame,playerId)=>{
    if(r&&!local)local=localRig(landscape);
    local?.(r,camera,dt);
    remote?.begin();
    if(frame?.actors){
      let count=0;
      for(const actor of frame.actors){
        const pilot=actor.rescue;
        if(!pilot||actor.id===playerId||pilot.status==='lost'||count===10)continue;
        if(!remote){remote=remoteRigs(landscape);remote.begin()}
        remote.draw(pilot);count++;
      }
    }
    remote?.end();
  };
}
