import * as T from './three.module.js';

// Winter-war machines built procedurally in Three.js.
// Forward is -Z, up is +Y, units are metres.
// Zero DOM, zero textures, zero fetch: runs identically in browser and Node.

const TAU = Math.PI * 2;
const { sin, cos, abs, min, max, hypot, PI } = Math;

export const kinds = [
  'mine',
  'bomber',
  'torpedo',
  'gunship',
  'fortress',
  'ferry',
  'boat',
  'frigate',
  'freighter',
  'flagship',
  'submarine',
  'truck',
  'flakTruck',
  'dish',
  'battery',
  'searchlight',
  'fuelTank',
  'helicopter',
  'raft',
  'lighthouse',
  'fieldGun',
  'bridge',
];

// Shared materials (never disposed; reused by every model instance).
const hullMat = new T.MeshStandardMaterial({
  vertexColors: true,
  roughness: 0.62,
  metalness: 0.18,
});

const lightMat = new T.MeshBasicMaterial({
  vertexColors: true,
  toneMapped: false,
});

// Palette: no pure black or pure white; all emissive tones <= 1.
const PAL = {
  // Opposing faction
  ash: 0xaeb6ba,
  ashLt: 0xbcc4c8,
  slate: 0x59646c,
  slateDk: 0x3d464d,
  rust: 0x8e3a2b,
  subHull: 0x202d38,
  subDeck: 0x33414d,
  // Own faction
  cream: 0xddd2b8,
  creamWarm: 0xd2c6ab,
  tar: 0x2c3338,
  orange: 0xe0672a,
  // Shared industrial & winter tones
  soot: 0x31363a,
  glass: 0x223642,
  steel: 0x6d7880,
  concrete: 0x999f9d,
  snow: 0xd4dade,
  sandbag: 0x998e78,
  tarp: 0x60695b,
  boot: 0x6b2f26,
  deck: 0x454f56,
  tire: 0x24282c,
  // Emissive lights (all RGB channels in [0, 1])
  litWarm: 0xffc873,
  litRed: 0xe5392c,
  litGreen: 0x46d46a,
  litExhaust: 0xe67c35,
  litCore: 0xff9b3d,
  litBeam: 0xffe4ad,
};

const _col = new T.Color();
const _up = new T.Vector3(0, 1, 0);
const _vA = new T.Vector3();
const _vB = new T.Vector3();
const _nTmp = new T.Vector3();

function rotEuler(rx, ry, rz) {
  return new T.Quaternion().setFromEuler(new T.Euler(rx, ry, rz));
}

function rotY(a) {
  return new T.Quaternion().setFromAxisAngle(_up, a);
}

function rotFromTo(dir) {
  const d = _vA.set(dir[0], dir[1], dir[2]);
  const len = d.length();
  if (len < 1e-8) return new T.Quaternion();
  d.divideScalar(len);
  const q = new T.Quaternion();
  if (d.y < -0.999999) {
    q.set(1, 0, 0, 0);
  } else {
    q.setFromUnitVectors(_up, d);
  }
  return q;
}

// ---------------------------------------------------------------------------
// Geometry Kit
// ---------------------------------------------------------------------------

function createBuilder(seed = 1, isLight = false) {
  const pos = [];
  const nrm = [];
  const col = [];
  let s = (seed * 2654435761) >>> 0;

  function rand() {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return (s >>> 8) / 16777216;
  }

  function tone(hex, jitter = 0.055) {
    _col.setHex(hex);
    if (isLight) {
      return [
        min(1, max(0, _col.r)),
        min(1, max(0, _col.g)),
        min(1, max(0, _col.b)),
      ];
    }
    const shift = jitter ? 1 + (rand() * 2 - 1) * jitter : 1;
    return [_col.r * shift, _col.g * shift, _col.b * shift];
  }

  function pushVert(x, y, z, nx, ny, nz, rgb) {
    pos.push(x, y, z);
    nrm.push(nx, ny, nz);
    if (isLight) {
      col.push(
        min(1, max(0, rgb[0])),
        min(1, max(0, rgb[1])),
        min(1, max(0, rgb[2])),
      );
    } else {
      // Darker underside, faint lift on upward-facing surfaces; never pure black/white.
      const k = ny < 0 ? 1 + ny * 0.22 : 1 + ny * 0.04;
      col.push(
        min(0.94, max(0.012, rgb[0] * k)),
        min(0.94, max(0.012, rgb[1] * k)),
        min(0.94, max(0.012, rgb[2] * k)),
      );
    }
  }

  function tri(a, b, c, rgb, na, nb, nc) {
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
    const vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    let fx = uy * vz - uz * vy;
    let fy = uz * vx - ux * vz;
    let fz = ux * vy - uy * vx;
    const fl = hypot(fx, fy, fz);
    if (fl < 1e-8) return;
    fx /= fl; fy /= fl; fz /= fl;

    const resolveN = (n) => {
      if (!n) return [fx, fy, fz];
      const l = hypot(n[0], n[1], n[2]);
      if (l < 1e-6) return [fx, fy, fz];
      return [n[0] / l, n[1] / l, n[2] / l];
    };
    const n0 = resolveN(na), n1 = resolveN(nb), n2 = resolveN(nc);
    pushVert(a[0], a[1], a[2], n0[0], n0[1], n0[2], rgb);
    pushVert(b[0], b[1], b[2], n1[0], n1[1], n1[2], rgb);
    pushVert(c[0], c[1], c[2], n2[0], n2[1], n2[2], rgb);
  }

  function quad(a, b, c, d, rgb, na, nb, nc, nd) {
    tri(a, b, c, rgb, na, nb, nc);
    tri(a, c, d, rgb, na, nc, nd);
  }

  function xfPt(x, y, z, cx, cy, cz, rot) {
    if (!rot) return [x + cx, y + cy, z + cz];
    _vB.set(x, y, z).applyQuaternion(rot);
    return [_vB.x + cx, _vB.y + cy, _vB.z + cz];
  }

  function xfNrm(nx, ny, nz, rot) {
    if (!rot) return [nx, ny, nz];
    _nTmp.set(nx, ny, nz).applyQuaternion(rot).normalize();
    return [_nTmp.x, _nTmp.y, _nTmp.z];
  }

  // Tapered & optionally skewed 6-face prism (12 tris, hard edges).
  function taperBox(cx, cy, cz, w0, d0, w1, d1, h, hex, rot = null, skewX = 0, skewZ = 0) {
    const rgb = tone(hex);
    const hw0 = w0 * 0.5, hd0 = d0 * 0.5;
    const hw1 = w1 * 0.5, hd1 = d1 * 0.5;
    const y0 = -h * 0.5, y1 = h * 0.5;
    const low0 = xfPt(-hw0, y0, -hd0, cx, cy, cz, rot);
    const low1 = xfPt( hw0, y0, -hd0, cx, cy, cz, rot);
    const low2 = xfPt( hw0, y0,  hd0, cx, cy, cz, rot);
    const low3 = xfPt(-hw0, y0,  hd0, cx, cy, cz, rot);
    const t0 = xfPt(-hw1 + skewX, y1, -hd1 + skewZ, cx, cy, cz, rot);
    const t1 = xfPt( hw1 + skewX, y1, -hd1 + skewZ, cx, cy, cz, rot);
    const t2 = xfPt( hw1 + skewX, y1,  hd1 + skewZ, cx, cy, cz, rot);
    const t3 = xfPt(-hw1 + skewX, y1,  hd1 + skewZ, cx, cy, cz, rot);
    quad(low0, low1, low2, low3, rgb); // bottom (-Y)
    quad(t0, t3, t2, t1, rgb); // top (+Y)
    quad(low1, low0, t0, t1, rgb); // front (-Z)
    quad(low3, low2, t2, t3, rgb); // back (+Z)
    quad(low2, low1, t1, t2, rgb); // right (+X)
    quad(low0, low3, t3, t0, rgb); // left (-X)
  }

  // Box with beveled top/bottom edges, optionally chamfered corners too.
  // chamferCorners=false -> 28 tris; chamferCorners=true -> 60 tris.
  function bevelBox(cx, cy, cz, w, h, d, hex, bevel = 0.12, rot = null, chamferCorners = false) {
    const b = min(bevel, w * 0.34, h * 0.34, d * 0.34);
    if (b < 1e-4) {
      taperBox(cx, cy, cz, w, d, w, d, h, hex, rot);
      return;
    }
    const rgb = tone(hex);
    const hw = w * 0.5, hh = h * 0.5, hd = d * 0.5;
    const ringPts = (rw, rd, y) => {
      if (!chamferCorners) {
        return [
          xfPt(-rw, y, -rd, cx, cy, cz, rot),
          xfPt(-rw, y,  rd, cx, cy, cz, rot),
          xfPt( rw, y,  rd, cx, cy, cz, rot),
          xfPt( rw, y, -rd, cx, cy, cz, rot),
        ];
      }
      const k = min(b, rw * 0.45, rd * 0.45);
      return [
        xfPt(-rw + k, y, -rd,     cx, cy, cz, rot),
        xfPt(-rw,     y, -rd + k, cx, cy, cz, rot),
        xfPt(-rw,     y,  rd - k, cx, cy, cz, rot),
        xfPt(-rw + k, y,  rd,     cx, cy, cz, rot),
        xfPt( rw - k, y,  rd,     cx, cy, cz, rot),
        xfPt( rw,     y,  rd - k, cx, cy, cz, rot),
        xfPt( rw,     y, -rd + k, cx, cy, cz, rot),
        xfPt( rw - k, y, -rd,     cx, cy, cz, rot),
      ];
    };
    const r0 = ringPts(hw - b, hd - b, -hh);
    const r1 = ringPts(hw,     hd,     -hh + b);
    const r2 = ringPts(hw,     hd,      hh - b);
    const r3 = ringPts(hw - b, hd - b,  hh);
    const rings = [r0, r1, r2, r3];
    const n = r0.length;

    for (let l = 0; l < 3; l++) {
      const a = rings[l], c = rings[l + 1];
      for (let i = 0; i < n; i++) {
        const j = (i + 1) % n;
        quad(a[i], a[j], c[j], c[i], rgb);
      }
    }
    for (let i = 1; i < n - 1; i++) {
      tri(r3[0], r3[i], r3[i + 1], rgb);
      tri(r0[0], r0[i + 1], r0[i], rgb);
    }
  }

  // Smooth-walled cylinder/cone with crisp flat end caps.
  function cylinder(cx, cy, cz, rTop, rBot, h, segs, hex, rot = null, capTop = true, capBot = true) {
    const rgb = tone(hex);
    const y0 = -h * 0.5, y1 = h * 0.5;
    const slopeL = hypot(h, rBot - rTop) || 1;
    const nr = h / slopeL, ny = (rBot - rTop) / slopeL;

    const bot = [], top = [], sn = [];
    for (let i = 0; i < segs; i++) {
      const a = (i / segs) * TAU;
      const ca = cos(a), sa = sin(a);
      bot.push(xfPt(rBot * ca, y0, -rBot * sa, cx, cy, cz, rot));
      top.push(xfPt(rTop * ca, y1, -rTop * sa, cx, cy, cz, rot));
      sn.push(xfNrm(nr * ca, ny, -nr * sa, rot));
    }

    const topP = rTop <= 1e-4 ? xfPt(0, y1, 0, cx, cy, cz, rot) : null;
    const botP = rBot <= 1e-4 ? xfPt(0, y0, 0, cx, cy, cz, rot) : null;

    for (let i = 0; i < segs; i++) {
      const j = (i + 1) % segs;
      if (topP) {
        tri(bot[i], bot[j], topP, rgb, sn[i], sn[j], sn[i]);
      } else if (botP) {
        tri(botP, top[j], top[i], rgb, sn[i], sn[j], sn[i]);
      } else {
        quad(bot[i], bot[j], top[j], top[i], rgb, sn[i], sn[j], sn[j], sn[i]);
      }
    }

    if (capTop && !topP) {
      const nUp = xfNrm(0, 1, 0, rot);
      for (let i = 1; i < segs - 1; i++) {
        tri(top[0], top[i], top[i + 1], rgb, nUp, nUp, nUp);
      }
    }
    if (capBot && !botP) {
      const nDn = xfNrm(0, -1, 0, rot);
      for (let i = 1; i < segs - 1; i++) {
        tri(bot[0], bot[i + 1], bot[i], rgb, nDn, nDn, nDn);
      }
    }
  }

  // Smooth body of revolution from profile [[r, y], ...] bottom to top.
  function lathe(cx, cy, cz, profile, segs, hex, rot = null, smooth = true) {
    const rgb = tone(hex);
    const m = profile.length;
    const segN = [];
    for (let k = 0; k < m - 1; k++) {
      const dr = profile[k + 1][0] - profile[k][0];
      const dy = profile[k + 1][1] - profile[k][1];
      const l = hypot(dr, dy) || 1;
      segN.push([dy / l, -dr / l]);
    }

    const ptAt = (r, y, a) => xfPt(r * cos(a), y, -r * sin(a), cx, cy, cz, rot);
    const nmAt = (nr, ny, a) => xfNrm(nr * cos(a), ny, -nr * sin(a), rot);

    for (let k = 0; k < m - 1; k++) {
      const [r0, y0] = profile[k];
      const [r1, y1] = profile[k + 1];
      let n0 = segN[k], n1 = segN[k];
      if (smooth) {
        if (k > 0) {
          const prev = segN[k - 1];
          if (prev[0] * segN[k][0] + prev[1] * segN[k][1] > 0.45) {
            const sr = prev[0] + segN[k][0], sy = prev[1] + segN[k][1];
            const sl = hypot(sr, sy) || 1;
            n0 = [sr / sl, sy / sl];
          }
        }
        if (k < m - 2) {
          const next = segN[k + 1];
          if (next[0] * segN[k][0] + next[1] * segN[k][1] > 0.45) {
            const sr = next[0] + segN[k][0], sy = next[1] + segN[k][1];
            const sl = hypot(sr, sy) || 1;
            n1 = [sr / sl, sy / sl];
          }
        }
      }
      const bPole = r0 <= 1e-4 ? xfPt(0, y0, 0, cx, cy, cz, rot) : null;
      const tPole = r1 <= 1e-4 ? xfPt(0, y1, 0, cx, cy, cz, rot) : null;
      const nPoleB = bPole ? xfNrm(0, -1, 0, rot) : null;
      const nPoleT = tPole ? xfNrm(0,  1, 0, rot) : null;

      for (let i = 0; i < segs; i++) {
        const a0 = (i / segs) * TAU;
        const a1 = ((i + 1) / segs) * TAU;
        if (bPole && tPole) continue;
        if (bPole) {
          const p10 = ptAt(r1, y1, a0), p11 = ptAt(r1, y1, a1);
          if (smooth) {
            tri(bPole, p11, p10, rgb, nPoleB, nmAt(n1[0], n1[1], a1), nmAt(n1[0], n1[1], a0));
          } else {
            tri(bPole, p11, p10, rgb);
          }
        } else if (tPole) {
          const p00 = ptAt(r0, y0, a0), p01 = ptAt(r0, y0, a1);
          if (smooth) {
            tri(p00, p01, tPole, rgb, nmAt(n0[0], n0[1], a0), nmAt(n0[0], n0[1], a1), nPoleT);
          } else {
            tri(p00, p01, tPole, rgb);
          }
        } else {
          const p00 = ptAt(r0, y0, a0), p01 = ptAt(r0, y0, a1);
          const p10 = ptAt(r1, y1, a0), p11 = ptAt(r1, y1, a1);
          if (smooth) {
            quad(
              p00, p01, p11, p10, rgb,
              nmAt(n0[0], n0[1], a0), nmAt(n0[0], n0[1], a1),
              nmAt(n1[0], n1[1], a1), nmAt(n1[0], n1[1], a0),
            );
          } else {
            quad(p00, p01, p11, p10, rgb);
          }
        }
      }
    }
  }

  // Smooth ellipsoid with exact analytical unit normals.
  function sphere(cx, cy, cz, rx, ry, rz, segs, rings, hex, rot = null) {
    const rgb = tone(hex);
    const pt = (p, t) => xfPt(rx * sin(p) * cos(t), ry * cos(p), -rz * sin(p) * sin(t), cx, cy, cz, rot);
    const nm = (p, t) => {
      const gx = (sin(p) * cos(t)) / rx;
      const gy = cos(p) / ry;
      const gz = (-sin(p) * sin(t)) / rz;
      const l = hypot(gx, gy, gz) || 1;
      return xfNrm(gx / l, gy / l, gz / l, rot);
    };
    const topP = xfPt(0, ry, 0, cx, cy, cz, rot);
    const botP = xfPt(0, -ry, 0, cx, cy, cz, rot);
    const topN = xfNrm(0, 1, 0, rot);
    const botN = xfNrm(0, -1, 0, rot);

    for (let r = 0; r < rings; r++) {
      const p0 = (r / rings) * PI;
      const p1 = ((r + 1) / rings) * PI;
      for (let i = 0; i < segs; i++) {
        const t0 = (i / segs) * TAU;
        const t1 = ((i + 1) / segs) * TAU;
        if (r === 0) {
          tri(pt(p1, t0), pt(p1, t1), topP, rgb, nm(p1, t0), nm(p1, t1), topN);
        } else if (r === rings - 1) {
          tri(botP, pt(p0, t1), pt(p0, t0), rgb, botN, nm(p0, t1), nm(p0, t0));
        } else {
          quad(
            pt(p1, t0), pt(p1, t1), pt(p0, t1), pt(p0, t0), rgb,
            nm(p1, t0), nm(p1, t1), nm(p0, t1), nm(p0, t0),
          );
        }
      }
    }
  }

  // Smooth torus lying in the XZ plane.
  function torus(cx, cy, cz, R, r, majSegs, minSegs, hex, rot = null) {
    const rgb = tone(hex);
    const pt = (u, v) => {
      const cu = cos(u), su = sin(u), cv = cos(v), sv = sin(v);
      const rad = R + r * cv;
      return xfPt(rad * cu, r * sv, -rad * su, cx, cy, cz, rot);
    };
    const nm = (u, v) => {
      const cu = cos(u), su = sin(u), cv = cos(v), sv = sin(v);
      return xfNrm(cv * cu, sv, -cv * su, rot);
    };
    for (let i = 0; i < majSegs; i++) {
      const u0 = (i / majSegs) * TAU, u1 = ((i + 1) / majSegs) * TAU;
      for (let j = 0; j < minSegs; j++) {
        const v0 = (j / minSegs) * TAU, v1 = ((j + 1) / minSegs) * TAU;
        quad(
          pt(u0, v0), pt(u1, v0), pt(u1, v1), pt(u0, v1), rgb,
          nm(u0, v0), nm(u1, v0), nm(u1, v1), nm(u0, v1),
        );
      }
    }
  }

  // Lofted hull / fuselage through ordered cross-sections (front -Z to back +Z).
  function loft(sections, colorOrFn, opts = {}) {
    const {
      closed = true,
      smooth = true,
      capFront = true,
      capBack = true,
      creaseDot = 0.45,
    } = opts;
    const S = sections.length;
    if (S < 2) return;
    const M = sections[0].length;
    const bandCount = closed ? M : M - 1;

    const fNrm = Array.from({ length: S - 1 }, () => new Array(bandCount));
    for (let s = 0; s < S - 1; s++) {
      const A = sections[s], B = sections[s + 1];
      for (let i = 0; i < bandCount; i++) {
        const j = (i + 1) % M;
        const a = A[i], b = A[j], c = B[j], d = B[i];
        let nx = 0, ny = 0, nz = 0;
        {
          const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
          const vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
          nx += uy * vz - uz * vy;
          ny += uz * vx - ux * vz;
          nz += ux * vy - uy * vx;
        }
        {
          const ux = c[0] - a[0], uy = c[1] - a[1], uz = c[2] - a[2];
          const vx = d[0] - a[0], vy = d[1] - a[1], vz = d[2] - a[2];
          nx += uy * vz - uz * vy;
          ny += uz * vx - ux * vz;
          nz += ux * vy - uy * vx;
        }
        const l = hypot(nx, ny, nz);
        fNrm[s][i] = l > 1e-8 ? [nx / l, ny / l, nz / l] : null;
      }
    }

    const smoothCorner = (s, i, ref) => {
      if (!smooth || !ref) return ref;
      let nx = 0, ny = 0, nz = 0;
      for (let ds = -1; ds <= 0; ds++) {
        const ss = s + ds;
        if (ss < 0 || ss >= S - 1) continue;
        for (let di = -1; di <= 0; di++) {
          let ii = i + di;
          if (closed) ii = (ii + bandCount) % bandCount;
          else if (ii < 0 || ii >= bandCount) continue;
          const fn = fNrm[ss][ii];
          if (!fn) continue;
          if (fn[0] * ref[0] + fn[1] * ref[1] + fn[2] * ref[2] >= creaseDot) {
            nx += fn[0]; ny += fn[1]; nz += fn[2];
          }
        }
      }
      const l = hypot(nx, ny, nz);
      return l > 1e-6 ? [nx / l, ny / l, nz / l] : ref;
    };

    const getRgb = typeof colorOrFn === 'function'
      ? (s, i) => tone(colorOrFn(s, i), 0.045)
      : (() => {
          const base = tone(colorOrFn, 0.03);
          return () => base;
        })();

    for (let s = 0; s < S - 1; s++) {
      const A = sections[s], B = sections[s + 1];
      for (let i = 0; i < bandCount; i++) {
        const j = (i + 1) % M;
        const ref = fNrm[s][i];
        if (!ref) continue;
        const rgb = getRgb(s, i);
        if (smooth) {
          const na = smoothCorner(s, i, ref);
          const nb = smoothCorner(s, j, ref);
          const nc = smoothCorner(s + 1, j, ref);
          const nd = smoothCorner(s + 1, i, ref);
          quad(A[i], A[j], B[j], B[i], rgb, na, nb, nc, nd);
        } else {
          quad(A[i], A[j], B[j], B[i], rgb);
        }
      }
    }

    const emitCap = (ring, isFront) => {
      let cx = 0, cy = 0, cz = 0;
      for (let i = 0; i < M; i++) {
        cx += ring[i][0]; cy += ring[i][1]; cz += ring[i][2];
      }
      cx /= M; cy /= M; cz /= M;
      let maxR = 0;
      for (let i = 0; i < M; i++) {
        maxR = max(maxR, hypot(ring[i][0] - cx, ring[i][1] - cy, ring[i][2] - cz));
      }
      if (maxR < 1e-3) return;
      const center = [cx, cy, cz];
      const rgb = getRgb(isFront ? 0 : S - 2, min(2, bandCount - 1));
      for (let i = 0; i < M; i++) {
        const j = (i + 1) % M;
        if (isFront) tri(center, ring[j], ring[i], rgb);
        else tri(center, ring[i], ring[j], rgb);
      }
    };

    if (closed && capFront) emitCap(sections[0], true);
    if (closed && capBack) emitCap(sections[S - 1], false);
  }

  // Smooth lofted aircraft/submarine/float body from stations:
  // [z, rx, ryTop, ryBot, yOff] ordered front (-Z) to back (+Z).
  function fuselage(stations, segs, colTop, colBot, opts = {}) {
    const xOff = opts.xOff || 0;
    const sections = stations.map(([z, rx, ryT, ryB, yc = 0]) => {
      const ring = [];
      for (let i = 0; i < segs; i++) {
        const a = (i / segs) * TAU;
        const ca = cos(a), sa = sin(a);
        const ry = sa >= 0 ? ryT : ryB;
        ring.push([xOff + rx * ca, yc + ry * sa, z]);
      }
      return ring;
    });
    loft(
      sections,
      (s, i) => {
        const midA = ((i + 0.5) / segs) * TAU;
        return sin(midA) >= -0.08 ? colTop : colBot;
      },
      { closed: true, smooth: true, capFront: true, capBack: true, ...opts },
    );
  }

  // Real lofted ship hull with flared bow, chine, boot stripe and flat deck.
  // stations: [z, halfBeam, deckY, keelY, chine=0.72, waterY=0] front (-Z) to back (+Z).
  function shipHull(stations, colors) {
    const {
      boot = PAL.boot,
      lower = PAL.slateDk,
      upper = PAL.slate,
      deck = PAL.deck,
    } = colors;
    const sections = stations.map(([z, w, deckY, keelY, chine = 0.72, waterY = 0]) => {
      const bilgeY = keelY + (waterY - keelY) * 0.42;
      const wlW = w * 0.91;
      const chW = w * chine;
      return [
        [0,    keelY,  z],
        [chW,  bilgeY, z],
        [wlW,  waterY, z],
        [w,    deckY,  z],
        [-w,   deckY,  z],
        [-wlW, waterY, z],
        [-chW, bilgeY, z],
      ];
    });
    loft(
      sections,
      (s, i) => {
        if (i === 3) return deck;
        if (i === 0 || i === 6) return boot;
        if (i === 1 || i === 5) return lower;
        return upper;
      },
      { closed: true, smooth: true, capFront: true, capBack: true, creaseDot: 0.55 },
    );
  }

  // Swept thick cambered airfoil wing with dihedral.
  // root/tip: { x, y, z (leading edge), chord, thick }.
  function wing(side, root, tip, colTop, colBot, spans = 2) {
    const prof = [
      [0.00,  0.00],
      [0.28,  0.58],
      [0.68,  0.34],
      [1.00, -0.02],
      [0.65, -0.24],
      [0.25, -0.34],
    ];
    const mkSec = (t) => {
      const x = root.x + (tip.x - root.x) * t;
      const y = root.y + (tip.y - root.y) * t;
      const z = root.z + (tip.z - root.z) * t;
      const c = root.chord + (tip.chord - root.chord) * t;
      const th = root.thick + (tip.thick - root.thick) * t;
      return prof.map(([u, v]) => [x, y + v * th, z + u * c]);
    };
    const secs = [];
    for (let k = 0; k <= spans; k++) {
      const t = side > 0 ? k / spans : 1 - k / spans;
      secs.push(mkSec(t));
    }
    const rgbTop = tone(colTop, 0.04);
    const rgbBot = tone(colBot, 0.04);
    for (let s = 0; s < spans; s++) {
      const A = secs[s], B = secs[s + 1];
      for (let i = 0; i < 6; i++) {
        const j = (i + 1) % 6;
        const rgb = i < 3 ? rgbTop : rgbBot;
        quad(A[i], A[j], B[j], B[i], rgb);
      }
    }
    const tipSec = side > 0 ? secs[spans] : secs[0];
    let cx = 0, cy = 0, cz = 0;
    for (const p of tipSec) { cx += p[0]; cy += p[1]; cz += p[2]; }
    const ctr = [cx / 6, cy / 6, cz / 6];
    for (let i = 0; i < 6; i++) {
      const j = (i + 1) % 6;
      if (side > 0) tri(ctr, tipSec[i], tipSec[j], rgbTop);
      else tri(ctr, tipSec[j], tipSec[i], rgbTop);
    }
  }

  // Swept vertical tail fin with airfoil cross-section.
  function fin(x, yBase, zBase, h, rootC, tipC, sweepZ, thick, hex, leanX = 0, topHex = null) {
    const prof = [
      [1.00,  0.00],
      [0.65,  0.34],
      [0.25,  0.50],
      [0.00,  0.00],
      [0.25, -0.50],
      [0.65, -0.34],
    ];
    const bands = topHex ? 2 : 1;
    const mkSec = (t) => {
      const y = yBase + h * t;
      const sx = x + leanX * t;
      const z = zBase + sweepZ * t;
      const c = rootC + (tipC - rootC) * t;
      const th = thick * (1 - 0.35 * t);
      return prof.map(([u, v]) => [sx + v * th, y, z + u * c]);
    };
    const secs = [];
    for (let k = 0; k <= bands; k++) secs.push(mkSec(k / bands));
    for (let s = 0; s < bands; s++) {
      const rgb = tone(s === 1 && topHex ? topHex : hex, 0.04);
      const A = secs[s], B = secs[s + 1];
      for (let i = 0; i < 6; i++) {
        const j = (i + 1) % 6;
        quad(A[i], A[j], B[j], B[i], rgb);
      }
    }
    const topSec = secs[bands];
    let cx = 0, cy = 0, cz = 0;
    for (const p of topSec) { cx += p[0]; cy += p[1]; cz += p[2]; }
    const ctr = [cx / 6, cy / 6, cz / 6];
    const rgbT = tone(topHex || hex, 0.03);
    for (let i = 0; i < 6; i++) {
      const j = (i + 1) % 6;
      tri(ctr, topSec[i], topSec[j], rgbT);
    }
  }

  // Oriented structural strut/beam from 3D point a to 3D point b.
  function strut(a, b, r, hex, segs = 4, capped = false) {
    const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2];
    const len = hypot(dx, dy, dz);
    if (len < 1e-4) return;
    const q = rotFromTo([dx, dy, dz]);
    cylinder(
      (a[0] + b[0]) * 0.5,
      (a[1] + b[1]) * 0.5,
      (a[2] + b[2]) * 0.5,
      r, r, len, segs, hex, q, capped, capped,
    );
  }

  // Safety railing along a polyline of 3D points.
  function railing(pts, h, hex, postStep = 8, r = 0.07) {
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i], b = pts[i + 1];
      const topA = [a[0], a[1] + h, a[2]];
      const topB = [b[0], b[1] + h, b[2]];
      const midA = [a[0], a[1] + h * 0.5, a[2]];
      const midB = [b[0], b[1] + h * 0.5, b[2]];
      strut(topA, topB, r, hex, 4, false);
      strut(midA, midB, r * 0.75, hex, 4, false);
      const len = hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
      const count = max(1, Math.round(len / postStep));
      for (let k = 0; k <= (i === pts.length - 2 ? count : count - 1); k++) {
        const t = k / count;
        const px = a[0] + (b[0] - a[0]) * t;
        const py = a[1] + (b[1] - a[1]) * t;
        const pz = a[2] + (b[2] - a[2]) * t;
        strut([px, py, pz], [px, py + h, pz], r * 0.85, hex, 4, false);
      }
    }
  }

  function finish() {
    if (pos.length === 0) return null;
    for (let i = 0; i < nrm.length; i += 3) {
      const l = hypot(nrm[i], nrm[i + 1], nrm[i + 2]);
      if (l > 1e-6 && Number.isFinite(l)) {
        nrm[i] /= l; nrm[i + 1] /= l; nrm[i + 2] /= l;
      } else {
        nrm[i] = 0; nrm[i + 1] = 1; nrm[i + 2] = 0;
      }
    }
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
    g.setAttribute('normal', new T.Float32BufferAttribute(nrm, 3));
    g.setAttribute('color', new T.Float32BufferAttribute(col, 3));
    g.computeBoundingBox();
    g.computeBoundingSphere();
    return g;
  }

  return {
    tri, quad, taperBox, bevelBox, cylinder, lathe, sphere, torus,
    loft, fuselage, shipHull, wing, fin, strut, railing, finish, tone,
  };
}

