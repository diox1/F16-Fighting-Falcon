// Panel construction in millimetres. Y measures down from the design eye;
// positive depth increases toward the pilot. Bake fixed hardware by finish.
import * as T from './three.module.js';
const tau=Math.PI*2;
export const V=(x,y,d)=>new T.Vector3(x,-y,d);
export function canvas(w,h=w){
  const el=document.createElement('canvas');
  el.width=w;el.height=h;
  return el.getContext('2d');
}
export function texture(ctx,live=false){
  const tex=new T.CanvasTexture(ctx.canvas);
  tex.colorSpace=T.SRGBColorSpace;
  tex.anisotropy=4;
  if(live){tex.generateMipmaps=false;tex.minFilter=T.LinearFilter}
  return tex;
}
function roughFinish(){
  const n=128,data=new Uint8Array(n*n);
  let v=5321;
  for(let i=0;i<data.length;i++){
    v=(Math.imul(v,1664525)+1013904223)>>>0;
    data[i]=60+(v>>>25);
  }
  const noise=new T.DataTexture(data,n,n,T.RedFormat);
  noise.wrapS=noise.wrapT=T.RepeatWrapping;
  noise.generateMipmaps=true;noise.minFilter=T.LinearMipmapLinearFilter;noise.magFilter=T.LinearFilter;
  noise.needsUpdate=true;
  return noise;
}
export function workshop(deck){
  const steel=new T.MeshStandardMaterial({vertexColors:true,roughness:.43,metalness:.64,envMapIntensity:.82});
  const paint=new T.MeshStandardMaterial({vertexColors:true,roughness:.62,metalness:.22});
  const rubber=new T.MeshStandardMaterial({vertexColors:true,roughness:.78,metalness:.04,bumpMap:roughFinish(),bumpScale:.038});
  const glass=new T.MeshStandardMaterial({vertexColors:true,roughness:.17,metalness:.63,transparent:true,opacity:.14,
    depthWrite:false,envMapIntensity:.95});
  const amber=new T.MeshStandardMaterial({vertexColors:true,roughness:.24,metalness:.52,transparent:true,opacity:.20,
    depthWrite:false,envMapIntensity:1.14});
  const scopes=canvas(1024);
  const phosphor=new T.MeshBasicMaterial({map:texture(scopes,true),toneMapped:false});
  const stencil=canvas(1024);
  const print=new T.MeshStandardMaterial({vertexColors:true,map:texture(stencil),alphaTest:.18,roughness:.72,
    emissive:0xb9f2c8,emissiveIntensity:.18,emissiveMap:null});
  print.emissiveMap=print.map;
  const unlit=new T.MeshBasicMaterial({vertexColors:true,toneMapped:false});
  const cube=new T.BoxGeometry(),flat=new T.PlaneGeometry();
  const batches=new Map(),parts=new Map();
  const matrix=new T.Matrix4(),rot=new T.Quaternion(),size=new T.Vector3(),normalMatrix=new T.Matrix3();
  const p=new T.Vector3(),n=new T.Vector3(),color=new T.Color();
  function piece(mesh,x,y,d,c,material=paint,sx=1,sy=1,sz=1,rotation=null,uv=null){
    let batch=batches.get(material);
    if(!batch) {
      batch={positions:[],normals:[],rgb:[],coords:[],indices:[]};
      batches.set(material,batch);
    }
    const {positions,normals,rgb,coords,indices}=batch;
    const start=positions.length/3;
    const a=mesh.attributes;
    matrix.compose(V(x,y,d),rotation||rot.identity(),size.set(sx,sy,sz));
    normalMatrix.getNormalMatrix(matrix);
    color.setHex(c);
    const us=uv?.[0]||0,vs=uv?.[1]||0,du=uv?.[2]||1,dv=uv?.[3]||1;
    for(let i=0;i<a.position.count;i++) {
      p.fromBufferAttribute(a.position,i).applyMatrix4(matrix);
      n.fromBufferAttribute(a.normal,i).applyNormalMatrix(normalMatrix);
      positions.push(p.x,p.y,p.z);normals.push(n.x,n.y,n.z);
      rgb.push(color.r,color.g,color.b);
      if(uv)coords.push((us+du*a.uv.getX(i))/1024,1-(vs+dv*(1-a.uv.getY(i)))/1024);
      else if(material===rubber)coords.push((p.x+p.z*.43)/94,(p.y-p.z*.65)/94);
      else coords.push(a.uv.getX(i),a.uv.getY(i));
    }
    if(mesh.index)for(const j of mesh.index.array)indices.push(start+j);
    else for(let j=0;j<a.position.count;j++)indices.push(start+j);
  }
  function part(key,make){
    if(!parts.has(key))parts.set(key,make());
    return parts.get(key);
  }
  function box(x,y,d,w,h,depth,c,mat=paint,angle=0){
    piece(cube,x,y,d-depth/2,c,mat,w,h,depth,angle?new T.Quaternion().setFromAxisAngle(new T.Vector3(0,0,1),angle):null);
  }
  function shape(points,depth,bevel=0){
    const section=new T.Shape(points.map(([x,y])=>new T.Vector2(x,-y)));
    return new T.ExtrudeGeometry(section,{depth:depth-2*bevel,bevelEnabled:!!bevel,bevelThickness:bevel,
      bevelSize:bevel,bevelSegments:1,curveSegments:3}).translate(0,0,-depth+bevel);
  }
  function solid(points,d,depth,c,mat=paint,bevel=0){
    piece(shape(points,depth,bevel),0,0,d,c,mat);
  }
  function block(x,y,d,w,h,depth,c,r=2,bevel=.6,mat=paint){
    const geom=part([w,h,depth,r,bevel].join('/'),()=>{
      const a=w/2-bevel,b=h/2-bevel;
      const points=[[-a+r,-b],[a-r,-b],[a,-b+r],[a,b-r],[a-r,b],[-a+r,b],[-a,b-r],[-a,-b+r]];
      return shape(points,depth,bevel);
    });
    piece(geom,x,y,d,c,mat);
  }
  function disk(x,y,d,r,depth,c,mat=paint,n=24,ratio=1){
    const g=part('disk'+n+'/'+ratio,()=>new T.CylinderGeometry(ratio,1,1,n).rotateX(Math.PI/2));
    piece(g,x,y,d-depth/2,c,mat,r,r,depth);
  }
  function ring(x,y,d,r,thick,c,mat=steel,n=36){
    const key='rim'+n+'/'+thick/r;
    const g=part(key,()=>new T.TorusGeometry(1,thick/r,5,n));
    piece(g,x,y,d,c,mat,r,r,r);
  }
  function link(a,b,r,c,mat=paint,sides=8){
    const start=V(...a),delta=V(...b).sub(start),mid=start.clone().addScaledVector(delta,.5);
    const g=part('link'+sides,()=>new T.CylinderGeometry(1,1,1,sides));
    const length=delta.length();
    piece(g,mid.x,-mid.y,mid.z,c,mat,r,length,r,new T.Quaternion().setFromUnitVectors(new T.Vector3(0,1,0),delta.normalize()));
  }
  function tube(points,r,c,mat=rubber,spans=points.length*3){
    const path=new T.CatmullRomCurve3(points.map(q=>V(...q)));
    piece(new T.TubeGeometry(path,spans,r,8,false),0,0,0,c,mat);
  }
  function panelUV(x,y,d,w,h,rect,material=phosphor,round=false,col=0xffffff){
    const geom=round?part('pane',()=>new T.CircleGeometry(.5,52)):flat;
    piece(geom,x,y,d,col,material,w,h,1,null,rect);
  }
  // Pack real-world stencils into a common texture. Each has an individual
  // plane so a key legend moves in front of the backing panel in parallax.
  let sx=2,sy=2,line=0;
  const atlas=new Map();
  function mark(text,x,y,d,h,maxW=Infinity,col=0xeeeeda){
    let cell=atlas.get(text);
    if(!cell){
      stencil.font='700 28px Cond, Arial, sans-serif';
      stencil.textAlign='center';stencil.textBaseline='middle';stencil.fillStyle='white';
      const width=Math.ceil(stencil.measureText(text).width)+6;
      if(sx+width>=1024){sx=2;sy+=line+4;line=0}
      if(sy+43>1024)throw Error('Stencil atlas full');
      cell=[sx,sy,width,40];atlas.set(text,cell);
      stencil.fillText(text,sx+width/2,sy+20);
      sx+=width+4;line=40;
    }
    panelUV(x,y,d,Math.min(maxW,cell[2]*h/21),40*h/21,cell,print,false,col);
  }
  function finish(){
    const names=new Map([[paint,'Enamel'],[steel,'Machined fittings'],[rubber,'Coaming and seals'],
      [phosphor,'Avionics'],[print,'Backlit legends'],[glass,'Instrument glass'],[amber,'Optical combiner'],[unlit,'Lamps']]);
    for(const [material,b] of batches){
      const g=new T.BufferGeometry();
      for(const [key,attr,stride] of [['position',b.positions,3],['normal',b.normals,3],['color',b.rgb,3],['uv',b.coords,2]])
        g.setAttribute(key,new T.Float32BufferAttribute(attr,stride));
      g.setIndex(b.indices);g.computeBoundingSphere();
      const mesh=new T.Mesh(g,material);
      mesh.name=names.get(material)||'Panel fittings';
      if(material===amber)mesh.renderOrder=5;
      if(material===glass)mesh.renderOrder=2;
      mesh.castShadow=material===rubber||material===paint||material===steel;
      mesh.receiveShadow=mesh.castShadow;
      deck.add(mesh);
    }
    batches.clear();parts.clear();
  }
  return {piece,box,block,disk,ring,shape,solid,link,tube,mark,panelUV,finish,steel,paint,rubber,glass,amber,phosphor,print,unlit,scopes};
}
