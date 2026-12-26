// Inspect the submitted scene, without a graphics context or draw calls.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from '../dist/three.module.js';
import {terrainGrid} from '../dist/terrain.js';
import {targetingCamera} from '../dist/sensor.js';

function fixture(){
  const scene=new T.Scene(),land=new T.Mesh(terrainGrid(1),new T.ShaderMaterial());
  land.name='Haldor Range';land.frustumCulled=false;
  const target=new T.Mesh(),boat=new T.Mesh(),water=new T.Mesh();
  water.name='Open water';target.name='Kestrel range drone';boat.name='Passenger ferry';
  scene.add(land,water,target,boat);
  const state={calls:0};
  const renderer={
    getClearColor(){},setClearColor(){},clear(){},
    setRenderTarget(rt){state.target=rt},
    render(scene,cam){state.calls++;state.inspect(scene,cam)}
  };
  const camera=targetingCamera(renderer,scene);
  const f={time:1,pos:new T.Vector3(0,185,0),up:new T.Vector3(0,1,0)};
  const m={sensor:new T.Vector3(0,182,-700),id:5,aim:.3};
  const take=(visible=true)=>camera.take(f,m,{haze:0},0,2,visible);
  return {scene,state,f,m,take,land,water,target,boat};
}

test('the scope shares landscape data without repacking the pilot’s index',()=>{
  const {scene,state,f,m,take,land,water,target,boat}=fixture();
  const grid=land.geometry,material=land.material,main=new T.PerspectiveCamera(46,1.8,1,72000);
  main.rotation.y=1.17;main.updateMatrixWorld();grid.selectView(main);
  const count=grid.drawRange.count,version=grid.index.version;
  let resident;
  state.inspect=(root,cam)=>{
    const patch=root.getObjectByName('Scope terrain'),g=patch.geometry;
    assert.ok(!land.visible&&patch.visible&&cam.layers.test(patch.layers)&&!main.layers.test(patch.layers));
    for(const obj of [boat,target])assert.ok(obj.visible&&cam.layers.test(obj.layers));
    assert.equal(g.attributes.position,grid.attributes.position);
    assert.equal(g.index.array,grid.sectors.source);
    assert.equal(patch.material[0],material);
    if(resident)assert.equal(resident,g.index);
    resident=g.index;
    for(const group of g.groups)assert.ok(group.start>=0&&group.start+group.count<=g.index.count);
    assert.ok(g.groups[0].count>0);
    if(f.time===1){
      assert.ok(g.groups.some(group=>group.start===grid.sectors.starts[0]));
      assert.ok(g.groups.some(group=>group.start===grid.sectors.starts.at(-2)));
    }
  };
  for(const [x,y,z] of [[0,182,-700],[790,312,52],[0,0,.1],[-541,208,421]]){
    m.sensor.set(x,y,z);take();take();f.time++;
    assert.ok(land.visible&&water.visible);
    assert.equal(land.geometry,grid);assert.equal(land.material,material);
    assert.equal(grid.index.version,version);assert.equal(grid.drawRange.count,count);
  }
  assert.equal(state.calls,4);take(false);assert.equal(state.calls,4);assert.equal(m.scope,null);
  assert.equal(scene.getObjectByName('Scope terrain').geometry.index.version,0);
});

test('sensor-only culling restores visibility and render target on a failed exposure',()=>{
  const {state,m,take,land,water}=fixture();
  m.sensor.set(0,450,-700);
  state.inspect=()=>{
    assert.ok(!land.visible&&!water.visible);
    throw Error('interrupted exposure');
  };
  assert.throws(()=>take(),/interrupted exposure/);
  assert.ok(land.visible&&water.visible);
  assert.equal(state.target,null);
});