// ---------------------------------------------------------------------------
// Reusable Sub-Assembly Helpers
// ---------------------------------------------------------------------------

function buildTurret(b, opts) {
  const {
    scale = 1,
    barrels = 2,
    elev = 0.14,
    yaw = 0,
    dome = false,
    col = PAL.slate,
    accent = PAL.ash,
    barrelCol = PAL.slateDk,
    barrelLen = 3.2,
  } = opts;
  const qYaw = rotY(yaw);
  const qBarrel = qYaw.clone().multiply(rotEuler(elev - PI * 0.5, 0, 0));

  b.cylinder(0, 0.25 * scale, 0, 1.05 * scale, 1.18 * scale, 0.55 * scale, 10, accent, qYaw);
  if (dome) {
    b.sphere(0, 0.8 * scale, 0, 1.1 * scale, 0.85 * scale, 1.25 * scale, 10, 6, col, qYaw);
  } else {
    b.bevelBox(0, 0.9 * scale, 0.15 * scale, 2.0 * scale, 1.1 * scale, 2.5 * scale, col, 0.28 * scale, qYaw, true);
    b.taperBox(0, 1.55 * scale, 0.45 * scale, 1.2 * scale, 1.1 * scale, 0.85 * scale, 0.7 * scale, 0.35 * scale, accent, qYaw);
  }
  const spread = barrels > 1 ? 0.42 * scale : 0;
  for (let i = 0; i < barrels; i++) {
    const ox = barrels === 1 ? 0 : (i / (barrels - 1) - 0.5) * spread * (barrels === 2 ? 2 : 2.2);
    const dirZ = -cos(elev), dirY = sin(elev);
    const dist = 0.9 * scale + barrelLen * scale * 0.5;
    const v = new T.Vector3(ox, 0.95 * scale + dirY * dist, -0.3 * scale + dirZ * dist).applyQuaternion(qYaw);
    b.cylinder(v.x, v.y, v.z, 0.08 * scale, 0.13 * scale, barrelLen * scale, 6, barrelCol, qBarrel);
  }
}

function buildPropeller(b, blades, radius, hubR, hubCol, bladeCol, axis = 'z') {
  const qHub = axis === 'z'
    ? rotEuler(-PI * 0.5, 0, 0)
    : axis === 'x'
      ? rotEuler(0, 0, -PI * 0.5)
      : null;
  b.lathe(0, 0, 0, [
    [hubR * 0.78, -hubR * 0.9],
    [hubR, -hubR * 0.1],
    [hubR * 0.68, hubR * 0.75],
    [0, hubR * 1.4],
  ], 8, hubCol, qHub);

  for (let i = 0; i < blades; i++) {
    const a = (i / blades) * TAU;
    if (axis === 'z') {
      const q = rotEuler(0, 0, a).multiply(rotEuler(0, 0.24, 0));
      const bx = -sin(a) * (radius * 0.52);
      const by =  cos(a) * (radius * 0.52);
      b.taperBox(bx, by, 0, radius * 0.16, radius * 0.035, radius * 0.09, radius * 0.02, radius * 0.9, bladeCol, q);
    } else if (axis === 'y') {
      const q = rotY(a).multiply(rotEuler(0.18, 0, 0)).multiply(rotEuler(0, 0, -PI * 0.5));
      const bx = cos(a) * (radius * 0.52);
      const bz = -sin(a) * (radius * 0.52);
      b.taperBox(bx, 0, bz, radius * 0.035, radius * 0.15, radius * 0.02, radius * 0.09, radius * 0.92, bladeCol, q);
    } else {
      const q = rotEuler(a, 0, 0).multiply(rotEuler(0, 0.22, 0));
      const by = cos(a) * (radius * 0.52);
      const bz = sin(a) * (radius * 0.52);
      b.taperBox(0, by, bz, radius * 0.035, radius * 0.17, radius * 0.02, radius * 0.09, radius * 0.9, bladeCol, q);
    }
  }
}

function buildLifeboat(b, cx, cy, cz, len, hullCol, topCol, side) {
  const w = len * 0.18, h = len * 0.16;
  const st = [
    [cz - len * 0.5,  0.04, h * 0.4, h * 0.1, cy],
    [cz - len * 0.28, w,    h * 0.5, h * 0.5, cy],
    [cz + len * 0.28, w,    h * 0.5, h * 0.5, cy],
    [cz + len * 0.5,  0.04, h * 0.4, h * 0.1, cy],
  ];
  b.fuselage(st, 6, topCol, hullCol, { xOff: cx });
  for (const dz of [-len * 0.36, len * 0.36]) {
    b.strut([cx - side * 0.7, cy - 0.9, cz + dz], [cx - side * 0.4, cy + 0.85, cz + dz], 0.11, PAL.cream, 4);
    b.strut([cx - side * 0.4, cy + 0.85, cz + dz], [cx + side * 0.1, cy + 0.4, cz + dz], 0.09, PAL.cream, 4);
  }
}

function buildCrane(b, cx, cy, cz, height, boomLen, yaw, col) {
  const q = rotY(yaw);
  b.cylinder(cx, cy + height * 0.4, cz, 0.85, 1.1, height * 0.8, 8, col);
  b.bevelBox(cx, cy + height * 0.9, cz, 2.2, 1.8, 2.8, col, 0.22, q);
  const bx = cx - sin(yaw) * boomLen * 0.72;
  const bz = cz - cos(yaw) * boomLen * 0.72;
  const tip = [bx, cy + height + boomLen * 0.55, bz];
  const base = [cx, cy + height * 0.95, cz];
  const top = [cx, cy + height + 3.2, cz];
  b.strut(base, tip, 0.28, col, 4, true);
  b.strut(base, top, 0.2, PAL.slateDk, 4);
  b.strut(top, tip, 0.09, PAL.soot, 4);
}

