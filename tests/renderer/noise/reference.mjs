// Original direct evaluation for the noise benchmark. Compare every byte
// with the row-interpolated and bounded-cell generator shipped in F-16 Fighting Falcon.
const clamp=n=>Math.max(0,Math.min(1,n));
export function reference(){
  // Two independently seeded, periodic 3D fractal noise fields in one lookup.
  const N=64,s=N*N*N,vox=new Uint8Array(s*4);
  let seed=31281932;const rand=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
  for(let channel=0;channel<2;channel++){
    const f=new Float32Array(s);
    for(let octave=0;octave<5;octave++){
      const n=4<<octave,mask=n-1;
      const grid=Float32Array.from({length:n*n*n},()=>rand());
      const t=new Float32Array(N),a=[],b=[];
      for(let x=0;x<N;x++){
        let k=x*n/N,i=Math.floor(k);k-=i;t[x]=k*k*(3-2*k);
        a[x]=i;b[x]=(i+1)&mask;
      }
      const gain=channel===0?[.5,.26,.135,.07,.035][octave]:[.38,.26,.18,.11,.07][octave];
      let idx=0;
      for(let z=0;z<N;z++)for(let y=0;y<N;y++){
        const s0=n*(a[y]+n*a[z]),s1=n*(b[y]+n*a[z]),s2=n*(a[y]+n*b[z]),s3=n*(b[y]+n*b[z]);
        for(let x=0;x<N;x++,idx++){
          let i=a[x],j=b[x],k=t[x],l=1-k;
          f[idx]+=gain*((1-t[z])*((1-t[y])*(grid[s0+i]*l+grid[s0+j]*k)+t[y]*(grid[s1+i]*l+grid[s1+j]*k))+t[z]*((1-t[y])*(grid[s2+i]*l+grid[s2+j]*k)+t[y]*(grid[s3+i]*l+grid[s3+j]*k)));
        }
      }
    }
    for(let i=0;i<s;i++)vox[4*i+channel]=clamp((f[i]-.5)*1.25+.5)*255;
  }
  // Two cellular bands give cumulus clouds convex tops with scalloped edges.
  // Bake toroidal distances once. Adjacent cells across the volume boundary
  // use exactly the same features, even when the wind spans several tiles.
  for(const cells of [8,16]){
    const mask=cells-1,grid=Float32Array.from({length:cells**3*3},()=>.08+.84*rand());
    const channel=cells===8?2:3;
    let idx=channel;
    for(let z=0;z<N;z++)for(let y=0;y<N;y++)for(let x=0;x<N;x++,idx+=4){
      const u=x*cells/N,v=y*cells/N,w=z*cells/N;
      let d=1;
      for(let k=(w|0)-1;k<=(w|0)+1;k++)for(let j=(v|0)-1;j<=(v|0)+1;j++)for(let i=(u|0)-1;i<=(u|0)+1;i++){
        const id=((i&mask)+cells*((j&mask)+cells*(k&mask)))*3;
        const a=i+grid[id]-u,b=j+grid[id+1]-v,c=k+grid[id+2]-w;
        d=Math.min(d,a*a+b*b+c*c);
      }
      vox[idx]=255*(1-Math.sqrt(d));
    }
  }
  return vox;
}
