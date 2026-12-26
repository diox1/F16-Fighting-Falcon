// Same double precision, ordered indices, early-outs and squared distances
// as cull.rs. Both read packed typed arrays and write into a reused buffer.
function cull(view,rows,out){
  const x=view[0],y=view[1],z=view[2];
  let hits=0;
  next: for(let i=0;i<rows.length;i+=8){
    const lx=rows[i],ly=rows[i+1],lz=rows[i+2],hx=rows[i+3],hy=rows[i+4],hz=rows[i+5];
    for(let p=3;p<27;p+=4){
      const a=view[p],b=view[p+1],c=view[p+2];
      const px=a>=0?hx:lx,py=b>=0?hy:ly,pz=c>=0?hz:lz;
      if(a*px+b*py+c*pz+view[p+3]<0)continue next;
    }
    const dx=x<lx?lx-x:x>hx?x-hx:0;
    const dy=y<ly?ly-y:y>hy?y-hy:0;
    const dz=z<lz?lz-z:z>hz?z-hz:0;
    const r=dx*dx+dy*dy+dz*dz,near=rows[i+6],far=rows[i+7];
    if(r>near&&(r<far||near===-2&&r===far))out[hits++]=i>>>3;
  }
  return hits;
}

async function bytes(name){
  const url=new URL(name,import.meta.url);
  if(url.protocol==='file:')return (await import('node:fs/promises')).readFile(url);
  const res=await fetch(url);
  if(!res.ok)throw Error(name+' '+res.status);
  return res.arrayBuffer();
}
const round=x=>Math.round(x*1000)/1000;
const median=sorted=>(sorted[sorted.length/2-1]+sorted[sorted.length/2])/2;

async function measure(trace,module,blood,verifyOnly){
  const {quality,tiles,frames}=trace;
  const api=new WebAssembly.Instance(module).exports;
  api.__wasm_call_ctors?.();
  const {memory,cull:wasm}=api;
  if(wasm.length!==(blood?6:4))throw Error('Unexpected cull ABI');
  const capacity=Math.max(...frames.map(f=>f.ids.length));
  const base=memory.buffer.byteLength,output=base+capacity*8*8;
  const stream=output+capacity*4+(capacity%2)*4;
  let cursor=stream+capacity*8*8+27*8;
  for(const f of frames){
    f.view=Float64Array.from(f.camera);
    f.rows=new Float64Array(f.ids.length*8);
    for(let i=0;i<f.ids.length;i++)f.rows.set(tiles[f.ids[i]],i*8);
    f.ptr=cursor;
    cursor+=f.view.byteLength+f.rows.byteLength;
  }
  memory.grow(Math.ceil((cursor-base)/65536));
  const buf=memory.buffer,jsOut=new Uint32Array(capacity),wasmOut=new Uint32Array(buf,output,capacity);
  const streamView=new Float64Array(buf,stream,27),streamRows=new Float64Array(buf,stream+216,capacity*8);
  for(const f of frames){
    new Float64Array(buf,f.ptr,27).set(f.view);
    new Float64Array(buf,f.ptr+216,f.rows.length).set(f.rows);
  }
  const methods=[
    {name:'js',out:jsOut,run:f=>cull(f.view,f.rows,jsOut)},
    // Blood exports three checked slices, each as (address, element count).
    {name:'resident',out:wasmOut,run:blood?
      f=>wasm(f.ptr,27,f.ptr+216,f.rows.length,output,capacity):
      f=>wasm(f.ptr,f.ptr+216,f.ids.length,output)},
    {name:'copyIn',out:wasmOut,run:f=>{
      streamView.set(f.view);streamRows.set(f.rows);
      return blood?wasm(stream,27,stream+216,f.rows.length,output,capacity):
        wasm(stream,stream+216,f.ids.length,output);
    }}
  ];
  // The oracle is Three's actual intersectsBox + box.distanceToPoint,
  // collected during the production forest update. Verify order, not just count.
  function verify(){
    for(const m of methods)for(const f of frames){
      m.out.fill(0xffffffff);
      const n=m.run(f);
      if(n!==f.hits.length||f.hits.some((id,i)=>id!==m.out[i]))
        throw Error(quality+' '+m.name+' disagrees with capture on frame '+frames.indexOf(f));
    }
  }
  verify();
  let expected=0,total=0;
  for(const f of frames){
    total+=f.ids.length;
    expected+=f.hits.length+(f.hits[f.hits.length>>1]||0);
  }
  if(verifyOnly)return {quality,frames:frames.length,boxes:total,hits:frames.reduce((sum,f)=>sum+f.hits.length,0)};
  function time(method,reps){
    const {run,out}=method;
    let sum=0;
    const start=performance.now();
    for(let r=0;r<reps;r++)for(let i=0;i<frames.length;i++){
      const n=run(frames[i]);
      sum+=n+(n?out[n>>1]:0);
    }
    const elapsed=performance.now()-start;
    if(sum!==expected*reps)throw Error('Unstable output in '+method.name);
    return elapsed;
  }
  for(const m of methods){
    // Warm both JITs and calibrate each implementation independently so
    // one timer tick is small relative to a measured block.
    let reps=1;
    while(time(m,reps)<14)reps*=2;
    m.reps=reps;m.samples=[];
  }
  const orders=[[0,1,2],[1,2,0],[2,0,1],[0,2,1],[2,1,0],[1,0,2]];
  for(let r=0;r<12;r++){
    await new Promise(resolve=>setTimeout(resolve,0));
    for(const i of orders[r%6]){
      const m=methods[i];
      m.samples.push(time(m,m.reps)*1000/(m.reps*frames.length));
    }
  }
  verify();
  const result={quality,frames:frames.length,boxesPerFrame:round(total/frames.length),
    hitsPerFrame:round(frames.reduce((n,f)=>n+f.hits.length,0)/frames.length)};
  for(const m of methods){
    const s=m.samples.sort((a,b)=>a-b);
    result[m.name]={medianUs:round(median(s)),q1Us:round(median(s.slice(0,6))),q3Us:round(median(s.slice(6))),reps:m.reps};
  }
  return result;
}

export async function benchmark(progress=()=>{},{blood=false,verifyOnly=false}={}){
  const [wasm,raw]=await Promise.all([bytes(blood?'cull-blood.wasm':'cull.wasm'),bytes('traces.bin')]);
  const module=await WebAssembly.compile(wasm);
  const traces=await new Response(new Response(raw).body.pipeThrough(new DecompressionStream('gzip'))).json();
  const results=[];
  for(const trace of traces){
    progress((verifyOnly?'Checking ':'Checking and timing ')+trace.quality);
    results.push(await measure(trace,module,blood,verifyOnly));
  }
  return results;
}