function buildSandbagRing(b, radius, height, count, bagCol, snowCol) {
  const prof = [
    [radius + 1.8, 0],
    [radius + 0.65, height * 0.72],
    [radius - 0.35, height * 0.82],
    [radius - 1.15, 0],
  ];
  b.lathe(0, 0, 0, prof, count, snowCol, null, true);
  for (let i = 0; i < count; i++) {
    const a = (i / count) * TAU;
    const x = cos(a) * radius, z = -sin(a) * radius;
    const q = rotY(a);
    b.taperBox(x, height * 0.88, z, 0.82, (TAU * radius / count) * 0.82, 0.58, (TAU * radius / count) * 0.68, 0.42, bagCol, q);
  }
}

function buildTruckChassis(b, l, cabCol, chassisCol) {
  b.taperBox(-0.62, 0.72, 0.2, 0.22, 7.1, 0.22, 7.1, 0.26, chassisCol);
  b.taperBox( 0.62, 0.72, 0.2, 0.22, 7.1, 0.22, 7.1, 0.26, chassisCol);
  b.bevelBox(0, 0.72, -3.55, 2.35, 0.32, 0.28, PAL.soot, 0.05);
  // Sloped hood & radiator grille
  b.taperBox(0, 1.32, -2.55, 1.92, 1.75, 1.62, 1.55, 0.88, cabCol, null, 0, 0.12);
  b.taperBox(0, 1.24, -3.44, 1.45, 0.1, 1.35, 0.1, 0.65, PAL.soot);
  // Beveled armoured winter cab + sloped windshield
  b.bevelBox(0, 1.85, -1.05, 2.26, 1.55, 1.65, cabCol, 0.14);
  b.taperBox(0, 2.08, -1.88, 1.92, 0.16, 1.78, 0.14, 0.62, PAL.glass, null, 0, 0.08);
  for (const s of [-1, 1]) {
    b.taperBox(s * 1.02, 1.15, -2.5, 0.42, 1.4, 0.34, 1.05, 0.26, chassisCol);
  }
  // Six wheels (front + tandem rear)
  const qW = rotEuler(0, 0, PI * 0.5);
  for (const wz of [-2.45, 1.35, 2.65]) {
    for (const s of [-1, 1]) {
      b.cylinder(s * 1.08, 0.54, wz, 0.54, 0.54, 0.38, 8, PAL.tire, qW);
    }
  }
  // Headlights & taillights
  for (const s of [-1, 1]) {
    l.cylinder(s * 0.84, 1.12, -3.48, 0.13, 0.13, 0.08, 6, PAL.litBeam, rotEuler(PI * 0.5, 0, 0));
    l.taperBox(s * 0.88, 0.88, 3.74, 0.22, 0.06, 0.22, 0.06, 0.12, PAL.litRed);
  }
}

function makePart(pos, bHull, bLights, isPart = true, radiusOverride = null) {
  return {
    pos,
    hull: bHull ? bHull.finish() : null,
    lights: bLights ? bLights.finish() : null,
    isPart,
    radius: radiusOverride,
  };
}

// ---------------------------------------------------------------------------
// 22 Machine Builders
// ---------------------------------------------------------------------------

