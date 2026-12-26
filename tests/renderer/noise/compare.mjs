// node tests/renderer/noise/compare.mjs
// No network or generated files. Fresh workers isolate first-call JIT cost.
import {Worker,isMainThread,parentPort,workerData} from 'node:worker_threads';
if(!isMainThread){
  const generate=workerData==='reference'
    ? (await import('./reference.mjs')).reference
    : (await import('../../../dist/cloud-noise.js')).voxels;
  const start=performance.now(),result=generate(),ms=performance.now()-start;
  const data=result.image?.data??result;
  parentPort.postMessage({ms,data},[data.buffer]);
}else{
  const {volume,blendWeather,observerWeather,sampleCloud,weather}=await import('../../../dist/atmosphere.js');
  const {reference}=await import('./reference.mjs');
  const {crc32,gzipSync,gunzipSync}=await import('node:zlib');
  const {default:assert}=await import('node:assert/strict');
  const texture=volume(),expected=texture.image.data;
  assert.equal(crc32(expected),0x18e401c3,'production texture has changed since capture');
  const median=xs=>+xs.sort((a,b)=>a-b)[xs.length>>1].toFixed(3);
  function firstCall(mode){
    return new Promise((resolve,reject)=>{
      const start=performance.now(),worker=new Worker(new URL(import.meta.url),{workerData:mode});
      worker.once('error',reject);
      worker.once('message',({ms,data})=>resolve({ms,data,total:performance.now()-start}));
    });
  }
  const methods={reference,production:()=>volume().image.data},stats={};
  for(const key in methods)stats[key]={coldMs:[],workerTotalMs:[],warmMs:[]};
  for(let i=0;i<7;i++){
    const order=Object.keys(methods);
    if(i%2===1)order.reverse();
    for(const key of order){
      const {ms,data,total}=await firstCall(key);
      assert.deepEqual(data,expected);
      stats[key].coldMs.push(ms);
      stats[key].workerTotalMs.push(total);
    }
  }
  for(let i=0;i<10;i++)for(const [key,run] of Object.entries(methods)){
    const start=performance.now(),data=run(),ms=performance.now()-start;
    assert.deepEqual(data,expected);
    if(i>=3)stats[key].warmMs.push(ms);
  }
  for(const timings of Object.values(stats))for(const key in timings)timings[key]=median(timings[key]);
  console.table(stats);

  // Compare shipping RGBA verbatim and reversible channel-separated, 2-axis
  // delta coding. Decode times assume the bytes are already in memory.
  for(const delta of [false,true]){
    const b=new Uint8Array(expected.length);
    const at=i=>(i>>>2)+(i&3)*64**3;
    const predict=(a,i)=>(a[i-4]||0)+(a[i-256]||0)-(a[i-260]||0);
    if(delta)for(let i=0;i<b.length;i++)b[at(i)]=expected[i]-predict(expected,i);
    else b.set(expected);
    const packed=gzipSync(b,{level:9}),times=[];
    for(let trial=0;trial<9;trial++){
      const start=performance.now(),raw=gunzipSync(packed);
      const decoded=delta?new Uint8Array(raw.length):raw;
      if(delta)for(let i=0;i<decoded.length;i++)decoded[i]=raw[at(i)]+predict(decoded,i);
      times.push(performance.now()-start);
      assert.ok(Buffer.from(expected.buffer).equals(decoded));
    }
    console.log(delta?'Delta + gzip':'Gzip',packed.length,'bytes, decode ms',median(times));
  }

  // Camera climbs through the layer. Include one light probe per frame,
  // even above the layer where the renderer normally skips it.
  for(let id=0;id<5;id++){
    const w=weather(id),f={pos:{x:0,y:0,z:0},time:0},times=[];
    let checksum=0;
    for(let trial=0;trial<10;trial++){
      const start=performance.now();
      for(let i=0;i<20000;i++){
        f.time=i/60;f.pos.x=i*2.2;f.pos.y=1000+i%3200;f.pos.z=5000-i*3.1;
        blendWeather(w,id,1/60,f,texture);
        checksum+=observerWeather(w,f.pos.y).cloud+sampleCloud(texture,f.pos.x,w.base+460,f.pos.z,f.time,w);
      }
      if(trial>=3)times.push((performance.now()-start)/20);
    }
    assert.ok(checksum>0);
    console.log(w.name,'µs/frame',median(times));
  }
}
