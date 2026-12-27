import test,{before} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {Scene,PerspectiveCamera,Raycaster,Vector3} from '../dist/three.module.js';
import {createAirport} from '../dist/airport.js';
import {createTerrain,ground} from '../dist/terrain.js';
import {Flight,clamp,RAD} from '../dist/flight.js';
import {locations,sortie,tick} from '../dist/missions.js';
import {crosswind as strip,crossPoint,alongCrosswind,acrossCrosswind,onCrosswind,onPrimary,
  airportContact,fieldSurface,crossTaxi,westTaxi,terminal,ticketHall,fireStation,
  warehouses,emergencyVehicles,gates,runwayNumber} from '../dist/field.js';

const scene=new Scene(),camera=new PerspectiveCamera();
const noop=()=>{};
let airport,field;
before(async()=>{
  const original=globalThis.fetch;
  globalThis.fetch=async url=>new Response(await readFile(url));
  try{await createTerrain(scene).ready}finally{globalThis.fetch=original}
  // Build the production geometry and light attributes without rasterising
  // the generated canvas textures. Visual checks use scenes.html.
  const ctx=new Proxy({},{get:(obj,key)=>obj[key]??noop});
  const document=globalThis.document;
  globalThis.document={createElement:()=>({getContext:()=>ctx})};
  try{airport=createAirport(scene)}finally{globalThis.document=document}
  field=scene.getObjectByName('North Coast Airfield');
  field.updateMatrixWorld(true);
});
function at(u,s,h=36.92){
  const [x,z]=crossPoint(u,s);
  return [strip.x+x,h,z];
}

test('runway 11 / 29 stays level into both shoulders and through the shared crossing',()=>{
  const surfaces=field.children.filter(o=>o.material.uniforms.pattern);
  const ray=new Raycaster(new Vector3(),new Vector3(0,-1,0));
  for(let s=-1150;s<=1150;s+=5)for(const u of [-32,-20,0,20,32]){
    const [x,,z]=at(u,s);
    assert.ok(onCrosswind(x,z));
    assert.equal(ground(x,z),35);
    assert.equal(fieldSurface(x,z),'runway');
    assert.ok(Math.abs(alongCrosswind(x,z)-s)<1e-6&&Math.abs(acrossCrosswind(x,z)-u)<1e-6);
    if(Math.abs(u)===32||Math.abs(s)===1150)continue;
    ray.ray.origin.set(x,60,z);
    const hits=ray.intersectObjects(surfaces,false);
    const names=new Set(hits.map(hit=>hit.object.name));
    assert.deepEqual([...names],[onPrimary(x,z)?'Runway 36 / 18':'Runway 11 / 29']);
    assert.ok(Math.abs(hits[0].point.y-35.07)<1e-5);
  }
  for(const hdg of [110,290,180,360]){
    const forward={x:Math.sin(hdg*RAD),z:-Math.cos(hdg*RAD)};
    assert.equal(runwayNumber(strip.x,strip.z,forward),hdg/10);
  }
});

test('both crosswind approaches have thresholds, glide indications and uninterrupted main runway lights',()=>{
  const lights=field.getObjectByName('Airfield lights');
  const {position,params}=lights.geometry.attributes;
  const uniforms=lights.material.uniforms;
  for(const side of [-1,1]){
    let threshold=0,glide=0,approach=0;
    for(let i=0;i<position.count;i++){
      const kind=params.getY(i),s=params.getZ(i);
      if(params.getW(i)!==strip.half||side*s<=0)continue;
      assert.ok(Math.abs(position.getX(i))>39,'no fixtures on the primary strip');
      if(kind===2)threshold++;
      if(kind>=5&&kind<=8)glide++;
      if(kind>10)approach++;
    }
    assert.ok(threshold>=18&&glide===4&&approach===8);
    camera.position.set(...at(0,side*1300,36.92+430*Math.tan(3*RAD)));
    airport.update(camera,0,{});
    assert.equal(uniforms.crossDirection.value,side);
    assert.ok(Math.abs(uniforms.crossGlide.value-3)<1e-6);
  }
  for(const side of [-1,1]){
    const glide=[];
    let touchdown=0,thresholdFlash=0;
    for(let i=0;i<position.count;i++){
      const kind=params.getY(i);
      if(params.getW(i)!==1600||side*params.getZ(i)<=0)continue;
      if(kind>=5&&kind<=8){
        assert.equal(position.getX(i)*side,-83+8.5*(kind-5));
        glide.push(kind);
      }
      if(kind===9){
        assert.ok(Math.abs(acrossCrosswind(position.getX(i)+2000,position.getZ(i)))>strip.width/2);
        touchdown++;
      }
      if(kind===10)thresholdFlash++;
    }
    assert.deepEqual(glide,[5,6,7,8]);
    assert.ok(touchdown>=60);
    assert.equal(thresholdFlash,2);
    for(const slope of [2.3,3,3.7]){
      camera.position.set(2000,36.92+1000*Math.tan(slope*RAD),2320*side);
      airport.update(camera,1,{});
      assert.equal(uniforms.direction.value,side);
      assert.ok(Math.abs(uniforms.glide.value-slope)<1e-6);
    }
  }
});