const builders = {
  // 1. Drifting balloon mine [400] -> ~320 tris
  mine() {
    const b = createBuilder(101);
    const l = createBuilder(102, true);
    b.sphere(0, 0, 0, 3.5, 3.5, 3.5, 10, 7, PAL.slate);
    b.cylinder(0, 0, 0, 3.62, 3.62, 0.42, 10, PAL.slateDk, null, false, false);
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * TAU;
      const elev = i % 2 === 0 ? 0.5 : -0.45;
      const r0 = 3.25, r1 = 4.25;
      const p0 = [cos(a) * cos(elev) * r0, sin(elev) * r0, -sin(a) * cos(elev) * r0];
      const p1 = [cos(a) * cos(elev) * r1, sin(elev) * r1, -sin(a) * cos(elev) * r1];
      b.strut(p0, p1, 0.24, PAL.rust, 4, true);
    }
    b.cylinder(0, 3.55, 0, 0.45, 0.65, 0.4, 6, PAL.ash);
    l.sphere(0, 4.05, 0, 0.36, 0.36, 0.36, 6, 4, PAL.litRed);
    // 14 m suspension cable from bottom of balloon (-3.5) to charge (-17.5)
    b.cylinder(0, -10.5, 0, 0.08, 0.08, 14.0, 6, PAL.soot, null, false, false);
    // Charge canister below with rust band and 4 fins
    b.cylinder(0, -18.4, 0, 0.92, 0.78, 1.9, 8, PAL.slateDk);
    b.cylinder(0, -18.4, 0, 0.96, 0.96, 0.36, 8, PAL.rust, null, false, false);
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * TAU;
      b.taperBox(cos(a) * 0.95, -18.9, -sin(a) * 0.95, 0.65, 0.1, 0.32, 0.08, 0.85, PAL.ash, rotY(a));
    }
    return { hull: b.finish(), lights: l.finish(), parts: {}, spin: [] };
  },

  // 2. Heavy swept-wing bomber [2500] -> ~1850 tris
  bomber() {
    const b = createBuilder(201);
    const l = createBuilder(202, true);
    // 32 m streamlined fuselage (-16 to +16)
    b.fuselage([
      [-16.0, 0.06, 0.06, 0.06, -0.30],
      [-14.2, 1.12, 1.02, 0.92, -0.20],
      [-11.0, 1.82, 1.62, 1.52,  0.00],
      [ -6.0, 2.18, 2.12, 1.92,  0.10],
      [  2.0, 2.12, 2.02, 1.82,  0.10],
      [  9.0, 1.52, 1.52, 1.28,  0.25],
      [ 14.5, 0.72, 0.92, 0.62,  0.45],
      [ 16.0, 0.22, 0.45, 0.30,  0.55],
    ], 12, PAL.ash, PAL.slate);

    // Glazed greenhouse nose + framing
    b.sphere(0, -0.24, -13.9, 1.16, 1.0, 2.02, 10, 6, PAL.glass);
    for (const s of [-1, 1]) {
      b.strut([s * 0.55, 0.5, -13.2], [s * 0.15, -0.15, -15.75], 0.08, PAL.ash, 4);
      b.strut([s * 0.95, -0.2, -13.2], [s * 0.22, -0.25, -15.75], 0.08, PAL.ash, 4);
    }
    // Cockpit canopy, dorsal spine, bomb bay, gunner blisters
    b.bevelBox(0, 2.15, -8.8, 2.4, 1.05, 4.6, PAL.glass, 0.35, null, true);
    b.bevelBox(0, 2.25, -1.5, 1.5, 0.85, 12.0, PAL.ashLt, 0.25);
    l.taperBox(0, 2.2, -10.8, 1.85, 0.18, 1.55, 0.16, 0.42, PAL.litWarm);
    b.bevelBox(0, -1.85, -1.8, 2.6, 0.75, 10.5, PAL.slateDk, 0.22);
    b.sphere(0, 2.75, 5.2, 0.95, 0.65, 1.1, 8, 5, PAL.slate);
    b.strut([0, 2.9, 5.2], [0, 3.2, 7.6], 0.08, PAL.soot, 4);
    b.sphere(0, 0.55, 15.8, 0.65, 0.55, 0.95, 8, 5, PAL.glass);

    // 48 m swept thick wing (-24 to +24) with 2 inboard + 2 outboard buried engines
    for (const s of [-1, 1]) {
      b.wing(
        s,
        { x: s * 1.9, y: 0.1, z: -7.5, chord: 9.8, thick: 1.75 },
        { x: s * 24.0, y: 1.8, z: 1.8, chord: 3.2, thick: 0.48 },
        PAL.ash, PAL.slate, 4,
      );
      // Inboard buried engine bay
      b.bevelBox(s * 5.2, 0.25, -3.2, 2.6, 1.75, 7.8, PAL.ashLt, 0.35, null, true);
      b.cylinder(s * 5.2, 0.25, -7.1, 0.72, 0.78, 0.9, 10, PAL.soot, rotEuler(PI * 0.5, 0, 0));
      b.torus(s * 5.2, 0.25, -7.45, 0.72, 0.13, 10, 6, PAL.slate, rotEuler(PI * 0.5, 0, 0));
      b.cylinder(s * 5.2, 0.2, 1.1, 0.55, 0.68, 1.1, 10, PAL.soot, rotEuler(PI * 0.5, 0, 0));
      l.cylinder(s * 5.2, 0.2, 1.66, 0.45, 0.45, 0.08, 8, PAL.litExhaust, rotEuler(PI * 0.5, 0, 0));
      b.taperBox(s * 5.2, 0.65, 3.0, 1.1, 2.8, 1.4, 2.6, 0.08, PAL.soot);
      // Wing boundary-layer fences & outboard flap tracks
      b.taperBox(s * 14.8, 1.45, -0.4, 0.14, 5.4, 0.1, 4.8, 0.55, PAL.slateDk);
      b.taperBox(s * 19.2, 1.15, 2.4, 0.26, 2.2, 0.18, 1.8, 0.38, PAL.slate);
      // Wingtip nav light
      l.sphere(s * 24.1, 1.82, 2.8, 0.28, 0.22, 0.38, 6, 4, s < 0 ? PAL.litRed : PAL.litGreen);
    }

    // Tall rust-red vertical tail fin + dorsal fillet + swept horizontal tailplane
    b.fin(0, 1.1, 6.2, 7.8, 8.6, 3.2, 4.8, 0.75, PAL.rust, 0, PAL.rust);
    b.taperBox(0, 1.5, 5.8, 0.7, 5.8, 0.25, 2.4, 1.5, PAL.ash);
    for (const s of [-1, 1]) {
      b.wing(
        s,
        { x: s * 0.6, y: 1.0, z: 10.6, chord: 4.4, thick: 0.45 },
        { x: s * 7.8, y: 1.7, z: 13.6, chord: 1.9, thick: 0.22 },
        PAL.ash, PAL.slate, 2,
      );
    }

    // Destructible parts: engineL & engineR
    const parts = {};
    for (const [name, s] of [['engineL', -1], ['engineR', 1]]) {
      const pb = createBuilder(s < 0 ? 210 : 211);
      const pl = createBuilder(s < 0 ? 212 : 213, true);
      pb.bevelBox(0, 0, 0, 2.7, 1.7, 7.4, PAL.ashLt, 0.38, null, true);
      pb.cylinder(0, 0, -3.75, 0.72, 0.82, 0.95, 10, PAL.slateDk, rotEuler(PI * 0.5, 0, 0));
      pb.torus(0, 0, -4.1, 0.72, 0.14, 10, 6, PAL.slate, rotEuler(PI * 0.5, 0, 0));
      pb.cylinder(0, -0.05, 3.85, 0.52, 0.68, 1.2, 10, PAL.soot, rotEuler(PI * 0.5, 0, 0));
      pb.taperBox(0, 0.45, 5.1, 1.0, 2.2, 1.3, 2.0, 0.12, PAL.soot);
      pl.cylinder(0, -0.05, 4.46, 0.42, 0.42, 0.08, 8, PAL.litExhaust, rotEuler(PI * 0.5, 0, 0));
      parts[name] = makePart([s * 10.4, 0.65, -1.6], pb, pl, true);
    }

    return { hull: b.finish(), lights: l.finish(), parts, spin: [] };
  },

  // 3. Twin-propeller torpedo seaplane [1500] -> ~1180 tris
  torpedo() {
    const b = createBuilder(301);
    const l = createBuilder(302, true);
    // 15 m fuselage (-6.8 to +8.2)
    b.fuselage([
      [-6.8, 0.06, 0.06, 0.06, 0.00],
      [-5.6, 0.62, 0.60, 0.52, 0.05],
      [-3.5, 0.90, 0.92, 0.82, 0.12],
      [ 0.5, 0.86, 0.90, 0.80, 0.10],
      [ 4.5, 0.54, 0.66, 0.48, 0.20],
      [ 7.8, 0.22, 0.42, 0.24, 0.35],
      [ 8.2, 0.06, 0.22, 0.12, 0.40],
    ], 10, PAL.ash, PAL.slate);

    // Greenhouse canopy & warm cockpit slit
    b.bevelBox(0, 1.12, -2.1, 1.24, 0.72, 3.6, PAL.glass, 0.22, null, true);
    b.strut([-0.52, 1.0, -3.3], [-0.42, 1.44, -2.8], 0.06, PAL.ash, 4);
    b.strut([ 0.52, 1.0, -3.3], [ 0.42, 1.44, -2.8], 0.06, PAL.ash, 4);
    l.taperBox(0, 1.18, -3.72, 0.88, 0.1, 0.76, 0.1, 0.25, PAL.litWarm);

    // 20 m wing (-10 to +10), twin nacelles, twin floats & N-struts
    const parts = {};
    const spin = [];
    for (const [name, s] of [['propL', -1], ['propR', 1]]) {
      b.wing(
        s,
        { x: s * 0.82, y: 0.45, z: -2.8, chord: 3.4, thick: 0.58 },
        { x: s * 10.0, y: 0.95, z: -1.7, chord: 1.55, thick: 0.22 },
        PAL.ash, PAL.slate, 2,
      );
      // Engine nacelle & exhaust soot
      b.lathe(s * 3.1, 0.42, -1.9, [
        [0.44, -2.2], [0.68, -1.4], [0.72, 0.2], [0.55, 1.5], [0.22, 2.2],
      ], 10, PAL.slate, rotEuler(PI * 0.5, 0, 0));
      b.torus(s * 3.1, 0.42, -3.95, 0.52, 0.12, 8, 5, PAL.slateDk, rotEuler(PI * 0.5, 0, 0));
      b.taperBox(s * 3.1, 0.58, 0.7, 0.48, 1.6, 0.58, 1.4, 0.08, PAL.soot);
      l.sphere(s * 10.05, 0.96, -1.3, 0.16, 0.14, 0.22, 6, 4, s < 0 ? PAL.litRed : PAL.litGreen);

      // Lofted stepped catamaran seaplane float
      const fx = s * 2.15, fy = -2.2;
      b.fuselage([
        [-3.9, 0.04, 0.06, 0.05, fy + 0.12],
        [-2.7, 0.42, 0.36, 0.44, fy],
        [ 0.3, 0.48, 0.40, 0.46, fy - 0.04],
        [ 0.7, 0.46, 0.38, 0.28, fy + 0.05],
        [ 3.6, 0.26, 0.26, 0.18, fy + 0.12],
        [ 4.6, 0.05, 0.14, 0.08, fy + 0.16],
      ], 8, PAL.slate, PAL.slateDk, { xOff: fx });
      // N-struts connecting float to nacelle & fuselage
      b.strut([fx, fy + 0.35, -1.9], [s * 3.0, 0.15, -2.0], 0.1, PAL.slateDk, 4);
      b.strut([fx, fy + 0.35,  1.2], [s * 3.0, 0.15,  0.4], 0.1, PAL.slateDk, 4);
      b.strut([fx, fy + 0.35, -1.9], [s * 0.7, -0.5, -1.6], 0.09, PAL.slateDk, 4);
      b.strut([fx, fy + 0.35,  1.2], [s * 0.7, -0.5,  0.9], 0.09, PAL.slateDk, 4);

      // Spinning 3-blade propeller
      const pb = createBuilder(s < 0 ? 310 : 311);
      buildPropeller(pb, 3, 1.55, 0.28, PAL.rust, PAL.soot, 'z');
      parts[name] = makePart([s * 3.1, 0.42, -4.15], pb, null, false);
      spin.push({ name, axis: 'z', rate: s * 34 });
    }
    // Horizontal spreader bar between floats (kept clear of torpedo)
    b.strut([-2.15, -1.95, 1.2], [2.15, -1.95, 1.2], 0.09, PAL.slateDk, 4);

    // Slung aerial torpedo cradled under belly
    b.lathe(0, -1.35, -0.8, [
      [0.0, -2.9], [0.22, -2.65], [0.3, -2.1], [0.3, 1.6], [0.16, 2.55], [0.04, 2.85],
    ], 8, PAL.slateDk, rotEuler(PI * 0.5, 0, 0));
    b.cylinder(0, -1.35, -2.65, 0.29, 0.29, 0.55, 8, PAL.rust, rotEuler(PI * 0.5, 0, 0), false, false);
    b.taperBox(0, -1.35, 1.85, 0.72, 0.55, 0.72, 0.45, 0.06, PAL.ash);
    b.taperBox(0, -1.35, 1.85, 0.06, 0.55, 0.06, 0.45, 0.72, PAL.ash);
    b.strut([-0.25, -0.7, -1.4], [-0.25, -1.15, -1.4], 0.06, PAL.soot, 4);
    b.strut([ 0.25, -0.7, -1.4], [ 0.25, -1.15, -1.4], 0.06, PAL.soot, 4);

    // Rust-red tail fin & wide horizontal stabilizer (span 7.6 m > nose)
    b.fin(0, 0.55, 4.9, 3.1, 3.1, 1.4, 1.2, 0.34, PAL.ash, 0, PAL.rust);
    for (const s of [-1, 1]) {
      b.wing(
        s,
        { x: s * 0.28, y: 0.65, z: 5.8, chord: 1.9, thick: 0.22 },
        { x: s * 3.8,  y: 0.78, z: 6.5, chord: 1.05, thick: 0.12 },
        PAL.ash, PAL.slate, 2,
      );
    }

    return { hull: b.finish(), lights: l.finish(), parts, spin };
  },

  // 4. Armoured 74 m flying gunboat [5000] -> ~3700 tris
  gunship() {
    const b = createBuilder(401);
    const l = createBuilder(402, true);
    // Deep flying-boat hull with stepped keel (length 46 m: -22 to +24)
    b.fuselage([
      [-22.0, 0.12, 0.12, 0.12, -0.6],
      [-19.5, 1.75, 1.45, 2.25, -0.6],
      [-14.0, 2.85, 2.35, 3.35, -0.5],
      [ -6.0, 3.45, 2.75, 3.85, -0.4],
      [  2.0, 3.40, 2.70, 3.80, -0.4],
      [  3.5, 3.25, 2.60, 2.45,  0.2], // stepped keel!
      [ 11.0, 2.45, 2.25, 1.85,  0.8],
      [ 19.0, 1.45, 1.75, 1.25,  1.5],
      [ 23.5, 0.85, 1.15, 0.85,  1.9],
    ], 12, PAL.ash, PAL.slate);

    // Armoured hull chines & forward spray strakes + dorsal armoured deck
    for (const s of [-1, 1]) {
      b.taperBox(s * 3.25, -1.65, -7.5, 0.9, 17.5, 0.35, 14.0, 1.1, PAL.slateDk);
      b.taperBox(s * 2.55, 1.75, -1.5, 0.55, 16.0, 0.35, 14.0, 0.85, PAL.slate);
    }
    b.bevelBox(0, 2.45, -1.0, 4.4, 1.35, 18.0, PAL.ashLt, 0.35, null, true);

    // High 74 m thick wing (-37 to +37) with wingtip floats & 6 propeller engines
    const parts = {};
    const spin = [];
    let pIdx = 0;
    for (const s of [-1, 1]) {
      b.wing(
        s,
        { x: s * 2.6,  y: 2.8, z: -9.8, chord: 10.8, thick: 2.2 },
        { x: s * 37.0, y: 4.5, z: -3.5, chord: 4.4,  thick: 0.72 },
        PAL.ash, PAL.slate, 4,
      );
      // Wing-mounted stabilizing sponson float + struts
      const fx = s * 26.5, fy = -0.8;
      b.fuselage([
        [-7.8, 0.08, 0.1, 0.1, fy + 0.1],
        [-5.2, 0.88, 0.72, 0.88, fy],
        [ 0.5, 0.92, 0.76, 0.86, fy],
        [ 4.2, 0.45, 0.48, 0.35, fy + 0.18],
        [ 5.6, 0.08, 0.2, 0.12, fy + 0.25],
      ], 8, PAL.slate, PAL.slateDk, { xOff: fx });
      b.strut([fx, fy + 0.65, -3.5], [fx - s * 1.4, 3.6, -4.5], 0.24, PAL.slateDk, 4);
      b.strut([fx, fy + 0.65,  1.5], [fx - s * 1.4, 3.6,  0.2], 0.24, PAL.slateDk, 4);
      b.strut([fx, fy + 0.65, -3.5], [fx + s * 1.8, 3.7, -4.2], 0.18, PAL.slateDk, 4);
      // Wingtip nav light
      l.sphere(s * 37.1, 4.55, -1.8, 0.34, 0.28, 0.44, 6, 4, s < 0 ? PAL.litRed : PAL.litGreen);

      // 3 propeller engine nacelles per wing (6 total)
      const engXs = [9.5, 16.5, 23.0];
      for (let k = 0; k < 3; k++) {
        const ex = s * engXs[k];
        const t = (engXs[k] - 2.6) / 34.4;
        const ey = 2.8 + 1.7 * t - 0.1;
        const ez = -9.8 + 6.3 * t;
        b.lathe(ex, ey, ez + 1.5, [
          [0.72, -3.3], [1.18, -2.5], [1.22, 0.5], [0.92, 2.6], [0.35, 3.8],
        ], 10, PAL.slate, rotEuler(PI * 0.5, 0, 0));
        b.torus(ex, ey, ez - 1.55, 0.96, 0.18, 10, 6, PAL.slateDk, rotEuler(PI * 0.5, 0, 0));
        // Exhaust stack + soot trail
        b.taperBox(ex, ey + 0.95, ez + 4.2, 0.95, 3.4, 1.25, 3.2, 0.12, PAL.soot);
        l.cylinder(ex, ey + 0.5, ez + 2.4, 0.24, 0.24, 0.12, 6, PAL.litExhaust, rotEuler(PI * 0.5, 0, 0));

        const pname = 'prop' + pIdx++;
        const pb = createBuilder(420 + pIdx);
        buildPropeller(pb, 4, 2.45, 0.44, PAL.rust, PAL.soot, 'z');
        parts[pname] = makePart([ex, ey, ez - 2.0], pb, null, false);
        spin.push({ name: pname, axis: 'z', rate: (pIdx % 2 === 0 ? 1 : -1) * 28 });
      }
    }

    // Twin tail: broad high horizontal tailplane (span 25 m) + twin tall rust-tipped fins
    for (const s of [-1, 1]) {
      b.wing(
        s,
        { x: s * 0.9,  y: 3.1, z: 16.5, chord: 6.2, thick: 0.72 },
        { x: s * 12.6, y: 3.5, z: 18.0, chord: 4.5, thick: 0.52 },
        PAL.ash, PAL.slate, 2,
      );
      b.fin(s * 12.2, 1.5, 16.8, 7.6, 5.4, 3.0, 2.2, 0.62, PAL.ash, 0, PAL.rust);
      b.strut([s * 1.4, 1.4, 18.8], [s * 7.2, 3.2, 18.8], 0.22, PAL.slateDk, 4);
    }

    // Part: bridge (armoured glazed command bridge perched forward-high)
    {
      const pb = createBuilder(440);
      const pl = createBuilder(441, true);
      pb.bevelBox(0, 0, 0, 4.4, 2.2, 6.2, PAL.ash, 0.36, null, true);
      pb.taperBox(0, 1.25, -0.4, 3.8, 4.8, 3.1, 3.6, 0.65, PAL.slate);
      // Glazed bridge wrap windows
      pb.taperBox(0, 0.25, -3.05, 3.6, 0.25, 3.3, 0.22, 0.85, PAL.glass);
      pl.taperBox(0, 0.25, -3.14, 3.2, 0.12, 3.0, 0.12, 0.52, PAL.litWarm);
      for (const s of [-1, 1]) {
        pb.taperBox(s * 2.18, 0.25, -0.8, 0.16, 3.4, 0.14, 3.0, 0.75, PAL.glass);
        pl.taperBox(s * 2.24, 0.25, -0.8, 0.08, 2.8, 0.08, 2.6, 0.45, PAL.litWarm);
      }
      pb.cylinder(0, 1.85, 0.5, 0.32, 0.42, 0.8, 8, PAL.slateDk);
      parts.bridge = makePart([0, 3.15, -12.8], pb, pl, true);
    }

    // Parts: gunL, gunR, gunTail (two-barrel armoured turrets)
    for (const [name, pos, yaw] of [
      ['gunL', [-3.4, 0.6, -5.5], PI * 0.42],
      ['gunR', [ 3.4, 0.6, -5.5], -PI * 0.42],
      ['gunTail', [0, 2.1, 23.4], PI],
    ]) {
      const pb = createBuilder(name === 'gunL' ? 450 : name === 'gunR' ? 451 : 452);
      buildTurret(pb, { scale: 1.15, barrels: 2, elev: 0.12, yaw, dome: true, col: PAL.slate, accent: PAL.ash, barrelLen: 3.1 });
      parts[name] = makePart(pos, pb, null, true);
    }

    // Part: magazine (ribbed armoured box under the belly)
    {
      const pb = createBuilder(460);
      pb.bevelBox(0, 0, 0, 3.6, 1.85, 8.6, PAL.slateDk, 0.24, null, true);
      for (let i = -3; i <= 3; i++) {
        pb.taperBox(0, 0, i * 1.15, 3.92, 0.34, 3.92, 0.34, 1.98, PAL.slate);
      }
      pb.taperBox(0, -0.96, 0, 2.6, 7.2, 2.2, 6.8, 0.22, PAL.rust);
      parts.magazine = makePart([0, -4.45, -3.5], pb, null, true);
    }

    return { hull: b.finish(), lights: l.finish(), parts, spin };
  },

  // 5. Flying fortress 420 m wide, 260 m long [9000] -> ~6850 tris
  fortress() {
    const b = createBuilder(501);
    const l = createBuilder(502, true);

    // Central cathedral nave spine (length 260 m: z = -130 to +130, prow narrow, stern wide)
    b.fuselage([
      [-130,  2.5,  3.5,  3.5,  0.0],
      [-115, 11.0, 12.0,  9.5,  0.5],
      [ -90, 18.5, 19.0, 14.0,  1.5],
      [ -50, 23.0, 25.0, 17.0,  2.0],
      [   0, 24.5, 26.5, 18.0,  2.0],
      [  55, 24.0, 24.0, 16.5,  1.5],
      [  95, 28.0, 19.0, 14.5,  0.5],
      [ 124, 24.0, 14.0, 12.0,  0.0],
      [ 130, 19.0, 11.0, 10.0,  0.0],
    ], 12, PAL.ash, PAL.slate);

    // Vaulted gothic clerestory ridge along the nave roof
    b.taperBox(0, 28.0, -15, 17.0, 165.0, 6.5, 150.0, 10.5, PAL.ashLt);
    b.taperBox(0, 34.5, -15, 5.5, 148.0, 1.4, 138.0, 4.5, PAL.slate);
    // Rust-red prow crest fin & cathedral spire nose
    b.fin(0, 14.0, -118, 18.0, 28.0, 7.0, 18.0, 2.4, PAL.rust);

    // 10 pairs of heavy flying buttresses + glowing nave window slits along both flanks
    for (let i = 0; i < 10; i++) {
      const z = -78 + i * 16.5;
      for (const s of [-1, 1]) {
        // Buttress pier & sloped arch rib
        b.taperBox(s * 26.5, 10.0, z, 4.2, 3.6, 2.6, 2.8, 22.0, PAL.slate);
        b.strut([s * 26.0, 18.5, z], [s * 12.0, 27.5, z], 1.6, PAL.ash, 4, true);
        b.strut([s * 25.0, 9.0, z], [s * 18.0, 18.0, z], 1.2, PAL.slateDk, 4);
      }
    }
    // Continuous glowing cathedral slit of windows along both sides of the nave
    for (const s of [-1, 1]) {
      b.taperBox(s * 20.8, 18.5, -8, 1.4, 154.0, 1.4, 154.0, 4.4, PAL.slateDk);
      for (let i = 0; i < 12; i++) {
        const z = -76 + i * 12.5;
        l.taperBox(s * 21.6, 18.5, z, 0.5, 7.8, 0.5, 7.8, 2.8, PAL.litWarm);
      }
      // Forward prow glowing lancet slit
      l.taperBox(s * 10.5, 11.5, -104, 0.6, 14.0, 0.6, 14.0, 2.2, PAL.litWarm, rotY(s * 0.25));
    }

    // Vast 420 m swept thick wings (-210 to +210)
    for (const s of [-1, 1]) {
      // Inner thick wing deck (x = 20..120)
      b.wing(
        s,
        { x: s * 20,  y: 4.0, z: -65, chord: 138, thick: 17.5 },
        { x: s * 125, y: 7.0, z: -22, chord: 96,  thick: 11.5 },
        PAL.ash, PAL.slate, 4,
      );
      // Outer swept wing panel (x = 125..210)
      b.wing(
        s,
        { x: s * 125, y: 7.0,  z: -22, chord: 96, thick: 11.5 },
        { x: s * 210, y: 12.5, z:  46, chord: 46, thick: 4.8 },
        PAL.ash, PAL.slate, 3,
      );
      // Wing armour ribs & rust wingtip trim
      b.taperBox(s * 198, 12.5, 64, 16.0, 42.0, 14.0, 38.0, 3.8, PAL.rust);
      b.taperBox(s * 85,  13.5, 12, 3.2, 86.0, 2.2, 80.0, 3.5, PAL.slate);
      b.taperBox(s * 145, 13.0, 30, 2.8, 64.0, 1.8, 58.0, 3.0, PAL.slate);
      // Wingtip nav lamps
      l.sphere(s * 210.5, 12.8, 62, 2.2, 1.8, 3.0, 6, 4, s < 0 ? PAL.litRed : PAL.litGreen);
    }

    // Broad armoured stern tail deck (z = +72..+130, width ~96 m -> stern much wider than prow)
    b.bevelBox(0, 11.5, 98, 94.0, 8.5, 56.0, PAL.slate, 2.4, null, true);
    b.taperBox(0, 16.2, 98, 86.0, 48.0, 84.0, 46.0, 1.2, PAL.deck);
    for (const s of [-1, 1]) {
      // Twin canted cathedral-spire tail fins
      b.fin(s * 42.0, 14.0, 82.0, 38.0, 42.0, 16.0, 20.0, 3.6, PAL.ash, s * 6.5, PAL.rust);
      // Tail deck edge lights
      for (let k = 0; k < 4; k++) {
        l.taperBox(s * 43.0, 16.8, 78 + k * 14, 1.0, 2.6, 1.0, 2.6, 0.7, PAL.litWarm);
      }
    }

    // 8 huge ducted fans recessed in the wings (4 port, 4 starboard) + spin around Y
    const parts = {};
    const spin = [];
    const fanCoords = [
      [-55,  8.5, -18], [-88,  9.5,  -4], [-118, 10.5, 14], [-152, 11.8, 32],
      [ 55,  8.5, -18], [ 88,  9.5,  -4], [ 118, 10.5, 14], [ 152, 11.8, 32],
    ];
    for (let i = 0; i < 8; i++) {
      const [fx, fy, fz] = fanCoords[i];
      const rad = i % 4 === 3 ? 11.5 : 13.5;
      // Circular intake bezel torus & recessed shroud wall
      b.torus(fx, fy + 4.8, fz, rad, 2.1, 14, 6, PAL.slateDk);
      b.cylinder(fx, fy - 1.5, fz, rad * 0.96, rad * 0.92, 12.0, 12, PAL.soot, null, false, false);
      // Cross stator beams over intake
      b.strut([fx - rad, fy + 4.2, fz], [fx + rad, fy + 4.2, fz], 0.8, PAL.slate, 4);
      b.strut([fx, fy + 4.2, fz - rad], [fx, fy + 4.2, fz + rad], 0.8, PAL.slate, 4);

      const fname = 'fan' + i;
      const fb = createBuilder(520 + i);
      buildPropeller(fb, 6, rad * 0.88, 2.6, PAL.rust, PAL.ash, 'y');
      parts[fname] = makePart([fx, fy + 2.0, fz], fb, null, false);
      spin.push({ name: fname, axis: 'y', rate: (i < 4 ? 1 : -1) * 10 });
    }

    // Parts: turret0..turret5 (6 heavy barbetted turrets)
    const turretSpec = [
      [[  0, 25.0, -78], 0],
      [[-32, 16.5, -45],  0.45],
      [[ 32, 16.5, -45], -0.45],
      [[-72, 16.2,  36],  0.85],
      [[ 72, 16.2,  36], -0.85],
      [[  0, 16.8,  98],  PI],
    ];
    for (let i = 0; i < 6; i++) {
      const tb = createBuilder(540 + i);
      buildTurret(tb, {
        scale: 3.4, barrels: 2, elev: 0.16, yaw: turretSpec[i][1],
        col: PAL.slate, accent: PAL.ash, barrelLen: 3.5,
      });
      parts['turret' + i] = makePart(turretSpec[i][0], tb, null, true);
    }

    // Parts: engine0..engine3 (4 huge outboard thruster nacelles)
    const engCoords = [
      [-172,  6.5, 58],
      [-132,  5.0, 48],
      [ 132,  5.0, 48],
      [ 172,  6.5, 58],
    ];
    for (let i = 0; i < 4; i++) {
      const eb = createBuilder(560 + i);
      const el = createBuilder(570 + i, true);
      eb.bevelBox(0, 0, 0, 11.5, 9.0, 34.0, PAL.slate, 2.2, null, true);
      eb.torus(0, 0, -17.2, 4.4, 1.0, 10, 6, PAL.ash, rotEuler(PI * 0.5, 0, 0));
      eb.cylinder(0, 0, 18.2, 3.6, 4.6, 6.0, 10, PAL.soot, rotEuler(PI * 0.5, 0, 0));
      eb.taperBox(0, 3.8, 22.5, 6.2, 10.0, 7.6, 9.0, 0.8, PAL.soot);
      el.cylinder(0, 0, 21.3, 3.2, 3.2, 0.5, 10, PAL.litExhaust, rotEuler(PI * 0.5, 0, 0));
      parts['engine' + i] = makePart(engCoords[i], eb, el, true);
    }

    // Part: core (round glowing reactor port at the stern, radius 16)
    {
      const cb = createBuilder(580);
      const cl = createBuilder(581, true);
      const qZ = rotEuler(PI * 0.5, 0, 0);
      // Armoured outer iris ring (outer radius 16 m)
      cb.torus(0, 0, 0, 14.0, 2.0, 16, 6, PAL.slateDk, qZ);
      cb.cylinder(0, 0, -2.5, 15.2, 15.8, 5.0, 14, PAL.slate, qZ, false, true);
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * TAU;
        cb.strut([cos(a) * 14.5, sin(a) * 14.5, 1.2], [cos(a) * 6.5, sin(a) * 6.5, 3.0], 0.9, PAL.ash, 4);
      }
      // Glowing concentric reactor dome
      cl.sphere(0, 0, 0.5, 12.2, 12.2, 4.5, 14, 7, PAL.litCore);
      cl.torus(0, 0, 2.2, 8.0, 1.1, 12, 5, PAL.litWarm, qZ);
      parts.core = makePart([0, 0, 127.0], cb, cl, true, 16);
    }

    return { hull: b.finish(), lights: l.finish(), parts, spin };
  },

  // 6. 64 m coastal passenger ferry [2500] -> ~1850 tris
  ferry() {
    const b = createBuilder(601);
    const l = createBuilder(602, true);
    // 64 m tar hull (-32 to +32), narrow flared bow, broader stern
    b.shipHull([
      [-32.0, 0.14, 4.8, -2.0, 0.50, 0],
      [-27.5, 2.40, 4.4, -2.6, 0.65, 0],
      [-21.0, 4.70, 4.0, -3.1, 0.76, 0],
      [-12.0, 6.10, 3.8, -3.3, 0.84, 0],
      [  0.0, 6.30, 3.8, -3.3, 0.86, 0],
      [ 14.0, 6.20, 3.8, -3.3, 0.86, 0],
      [ 25.0, 5.75, 3.9, -3.0, 0.82, 0],
      [ 32.0, 4.80, 4.0, -2.1, 0.76, 0],
    ], { boot: PAL.boot, lower: PAL.tar, upper: PAL.tar, deck: PAL.deck });

    // Cream bulwark rail + rub rail along waterline
    for (const s of [-1, 1]) {
      b.taperBox(s * 6.25, 4.35, 3.0, 0.25, 44.0, 0.22, 44.0, 0.9, PAL.cream);
      b.taperBox(s * 6.35, 1.8,  2.0, 0.3,  46.0, 0.25, 46.0, 0.35, PAL.soot);
    }

    // Two-tier cream passenger superstructure + raked wheelhouse + bridge wings
    b.bevelBox(0, 5.65, 1.5, 10.6, 3.4, 38.0, PAL.cream, 0.35, null, true);
    b.bevelBox(0, 8.55, 0.5, 9.2,  2.8, 31.0, PAL.creamWarm, 0.32, null, true);
    // Forward raked wheelhouse & bridge wings
    b.taperBox(0, 11.1, -10.5, 8.6, 7.5, 7.6, 6.2, 2.5, PAL.cream, null, 0, 0.55);
    b.bevelBox(0, 10.8, -11.4, 13.4, 1.35, 2.4, PAL.cream, 0.16);
    b.taperBox(0, 11.2, -14.1, 7.4, 0.22, 6.8, 0.2, 0.95, PAL.glass);
    l.taperBox(0, 11.2, -14.22, 6.6, 0.1, 6.2, 0.1, 0.62, PAL.litWarm);

    // Two long rows of warm glowing passenger windows on both sides
    for (const s of [-1, 1]) {
      for (let i = 0; i < 11; i++) {
        const z = -14.5 + i * 3.1;
        l.taperBox(s * 5.34, 5.95, z, 0.08, 1.65, 0.08, 1.65, 0.95, PAL.litWarm);
        if (i < 9) {
          l.taperBox(s * 4.64, 8.85, z + 1.8, 0.08, 1.55, 0.08, 1.55, 0.85, PAL.litWarm);
        }
      }
      // Side bridge wing nav lamps
      l.sphere(s * 6.75, 11.1, -11.8, 0.22, 0.22, 0.22, 6, 4, s < 0 ? PAL.litRed : PAL.litGreen);
    }

    // Single raked funnel amidships with signal-orange band & soot cap
    const qFun = rotEuler(0.14, 0, 0);
    b.cylinder(0, 12.6, 1.2, 1.55, 1.85, 5.6, 12, PAL.tar, qFun);
    b.cylinder(0, 12.9, 1.25, 1.68, 1.76, 1.8, 12, PAL.orange, qFun, false, false);
    b.cylinder(0, 15.2, 1.55, 1.52, 1.58, 0.9, 12, PAL.soot, qFun);

    // Four lifeboats in davits (2 port, 2 starboard)
    for (const s of [-1, 1]) {
      for (const lz of [-2.0, 9.5]) {
        buildLifeboat(b, s * 5.35, 10.1, lz, 6.4, PAL.orange, PAL.cream, s);
      }
    }

    // Foremast & mainmast with masthead warm light
    b.cylinder(0, 15.2, -10.2, 0.14, 0.34, 7.6, 8, PAL.cream);
    b.strut([-2.6, 16.5, -10.2], [2.6, 16.5, -10.2], 0.1, PAL.cream, 4);
    b.strut([0, 12.4, -10.2], [0, 17.6, -13.0], 0.08, PAL.tar, 4);
    l.sphere(0, 19.2, -10.2, 0.3, 0.3, 0.3, 6, 4, PAL.litWarm);
    b.cylinder(0, 12.0, 18.5, 0.12, 0.24, 6.4, 6, PAL.cream);
    l.sphere(0, 15.3, 18.5, 0.22, 0.22, 0.22, 6, 4, PAL.litWarm);

    // Deck railings fore & aft + anchor windlass
    b.railing([[-4.6, 3.85, -21], [-2.2, 4.4, -28], [2.2, 4.4, -28], [4.6, 3.85, -21]], 1.0, PAL.cream, 6);
    b.railing([[-4.8, 3.9, 22], [-4.5, 4.0, 31], [4.5, 4.0, 31], [4.8, 3.9, 22]], 1.0, PAL.cream, 6);
    b.cylinder(0, 4.4, -23.5, 0.65, 0.72, 1.0, 8, PAL.tar);

    return { hull: b.finish(), lights: l.finish(), parts: {}, spin: [] };
  },

  // 7. 26 m fast attack boat [900] -> ~700 tris
  boat() {
    const b = createBuilder(701);
    const l = createBuilder(702, true);
    // 26 m sharp-bowed planing hull (-13 to +13)
    b.shipHull([
      [-13.0, 0.08, 2.3, -0.5, 0.45, 0],
      [ -9.8, 1.25, 2.1, -1.0, 0.65, 0],
      [ -5.5, 2.35, 1.9, -1.2, 0.78, 0],
      [  0.0, 2.85, 1.8, -1.2, 0.86, 0],
      [  7.5, 2.85, 1.7, -1.1, 0.88, 0],
      [ 13.0, 2.65, 1.6, -0.9, 0.90, 0],
    ], { boot: PAL.boot, lower: PAL.slateDk, upper: PAL.slate, deck: PAL.deck });

    // Prominent longitudinal spray rails along forward chines + transom exhausts
    for (const s of [-1, 1]) {
      b.strut([s * 0.25, 0.6, -12.4], [s * 2.55, 0.55, -2.5], 0.16, PAL.ash, 4, true);
      b.strut([s * 0.18, 1.25, -12.6], [s * 2.75, 1.15, -1.0], 0.14, PAL.slateDk, 4, true);
      b.taperBox(s * 2.7, 1.45, 2.0, 0.16, 12.0, 0.16, 12.0, 0.22, PAL.rust);
      b.cylinder(s * 1.2, 0.5, 13.15, 0.28, 0.32, 0.5, 8, PAL.soot, rotEuler(PI * 0.5, 0, 0));
    }

    // Low angular armoured wheelhouse & bridge slits
    b.taperBox(0, 2.65, -0.2, 3.8, 7.6, 3.0, 5.8, 1.85, PAL.slate, null, 0, 0.45);
    b.taperBox(0, 3.85, 0.6, 2.5, 3.6, 2.0, 2.8, 0.85, PAL.ash);
    b.taperBox(0, 2.95, -3.55, 2.8, 0.25, 2.5, 0.2, 0.52, PAL.glass);
    l.taperBox(0, 2.95, -3.65, 2.4, 0.08, 2.2, 0.08, 0.28, PAL.litWarm);
    for (const s of [-1, 1]) {
      l.sphere(s * 1.75, 3.4, -2.2, 0.14, 0.14, 0.14, 6, 4, s < 0 ? PAL.litRed : PAL.litGreen);
    }

    // Raked radar mast
    b.strut([0, 4.1, 1.0], [0, 7.4, 2.5], 0.18, PAL.ash, 6);
    b.strut([0, 4.1, 2.4], [0, 6.8, 2.2], 0.1, PAL.slateDk, 4);
    b.bevelBox(0, 7.45, 2.5, 2.2, 0.35, 0.45, PAL.ash, 0.06);
    l.sphere(0, 7.85, 2.5, 0.14, 0.14, 0.14, 6, 4, PAL.litRed);

    // Aft angled launcher tubes
    const qTube = rotEuler(0.28 - PI * 0.5, 0, 0);
    for (const s of [-1, 1]) {
      b.cylinder(s * 1.55, 2.35, 8.0, 0.36, 0.38, 4.8, 8, PAL.slateDk, qTube);
    }

    // Part: foredeck gun
    const gb = createBuilder(710);
    buildTurret(gb, { scale: 0.72, barrels: 1, elev: 0.16, col: PAL.slate, accent: PAL.ash, barrelLen: 3.4 });
    const parts = { gun: makePart([0, 1.98, -7.2], gb, null, true) };

    return { hull: b.finish(), lights: l.finish(), parts, spin: [] };
  },

  // 8. 128 m frigate [3500] -> ~2650 tris
  frigate() {
    const b = createBuilder(801);
    const l = createBuilder(802, true);
    // 128 m raked-bow warship hull (-64 to +64)
    b.shipHull([
      [-64.0, 0.10, 6.6, -2.5, 0.40, 0],
      [-55.0, 2.40, 6.0, -4.0, 0.58, 0],
      [-42.0, 4.80, 5.4, -4.8, 0.72, 0],
      [-26.0, 6.80, 5.0, -5.2, 0.80, 0],
      [ -4.0, 7.50, 4.8, -5.4, 0.84, 0],
      [ 24.0, 7.40, 4.8, -5.4, 0.84, 0],
      [ 48.0, 6.90, 4.7, -4.8, 0.82, 0],
      [ 64.0, 6.10, 4.6, -3.0, 0.78, 0],
    ], { boot: PAL.boot, lower: PAL.slateDk, upper: PAL.slate, deck: PAL.deck });

    // Stepped ash & slate armoured superstructure
    b.bevelBox(0, 6.8, -8.0, 11.4, 4.2, 36.0, PAL.ash, 0.45, null, true);
    b.bevelBox(0, 10.2, -13.5, 9.6, 3.4, 18.0, PAL.ashLt, 0.4, null, true);
    b.taperBox(0, 13.0, -16.5, 8.6, 8.8, 7.4, 7.2, 2.8, PAL.slate, null, 0, 0.6);
    b.bevelBox(0, 12.6, -18.2, 13.6, 1.3, 2.4, PAL.ash, 0.18);
    b.taperBox(0, 13.2, -20.8, 7.0, 0.25, 6.4, 0.22, 0.9, PAL.glass);
    l.taperBox(0, 13.2, -20.92, 6.2, 0.1, 5.8, 0.1, 0.45, PAL.litWarm);
    // Aft hangar & gun deck house
    b.bevelBox(0, 6.9, 25.0, 11.2, 4.4, 19.0, PAL.slate, 0.4, null, true);
    b.taperBox(0, 6.7, 34.6, 5.6, 0.3, 5.6, 0.3, 3.4, PAL.soot);

    // Tall open steel lattice mast amidships (y = 12..31)
    const mBase = [[-2.4, 11.8, -10.0], [2.4, 11.8, -10.0], [2.4, 11.8, -5.2], [-2.4, 11.8, -5.2]];
    const mTop  = [[-1.0, 29.5,  -8.4], [1.0, 29.5,  -8.4], [1.0, 29.5, -6.4], [-1.0, 29.5, -6.4]];
    for (let i = 0; i < 4; i++) b.strut(mBase[i], mTop[i], 0.2, PAL.ash, 4);
    const tiers = 4;
    for (let t = 0; t < tiers; t++) {
      const f0 = t / tiers, f1 = (t + 1) / tiers;
      const lerp4 = (f) => mBase.map((p, i) => [
        p[0] + (mTop[i][0] - p[0]) * f,
        p[1] + (mTop[i][1] - p[1]) * f,
        p[2] + (mTop[i][2] - p[2]) * f,
      ]);
      const r0 = lerp4(f0), r1 = lerp4(f1);
      for (let i = 0; i < 4; i++) {
        const j = (i + 1) % 4;
        b.strut(r1[i], r1[j], 0.13, PAL.slate, 4);
        b.strut(r0[i], r1[j], 0.11, PAL.slate, 4);
        b.strut(r0[j], r1[i], 0.11, PAL.slate, 4);
      }
    }
    b.bevelBox(0, 29.8, -7.4, 2.8, 0.7, 2.8, PAL.slate, 0.12);
    // Yardarms & mast dome
    b.strut([-5.6, 22.5, -7.4], [5.6, 22.5, -7.4], 0.14, PAL.ash, 4);
    b.sphere(0, 15.8, -16.8, 1.3, 1.2, 1.3, 8, 5, PAL.ashLt);

    // Raked funnel with rust-red band & soot crown
    const qFun = rotEuler(0.16, 0, 0);
    b.cylinder(0, 12.2, 6.2, 2.0, 2.5, 8.2, 12, PAL.slate, qFun);
    b.cylinder(0, 13.0, 6.35, 2.18, 2.3, 2.2, 12, PAL.rust, qFun, false, false);
    b.cylinder(0, 16.0, 6.85, 1.92, 2.04, 1.2, 12, PAL.soot, qFun);

    // Ship's boats, midships launcher pods, railings & aft landing deck lights
    for (const s of [-1, 1]) {
      buildLifeboat(b, s * 6.0, 8.2, 11.0, 7.2, PAL.slateDk, PAL.ash, s);
      b.taperBox(s * 3.8, 9.6, 0.2, 1.6, 5.2, 1.4, 4.6, 1.4, PAL.slateDk, rotEuler(0.32, s * 0.2, 0));
      l.sphere(s * 6.9, 12.9, -18.4, 0.26, 0.26, 0.26, 6, 4, s < 0 ? PAL.litRed : PAL.litGreen);
      // Aft landing pad edge lights
      for (let k = 0; k < 4; k++) {
        l.taperBox(s * 5.6, 4.78, 38 + k * 7, 0.25, 0.6, 0.25, 0.6, 0.22, PAL.litWarm);
      }
    }
    b.railing([[-4.6, 5.4, -42], [-2.2, 6.0, -56], [2.2, 6.0, -56], [4.6, 5.4, -42]], 1.1, PAL.ash, 9);
    b.railing([[-6.5, 4.7, 36], [-5.9, 4.65, 62], [5.9, 4.65, 62], [6.5, 4.7, 36]], 1.1, PAL.ash, 9);

    // Parts: gun0 (fore), gun1 (aft) + spinning radar atop lattice mast
    const parts = {};
    for (const [name, pos, yaw] of [
      ['gun0', [0, 5.3, -38.0], 0],
      ['gun1', [0, 9.1,  29.5], PI],
    ]) {
      const gb = createBuilder(name === 'gun0' ? 810 : 811);
      buildTurret(gb, { scale: 1.65, barrels: 2, elev: 0.16, yaw, col: PAL.slate, accent: PAL.ash, barrelLen: 3.8 });
      parts[name] = makePart(pos, gb, null, true);
    }
    const rb = createBuilder(820);
    rb.cylinder(0, 0.45, 0, 0.42, 0.52, 0.9, 8, PAL.slateDk);
    rb.bevelBox(0, 1.35, 0, 6.2, 1.25, 0.62, PAL.ashLt, 0.14);
    rb.strut([-3.0, 1.35, -0.35], [3.0, 1.35, -0.35], 0.12, PAL.rust, 4);
    parts.radar = makePart([0, 30.2, -7.4], rb, null, false);

    return {
      hull: b.finish(),
      lights: l.finish(),
      parts,
      spin: [{ name: 'radar', axis: 'y', rate: 2.2 }],
    };
  },

  // 9. 150 m cargo freighter [2200] -> ~1680 tris
  freighter() {
    const b = createBuilder(901);
    const l = createBuilder(902, true);
    // 150 m cargo hull (-75 to +75)
    b.shipHull([
      [-75.0,  0.16, 8.8, -4.0, 0.46, 0],
      [-64.0,  4.20, 8.2, -5.5, 0.66, 0],
      [-50.0,  8.40, 7.6, -6.5, 0.80, 0],
      [-34.0, 10.80, 6.4, -7.0, 0.88, 0],
      [  0.0, 11.00, 6.4, -7.0, 0.90, 0],
      [ 36.0, 10.90, 6.4, -7.0, 0.90, 0],
      [ 58.0, 10.20, 7.2, -6.2, 0.86, 0],
      [ 75.0,  8.80, 7.5, -4.0, 0.80, 0],
    ], { boot: PAL.boot, lower: PAL.tar, upper: PAL.tar, deck: PAL.deck });

    // Raised forecastle & bulwarks
    b.bevelBox(0, 7.8, -58.0, 13.0, 2.2, 16.0, PAL.tar, 0.35);
    for (const s of [-1, 1]) {
      b.taperBox(s * 10.8, 7.0, 0.0, 0.4, 88.0, 0.35, 88.0, 1.2, PAL.tar);
    }

    // Three cargo hold hatch coamings loaded with tarpaulin-draped deck cargo
    for (const hz of [-34.0, -7.0, 20.0]) {
      b.bevelBox(0, 7.2, hz, 14.8, 1.8, 18.5, PAL.slateDk, 0.25);
      // Draped multi-faceted tarpaulin cover over irregular crates
      b.taperBox(0, 9.5, hz, 13.4, 16.5, 11.2, 14.2, 3.2, PAL.tarp);
      b.taperBox(-2.2, 11.6, hz - 1.5, 6.2, 7.5, 4.8, 6.0, 1.4, PAL.tarp);
      b.taperBox( 2.8, 11.4, hz + 2.5, 5.4, 6.8, 4.2, 5.4, 1.1, PAL.sandbag);
      // Lashing straps over tarpaulin
      for (const dz of [-5.5, 0, 5.5]) {
        b.taperBox(0, 9.6, hz + dz, 13.7, 0.35, 11.5, 0.35, 3.3, PAL.soot);
      }
    }

    // Three pedestal jib cranes between holds
    buildCrane(b, 0, 6.4, -46.0, 11.0, 18.0,  0.35, PAL.orange);
    buildCrane(b, 0, 6.4, -20.5, 11.5, 19.0, -0.42, PAL.orange);
    buildCrane(b, 0, 6.4,   6.5, 11.5, 19.0,  0.28, PAL.orange);

    // Tall aft cream accommodation block & bridge tower (z = +42..+64)
    b.bevelBox(0, 11.2, 52.0, 18.2, 8.2, 18.5, PAL.cream, 0.55, null, true);
    b.bevelBox(0, 16.8, 50.5, 15.6, 4.2, 14.0, PAL.creamWarm, 0.45, null, true);
    // Bridge wings extending past hull beam
    b.bevelBox(0, 20.4, 48.0, 24.4, 2.8, 6.2, PAL.cream, 0.25);
    b.taperBox(0, 20.6, 44.8, 15.2, 0.3, 14.4, 0.25, 1.15, PAL.glass);
    l.taperBox(0, 20.6, 44.65, 14.0, 0.12, 13.2, 0.12, 0.65, PAL.litWarm);
    // Rows of warm aft cabin windows
    for (let row = 0; row < 2; row++) {
      const wy = 10.0 + row * 3.0;
      for (let i = -3; i <= 3; i++) {
        l.taperBox(i * 2.2, wy, 42.65, 1.1, 0.12, 1.1, 0.12, 0.85, PAL.litWarm);
      }
      for (const s of [-1, 1]) {
        for (let k = 0; k < 4; k++) {
          l.taperBox(s * 9.18, wy, 45.5 + k * 4.2, 0.12, 1.2, 0.12, 1.2, 0.85, PAL.litWarm);
        }
      }
    }
    for (const s of [-1, 1]) {
      l.sphere(s * 12.25, 20.8, 46.5, 0.34, 0.34, 0.34, 6, 4, s < 0 ? PAL.litRed : PAL.litGreen);
    }

    // Aft funnel with orange band & soot cap + radar mast
    const qFun = rotEuler(0.12, 0, 0);
    b.cylinder(0, 21.8, 57.5, 2.2, 2.7, 8.6, 12, PAL.tar, qFun);
    b.cylinder(0, 22.8, 57.6, 2.38, 2.52, 2.2, 12, PAL.orange, qFun, false, false);
    b.cylinder(0, 25.8, 58.0, 2.12, 2.24, 1.2, 12, PAL.soot, qFun);
    b.cylinder(0, 25.6, 48.0, 0.22, 0.48, 8.5, 8, PAL.cream);
    b.strut([-3.6, 26.8, 48.0], [3.6, 26.8, 48.0], 0.14, PAL.cream, 4);
    l.sphere(0, 30.1, 48.0, 0.35, 0.35, 0.35, 6, 4, PAL.litWarm);

    // Aft lifeboats
    for (const s of [-1, 1]) {
      buildLifeboat(b, s * 9.4, 15.5, 54.0, 7.6, PAL.orange, PAL.cream, s);
    }

    return { hull: b.finish(), lights: l.finish(), parts: {}, spin: [] };
  },

  // 10. 265 m ice-breaking flagship Meridian [7000] -> ~5150 tris
  flagship() {
    const b = createBuilder(1001);
    const l = createBuilder(1002, true);
    // 265 m spoon-bow ice-breaker hull (-132.5 to +132.5)
    b.shipHull([
      [-132.5,  0.30, 12.6,  -2.0, 0.42, 0],
      [-120.0,  4.80, 11.8,  -5.5, 0.56, 0],
      [-102.0,  9.20, 11.0,  -8.2, 0.68, 0],
      [ -78.0, 13.60, 10.2,  -9.5, 0.78, 0],
      [ -48.0, 16.40,  9.6, -10.2, 0.84, 0],
      [ -12.0, 17.20,  9.4, -10.4, 0.86, 0],
      [  34.0, 17.00,  9.4, -10.4, 0.86, 0],
      [  74.0, 16.40,  9.2,  -9.8, 0.84, 0],
      [ 108.0, 15.60,  9.0,  -8.2, 0.82, 0],
      [ 132.5, 14.20,  8.8,  -5.5, 0.78, 0],
    ], { boot: PAL.boot, lower: PAL.tar, upper: PAL.tar, deck: PAL.deck });

    // Heavy reinforced ice-breaker belt along waterline & flared bow plates
    for (const s of [-1, 1]) {
      b.taperBox(s * 16.9, 1.5, 12.0, 1.1, 145.0, 0.9, 142.0, 3.2, PAL.slateDk);
      b.strut([s * 1.4, 2.2, -126.0], [s * 16.4, 2.0, -56.0], 0.9, PAL.slateDk, 6, true);
      b.taperBox(s * 16.8, 8.8, 12.0, 0.55, 136.0, 0.5, 134.0, 1.1, PAL.orange);
    }

    // Sweeping raked amidships tower superstructure (multi-deck cream & slate)
    b.bevelBox(0, 12.4, -8.0, 26.0, 6.2, 86.0, PAL.cream, 0.85, null, true);
    b.bevelBox(0, 18.0, -6.0, 21.6, 5.4, 66.0, PAL.creamWarm, 0.75, null, true);
    b.taperBox(0, 24.4, -12.0, 17.5, 36.0, 12.2, 24.0, 7.6, PAL.cream, null, 0, 5.5);
    // Swept tower flying buttress fins & side sponsons
    for (const s of [-1, 1]) {
      b.taperBox(s * 14.2, 13.5, -18.0, 3.8, 32.0, 2.2, 22.0, 7.0, PAL.slate);
      b.taperBox(s * 13.2, 13.5,  24.0, 3.6, 26.0, 2.0, 18.0, 6.5, PAL.slate);
      b.fin(s * 7.8, 20.5, -24.0, 18.0, 22.0, 6.5, 12.0, 1.8, PAL.cream, -s * 1.8, PAL.orange);
    }

    // Rows of small glowing windows along hull flanks & superstructure tiers
    for (const s of [-1, 1]) {
      for (let i = 0; i < 18; i++) {
        const wz = -52 + i * 7.6;
        l.taperBox(s * 16.95, 6.8, wz, 0.14, 1.35, 0.14, 1.35, 0.72, PAL.litWarm);
      }
      for (let i = 0; i < 14; i++) {
        const wz = -44 + i * 5.8;
        l.taperBox(s * 13.08, 13.2, wz, 0.14, 1.5, 0.14, 1.5, 0.85, PAL.litWarm);
      }
      for (let i = 0; i < 10; i++) {
        const wz = -34 + i * 5.8;
        l.taperBox(s * 10.88, 18.6, wz, 0.14, 1.5, 0.14, 1.5, 0.85, PAL.litWarm);
      }
    }

    // Twin raked funnels with signal-orange bands & soot crowns
    const qFun = rotEuler(0.22, 0, 0);
    for (const fz of [6.0, 24.0]) {
      b.cylinder(0, 26.0, fz, 3.1, 4.1, 11.5, 12, PAL.tar, qFun);
      b.cylinder(0, 27.6, fz + 0.4, 3.4, 3.65, 2.8, 12, PAL.orange, qFun, false, false);
      b.cylinder(0, 31.2, fz + 1.2, 2.95, 3.15, 1.8, 12, PAL.soot, qFun);
    }

    // Swept main radar mast, yardarms & dome arrays
    b.taperBox(0, 38.0, -4.0, 5.2, 7.6, 2.2, 3.4, 14.0, PAL.cream, null, 0, 3.8);
    b.strut([-9.5, 40.5, -2.5], [9.5, 40.5, -2.5], 0.28, PAL.cream, 4);
    b.strut([-6.2, 44.0, -1.8], [6.2, 44.0, -1.8], 0.22, PAL.orange, 4);
    b.sphere(0, 46.2, -1.2, 2.2, 2.0, 2.2, 10, 6, PAL.ashLt);
    b.sphere(0, 29.2, 15.0, 2.4, 2.1, 2.4, 10, 6, PAL.ashLt);
    l.sphere(0, 48.6, -1.2, 0.45, 0.45, 0.45, 6, 4, PAL.litRed);

    // Superfiring forward gun barbette step + aft helicopter hangar & flight deck
    b.bevelBox(0, 11.2, -62.0, 14.5, 3.8, 16.0, PAL.slate, 0.55, null, true);
    b.bevelBox(0, 13.0,  62.0, 22.0, 7.6, 24.0, PAL.cream, 0.65, null, true);
    b.taperBox(0, 12.6,  74.1, 11.5, 0.4, 11.5, 0.4, 5.8, PAL.soot);
    // Helicopter landing circle & perimeter deck lights aft (z = +80..+126)
    b.torus(0, 9.05, 102.0, 9.5, 0.32, 18, 5, PAL.orange);
    b.taperBox(0, 9.08, 102.0, 2.2, 10.5, 2.2, 10.5, 0.12, PAL.cream);
    for (const s of [-1, 1]) {
      b.taperBox(s * 3.8, 9.08, 102.0, 1.4, 10.5, 1.4, 10.5, 0.12, PAL.cream);
      for (let k = 0; k < 6; k++) {
        l.taperBox(s * 13.8, 9.2, 80 + k * 8.4, 0.45, 0.9, 0.45, 0.9, 0.35, PAL.litWarm);
      }
      // Four ship's boats & 2 deck cranes
      buildLifeboat(b, s * 13.2, 16.2, 4.0, 9.5, PAL.orange, PAL.cream, s);
      buildLifeboat(b, s * 13.2, 16.2, 22.0, 9.5, PAL.orange, PAL.cream, s);
      buildCrane(b, s * 10.5, 16.5, 58.0, 8.5, 14.0, s * 0.5, PAL.orange);
    }

    // Bow & helideck railings
    b.railing([[-11.5, 10.4, -78], [-6.5, 11.4, -108], [0, 12.6, -130], [6.5, 11.4, -108], [11.5, 10.4, -78]], 1.3, PAL.cream, 14);
    b.railing([[-15.2, 9.1, 78], [-14.0, 8.9, 130], [14.0, 8.9, 130], [15.2, 9.1, 78]], 1.2, PAL.cream, 14);

    // Part: bridge (swept multi-tier command bridge amidships with warm lit windows)
    const parts = {};
    {
      const pb = createBuilder(1010);
      const pl = createBuilder(1011, true);
      pb.bevelBox(0, 0, 0, 18.0, 4.8, 13.5, PAL.cream, 0.55, null, true);
      pb.bevelBox(0, 0.6, -2.5, 31.0, 2.6, 5.2, PAL.creamWarm, 0.35);
      pb.taperBox(0, 3.4, 0.5, 14.0, 9.5, 11.0, 7.2, 2.2, PAL.slate);
      // Wraparound dark glass & warm illuminated bridge windows
      pb.taperBox(0, 0.8, -6.75, 16.2, 0.35, 15.2, 0.3, 1.65, PAL.glass);
      pl.taperBox(0, 0.8, -6.92, 15.0, 0.14, 14.2, 0.14, 0.92, PAL.litWarm);
      for (const s of [-1, 1]) {
        pb.taperBox(s * 9.05, 0.8, -1.2, 0.2, 8.6, 0.2, 8.2, 1.45, PAL.glass);
        pl.taperBox(s * 9.14, 0.8, -1.2, 0.1, 7.6, 0.1, 7.2, 0.85, PAL.litWarm);
        pl.sphere(s * 15.6, 1.2, -3.5, 0.45, 0.45, 0.45, 6, 4, s < 0 ? PAL.litRed : PAL.litGreen);
      }
      parts.bridge = makePart([0, 28.8, -14.5], pb, pl, true);
    }

    // Parts: turret0..turret3 (4 heavy twin-barrel turrets)
    const tSpec = [
      [[  0, 10.2, -88.0],  0],
      [[  0, 13.1, -62.0],  0],
      [[-12.2, 15.5, 38.0],  PI * 0.45],
      [[ 12.2, 15.5, 38.0], -PI * 0.45],
    ];
    for (let i = 0; i < 4; i++) {
      const tb = createBuilder(1020 + i);
      buildTurret(tb, {
        scale: 2.85, barrels: 2, elev: 0.15, yaw: tSpec[i][1],
        col: PAL.slate, accent: PAL.cream, barrelCol: PAL.tar, barrelLen: 3.9,
      });
      parts['turret' + i] = makePart(tSpec[i][0], tb, null, true);
    }

    return { hull: b.finish(), lights: l.finish(), parts, spin: [] };
  },

  // 11. 96 m ice-breaking submarine [1500] -> ~1140 tris
  submarine() {
    const b = createBuilder(1101);
    const l = createBuilder(1102, true);
    // 96 m hull (-48 to +48); vertical extent y = -6.8 to +3.4 -> top third above y=0!
    // Narrow ice-cutting prow at -Z, broader stern hydroplanes at +Z.
    b.fuselage([
      [-48.0, 0.14, 0.90, 1.40, -1.5],
      [-42.0, 1.80, 2.20, 3.40, -1.6],
      [-32.0, 3.60, 3.60, 4.60, -1.7],
      [-18.0, 5.10, 4.80, 5.10, -1.7],
      [  0.0, 5.30, 5.05, 5.10, -1.7],
      [ 20.0, 4.90, 4.70, 4.90, -1.7],
      [ 34.0, 3.40, 3.60, 3.80, -1.6],
      [ 43.0, 1.75, 2.00, 2.20, -1.5],
      [ 48.0, 0.35, 0.65, 0.65, -1.5],
    ], 12, PAL.subHull, PAL.tar);

    // Raised flat casing deck along spine (above waterline at y = +3.35)
    b.bevelBox(0, 2.55, -2.0, 4.6, 1.8, 68.0, PAL.subDeck, 0.45, null, true);
    // Limber / flood vents along casing sides
    for (const s of [-1, 1]) {
      for (let i = 0; i < 8; i++) {
        b.taperBox(s * 2.4, 2.2, -26 + i * 7.5, 0.15, 2.2, 0.15, 2.2, 0.55, PAL.soot);
      }
    }

    // Reinforced ice-breaking conning tower / sail (rises to y = +9.6)
    b.fuselage([
      [-21.5, 0.12, 3.2, 0.2, 6.2],
      [-18.5, 1.55, 3.4, 0.4, 6.2],
      [ -9.0, 1.65, 3.4, 0.4, 6.2],
      [ -6.0, 0.95, 3.1, 0.4, 6.2],
      [ -4.8, 0.15, 2.7, 0.4, 6.2],
    ], 10, PAL.subHull, PAL.subDeck);
    // Rust-red band on sail & enclosed bridge screen
    b.taperBox(0, 8.9, -14.2, 3.1, 8.2, 2.8, 7.6, 0.65, PAL.rust);
    b.taperBox(0, 9.65, -16.8, 2.2, 2.6, 1.9, 2.2, 0.65, PAL.glass);
    l.sphere(0, 9.85, -18.2, 0.2, 0.2, 0.2, 6, 4, PAL.litWarm);
    // Ice-breaking horizontal diving fins on sail
    for (const s of [-1, 1]) {
      b.wing(
        s,
        { x: s * 1.4, y: 6.7, z: -17.5, chord: 3.4, thick: 0.42 },
        { x: s * 5.2, y: 6.7, z: -16.4, chord: 1.9, thick: 0.22 },
        PAL.subDeck, PAL.subHull, 2,
      );
    }
    // Periscopes & radar masts
    b.cylinder(0, 11.4, -14.8, 0.14, 0.22, 4.2, 6, PAL.steel);
    b.cylinder(0, 10.9, -12.2, 0.18, 0.26, 3.2, 6, PAL.slate);
    b.cylinder(0, 10.5, -10.2, 0.12, 0.18, 2.6, 6, PAL.steel);
    l.sphere(0, 13.6, -14.8, 0.16, 0.16, 0.16, 6, 4, PAL.litRed);

    // Broad stern horizontal hydroplanes (span 11.4 m -> stern wider than bow) & vertical rudders
    for (const s of [-1, 1]) {
      b.wing(
        s,
        { x: s * 1.4, y: -1.5, z: 38.5, chord: 5.8, thick: 0.65 },
        { x: s * 5.7, y: -1.5, z: 40.5, chord: 3.2, thick: 0.34 },
        PAL.subDeck, PAL.tar, 2,
      );
      // Endplate stabilizers & shrouded twin prop ducts
      b.fin(s * 5.7, -3.4, 40.2, 3.8, 3.4, 2.4, 0.6, 0.28, PAL.subHull);
      b.torus(s * 2.4, -1.5, 45.2, 1.35, 0.24, 10, 5, PAL.slateDk, rotEuler(PI * 0.5, 0, 0));
    }
    b.fin(0, -1.2, 38.5, 5.4, 6.2, 3.4, 1.8, 0.52, PAL.subHull);
    b.fin(0, -5.8, 39.2, 4.6, 5.4, 3.0, 1.4, 0.48, PAL.tar);

    return { hull: b.finish(), lights: l.finish(), parts: {}, spin: [] };
  },

  // 12. Six-wheeled lorry with canvas back [500] -> ~410 tris
  truck() {
    const b = createBuilder(1201);
    const l = createBuilder(1202, true);
    buildTruckChassis(b, l, PAL.slate, PAL.slateDk);
    // Wooden/steel truck bed sides
    b.bevelBox(0, 1.25, 1.7, 2.34, 0.65, 4.05, PAL.slateDk, 0.06);
    // Ribbed arched canvas canopy (lofted curved cover, CCW in XY for outward normals)
    const arcSec = (z, scale = 1) => [
      [ 1.12 * scale, 1.56, z],
      [ 1.12 * scale, 2.45, z],
      [ 0.78 * scale, 2.95, z],
      [ 0.00,         3.12, z],
      [-0.78 * scale, 2.95, z],
      [-1.12 * scale, 2.45, z],
      [-1.12 * scale, 1.56, z],
    ];
    b.loft(
      [arcSec(-0.22, 1.0), arcSec(0.8, 1.02), arcSec(1.8, 0.99), arcSec(2.8, 1.02), arcSec(3.68, 1.0)],
      PAL.tarp,
      { closed: true, smooth: true, capFront: true, capBack: true, creaseDot: 0.4 },
    );
    return { hull: b.finish(), lights: l.finish(), parts: {}, spin: [] };
  },

  // 13. Anti-aircraft gun lorry (same chassis + quad gun part `gun`) [700] -> ~676 tris
  flakTruck() {
    const b = createBuilder(1301);
    const l = createBuilder(1302, true);
    buildTruckChassis(b, l, PAL.slate, PAL.slateDk);
    // Flatbed deck, fold-down side rails, ammo lockers, stabilizer jacks
    b.bevelBox(0, 1.06, 1.65, 2.46, 0.28, 4.15, PAL.slateDk, 0.05);
    for (const s of [-1, 1]) {
      b.taperBox(s * 1.18, 1.4, 1.65, 0.14, 3.9, 0.14, 3.9, 0.42, PAL.ash);
      b.taperBox(s * 1.32, 0.48, 3.2, 0.22, 0.22, 0.16, 0.16, 0.92, PAL.soot);
    }
    b.taperBox(0, 1.42, 0.1, 1.7, 0.65, 1.6, 0.6, 0.55, PAL.rust);

    // Part: quad anti-aircraft gun on turntable
    const gb = createBuilder(1310);
    const elev = 0.52;
    const qB = rotEuler(elev - PI * 0.5, 0, 0);
    gb.cylinder(0, 0.25, 0, 0.72, 0.85, 0.5, 8, PAL.slateDk);
    gb.bevelBox(0, 0.85, 0.25, 1.15, 0.85, 1.15, PAL.slate, 0.12);
    // Angled armoured gun shield with rust-red trim stripe
    gb.taperBox(0, 1.05, -0.45, 1.72, 0.16, 1.42, 0.14, 1.25, PAL.ash, rotEuler(0.22, 0, 0));
    gb.taperBox(0, 1.35, -0.38, 1.5, 0.18, 1.45, 0.16, 0.22, PAL.rust, rotEuler(0.22, 0, 0));
    // Twin side ammo drums
    for (const s of [-1, 1]) {
      gb.cylinder(s * 0.76, 1.0, 0.15, 0.34, 0.34, 0.32, 8, PAL.slateDk, rotEuler(0, 0, PI * 0.5));
    }
    // Four parallel elevated barrels (2x2 quad array)
    const dirY = sin(elev), dirZ = -cos(elev);
    for (const ox of [-0.28, 0.28]) {
      for (const oy of [-0.2, 0.2]) {
        const dist = 1.45;
        gb.cylinder(ox, 1.05 + oy + dirY * dist, -0.15 + dirZ * dist, 0.055, 0.085, 2.6, 6, PAL.soot, qB);
      }
    }
    const parts = { gun: makePart([0, 1.22, 1.75], gb, null, true) };

    return { hull: b.finish(), lights: l.finish(), parts, spin: [] };
  },

  // 14. Coastal radar dish (26 m tower + curved lattice dish) [1800] -> ~1360 tris
  dish() {
    const b = createBuilder(1401);
    const l = createBuilder(1402, true);
    // Sloped octagonal concrete foot bunker (y = 0..3.4)
    b.cylinder(0, 1.7, 0, 5.2, 6.4, 3.4, 8, PAL.concrete);
    b.bevelBox(0, 1.8, -5.0, 4.2, 2.8, 3.2, PAL.concrete, 0.22);
    b.taperBox(0, 1.35, -6.65, 1.5, 0.14, 1.5, 0.14, 2.1, PAL.slateDk);
    l.taperBox(1.2, 2.1, -6.64, 0.65, 0.08, 0.65, 0.08, 0.45, PAL.litWarm);

    // 26 m 4-legged tapered steel lattice tower (y = 3.2..26.0)
    const bR = 4.2, tR = 1.65;
    const base = [[-bR, 3.2, -bR], [bR, 3.2, -bR], [bR, 3.2, bR], [-bR, 3.2, bR]];
    const top  = [[-tR, 26.0, -tR], [tR, 26.0, -tR], [tR, 26.0, tR], [-tR, 26.0, tR]];
    for (let i = 0; i < 4; i++) b.strut(base[i], top[i], 0.3, PAL.slate, 4);

    const tiers = 5;
    for (let t = 0; t < tiers; t++) {
      const f0 = t / tiers, f1 = (t + 1) / tiers;
      const ring = (f) => base.map((p, i) => [
        p[0] + (top[i][0] - p[0]) * f,
        p[1] + (top[i][1] - p[1]) * f,
        p[2] + (top[i][2] - p[2]) * f,
      ]);
      const r0 = ring(f0), r1 = ring(f1);
      const braceCol = t === 3 ? PAL.rust : PAL.ash;
      for (let i = 0; i < 4; i++) {
        const j = (i + 1) % 4;
        b.strut(r1[i], r1[j], 0.18, braceCol, 4);
        b.strut(r0[i], r1[j], 0.14, PAL.slateDk, 4);
        b.strut(r0[j], r1[i], 0.14, PAL.slateDk, 4);
      }
    }
    // Mid-height service catwalk & top turntable platform
    b.bevelBox(0, 14.6, 0, 6.4, 0.45, 6.4, PAL.slate, 0.1);
    b.railing([[-3.1, 14.8, -3.1], [3.1, 14.8, -3.1], [3.1, 14.8, 3.1], [-3.1, 14.8, 3.1], [-3.1, 14.8, -3.1]], 1.1, PAL.ash, 6);
    b.cylinder(0, 26.6, 0, 2.2, 2.5, 1.4, 10, PAL.slateDk);
    l.sphere(2.2, 27.3, 2.2, 0.32, 0.32, 0.32, 6, 4, PAL.litRed);

    // Part & spin: big curved lattice radar dish (y, 0.5 rad/s)
    const db = createBuilder(1410);
    const dl = createBuilder(1411, true);
    db.cylinder(0, 0.7, 0, 1.35, 1.55, 1.4, 10, PAL.slate);
    db.bevelBox(0, 2.1, 0.6, 2.6, 1.8, 2.4, PAL.ash, 0.22);
    // Curved parabolic lattice reflector (width 15 m, height 6.6 m, facing -Z)
    const cols = 8, rows = 4;
    const grid = [];
    for (let r = 0; r <= rows; r++) {
      const v = (r / rows - 0.5) * 2; // -1..1
      const py = 3.2 + v * 3.3;
      const rowPts = [];
      for (let c = 0; c <= cols; c++) {
        const u = (c / cols - 0.5) * 2; // -1..1
        const px = u * 7.5;
        const pz = 1.6 - (u * u * 2.4 + v * v * 0.75);
        rowPts.push([px, py, pz]);
      }
      grid.push(rowPts);
    }
    // Horizontal curved lattice ribs & vertical ribs
    for (let r = 0; r <= rows; r++) {
      const ribCol = r === 0 || r === rows ? PAL.rust : PAL.ash;
      for (let c = 0; c < cols; c++) {
        db.strut(grid[r][c], grid[r][c + 1], r === 0 || r === rows ? 0.16 : 0.1, ribCol, 4);
      }
    }
    for (let c = 0; c <= cols; c++) {
      for (let r = 0; r < rows; r++) {
        db.strut(grid[r][c], grid[r + 1][c], c === 0 || c === cols ? 0.16 : 0.1, PAL.ash, 4);
      }
    }
    // Backing truss to pedestal + forward feed horn on tripod
    for (const c of [1, 4, 7]) {
      db.strut([0, 2.1, 1.5], grid[1][c], 0.14, PAL.slateDk, 4);
      db.strut([0, 2.1, 1.5], grid[3][c], 0.14, PAL.slateDk, 4);
    }
    const horn = [0, 3.2, -3.6];
    db.strut(grid[0][4], horn, 0.12, PAL.slate, 4);
    db.strut(grid[4][4], horn, 0.12, PAL.slate, 4);
    db.strut(grid[2][2], horn, 0.12, PAL.slate, 4);
    db.strut(grid[2][6], horn, 0.12, PAL.slate, 4);
    db.cylinder(horn[0], horn[1], horn[2], 0.52, 0.28, 0.85, 8, PAL.rust, rotEuler(PI * 0.5, 0, 0));
    dl.sphere(0, 6.7, 0.8, 0.26, 0.26, 0.26, 6, 4, PAL.litRed);

    const parts = { dish: makePart([0, 27.3, 0], db, dl, true) };
    return {
      hull: b.finish(),
      lights: l.finish(),
      parts,
      spin: [{ name: 'dish', axis: 'y', rate: 0.5 }],
    };
  },

  // 15. Missile battery with 4 rails + sandbags [900] -> ~690 tris
  battery() {
    const b = createBuilder(1501);
    const l = createBuilder(1502, true);
    // Concrete octagonal pad & sandbag revetment ring
    b.cylinder(0, 0.25, 0, 3.6, 3.9, 0.5, 8, PAL.concrete);
    buildSandbagRing(b, 5.2, 1.35, 14, PAL.sandbag, PAL.snow);
    // Side generator / fire-control box inside revetment
    b.bevelBox(3.0, 0.95, 2.2, 1.5, 1.1, 1.9, PAL.slateDk, 0.14, rotY(0.5));
    l.taperBox(2.5, 1.15, 1.3, 0.35, 0.08, 0.35, 0.08, 0.25, PAL.litRed, rotY(0.5));

    // Part: launcher (armoured turntable + elevation cradle + 4 rails + 4 missiles)
    const lb = createBuilder(1510);
    const elev = 0.52;
    const qM = rotEuler(elev - PI * 0.5, 0, 0);
    const qR = rotEuler(elev, 0, 0);
    lb.cylinder(0, 0.35, 0, 1.85, 2.1, 0.7, 10, PAL.slate);
    lb.bevelBox(0, 1.15, 0.4, 2.4, 1.25, 2.6, PAL.slateDk, 0.22);
    // Side elevation yoke arms
    for (const s of [-1, 1]) {
      lb.taperBox(s * 1.45, 1.45, 0.1, 0.42, 1.4, 0.32, 0.9, 1.5, PAL.ash);
    }
    // Crossbar & 4 tilted launch rails with 4 finned missiles
    lb.taperBox(0, 2.0, 0.0, 4.4, 0.65, 4.4, 0.65, 0.45, PAL.slate, qR);
    for (const rx of [-1.8, -0.6, 0.6, 1.8]) {
      // Launch rail beam
      lb.taperBox(rx, 2.1, 0.0, 0.26, 5.2, 0.26, 5.2, 0.24, PAL.steel, qR);
      // Missile body + rust-red nosecone + tail fins
      lb.lathe(rx, 2.48, -0.2, [
        [0.16, -2.4], [0.22, -2.0], [0.22, 1.4], [0.14, 2.25], [0.0, 2.75],
      ], 6, PAL.ash, qM);
      lb.cylinder(rx, 2.48 + sin(elev) * 2.15, -0.2 - cos(elev) * 2.15, 0.02, 0.19, 0.85, 6, PAL.rust, qM);
      lb.taperBox(rx, 2.48 - sin(elev) * 1.9, -0.2 + cos(elev) * 1.9, 0.72, 0.65, 0.72, 0.55, 0.06, PAL.slateDk, qR);
    }
    const parts = { launcher: makePart([0, 0.5, 0], lb, null, true) };

    return { hull: b.finish(), lights: l.finish(), parts, spin: [] };
  },

  // 16. Searchlight on yoke (part `lamp`, facing -Z) + generator cart [500] -> ~400 tris
  searchlight() {
    const b = createBuilder(1601);
    const l = createBuilder(1602, true);
    // Stabilized cruciform pedestal base + curved U-yoke
    b.cylinder(0, 0.45, 0, 0.65, 0.95, 0.9, 8, PAL.slateDk);
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * TAU + PI * 0.25;
      b.taperBox(cos(a) * 1.15, 0.18, -sin(a) * 1.15, 1.6, 0.32, 1.4, 0.26, 0.32, PAL.slate, rotY(a));
    }
    // Yoke arms supporting lamp pivot at y = 2.15
    b.taperBox(0, 0.98, 0, 2.45, 0.34, 2.25, 0.28, 0.24, PAL.ash);
    for (const s of [-1, 1]) {
      b.taperBox(s * 1.15, 1.6, 0, 0.26, 0.36, 0.22, 0.28, 1.25, PAL.ash);
    }

    // Power cable & 2-wheeled diesel generator cart parked at +X, +Z
    b.strut([0.5, 0.22, 0.7], [2.4, 0.45, 2.3], 0.08, PAL.soot, 4);
    b.bevelBox(3.1, 1.15, 2.8, 1.65, 1.15, 2.35, PAL.slate, 0.14, rotY(-0.35));
    b.taperBox(3.1, 1.78, 2.8, 1.35, 1.85, 1.1, 1.5, 0.25, PAL.rust, rotY(-0.35));
    b.cylinder(3.45, 2.05, 3.25, 0.08, 0.1, 0.85, 6, PAL.soot);
    // Generator cart wheels & tow bar
    const qW = rotY(-0.35).multiply(rotEuler(0, 0, PI * 0.5));
    for (const s of [-1, 1]) {
      const wx = 3.1 + cos(-0.35) * s * 0.95;
      const wz = 2.8 - sin(-0.35) * s * 0.95;
      b.cylinder(wx, 0.46, wz, 0.46, 0.46, 0.22, 8, PAL.tire, qW);
    }
    b.strut([3.1, 0.62, 1.7], [2.5, 0.35, 0.5], 0.08, PAL.slateDk, 4);

    // Part: lamp (parabolic searchlight drum facing -Z)
    const lb = createBuilder(1610);
    const ll = createBuilder(1611, true);
    const qFwd = rotEuler(-PI * 0.5, 0, 0); // +Y -> -Z
    lb.lathe(0, 0, 0, [
      [0.0, -0.95], [0.58, -0.82], [0.95, -0.4], [1.02, 0.35], [1.06, 0.72],
    ], 10, PAL.slate, qFwd);
    lb.torus(0, 0, -0.72, 1.0, 0.12, 10, 5, PAL.ash, qFwd);
    // Cooling fin box on rear (+Z)
    lb.bevelBox(0, 0, 0.92, 0.72, 0.72, 0.42, PAL.slateDk, 0.08);
    // Glowing lens face oriented toward -Z
    ll.cylinder(0, 0, -0.72, 0.92, 0.92, 0.08, 10, PAL.litBeam, qFwd);
    const parts = { lamp: makePart([0, 2.15, 0], lb, ll, true) };

    return { hull: b.finish(), lights: l.finish(), parts, spin: [] };
  },

  // 17. 36 m wide, 20 m high ribbed fuel tank [700] -> ~640 tris
  fuelTank() {
    const b = createBuilder(1701);
    const l = createBuilder(1702, true);
    // Low concrete ring plinth (diameter 37.6 m)
    b.cylinder(0, 0.45, 0, 18.8, 19.3, 0.9, 16, PAL.concrete);
    // Main 36 m wide (radius 18 m), 20 m high cylindrical tank shell + shallow conical roof
    b.cylinder(0, 5.4,  0, 18.0, 18.0, 9.0, 16, PAL.ash, null, false, false);
    b.cylinder(0, 12.1, 0, 18.05, 18.05, 4.4, 16, PAL.rust, null, false, false);
    b.cylinder(0, 16.4, 0, 18.0, 18.0, 4.2, 16, PAL.ashLt, null, false, false);
    b.cylinder(0, 19.25, 0, 0.6, 18.1, 1.5, 16, PAL.slate, null, true, false);

    // 10 vertical stiffening ribs + weathered vertical rust streak panels
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * TAU;
      const q = rotY(a);
      b.taperBox(cos(a) * 18.15, 9.6, -sin(a) * 18.15, 0.45, 0.52, 0.4, 0.45, 17.6, PAL.slate, q);
      if (i % 3 === 0) {
        const ra = a + 0.28;
        b.taperBox(cos(ra) * 18.08, 7.6, -sin(ra) * 18.08, 0.14, 2.2, 0.14, 1.5, 9.0, PAL.rust, rotY(ra));
      }
    }

    // Wrap-around exterior spiral staircase climbing from ground to roof
    const stairSteps = 6;
    const railPts = [];
    for (let i = 0; i <= stairSteps; i++) {
      const t = i / stairSteps;
      const a = t * 1.45;
      const py = 0.9 + t * 17.6;
      const px = cos(a) * 19.2, pz = -sin(a) * 19.2;
      railPts.push([px, py, pz]);
      if (i < stairSteps) {
        const t1 = (i + 1) / stairSteps;
        const a1 = t1 * 1.45;
        const py1 = 0.9 + t1 * 17.6;
        const p0 = [cos(a) * 18.8, py, -sin(a) * 18.8];
        const p1 = [cos(a1) * 18.8, py1, -sin(a1) * 18.8];
        b.strut(p0, p1, 0.36, PAL.slateDk, 4, true);
      }
    }
    b.railing(railPts, 1.15, PAL.slate, 12, 0.1);

    // Base manifold pipes, roof vent stack & red obstruction lamp
    b.cylinder(19.2, 1.4, -4.5, 0.55, 0.55, 4.2, 8, PAL.slateDk, rotEuler(0, 0, PI * 0.5));
    b.cylinder(0, 20.4, 0, 0.85, 1.05, 1.4, 8, PAL.soot);
    l.sphere(0, 21.35, 0, 0.42, 0.42, 0.42, 6, 4, PAL.litRed);

    return { hull: b.finish(), lights: l.finish(), parts: {}, spin: [] };
  },

  // 18. 19 m rescue helicopter [1600] -> ~1180 tris
  helicopter() {
    const b = createBuilder(1801);
    const l = createBuilder(1802, true);
    // 19 m length (-8.5 to +10.5): sleek nose, wide cabin, long tapered tail boom
    b.fuselage([
      [-8.5, 0.08, 0.08, 0.08, -0.35],
      [-7.2, 0.72, 0.62, 0.58, -0.30],
      [-5.2, 1.25, 1.15, 0.95, -0.15],
      [-2.5, 1.42, 1.38, 1.12, -0.05],
      [ 1.6, 1.38, 1.35, 1.08, -0.05],
      [ 3.6, 0.85, 1.05, 0.62,  0.35],
      [ 6.8, 0.44, 0.52, 0.40,  0.72],
      [ 9.8, 0.26, 0.36, 0.28,  0.90],
      [10.5, 0.10, 0.22, 0.18,  0.95],
    ], 10, PAL.cream, PAL.orange);

    // Wrap-around dark cockpit glazing & warm cabin windows
    b.bevelBox(0, 0.42, -5.0, 2.25, 1.05, 2.6, PAL.glass, 0.26, null, true);
    l.taperBox(0, 0.45, -6.32, 1.75, 0.1, 1.45, 0.1, 0.45, PAL.litWarm);
    for (const s of [-1, 1]) {
      for (const wz of [-2.4, -0.6, 1.0]) {
        l.taperBox(s * 1.42, 0.32, wz, 0.08, 0.92, 0.08, 0.92, 0.65, PAL.litWarm);
      }
      // Side rescue sponsons
      b.bevelBox(s * 1.38, -0.78, -0.8, 0.62, 0.55, 4.4, PAL.orange, 0.14);
      // Nav lamps
      l.sphere(s * 1.72, -0.72, -1.6, 0.13, 0.13, 0.13, 6, 4, s < 0 ? PAL.litRed : PAL.litGreen);
    }
    // Nose rescue floodlight
    l.cylinder(0, -0.68, -7.8, 0.2, 0.2, 0.08, 6, PAL.litBeam, rotEuler(PI * 0.5, 0, 0));

    // Dorsal twin-turbine cowling, exhausts, soot & rescue hoist arm
    b.bevelBox(0, 1.52, -0.6, 1.55, 0.85, 5.2, PAL.cream, 0.22, null, true);
    for (const s of [-1, 1]) {
      b.cylinder(s * 0.46, 1.62, 2.2, 0.22, 0.28, 0.85, 8, PAL.soot, rotEuler(PI * 0.5, 0, 0));
      b.taperBox(s * 0.46, 1.45, 3.3, 0.36, 1.4, 0.44, 1.3, 0.08, PAL.soot);
    }
    b.strut([1.25, 1.15, -1.4], [2.15, 1.15, -1.4], 0.08, PAL.tar, 4);
    b.cylinder(2.15, 1.05, -1.4, 0.16, 0.16, 0.34, 6, PAL.orange);

    // Sturdy twin landing skids & cross-tubes
    for (const s of [-1, 1]) {
      b.cylinder(s * 1.45, -1.85, -0.6, 0.09, 0.09, 6.2, 6, PAL.tar, rotEuler(PI * 0.5, 0, 0));
      b.strut([s * 1.45, -1.85, -3.7], [s * 1.45, -1.45, -4.4], 0.09, PAL.tar, 6, true);
      b.strut([s * 1.15, -1.05, -2.2], [s * 1.45, -1.85, -2.2], 0.08, PAL.tar, 4);
      b.strut([s * 1.15, -1.05,  1.2], [s * 1.45, -1.85,  1.2], 0.08, PAL.tar, 4);
    }

    // Swept vertical tail fin + wide horizontal stabilizer (span 4.2 m > nose!)
    b.fin(0, 0.8, 7.8, 2.45, 2.2, 1.1, 1.1, 0.28, PAL.orange, 0, PAL.cream);
    for (const s of [-1, 1]) {
      b.wing(
        s,
        { x: s * 0.24, y: 0.92, z: 7.9, chord: 1.25, thick: 0.16 },
        { x: s * 2.10, y: 0.96, z: 8.2, chord: 0.82, thick: 0.11 },
        PAL.orange, PAL.orange, 2,
      );
      // Stabilizer endplates
      b.fin(s * 2.1, 0.55, 8.1, 0.85, 0.88, 0.65, 0.18, 0.12, PAL.cream);
    }
    // Rotor mast
    b.cylinder(0, 2.15, -0.6, 0.22, 0.3, 0.72, 8, PAL.tar);

    // Spinning parts: rotor (y, 30) and tailRotor (x, 40)
    const parts = {};
    {
      const rb = createBuilder(1810);
      rb.cylinder(0, 0, 0, 0.45, 0.48, 0.28, 8, PAL.tar);
      for (let i = 0; i < 4; i++) {
        const a = (i / 4) * TAU; // Aligned along +-X and +-Z
        const q = rotY(a).multiply(rotEuler(0.08, 0, 0));
        rb.taperBox(cos(a) * 3.7, 0.04, -sin(a) * 3.7, 7.0, 0.34, 6.8, 0.28, 0.07, PAL.tar, q);
        rb.taperBox(cos(a) * 7.0, 0.04, -sin(a) * 7.0, 0.55, 0.32, 0.5, 0.28, 0.08, PAL.orange, q);
      }
      parts.rotor = makePart([0, 2.52, -0.6], rb, null, false);
    }
    {
      const tb = createBuilder(1820);
      buildPropeller(tb, 4, 1.45, 0.22, PAL.tar, PAL.cream, 'x');
      parts.tailRotor = makePart([0.38, 2.55, 9.65], tb, null, false);
    }

    return {
      hull: b.finish(),
      lights: l.finish(),
      parts,
      spin: [
        { name: 'rotor', axis: 'y', rate: 30 },
        { name: 'tailRotor', axis: 'x', rate: 40 },
      ],
    };
  },

  // 19. Round orange life raft with small canopy & lamp [250] -> ~200 tris
  raft() {
    const b = createBuilder(1901);
    const l = createBuilder(1902, true);
    // Inflated toroidal ring resting on waterline y=0 (10x6 = 120 tris)
    b.torus(0, 0.32, 0, 1.85, 0.42, 10, 6, PAL.orange);
    // Recessed inner floor disc
    b.cylinder(0, 0.14, 0, 1.55, 1.55, 0.12, 10, PAL.cream);
    // Small arched half-canopy dome with ribbed frame (wound for outward-upward normals)
    const canopyPts = (r, y) => {
      const out = [];
      for (let i = 0; i <= 5; i++) {
        const a = PI - (i / 5) * PI; // back half, reversed for outward normal
        out.push([cos(a) * r, y, sin(a) * r]);
      }
      return out;
    };
    b.loft(
      [canopyPts(1.85, 0.65), canopyPts(1.45, 1.42), canopyPts(0.55, 1.78)],
      PAL.orange,
      { closed: false, smooth: true, capFront: false, capBack: false },
    );
    b.strut([-1.82, 0.65, 0], [0, 1.82, 0.1], 0.07, PAL.cream, 4);
    b.strut([ 1.82, 0.65, 0], [0, 1.82, 0.1], 0.07, PAL.cream, 4);
    // Warm beacon lamp on canopy crown
    l.sphere(0, 1.98, 0.25, 0.18, 0.18, 0.18, 6, 4, PAL.litWarm);

    return { hull: b.finish(), lights: l.finish(), parts: {}, spin: [] };
  },

  // 20. 30 m coastal lighthouse + keeper's house [900] -> ~670 tris
  lighthouse() {
    const b = createBuilder(2001);
    const l = createBuilder(2002, true);
    // Stone foundation plinth (y = 0..2.2)
    b.cylinder(0, 1.1, 0, 4.3, 4.8, 2.2, 10, PAL.concrete);
    // Tapered cylindrical off-white/cream tower with bold slate band (y = 2.2..24.8)
    b.cylinder(0,  6.7, 0, 3.45, 4.05, 9.0, 12, PAL.cream, null, false, false);
    b.cylinder(0, 13.7, 0, 3.10, 3.46, 5.0, 12, PAL.slate, null, false, false);
    b.cylinder(0, 20.5, 0, 2.55, 3.10, 8.6, 12, PAL.cream, null, true,  false);

    // Corbelled gallery balcony & perimeter railing at y = 24.8
    b.cylinder(0, 24.8, 0, 3.45, 2.65, 1.1, 12, PAL.slate);
    const galPts = [];
    for (let i = 0; i <= 8; i++) {
      const a = (i / 8) * TAU;
      galPts.push([cos(a) * 3.3, 25.35, -sin(a) * 3.3]);
    }
    b.railing(galPts, 1.15, PAL.tar, 3, 0.08);
    // Small spiral tower windows
    l.taperBox(0, 8.2, -3.72, 0.75, 0.14, 0.75, 0.14, 1.25, PAL.litWarm);
    l.taperBox(0, 18.8, -2.92, 0.7, 0.14, 0.7, 0.14, 1.2, PAL.litWarm);

    // Keeper's house nestled at base (+X side) with pitched roof, chimney & lit windows
    b.bevelBox(6.8, 2.3, 0.8, 7.6, 4.6, 6.2, PAL.creamWarm, 0.18);
    b.taperBox(6.8, 5.7, 0.8, 8.2, 6.8, 8.2, 0.5, 2.3, PAL.slate);
    b.bevelBox(9.2, 6.6, 2.1, 1.0, 2.2, 1.0, PAL.rust, 0.08);
    b.taperBox(6.8, 1.5, -2.35, 1.2, 0.12, 1.2, 0.12, 2.2, PAL.tar);
    for (const wx of [4.8, 8.8]) {
      l.taperBox(wx, 2.6, -2.34, 1.05, 0.12, 1.05, 0.12, 1.15, PAL.litWarm);
      l.taperBox(wx, 2.6,  3.94, 1.05, 0.12, 1.05, 0.12, 1.15, PAL.litWarm);
    }

    // Part: lamp (glazed octagonal lamp room + domed roof reaching y = 30.2 m)
    const lb = createBuilder(2010);
    const ll = createBuilder(2011, true);
    lb.cylinder(0, 0.55, 0, 2.25, 2.35, 1.1, 8, PAL.tar);
    // Vertical lantern mullions
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * TAU;
      lb.strut([cos(a) * 2.12, 1.05, -sin(a) * 2.12], [cos(a) * 2.12, 3.25, -sin(a) * 2.12], 0.1, PAL.tar, 4);
    }
    // Domed lantern roof & weathervane finial
    lb.lathe(0, 3.2, 0, [
      [2.45, 0.0], [2.2, 0.55], [1.4, 1.3], [0.45, 1.72], [0.1, 2.2], [0.0, 2.7],
    ], 8, PAL.tar);
    // Bright glowing beacon core inside the lamp room
    ll.cylinder(0, 2.15, 0, 1.72, 1.72, 2.0, 10, PAL.litBeam);
    const parts = { lamp: makePart([0, 25.35, 0], lb, ll, true) };

    return { hull: b.finish(), lights: l.finish(), parts, spin: [] };
  },

  // 21. Own side's twin anti-aircraft field gun in snow & sandbags [700] -> ~530 tris
  fieldGun() {
    const b = createBuilder(2101);
    const l = createBuilder(2102, true);
    // Ring of snowbank and sandbags (radius 4.1 m)
    buildSandbagRing(b, 4.1, 1.25, 12, PAL.sandbag, PAL.snow);
    // Steel base ring, pedestal & stacked ammo boxes
    b.cylinder(0, 0.25, 0, 1.65, 1.85, 0.5, 10, PAL.tar);
    b.cylinder(0, 0.85, 0, 0.82, 1.05, 0.75, 8, PAL.slateDk);
    b.bevelBox(-2.2, 0.42, 1.4, 1.1, 0.65, 0.8, PAL.cream, 0.08, rotY(0.4));
    b.bevelBox( 2.1, 0.42, 1.6, 1.0, 0.6,  0.75, PAL.tar, 0.08, rotY(-0.3));

    // Part: gun (rotating twin-barrel anti-aircraft gun carriage)
    const gb = createBuilder(2110);
    const elev = 0.46;
    const qB = rotEuler(elev - PI * 0.5, 0, 0);
    gb.bevelBox(0, 0.45, 0.25, 1.45, 0.9, 1.65, PAL.tar, 0.14);
    // Angled split gun shield with signal-orange identification stripe
    for (const s of [-1, 1]) {
      gb.taperBox(s * 0.68, 0.75, -0.58, 0.82, 0.14, 0.72, 0.12, 1.35, PAL.cream, rotEuler(0.24, 0, 0));
      gb.taperBox(s * 0.68, 1.12, -0.50, 0.72, 0.16, 0.70, 0.14, 0.22, PAL.orange, rotEuler(0.24, 0, 0));
      // Side ammo feed hoppers & gunner seat
      gb.bevelBox(s * 0.92, 0.72, 0.15, 0.34, 0.58, 0.62, PAL.slateDk, 0.06);
    }
    gb.bevelBox(0, 0.52, 1.25, 0.65, 0.22, 0.55, PAL.tar, 0.05);
    // Twin long tapered barrels with flash hiders
    const dirY = sin(elev), dirZ = -cos(elev);
    for (const ox of [-0.26, 0.26]) {
      const dist = 1.95;
      gb.cylinder(ox, 0.82 + dirY * dist, -0.1 + dirZ * dist, 0.06, 0.11, 3.6, 8, PAL.steel, qB);
      const tipD = 3.78;
      gb.cylinder(ox, 0.82 + dirY * tipD, -0.1 + dirZ * tipD, 0.11, 0.06, 0.38, 6, PAL.soot, qB);
    }
    const parts = { gun: makePart([0, 1.22, 0], gb, null, true) };

    return { hull: b.finish(), lights: l.finish(), parts, spin: [] };
  },

  // 22. Steel arch road bridge 130 m long along X, deck at y 0, piers to y -40 [1600] -> ~1240 tris
  bridge() {
    const b = createBuilder(2201);
    const l = createBuilder(2202, true);

    // 130 m road deck along X (-65 to +65), top surface at y = 0, box girder below
    b.taperBox(0, -1.05, 0, 130.0, 12.6, 130.0, 13.4, 2.1, PAL.tar);
    // Road side curbs & raised walkways
    for (const sz of [-1, 1]) {
      b.taperBox(0, 0.18, sz * 6.0, 130.0, 1.2, 130.0, 1.1, 0.36, PAL.concrete);
      b.railing([[-64.5, 0.36, sz * 6.4], [0, 0.36, sz * 6.4], [64.5, 0.36, sz * 6.4]], 1.15, PAL.slate, 13, 0.11);
    }

    // Two massive battered concrete piers at x = +-44 going all the way down to y = -40
    for (const sx of [-1, 1]) {
      const px = sx * 44.0;
      b.taperBox(px, -21.0, 0, 7.6, 16.5, 5.4, 14.2, 38.0, PAL.concrete);
      // Pier cap & ice-breaker cutwaters upstream/downstream
      b.bevelBox(px, -2.0, 0, 6.8, 2.2, 15.6, PAL.ash, 0.35);
      for (const sz of [-1, 1]) {
        b.taperBox(px, -21.5, sz * 8.8, 4.2, 3.6, 1.4, 1.6, 37.0, PAL.concrete, null, 0, -sz * 0.8);
      }
      // Approach girder support ribs out to x = +-65
      b.strut([px, -8.5, -5.2], [sx * 64.5, -1.8, -5.2], 0.55, PAL.slate, 4);
      b.strut([px, -8.5,  5.2], [sx * 64.5, -1.8,  5.2], 0.55, PAL.slate, 4);
    }

    // Twin sweeping parabolic steel arches (x = -44..+44, rising from y = -10 to y = +24)
    const segs = 12;
    const archY = (x) => {
      const u = x / 44.0;
      return 24.0 - 34.0 * u * u; // y = +24 at x=0, y = -10 at x=+-44
    };
    const ptsL = [], ptsR = [];
    for (let i = 0; i <= segs; i++) {
      const x = -44.0 + (i / segs) * 88.0;
      const y = archY(x);
      ptsL.push([x, y, -6.2]);
      ptsR.push([x, y,  6.2]);
    }
    for (let i = 0; i < segs; i++) {
      b.strut(ptsL[i], ptsL[i + 1], 0.72, PAL.slate, 6, true);
      b.strut(ptsR[i], ptsR[i + 1], 0.72, PAL.slate, 6, true);
      // Overhead cross-bracing between twin arches where arch is above traffic clearance (y > 6)
      if (ptsL[i][1] > 6.5 && ptsL[i + 1][1] > 6.5) {
        b.strut(ptsL[i], ptsR[i], 0.36, PAL.ash, 4);
        b.strut(ptsL[i], ptsR[i + 1], 0.24, PAL.slateDk, 4);
        b.strut(ptsR[i], ptsL[i + 1], 0.24, PAL.slateDk, 4);
      }
      if (i === segs - 1 && ptsL[i][1] > 6.5) {
        b.strut(ptsL[i], ptsR[i], 0.36, PAL.ash, 4);
      }
    }
    // Vertical hanger cables (above deck) & spandrel columns (below deck)
    for (let i = 1; i < segs; i++) {
      const x = ptsL[i][0], y = ptsL[i][1];
      if (abs(y) < 0.8) continue;
      const r = y > 0 ? 0.16 : 0.38;
      const c = y > 0 ? PAL.ash : PAL.slateDk;
      b.strut([x, 0, -6.2], [x, y, -6.2], r, c, 4);
      b.strut([x, 0,  6.2], [x, y,  6.2], r, c, 4);
    }

    // Warm roadway lamp posts along both sides of the bridge deck
    for (let lx = -55; lx <= 55; lx += 22) {
      for (const sz of [-1, 1]) {
        b.strut([lx, 0.36, sz * 6.35], [lx, 5.4, sz * 6.35], 0.12, PAL.slateDk, 4);
        b.strut([lx, 5.4, sz * 6.35], [lx, 5.2, sz * 5.2], 0.09, PAL.slateDk, 4);
        l.taperBox(lx, 5.05, sz * 5.1, 0.55, 0.32, 0.55, 0.32, 0.2, PAL.litWarm);
      }
    }

    return { hull: b.finish(), lights: l.finish(), parts: {}, spin: [] };
  },
};

