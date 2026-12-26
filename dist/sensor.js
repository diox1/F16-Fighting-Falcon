import * as T from './three.module.js';
import {clamp,DEG} from './flight.js';
import {survey} from './payload.js';

// The optics keep the exact landscape vertices, material and mip levels.
// Select ranges of the immutable sector indices. Reusing the main mesh's
// onBeforeRender would repack and upload its indices twice per exposure.
function scopeLandscape(scene,optics){
  const layer=1,terrain=scene.getObjectByName('Haldor Range'),water=scene.getObjectByName('Open water');
  const forest=scene.children.filter(o=>o.userData.sensorForest);
  const grids=new WeakMap(),dir=new T.Vector3(),matrix=new T.Matrix4(),frustum=new T.Frustum();
  const hidden=[],bounds=new T.Box3();
  let patch,towns;
  optics.layers.enable(layer);
  function hide(obj){hidden.push(obj);obj.visible=false}
  function select(grid,reach,cone){
    const {source,starts,ringEnds,minimumRadius}=grid.sectors;
    let g=grids.get(grid);
    if(!g){
      g=new T.BufferGeometry();
      g.setAttribute('position',grid.attributes.position);
      g.boundingSphere=grid.boundingSphere;
      // The compact tier already uses the immutable index directly.
      g.setIndex(grid.index.array===source?grid.index:new T.BufferAttribute(source,1));
      grids.set(grid,g);
    }
    if(!patch){
      patch=new T.Mesh(g,[terrain.material]);
      patch.name='Scope terrain';patch.renderOrder=terrain.renderOrder;
      patch.frustumCulled=false;patch.layers.set(layer);scene.add(patch);
    }
    // Circumscribe all four corners. Retain the grid's angular guard
    // for snapping and morphing, including across the north seam.
    const n=starts.length-1,units=n/(2*Math.PI);
    const axis=Math.atan2(dir.x,-dir.z),xz=Math.hypot(dir.x,dir.z);
    const half=xz<=Math.sin(cone)?Math.PI:Math.asin(Math.sin(cone)/xz)+.17;
    const begin=Math.floor((axis-half)*units),end=Math.min(begin+n,Math.ceil((axis+half)*units));
    let level=ringEnds.length-1;
    while(level>0&&minimumRadius[level]>reach)level--;
    const counts=ringEnds[level];
    g.clearGroups();g.addGroup(0,counts[0],0);
    for(let k=begin;k<end;k++){
      const sector=(k+n)%n;
      if(counts[sector+1])g.addGroup(starts[sector],counts[sector+1],0);
    }
    patch.geometry=g;patch.visible=true;
    hide(terrain);
  }
  function prepare(){
    frustum.setFromProjectionMatrix(matrix.multiplyMatrices(optics.projectionMatrix,optics.matrixWorldInverse));
    optics.getWorldDirection(dir);
    const cone=Math.atan(Math.SQRT2*Math.tan(.5*optics.fov/DEG));
    const elevation=Math.asin(clamp(dir.y,-1,1)),y=optics.position.y;
    let reach=optics.far/Math.cos(cone);
    const tilt=Math.abs(elevation)-cone;
    if(tilt>0)reach=Math.min(reach,(dir.y<0?y+240:3890-y)/Math.sin(tilt));
    if(terrain?.visible&&terrain.geometry.sectors)select(terrain.geometry,reach,cone);
    else if(patch)patch.visible=false;
    // Only omit the sea when even the lowest ray passes above all waves.
    const down=Math.sin(clamp(elevation-cone,-Math.PI*.5,0));
    if(water?.visible&&y+reach*down>3)hide(water);
    for(const mesh of forest)if(mesh.userData.sensorForest(frustum,layer))hide(mesh);
    // District meshes have world-space vertices. Their long thin boxes
    // are much tighter than Three's default spheres. Allow roof LOD sink.
    towns??=scene.getObjectByName('Coastal settlements');
    if(towns?.visible)for(const mesh of towns.children){
      if(!mesh.visible||mesh.isInstancedMesh||!mesh.geometry?.boundingBox)continue;
      bounds.copy(mesh.geometry.boundingBox);bounds.min.y-=80;bounds.max.y+=8;
      if(!frustum.intersectsBox(bounds))hide(mesh);
    }
  }
  return function render(renderer){
    try{prepare();renderer.render(scene,optics)}
    finally{
      for(const obj of hidden)obj.visible=true;
      hidden.length=0;
    }
  };
}

