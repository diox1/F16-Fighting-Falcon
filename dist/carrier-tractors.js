// Deck service fleet. Positions and heights stay inside the tug obstacles
// in flight.js. The deck shader uses these same centers for contact shade.
const charcoal=0x1b2124, rubber=0x202224, glass=0x193342, metal=0x687581,
  silver=0xb1b9bb, red=0xaf3429, yellow=0xe1a234, ivory=0xd4d5ce;
const units=[
  [-29,-2,1,yellow,2],[-30,7,-1,ivory,3],[31,-82,1,yellow,5],[33,82,-1,ivory,7]
];
export const tractorPositions=units.map(([x,z])=>[x,z]);

export function addTractors(base,lamps,extra) {
  const b=extra?.b??base, l=extra?.l??lamps;
  for(const [x,z,d,c,id] of units) {
    const P=(u,y,v)=>[x+d*u,y,z+d*v];
    const box=(u,y,v,w,h,t,color)=>b.box(...P(u,y,v),w,h,t,color);
    const top=(u,v,w,t,color,y)=>b.rect(x+d*u,z+d*v,w,t,color,y);
    const side=(u,y,v,h,t,color)=>b.face(P(u,y,v),P(u,y,v+t),P(u,y+h,v+t),P(u,y+h,v),color);
    const end=(u,y,v,w,h,color,mesh=b)=>mesh.face(P(u,y,v),P(u+w,y,v),P(u+w,y+h,v),P(u,y+h,v),color);
    const shell=(u,y,v,w,t,r)=>[
      P(u-w+r,y,v-t),P(u+w-r,y,v-t),P(u+w,y,v-t+r),P(u+w,y,v+t-r),
      P(u+w-r,y,v+t),P(u-w+r,y,v+t),P(u-w,y,v+t-r),P(u-w,y,v-t+r)
    ];
    const cap=(mesh,a,q,color)=>{mesh.skin(a,q,color); mesh.cap(q,color)};

    // Deeply undercut chassis, fenders and sloped windscreen. The wheel
    // wells are naturally dark, with the hitch clear of the deck.
    base.box(...P(0,.49,0),1.85,.54,4.72,charcoal);
    cap(base,shell(0,.74,0,1.27,2.35,.19),shell(0,1.01,0,1.25,2.32,.17),c);
    const cab=(y,w,t)=>shell(-.48,y,-.85,w,t,.106);
    base.skin(cab(1.009,.643,.91),cab(1.76,.599,.73),glass);
    cap(base,cab(1.76,.69,.81),cab(1.87,.646,.765),c);
    // A lighter reflected band in the glazing, with a sunstrip and
    // individually framed corners. Interpolate along the actual rake.
    const pane=t=>cab(1.009+.751*t,.655-.044*t,.923-.18*t);
    b.skin(pane(.58),pane(.81),0x395769);
    b.skin(pane(.89),pane(.999),0x15242c);
    const a=cab(1.01,.664,.933),q=cab(1.766,.608,.752);
    for(let i=1;i<8;i+=2){
      const n=(i+1)%8;
      b.face(a[i],a[n],q[n],q[i],c);
    }
    for(const s of [-1,1]){
      const u=-.48+s*.664;
      b.face(P(u,1.02,-.59),P(u,1.02,-.54),P(u-s*.039,1.76,-.54),P(u-s*.039,1.76,-.59),charcoal);
      // External mirrors, rub rail, front clearance lights, grille and step.
      box(-.48+.7*s,1.49,-1.24,.22,.041,.056,charcoal);
      box(-.48+.827*s,1.51,-1.24,.111,.206,.09,metal);
      end(-.48+.827*s-.049,1.43,-1.188,.098,.16,0x64818d);
      side(1.271*s,.843,-2.11,.052,4.22,c===yellow?0xab651c:0xa04b28);
      box(1.041*s,.545,0,.31,.44,1.74,c);
      side(1.204*s,.382,-.80,.287,1.6,0x404949);
      for(let i=0;i<9;i++)side(1.217*s,.418,-.74+.095*i,.207,.04,rubber);
      side(1.22*s,.418,.284,.186,.432,ivory);
      side(1.23*s,.469,.35,.043,.264,charcoal);
      box(1.15*s,.265,.01,.29,.073,1.06,silver);
      for(let j=0;j<7;j++)top(1.245*s,-.435+.147*j,.1,.062,metal,.308);
      box(.795*s,.785,-2.359,.51,.266,.083,charcoal);
      end(.795*s-.165,.749,-2.408,.33,.145,0xffeab9,l);
      box(.795*s,.784,2.35,.433,.241,.084,charcoal);
      end(.795*s-.165,.718,2.399,.33,.147,red,l);
      for(const sign of [-1,1]) side(1.284*s,.89,sign*1.996-.069,.071,.138,sign===1?red:ivory);
    }
    // Windshield wiper, roof seams, work light and amber strobe.
    b.face(P(-.79,1.09,-1.768),P(-.742,1.09,-1.768),P(-.252,1.297,-1.719),P(-.296,1.297,-1.719),charcoal);
    b.face(P(-.769,1.227,-1.747),P(-.16,1.303,-1.731),P(-.16,1.333,-1.725),P(-.769,1.257,-1.74),charcoal);
    for(const u of [-.93,-.75,-.57])top(u,-.86,.033,1.32,0x88794c,1.879);
    b.post(...P(-.062,1.867,-.594),.139,.049,charcoal,.129,10);
    l.post(...P(-.062,1.916,-.594),.106,.149,0xff8d1b,.09,10);
    l.face(P(-.778,1.764,-1.669),P(-.165,1.764,-1.669),P(-.165,1.851,-1.631),P(-.778,1.851,-1.631),ivory);

    // Tread surface is continuous at long range. Near the aircraft,
    // chamfer the loaded shoulders and cut staggered sipes into both
    // halves. The split rim has a recessed dish and six visible studs.
    for(const s of [-1,1])for(const t of [-1,1]){
      const point=(u,r,i)=>{
        const a=Math.PI*i/8;
        return P(s*u,Math.max(0,.409+r*Math.cos(a)),t*1.524+r*Math.sin(a));
      };
      const ring=(u,r)=>Array.from({length:16},(_,i)=>point(u,r,i));
      const shoulder=ring(1.268,.419);
      cap(base,ring(.915,.419),shoulder,rubber);
      const cheek=ring(1.326,.356),flange=ring(1.32,.236),dish=ring(1.289,.178);
      b.skin(shoulder,cheek,0x292a29);
      b.skin(cheek,flange,0x15191b);
      cap(b,flange,dish,metal);
      b.skin(ring(1.329,.236),ring(1.332,.21),silver);
      b.cap(ring(1.338,.101),charcoal);
      for(let j=1;j<=6;j++){
        const theta=Math.PI*j/3;
        side(1.325*s,.409+.147*Math.cos(theta)-.018,t*1.524+.147*Math.sin(theta)-.018,.036,.036,ivory);
      }
      for(let i=2;i<=13;i++){
        // Interpolate on the tire facet so the grooves touch the
        // rubber even at glancing angles near the contact patch.
        const tread=(u,j)=>{
          const p=point(u,.422,i),q=point(u,.422,i+1);
          return p.map((n,k)=>n+(q[k]-n)*j);
        };
        b.face(tread(.92,.14),tread(1.097,.38),tread(1.097,.56),tread(.92,.32),0x111619);
        b.face(tread(1.115,.37),tread(1.266,.15),tread(1.266,.33),tread(1.115,.55),0x111619);
      }
      // Formed steel mudguard, with a rolled outer edge. It clears the
      // full tread width without crossing the deck obstacle envelope.
      const arch=[[.57,.676],[.351,.89],[-.351,.89],[-.57,.676]];
      for(let k=1;k<arch.length;k++){
        const [v,y]=arch[k-1],[v1,y1]=arch[k],cz=1.524*t;
        b.face(P(1.15*s,y,cz+v),P(1.38*s,y,cz+v),P(1.38*s,y1,cz+v1),P(1.15*s,y1,cz+v1),c);
        b.face(P(1.38*s,y,cz+v),P(1.38*s,y-.038,cz+v),P(1.38*s,y1-.038,cz+v1),P(1.38*s,y1,cz+v1),metal);
      }
    }

    // Separate maintenance hatches, staggered vent slots, ID on top,
    // and a recessed tow coupling below each striped buffer.
    top(.682,-.875,.92,1.708,metal,1.017);
    top(.682,-.875,.855,1.64,c,1.024);
    for(let j=0;j<7;j++)top(.682,-1.45+.107*j,.706,.049,charcoal,1.036);
    for(const s of [-1,1]){
      const v=s*2.405;
      end(-.484,.713,2.367*s,.968,.231,charcoal);
      for(let j=0;j<8;j++)end(-.436+j*.116,.733,2.38*s,.052,.186,metal);
      box(0,.44,v,1.92,.252,.127,0x404849);
      for(let j=-3;j<=3;j++){
        const u=j*.253;
        b.face(P(u-.13,.322,v+s*.074),P(u,.322,v+s*.074),P(u+.133,.555,v+s*.074),P(u+.003,.555,v+s*.074),yellow);
      }
      box(0,.445,v+s*.141,.387,.219,.294,metal);
      end(-.089,.393,v+s*.301,.178,.107,charcoal);
      b.post(...P(0,.554,v+s*.202),.044,.091,silver,.044,6);
    }
    top(-.57,1.24,1.076,1.862,0x37414a,1.024);
    for(let j=0;j<9;j++){
      const v=.48+j*.184;
      b.face(P(-1.032,1.025,v),P(-.102,1.025,v),P(-.102,1.061,v+.082),P(-1.032,1.061,v+.082),metal);
    }
    const strokes={2:'abdeg',3:'abcdg',5:'acdfg',7:'abc'}[id];
    for(const [key,u,v,w,h] of [
      ['a',0,-.306,.42,.084],['b',.162,-.148,.084,.246],['c',.162,.15,.084,.246],
      ['d',0,.306,.42,.084],['e',-.162,.15,.084,.246],['f',-.162,-.148,.084,.246],['g',0,0,.42,.084]
    ])if(strokes.includes(key))top(.69+u,1.69+v,w,h,charcoal,1.027);
    // White rescue units carry a twin bottle rack. Yellow tow units
    // instead carry a steel toolbox and a coiled ground-power lead.
    if(c===ivory){
      box(.645,.986,.701,.886,.179,.746,metal);
      for(const u of [.452,.82]){
        b.post(...P(u,1.072,.695),.15,.461,red,.15,10);
        b.post(...P(u,1.533,.695),.15,.098,red,.081,10);
        b.post(...P(u,1.628,.695),.064,.105,charcoal,.064,6);
        b.post(...P(u,1.271,.695),.16,.075,ivory,.16,8);
        box(u,1.718,.695,.236,.045,.058,silver);
      }
      for(const s of [-1,1])box(.643+s*.386,1.225,.785,.041,.338,.221,charcoal);
      box(.643,1.36,.88,.815,.068,.065,charcoal);
    } else {
      box(.646,1.129,.694,.928,.238,.612,metal);
      box(.646,1.27,.694,.966,.057,.65,silver);
      for(const u of [.343,.937])end(u-.04,1.157,1.009,.08,.123,charcoal);
      for(const r of [.189,.269]){
        const loop=(w,y)=>Array.from({length:16},(_,i)=>P(.648+w*Math.cos(i*Math.PI/8),y,.694+w*Math.sin(i*Math.PI/8)));
        b.skin(loop(r,1.296),loop(r-.009,1.353),rubber);
        b.skin(loop(r-.009,1.353),loop(r-.062,1.347),charcoal);
      }
      box(.405,1.357,.854,.311,.072,.058,0x232626);
      box(.23,1.357,.854,.08,.109,.104,yellow);
    }
  }
}