// ---------------------------------------------------------------------------
// Geometry Caching, Bounding Computation & Instantiation
// ---------------------------------------------------------------------------

const cache = new Map();

function maxRadiusFromPivot(geoms) {
  let maxR2 = 0;
  for (const g of geoms) {
    if (!g) continue;
    const attr = g.attributes.position;
    for (let i = 0; i < attr.count; i++) {
      const x = attr.getX(i), y = attr.getY(i), z = attr.getZ(i);
      const d2 = x * x + y * y + z * z;
      if (d2 > maxR2) maxR2 = d2;
    }
  }
  return Math.sqrt(maxR2);
}

function computeModelRadius(tpl) {
  const entries = [];
  if (tpl.hull) entries.push([tpl.hull, 0, 0, 0]);
  if (tpl.lights) entries.push([tpl.lights, 0, 0, 0]);
  for (const p of Object.values(tpl.parts)) {
    if (p.hull) entries.push([p.hull, p.pos[0], p.pos[1], p.pos[2]]);
    if (p.lights) entries.push([p.lights, p.pos[0], p.pos[1], p.pos[2]]);
  }
  let minX = Infinity, minY = Infinity, minZ = Infinity;
  let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
  for (const [g, ox, oy, oz] of entries) {
    const attr = g.attributes.position;
    for (let i = 0; i < attr.count; i++) {
      const x = attr.getX(i) + ox, y = attr.getY(i) + oy, z = attr.getZ(i) + oz;
      if (x < minX) minX = x; if (x > maxX) maxX = x;
      if (y < minY) minY = y; if (y > maxY) maxY = y;
      if (z < minZ) minZ = z; if (z > maxZ) maxZ = z;
    }
  }
  const cx = (minX + maxX) * 0.5;
  const cy = (minY + maxY) * 0.5;
  const cz = (minZ + maxZ) * 0.5;
  let maxR2 = 0;
  for (const [g, ox, oy, oz] of entries) {
    const attr = g.attributes.position;
    for (let i = 0; i < attr.count; i++) {
      const dx = attr.getX(i) + ox - cx;
      const dy = attr.getY(i) + oy - cy;
      const dz = attr.getZ(i) + oz - cz;
      const d2 = dx * dx + dy * dy + dz * dz;
      if (d2 > maxR2) maxR2 = d2;
    }
  }
  return Math.sqrt(maxR2);
}

