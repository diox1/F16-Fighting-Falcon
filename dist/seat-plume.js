// Twin plumes in the seat's own frame. Each cross section has a separate
// depth so the cockpit and pilot occlude it from any angle. All sections,
// sparks and expanding smoke share one short-lived transparent draw.
import * as T from './three.module.js';
import {ignitionSeconds,burnoutSeconds} from './rescue-limits.js';

export function createPlume(seat){
  const plane=new T.PlaneGeometry(1,1),geo=new T.InstancedBufferGeometry();
  geo.index=plane.index;geo.attributes.position=plane.attributes.position;
  const data=[];
  for(const [type,count] of [[0,25],[1,44],[2,22]]){
    for(let i=count-1;i>=0;i--)for(const side of [-1,1]){
      data.push(side,(i+.18)/count,type,Math.sin(i*58.833+type*31+side*42.61)*135);
    }
  }
  geo.instanceCount=data.length/4;
  geo.setAttribute('jet',new T.InstancedBufferAttribute(new Float32Array(data),4));
  const age={value:0},power={value:0};
  const mat=new T.ShaderMaterial({
    transparent:true,depthWrite:false,uniforms:{age,power},
    vertexShader:`
      uniform float age,power;
      attribute vec4 jet;
      varying vec4 tint;
      varying vec2 disc;
      void main(){
        float s=jet.x,u=jet.y,k=jet.w;
        vec3 p=vec3(s*.135,.576,-.074);
        float d,stretch=1.;
        float start=smoothstep(.06,.112,age);
        if(jet.z<.5){
          float f=fract(u+age*1.95);
          float w=sin(k+f*6.);
          p+=vec3((.64*w+.49*s)*f,-.38-f*6.4,f*(f*2.78+cos(k)*.51));
          d=.35+(2.45+.63*w)*f;
          tint=vec4(mix(vec3(.61,.60,.57),vec3(.31,.345,.39),f),.30*start*sqrt(power)*(1.-f)*smoothstep(f,f+.07,age*2.6));
        }else if(jet.z<1.5){
          float a=power*start*(1.+.088*sin(109.*age+2.*s)+.06*cos(79.*age));
          float flow=age*93.-u*26.+s;
          float flicker=.81+.19*cos(flow);
          float r=u*u*a;
          p+=vec3(r*(.11*s+.089*sin(flow*.58)), -u*(1.97*a+.24),r*(.46+.084*cos(flow*.73)));
          d=.126+(u*.33+.066*sin(flow)*u+.18*r)*flicker;
          tint=vec4(mix(vec3(1.,.92,.68),vec3(1.,.16,.014),smoothstep(.14,.92,u)),
                    power*start*flicker*(1.-u*u*.91));
        }else{
          float f=fract(u+age*(2.72+.83*cos(k)));
          p+=vec3(f*(.15*s+.75*sin(k)),-f*(2.14+cos(k)),f*(.39+.66*sin(3.*k)));
          d=.016+.023*(.5+.5*sin(k));stretch=4.;
          tint=vec4(1.,.67,.18,start*power*(1.-f)*smoothstep(f,f+.06,age*5.));
        }
        disc=position.xy*2.;
        vec4 mv=modelViewMatrix*vec4(p,1.);
        mv.xy+=d*position.xy*vec2(1.,stretch);
        gl_Position=projectionMatrix*mv;
      }`,
    fragmentShader:`
      varying vec4 tint;
      varying vec2 disc;
      void main(){
        float radius=dot(disc,disc);
        float alpha=tint.a*pow(max(0.,1.-radius),2.);
        gl_FragColor=vec4(tint.rgb,alpha);
        #include <colorspace_fragment>
      }`
  });
  const mesh=new T.Mesh(geo,mat);
  mesh.name='Twin seat motors';mesh.frustumCulled=false;mesh.renderOrder=5;
  mesh.visible=false;seat.add(mesh);
  return t=>{
    const d=t-ignitionSeconds;
    mesh.visible=d>=0&&t<burnoutSeconds;
    if(!mesh.visible)return;
    age.value=d;
    power.value=Math.min(1,.58+d*19,(burnoutSeconds-t)/.175);
  };
}