for(const side of [-1,1]){
  const hdg=side<0?110:290,name='Runway '+hdg/10;
  test(name+' supports a full-length roll without bumps or grass drag',()=>{
    const f=new Flight({pos:at(0,side*1080),speed:92,grounded:true,hdg,gear:1,throttle:.3},ground,noop);
    for(let i=0;i<40*120&&side*alongCrosswind(f.pos.x,f.pos.z)>-1050;i++){
      f.step(1/120,{},false);
      assert.ok(f.grounded&&!f.failure&&!f.roughness&&f.surface==='runway'&&f.pos.y===36.92);
    }
    assert.ok(f.distance>=2130);
  });
  test(name+' handles touchdown and braking but cannot complete the runway 36 mission',()=>{
    const f=new Flight({pos:at(0,side*1300,36.92+.0524*430),speed:84,hdg,gear:1,pitch:-3,throttle:.272},ground,noop);
    for(let i=0;i<20*120&&f.speed>=2&&!f.failure;i++)
      f.step(1/120,f.grounded?{brake:1,throttle:-1}:{},false);
    assert.ok(!f.failure&&f.grounded&&f.speed<2&&f.surface==='runway',f.failure);
    assert.equal(f.landingRunway,hdg/10);
    const m=sortie(4);
    tick(f,m,1/120,noop,noop,ground);
    assert.ok(!m.done);
    assert.match(f.failure,/runway 36/);
  });
  test(name+' free flight departure clears the terrain on the published course',()=>{
    const start=locations.find(s=>s.name===name).start;
    const f=new Flight(start,ground,noop);
    assert.equal(start.hdg,hdg);
    for(let i=0;i<30*120&&!f.failure;i++){
      if(!f.grounded&&f.gearTarget)f.toggleGear();
      const yaw=hdg===110&&f.alt>70?clamp(Math.sin(Math.PI-f.heading)*3,-1,1):0;
      const pitch=f.grounded?(f.ias>=145?1:0):clamp((15*RAD-f.elevation)*3.8,-1,1);
      f.step(1/120,{burner:1,yaw,pitch},true);
    }
    assert.ok(!f.failure&&!f.grounded&&f.agl>500,f.failure);
  });
}

test('the crosswind returns and west taxi lanes clear the structures and reach a paved surface',()=>{
  for(const path of [...crossTaxi,...westTaxi])for(let i=1;i<path.length;i++){
    const [a,b]=path[i-1],[c,d]=path[i];
    const f=new Flight({pos:[2000+a,36.92,b],grounded:true,speed:0,gear:1,
      hdg:Math.atan2(c-a,b-d)/RAD,throttle:0},ground,noop);
    const n=Math.ceil(Math.hypot(c-a,d-b)/4);
    for(let j=0;j<=n;j++){
      const x=2000+a+(c-a)*j/n,z=b+(d-b)*j/n;
      f.pos.set(x,36.92,z);
      assert.equal(ground(x,z),35);
      assert.notEqual(fieldSurface(x,z),'grass');
      assert.ok(!airportContact(f));
    }
  }
  for(const [x,z] of [terminal,ticketHall,fireStation,...warehouses,...emergencyVehicles,...gates.map(z=>[-310,z])]){
    const f=new Flight({pos:[2000+x,36.92,z],grounded:true,speed:0,gear:1,throttle:0},ground,noop);
    assert.ok(airportContact(f));
    f.pos.y=72;
    assert.ok(!airportContact(f));
  }
});

test('the passenger terminal has a high roof ridge and lower eaves',()=>{
  const [x,z]=terminal;
  const f=new Flight({pos:[2000+x,51.5,z],speed:90,throttle:.3},ground,noop);
  assert.ok(airportContact(f));
  f.pos.x+=34;
  assert.ok(!airportContact(f));
  f.pos.y=46;
  assert.ok(airportContact(f));
});