function getTemplate(kind) {
  let tpl = cache.get(kind);
  if (tpl) return tpl;
  const fn = builders[kind];
  if (!fn) throw new Error(`Unknown war-models kind: ${kind}`);
  tpl = fn();
  for (const p of Object.values(tpl.parts)) {
    if (p.radius == null) {
      p.radius = maxRadiusFromPivot([p.hull, p.lights]);
    }
  }
  tpl.size = computeModelRadius(tpl);
  cache.set(kind, tpl);
  return tpl;
}

export function model(kind) {
  const tpl = getTemplate(kind);
  const group = new T.Group();
  group.name = 'whole '+kind;

  const hullMesh = new T.Mesh(tpl.hull, hullMat);
  hullMesh.name = 'hull';
  group.add(hullMesh);

  if (tpl.lights) {
    const lightMesh = new T.Mesh(tpl.lights, lightMat);
    lightMesh.name = 'lights';
    group.add(lightMesh);
  }

  const partsMeta = {};
  for (const [name, p] of Object.entries(tpl.parts)) {
    if (p.hull && p.lights) {
      const pg = new T.Group();
      pg.name = name;
      pg.position.set(p.pos[0], p.pos[1], p.pos[2]);
      const hm = new T.Mesh(p.hull, hullMat);
      hm.name = `${name}_hull`;
      const lm = new T.Mesh(p.lights, lightMat);
      lm.name = `${name}_lights`;
      pg.add(hm, lm);
      group.add(pg);
    } else if (p.hull) {
      const pm = new T.Mesh(p.hull, hullMat);
      pm.name = name;
      pm.position.set(p.pos[0], p.pos[1], p.pos[2]);
      group.add(pm);
    } else if (p.lights) {
      const pm = new T.Mesh(p.lights, lightMat);
      pm.name = name;
      pm.position.set(p.pos[0], p.pos[1], p.pos[2]);
      group.add(pm);
    }
    if (p.isPart) {
      partsMeta[name] = { pos: [p.pos[0], p.pos[1], p.pos[2]], radius: p.radius };
    }
  }

  group.userData = {
    size: tpl.size,
    parts: partsMeta,
    spin: tpl.spin.map((s) => ({ ...s })),
  };

  return group;
}
