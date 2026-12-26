// Exact 64³ volume generator for the browser and Node, with no dependencies.
export function voxels(){
  const N=64,count=N**3,rgba=new Uint8Array(count*4);
  let seed=31281932;
  function lattice(size,lo=0,gain=1){
    const values=new Float32Array(size);
    for(let i=0;i<size;i++){
      seed=Math.imul(seed,1664525)+1013904223>>>0;
      values[i]=lo+gain*(seed/4294967296);
    }
    return values;
  }

  // Interpolate a strip of lattice points in y,z first. Every x sample
  // uses the two neighbours from that same strip. All weights are dyadic.
  const f=new Float32Array(count),row=new Float64Array(N+1);
  for(const [channel,gains] of [[0,[.5,.26,.135,.07,.035]],[1,[.38,.26,.18,.11,.07]]]){
    f.fill(0);
    for(let octave=0;octave<5;octave++){
      const n=4<<octave,gain=gains[octave],grid=lattice(n**3);
      accumulate(n,gain,grid);
    }
    for(let i=0;i<count;i++)rgba[i*4+channel]=Math.min(1,Math.max(0,(f[i]-.5)*1.25+.5))*255;
  }

  // A site can only affect voxels within one cell. Visit its own sphere
  // of influence and wrap output indices for a seamless 3D periodic field.
  const nearest=new Float64Array(count);
  for(const cells of [8,16]){
    const size=N/cells,r2=size*size,grid=lattice(cells**3*3,.08,.84);
    cellular(cells,size,r2,grid);
  }

  function accumulate(n,gain,grid){
    if(n===N){
      // The finest octave already lines up with the output voxels.
      for(let i=0;i<count;i++)f[i]+=gain*grid[i];
      return;
    }
    const step=N/n,weight=new Float64Array(step);
    for(let k=0;k<step;k++){
      const t=k/step;
      weight[k]=t*t*(3-2*t);
    }
    let out=0;
    for(let z=0;z<N;z++)for(let y=0;y<N;y++){
      const y0=(y/step)|0,z0=(z/step)|0,y1=(y0+1)%n,z1=(z0+1)%n;
      const a=n*(y0+n*z0),b=n*(y1+n*z0),c=n*(y0+n*z1),d=n*(y1+n*z1);
      const ty=weight[y%step],tz=weight[z%step];
      for(let i=0;i<n;i++)row[i]=(1-tz)*((1-ty)*grid[a+i]+ty*grid[b+i])+tz*((1-ty)*grid[c+i]+ty*grid[d+i]);
      row[n]=row[0];
      for(let i=0;i<n;i++){
        const low=row[i],delta=row[i+1]-low;
        for(let k=0;k<step;k++)f[out++]+=gain*(low+delta*weight[k]);
      }
    }
  }
  function cellular(cells,size,r2,grid){
    nearest.fill(r2);
    let site=0;
    for(let z=0;z<cells;z++)for(let y=0;y<cells;y++)for(let x=0;x<cells;x++){
      const px=(x+grid[site++])*size,py=(y+grid[site++])*size,pz=(z+grid[site++])*size;
      const x0=Math.floor(px),y0=Math.floor(py),z0=Math.floor(pz);
      for(let k=z0-size+1;k<=z0+size;k++){
        const dz=pz-k,zz=dz*dz;
        for(let j=y0-size+1;j<=y0+size;j++){
          const dy=py-j,yy=dy*dy;
          if(yy+zz>=r2)continue;
          const offset=((k&63)<<12)+((j&63)<<6);
          for(let i=x0-size+1;i<=x0+size;i++){
            const dx=px-i,id=offset+(i&63);
            nearest[id]=Math.min(nearest[id],dx*dx+yy+zz);
          }
        }
      }
    }
    const ch=cells===8?2:3;
    for(let i=0;i<count;i++)rgba[i*4+ch]=255*(1-Math.sqrt(nearest[i])/size);
  }
  return rgba;
}
