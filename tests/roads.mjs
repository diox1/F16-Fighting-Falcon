import test,{before} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {Scene,Vector3} from '../dist/three.module.js';
import {createTerrain,ground} from '../dist/terrain.js';
import {lanes,roads,tracks,roadCurve,streetPlan} from '../dist/roads.js';
import {span,highways} from '../dist/landmarks.js';
import {expressway,deckHeight,bypassHit,junctions} from '../dist/gateway.js';
import {onField} from '../dist/field.js';

const scene=new Scene(),plan=streetPlan();
const streets=[...roads,...lanes].filter(r=>r!==span);
before(async()=>{
  const original=globalThis.fetch;
  globalThis.fetch=async url=>new Response(await readFile(url));
  try{await createTerrain(scene).ready}finally{globalThis.fetch=original}
  for(const road of streets)plan.survey(road,roadCurve(road));
});

test('both verges stay dry and the roadbed limits sustained grades through forks and hillside cuts',()=>{
  for(const line of [...streets,expressway]){
    const curve=roadCurve(line),length=curve.getLength(),n=Math.ceil(length/3);
    const track=tracks.includes(line),motorway=line===expressway;
    const radius=track?2.6:motorway?12.5:roads.includes(line)?9.63:4.63;
    const height=motorway?(x,z)=>deckHeight(x,z,ground):ground;
    const samples=[];
    for(let i=0;i<=n;i++){
      const {x,z}=curve.getPointAt(i/n),t=curve.getTangentAt(i/n);
      const a=height(x+t.z*radius,z-t.x*radius),b=height(x-t.z*radius,z+t.x*radius);
      assert.ok(Math.min(a,b)>0,'submerged road at '+[x,z]);
      assert.ok(Math.abs(a-b)/(2*radius)<.152,'tilted shoulder at '+[x,z]);
      samples.push(height(x,z));
      if(i>=8){
        const grade=Math.abs(samples[i]-samples[i-8])/(8*length/n);
        assert.ok(grade<(track?.155:motorway?.07:.135),'grade '+grade+' at '+[x,z]);
      }
    }
  }
});

test('street tiles and multi-way junctions have continuous pavement without duplicate patches',()=>{
  const bins=new Map(),faces=[];
  function overlaps(x,z){
    const bin=bins.get(Math.floor(x/24)*65536+Math.floor(z/24))||[];
    return bin.filter(poly=>poly.every(([a,b],i)=>{
      const [u,v]=poly[(i+1)%poly.length];
      return (v-b)*(x-a)-(u-a)*(z-b)>=-1e-8;
    })).length;
  }
  const centre=poly=>poly.reduce(([u,v],[x,z])=>[u+x/poly.length,v+z/poly.length],[0,0]);
  plan.emit(poly=>{
    faces.push(poly);
    const xs=poly.map(p=>p[0]/24),zs=poly.map(p=>p[1]/24);
    for(let i=Math.floor(Math.min(...xs));i<=Math.max(...xs);i++){
      for(let j=Math.floor(Math.min(...zs));j<=Math.max(...zs);j++){
        const id=i*65536+j;
        if(!bins.has(id))bins.set(id,[]);
        bins.get(id).push(poly);
      }
    }
  });
  for(const poly of faces)assert.equal(overlaps(...centre(poly)),1);
  for(const {quad} of plan.tiles){
    const [x,z]=centre(quad);
    assert.ok(overlaps(x,z)>0&&!onField(x,z));
  }
  for(const [x,z,dx,dz] of junctions){
    assert.equal(overlaps(x-dz*.1,z+dx*.1),1,'missing asphalt inside the mouth');
    assert.equal(overlaps(x+dz*.1,z-dx*.1),0,'road under the merging lane');
  }
});

test('Skala Bridge approaches match both deck edges and airport slip roads meet the traffic surface',()=>{
  for(const [i,road] of highways.slice(0,2).entries()){
    const approach=plan.tiles.filter(tile=>tile.road===road);
    const [x,z]=span[1-i],edges=i?approach[0].quad.slice(0,2):approach.at(-1).quad.slice(2);
    for(const [u,v] of edges){
      assert.ok(Math.abs(Math.hypot(u-x,v-z)-12.45)<1e-6);
      assert.ok(Math.abs((u-x)*1500+(v-z)*1100)<1e-5);
      assert.equal(ground(u,v),i?119:124);
    }
  }
  const {position:p,surface}=scene.getObjectByName('Airport bypass · houses').geometry.attributes;
  const tips=new Set();
  for(let i=0;i<p.count;i++){
    const x=p.getX(i),y=p.getY(i),z=p.getZ(i),kind=surface.getZ(i);
    if(!((kind>=6&&kind<6.5)||(kind>5.3&&kind<5.5&&Math.abs(z-120)>205)))continue;
    if(kind<6)tips.add((x<2930?1:2)+(z<120?0:2));
    assert.ok(Math.abs(y-deckHeight(x,z,ground))<.002);
  }
  assert.equal(tips.size,4);
  const aircraft={ground,forward:new Vector3(1,0,0),right:new Vector3(0,0,1),pos:new Vector3(2930,39,120)};
  assert.equal(bypassHit(aircraft),false);
  aircraft.pos.y=deckHeight(2930,120,ground);
  assert.equal(bypassHit(aircraft),true);
});
