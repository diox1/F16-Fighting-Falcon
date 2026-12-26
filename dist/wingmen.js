import * as T from './three.module.js';
import {parkingReference,simplify} from './parking.js';

// Nine other pilots plus 25 interceptors. Reuse the same four batches
// across matches, even if the entire formation shares a detail level.
const capacity=9+25;
function batch(scene,name,geometry,material){
  const mesh=new T.InstancedMesh(geometry,material,capacity);
  mesh.name=name;mesh.count=0;mesh.visible=false;
  mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
  // Updating an old aggregate bounding sphere can hide an entire flight
  // after a respawn. Keep the same instances visible to the sensor camera.
  mesh.frustumCulled=false;
  scene.add(mesh);
  return mesh;
}

function build(scene,jet){
  const model=(parkingReference(jet)??jet.group).clone(true);
  model.position.set(0,0,0);model.quaternion.identity();model.visible=true;
  const paint=new T.MeshStandardMaterial({vertexColors:true,roughness:.49,metalness:.22,side:T.DoubleSide});
  // Multiplayer uses the dogfight preset without the two drop tanks.
  model.traverse(o=>{
    if(o.name==='afterburner'||o.isSprite||o.name.endsWith('drop tank'))o.visible=false;
  });
  const gear=batch(scene,'Remote aircraft · gear down',simplify(model,.18),paint);
  model.traverse(o=>{
    if(/^(landing gear wells|nose well door|nose gear|main gear |gear door )/.test(o.name))o.visible=false;
    if(o.name.startsWith('flaperon '))o.quaternion.identity();
  });
  const close=batch(scene,'Remote aircraft',simplify(model,.145),paint);
  const far=batch(scene,'Distant aircraft',simplify(model,.53),paint);
  // A tapered luminous core behind the nozzle, fading toward the tail.
  const flame=new T.CylinderGeometry(.04,.435,1,10,2);
  const colors=[];
  for(let i=0;i<flame.attributes.position.count;i++){
    const u=flame.attributes.position.getY(i)+.5;
    colors.push(1,.68-.49*u,.41-.31*u,.85*(1-u)**2);
  }
  flame.setAttribute('color',new T.Float32BufferAttribute(colors,4));
  flame.rotateX(Math.PI/2).translate(0,0,.5);
  const heat=batch(scene,'Remote afterburners',flame,new T.MeshBasicMaterial({
    vertexColors:true,transparent:true,depthWrite:false,blending:T.AdditiveBlending
  }));
  return {close,far,gear,heat,all:[close,far,gear,heat]};
}

export function createTrafficLayer(scene,jet){
  const pos=new T.Vector3(),rot=new T.Quaternion(),scale=new T.Vector3(),matrix=new T.Matrix4();
  const blue=new T.Color(.82,.92,1),red=new T.Color(1,.85,.78);
  let fleet,frustum,bounds,sight;
  return (f,m,dt,camera)=>{
    if(fleet)for(const mesh of fleet.all){mesh.count=0;mesh.visible=false}
    const actors=m?.networkFrame?.actors;
    if(!actors?.length||m.playerId==null)return;
    let count=0,prepared=false,spread=0;
    // sample() already interpolates the shortest rotation and snaps across
    // life changes. No additional smoothing or per-pilot history is needed.
    for(const actor of actors){
      if(!actor.alive||actor.id===m.playerId)continue;
      pos.fromArray(actor.pos);
      const distance=pos.distanceToSquared(camera.position);
      if(distance>20000**2)continue;
      if(!prepared){
        // Include the full airframe and extended exhaust at the view edges.
        bounds??=new T.Sphere(pos,12);
        frustum??=new T.Frustum();
        frustum.setFromProjectionMatrix(matrix.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse));
        if(m.sensor){
          sight??=new T.Vector3();
          sight.subVectors(m.sensor,f.pos);
          // Allow the full zoomed-out diagonal of the 54 m air scope.
          spread=110/Math.max(1,sight.length());
          sight.normalize();
        }
        prepared=true;
      }
      if(!frustum.intersectsSphere(bounds)){
        // The targeting camera can look away from the main view. Keep
        // anything in its cone, including wingmen crossing the sightline.
        if(!m.sensor)continue;
        const along=scale.subVectors(pos,f.pos).dot(sight);
        if(along<0||scale.addScaledVector(sight,-along).lengthSq()>(15+spread*along)**2)continue;
      }
      if(count++>=capacity)break;
      fleet??=build(scene,jet);
      const mesh=distance>620**2?fleet.far:actor.gear>.5?fleet.gear:fleet.close;
      rot.fromArray(actor.rot).normalize();
      matrix.compose(pos,rot,scale.setScalar(1));
      mesh.setColorAt(mesh.count,actor.team==='red'?red:blue);
      mesh.setMatrixAt(mesh.count++,matrix);
      if(actor.burner>.04&&distance<2600**2){
        const b=actor.burner;
        pos.set(0,-.055,6.365).applyMatrix4(matrix);
        matrix.compose(pos,rot,scale.set(.58+.42*b,.58+.42*b,b*(3.8+.24*Math.sin((f.time??0)*25))));
        fleet.heat.setMatrixAt(fleet.heat.count++,matrix);
      }
    }
    if(fleet)for(const mesh of fleet.all)if(mesh.count){
      mesh.visible=true;mesh.instanceMatrix.needsUpdate=true;
      if(mesh.instanceColor)mesh.instanceColor.needsUpdate=true;
    }
  };
}
