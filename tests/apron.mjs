import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from '../dist/three.module.js';
import {airportContact,fieldSurface,fixtures,parked,rampService} from '../dist/field.js';
import {parking} from '../dist/parking.js';
import {resetWorld,strikeWorld} from '../dist/worldDamage.js';

test('service vehicles sit on the apron, clear of parked jets and taxi turns',()=>{
  for(const {bounds,stand} of rampService){
    const [x,z,w,d]=bounds;
    assert.ok(parked.includes(stand));
    assert.equal(fieldSurface(2000+x,z),'pavement');
    for(const other of fixtures){
      if(other===bounds)continue;
      assert.ok(Math.abs(other[0]-x)>(w+other[2])/2||Math.abs(other[1]-z)>(d+other[3])/2);
    }
    const pose={pos:new T.Vector3(2000+x,36.92,z),forward:new T.Vector3(-1,0,0),right:new T.Vector3(0,0,-1)};
    assert.ok(airportContact(pose));
    pose.pos.x=2224;
    assert.ok(!airportContact(pose));
  }
});

test('cold ramp jets retain their kit when changing detail or rewinding a strike',t=>{
  const scene=new T.Scene(),cam=new T.PerspectiveCamera(),group=new T.Group();
  const geom=new T.BoxGeometry(2,2,2);
  geom.setAttribute('color',new T.Float32BufferAttribute(new Float32Array(3*geom.attributes.position.count).fill(.5),3));
  const body=new T.Mesh(geom,new T.MeshBasicMaterial());
  for(const name of ['shell','pilot head','afterburner','left drop tank','right wingtip missile']){
    const child=new T.Group();child.name=name;child.add(body.clone());group.add(child);
  }
  const draw=parking(scene,{group,update(){}});
  t.after(()=>{resetWorld();draw.dispose()});
  const line=scene.getObjectByName('Apron flight line shadows');
  const sun=new T.Vector3(.1,.9,.2);
  const inspect=(role,t=0,range=22)=>{
    const {stand}=rampService.find(s=>s.role===role);
    cam.position.set(2284-range,41,stand);
    draw(cam,2,t,{sun,storm:.1});
    const holder=scene.children.find(o=>o.position.z===stand);
    const names=[];
    holder.traverseVisible(o=>names.push(o.name));
    return {holder,names};
  };
  const clean=inspect('tow');
  assert.ok(clean.names.includes('shell'));
  assert.ok(!clean.names.some(n=>n.includes('pilot')||n.includes('missile')||n.includes('tank')||n==='afterburner'));
  assert.ok(!clean.names.includes('Wheel chocks'));
  const fueled=inspect('fuel');
  assert.ok(fueled.names.includes('left drop tank')&&fueled.names.includes('right wingtip missile'));
  assert.ok(fueled.names.includes('Wheel chocks'));
  assert.ok(line.material.uniforms.sun.value.equals(sun));
  const farFuel=inspect('fuel',0,750).holder.children[2].geometry;
  const farTow=inspect('tow',0,750).holder.children[2].geometry;
  assert.equal(farFuel.index,farTow.index);
  assert.ok(farTow.drawRange.count<farFuel.index.count);
  inspect('fuel');
  const count=line.count;
  assert.equal(strikeWorld(fueled.holder.position,1,2,'missile'),1);
  const wreck=inspect('fuel',3);
  assert.ok(wreck.names.includes('Parked jet wreck')&&!wreck.names.includes('Wheel chocks'));
  assert.equal(line.count,count-1);
  assert.ok(inspect('fuel',1).names.includes('Wheel chocks'));
  assert.equal(line.count,count);
  assert.ok(group.getObjectByName('pilot head').visible);
});
