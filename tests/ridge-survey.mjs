import test,{before} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {Scene} from '../dist/three.module.js';
import {createTerrain,ground} from '../dist/terrain.js';
import {crosswind as strip,crossPoint} from '../dist/field.js';

let relief,earth;
before(async()=>{
  const fetch=globalThis.fetch,scene=new Scene();
  globalThis.fetch=async url=>new Response(await readFile(url));
  try{
    await createTerrain(scene).ready;
    const maps=scene.getObjectByName('Haldor Range').material.uniforms;
    relief=maps.relief.value.image.data;
    earth=maps.earth.value.image.data;
  }finally{globalThis.fetch=fetch}
});

// Decode the channels the way the shader sees them. Check both a survey
// corner and the first interior vertex of the 6.25 m collision mesh.
const height=k=>16*relief[k]+relief[k+1]/16-224;
test('alpine illumination leaves the survey and steep face contact heights aligned',()=>{
  let contacts=0;
  for(let x=8900;x<38100;x+=425)for(let z=-30000;z<17000;z+=425){
    const i=x/25+1608,j=z/25+2448,k=4*(i+j*4096);
    if(height(k)<1100)continue;
    assert.equal(ground(x,z),height(k));
    const slope=a=>.5*relief[k+a]+.25*(relief[k+a+4]+relief[k+a+16384])-128;
    const steep=Math.min(1,(slope(2)**2+slope(3)**2-2500)/6700);
    if(steep<=0)continue;
    const u=((4*i+1)*11)&511,v=((4*j+1)*13)&511;
    const detail=(earth[4*(u+512*v)+1]/255-.5)*11*steep;
    const elevation=.5*height(k)+.25*(height(k+4)+height(k+16384));
    assert.ok(Math.abs(ground(x+6.25,z+6.25)-elevation-detail)<1e-6);
    contacts++;
  }
  assert.ok(contacts>1000,'insufficient steep alpine faces sampled');
});

test('the entire graded crosswind apron stays level through both oblique edges',()=>{
  for(let t=-strip.clearLength;t<=strip.clearLength;t+=10){
    for(let r=-strip.clearWidth;r<=strip.clearWidth;r+=10){
      const [x,z]=crossPoint(r,t);
      assert.ok(Math.abs(ground(x+strip.x,z)-35)<1e-6,'ground at '+t+', '+r);
    }
  }
});