// The stabilized camera photographs the actual scene. Its optics and the
// cockpit CRT use a single texture, refreshed independently of flight rate.
export function targetingCamera(renderer,landscape){
  const optics=new T.PerspectiveCamera(5,1,4,15000);
  const capture=scopeLandscape(landscape,optics);
  const screen=new T.WebGLRenderTarget(320,320);
  const u={feed:{value:screen.texture},time:{value:0},lock:{value:0},reticle:{value:0}};
  const material=new T.ShaderMaterial({toneMapped:false,uniforms:u,
    vertexShader:`varying vec2 coords;
      void main(){coords=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader:`varying vec2 coords;
      uniform float time,lock,reticle;
      uniform sampler2D feed;
      void main(){
        vec2 p=coords-.5;
        vec3 col=texture2D(feed,coords).rgb;
        float l=pow(max(0.,dot(col,vec3(.228,.687,.085))),.49);
        l=clamp(l*1.37-.145,.045,.92);
        float noise=fract(52.982*fract(dot(floor(coords*218.)+floor(time*15.),vec2(.06711,.00583))));
        l*=.985+.049*sin(p.y*695.)+.054*(noise-.5)-.47*dot(p,p);
        vec2 st=abs(p);
        vec2 r=st-vec2(.18-reticle*.076);
        float crosshair=max(min(st.x,st.y),.313-max(st.x,st.y));
        float bracket=max(abs(max(r.x,r.y)), -min(r.x,r.y)-.055);
        float line=1.-smoothstep(.003,.011,min(bracket,crosshair));
        float box=max(st.x,st.y);
        float shade=smoothstep(.478,.49,box);
        vec3 lit=vec3(.82,1.04,.945)*l;
        lit=mix(lit,mix(vec3(1.),vec3(.29,1.,.54),lock),line);
        gl_FragColor=vec4(mix(lit,vec3(.33,.48,.45),shade),1.);
      }`
  });
  const camera=new T.OrthographicCamera(-1,1,1,-1,0,3);
  const inset=new T.Mesh(new T.PlaneGeometry(2,2),material);inset.position.z=-1;
  inset.frustumCulled=false;
  let prev=null,last=-20;
  const previousColor=new T.Color();
  function insetSize(W,H){
    const small=W<790||H<550;
    const size=Math.round(small?Math.min(W*.137,H*.226):Math.min(W*.147,H*.195));
    return size<76||small&&H<450?0:size;
  }
  function take(f,m,w,view,quality,visible=true){
    m.inset=null;
    if(!visible||!m.sensor||f.crashed||view===3||m.sensor.distanceTo(f.pos)<25){m.scope=null;return}
    m.scope=material;
    u.time.value=f.time;u.reticle.value=clamp(m.aim);u.lock.value=m.ready||m.bomb||m.active?1:0;
    if(prev===m&&f.time-last>=0&&f.time-last<1/[9,14,20][quality])return;
    prev=m;last=f.time;
    const d=f.pos.distanceTo(m.sensor);
    const span=m.id===7||m.sandbox&&!m.air&&m.ships?264:m.id===6?192:m.sandbox&&!m.air?76:54;
    const burst=m.blastAge<2.8?1+Math.min(2.5,m.blastAge*.88):1;
    optics.position.copy(f.pos).addScaledVector(f.up,-1.1);
    optics.lookAt(m.sensor);
    const zoom=survey(f)?1.35:1;
    optics.fov=clamp(2*DEG*Math.atan(.5*span*burst/(d*zoom)),.44,89);
    optics.near=Math.max(.4,d*.013);optics.far=d+13000;
    optics.updateProjectionMatrix();optics.updateMatrixWorld();
    renderer.getClearColor(previousColor);
    renderer.setRenderTarget(screen);renderer.setClearColor(w.haze);renderer.clear();
    try{capture(renderer)}
    finally{renderer.setClearColor(previousColor);renderer.setRenderTarget(null)}
  }
  function show(m,W,H){
    if(!m.scope)return;
    const small=W<790||H<550;
    const size=insetSize(W,H);
    if(!size)return;
    const side=small?W*.177:W*.14,top=small?H*.27:H*.19;
    m.inset={x:side,y:top,size};
    inset.scale.set(size/W,size/H,1);
    inset.position.x=-1+(side*2+size)/W;
    inset.position.y=1-(2*top+size)/H;
    renderer.clearDepth();renderer.render(inset,camera);
  }
  return {take,show,insetSize};
}
