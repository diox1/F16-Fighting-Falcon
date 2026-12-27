import * as T from './three.module.js';
import {airport,carrier} from './airfields.js';
import {airborne} from './airborne.js';

// Persistent damage follows the server's hit points, even on a late join.
// The transient blast still appears at the actual impact. Secondary fires
// start in exposed equipment and spread to adjacent lifts and aprons.
// Each row is local X, Z, fire radius and fraction of total damage.
const lifts=[
  [-30,-29,3,0],[32.4,-59,3.8,.19],[-29,68,3,.39],[32.2,54,4,.57],
  [32.5,27,4.3,.78],[-29,-78,3.5,.91],[0,1,12,.999]
];
const aprons=[
  [342,-1124,10,0],[338,225,12,.19],[-293,-330,9,.39],
  [344,791,11,.57],[-208,125,10,.78],[346,-410,13,.91],[0,12,26,.999]
];
const smokeCount=13,faces=smokeCount+4;

// One immutable instance stream per damaged base. The server clock drives
// all ascent and turbulence. Each successive damage tier enables another
// contiguous range of quads without uploading new buffers.
function fires(landscape,base,sites,volume){
  const g=new T.InstancedBufferGeometry(),quad=new T.PlaneGeometry(2,2);
  g.index=quad.index;
  g.setAttribute('position',quad.attributes.position);
  const data=[],seeds=[];
  for(const [i,[x,z,size]] of sites.entries()){
    for(let j=0;j<faces;j++){
      data.push(x,z,size,Math.sign(x)||1);
      seeds.push(i*5.729+1.9,j-1);
    }
  }
  g.setAttribute('site',new T.InstancedBufferAttribute(new Float32Array(data),4));
  g.setAttribute('seed',new T.InstancedBufferAttribute(new Float32Array(seeds),2));
  g.boundingSphere=new T.Sphere(new T.Vector3(0,95,0),base===carrier?520:1600);
  const uniforms={clock:{value:0},damage:{value:0},volume:{value:volume},
    haze:{value:new T.Color()},fog:{value:0}};
  const mat=new T.ShaderMaterial({
    uniforms,transparent:true,depthWrite:false,polygonOffset:true,
    polygonOffsetFactor:-2,polygonOffsetUnits:-4,
    vertexShader:`
      attribute vec4 site;
      attribute vec2 seed;
      uniform float clock,damage;
      varying vec2 q;
      varying vec4 effect;
      varying float range;
      void main(){
        float radius=site.z*(.74+.44*damage);
        float index=seed.y;
        vec3 p=vec3(site.x,.085,site.y);
        q=position.xy;
        vec4 v;
        if(index<0.){
          // Soot extends along the seams in the surface.
          p.xz+=vec2(q.x,-q.y)*radius*vec2(1.32,2.4);
          v=modelViewMatrix*vec4(p,1.);
          effect=vec4(seed.x,-1.,0.,.84);
        }else{
          bool flame=index>=${smokeCount}.;
          float salt=seed.x+index*4.967;
          float t=fract(clock*(flame?.93:.078)+seed.x+
                        (flame?(index-${smokeCount}.)/3.:index/${smokeCount}.));
          float life=smoothstep(0.,.11,t)*(1.-smoothstep(.52,1.,t));
          float spread=t*(flame?.38:1.65);
          float rise=radius*t*(flame?2.15:26.);
          p.y+=rise+.37*radius;
          // A slight outward drift puts the darkest part of the column
          // outside both return paths until the final, disabling hit.
          p.xz+=radius*spread*vec2(cos(salt),sin(salt));
          p.xz+=rise*vec2(site.w*(.21+.44*t),-.36*t);
          float scale=radius*(flame?.94-.46*t:1.04+6.2*t);
          v=modelViewMatrix*vec4(p,1.);
          float nearFade=smoothstep(scale*.35,scale*1.22,-v.z);
          if(flame){
            v.xy+=q*scale*vec2(1.,1.58);
          }else{
            float a=.4*clock+salt;
            q=mat2(cos(a),sin(a),-sin(a),cos(a))*q;
            v.xy+=position.xy*scale;
          }
          effect=vec4(salt+t*(flame?.38:.75),flame?1.:0.,t,life*nearFade);
        }
        range=length(v.xyz);
        gl_Position=projectionMatrix*v;
      }`,
    fragmentShader:`
      precision highp sampler3D;
      uniform sampler3D volume;
      uniform float fog;
      uniform vec3 haze;
      varying vec2 q;
      varying vec4 effect;
      varying float range;
      void main(){
        float r=dot(q,q);
        if(r>=1.||effect.w<.003) discard;
        vec3 coord=vec3(q*.265,effect.x);
        vec3 roll=texture(volume,coord).rgb;
        float detail=texture(volume,coord*2.97+roll*.14).g;
        float shape=dot(roll,vec3(.66,.09,.22))+.37*detail;
        float density=smoothstep(.12,.75,shape-r*.71)*(1.-smoothstep(.6,1.,r));
        vec3 col;
        if(effect.y<-.5){
          col=vec3(.017,.012,.009);
          density=1.-smoothstep(.05,.79,r+.41*(.6-shape));
        }else if(effect.y<.5){
          col=vec3(.031,.029,.028)+vec3(.082,.088,.098)*(.58+.49*q.y+detail)*r;
          col+=vec3(2.,.27,.012)*(1.-smoothstep(.05,.27,effect.z))*density;
          density*=.82;
        }else{
          float heat=smoothstep(.29,.89,shape-.52*r-.26*effect.z);
          col=vec3(.96,.062,.008)+vec3(4.1,1.47,.24)*heat*heat;
          density*=1.28;
        }
        float visibility=exp(-range*range*fog*fog);
        gl_FragColor=vec4(mix(haze,col,visibility),min(1.,effect.w*density)*visibility);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
  });
  const mesh=new T.Mesh(g,mat);
  mesh.name=base===carrier?'Carrier deck fires':'Airfield fires';
  mesh.position.set(base.x,base.y,base.z);
  mesh.renderOrder=4;
  landscape.add(mesh);
  airborne(mesh);
  return mesh;
}

export function createBaseDamage(landscape,volume){
  const sides=[
    {team:'red',base:carrier,sites:lifts,reach:25000},
    {team:'blue',base:airport,sites:aprons,reach:29000}
  ];
  let visible=false;
  return (m,f,camera)=>{
    const b=m.battle;
    if(!b&&!m.practiceFires&&!visible)return;
    visible=false;
    for(const side of sides){
      const {team,base,sites,reach}=side;
      const marks=!b&&m.practiceFires?.[team];
      const loss=marks?.length ? .45 : b?.maxHp>0?Math.min(1,1-b.hp[team]/b.maxHp):0;
      if(!(loss>0)||camera.position.distanceToSquared(base)>=reach*reach){
        if(side.mesh)side.mesh.visible=false;
        continue;
      }
      const mesh=side.mesh??=fires(landscape,base,sites,volume);
      mesh.visible=visible=true;
      let count=1;
      while(count<sites.length&&loss>=sites[count][3])count++;
      // Solo practice uses actual impact positions. Reset the same instance
      // buffer to the fixed battle layout on a later multiplayer flight.
      const layout=marks||sites;
      if(side.layout!==layout){
        if(side.layout||marks){
          const attr=mesh.geometry.attributes.site;
          for(let k=0;k<layout.length;k++){
            const [x,z,size]=layout[k];
            for(let j=0;j<faces;j++)attr.setXYZW(k*faces+j,x,z,size,Math.sign(x)||1);
          }
          attr.needsUpdate=true;
        }
        side.layout=layout;
      }
      mesh.geometry.instanceCount=(marks?marks.length:count)*faces;
      const u=mesh.material.uniforms;
      u.clock.value=m.networkFrame?.time??f.time;
      u.damage.value=loss;
      u.fog.value=landscape.fog?.density??0;
      if(landscape.fog)u.haze.value.copy(landscape.fog.color);
    }
  };
}
