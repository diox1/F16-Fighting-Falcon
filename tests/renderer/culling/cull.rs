// Each row is a world-space box plus the min/max squared visibility radius.
// -2 denotes a coarse cache-miss test, for which exact equality is accepted.
// The caller supplies contiguous, disjoint arrays sized for count rows.
#![no_std]
#[panic_handler]
fn panic(_: &core::panic::PanicInfo) -> ! { core::arch::wasm32::unreachable() }

#[repr(C)]
pub struct View { eye: [f64;3], planes: [[f64;4];6] }

#[unsafe(no_mangle)]
pub unsafe extern "C" fn cull(view: &View, rows: *const [f64;8], count: usize, out: *mut u32) -> usize {
    let [x,y,z]=view.eye;
    let mut hits=0;
    'next: for i in 0..count {
        let [lx,ly,lz,hx,hy,hz,near,far]=unsafe{*rows.add(i)};
        for &[a,b,c,d] in &view.planes {
            let px=if a>=0. {hx} else {lx};
            let py=if b>=0. {hy} else {ly};
            let pz=if c>=0. {hz} else {lz};
            if a*px+b*py+c*pz+d < 0. {continue 'next}
        }
        let dx=if x<lx {lx-x} else if x>hx {x-hx} else {0.};
        let dy=if y<ly {ly-y} else if y>hy {y-hy} else {0.};
        let dz=if z<lz {lz-z} else if z>hz {z-hz} else {0.};
        let r=dx*dx+dy*dy+dz*dz;
        if r>near && (r<far || (near== -2. && r==far)) {
            unsafe {out.add(hits).write(i as u32)};
            hits+=1;
        }
    }
    hits
}
