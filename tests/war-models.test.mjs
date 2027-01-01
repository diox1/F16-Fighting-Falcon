import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import * as T from '../dist/three.module.js';
import { kinds, model } from '../dist/war-models.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const SOURCE_PATH = join(__dirname, '..', 'dist', 'war-models.js');

const BUDGETS = {
  mine: 400,
  bomber: 2500,
  torpedo: 1500,
  gunship: 5000,
  fortress: 9000,
  ferry: 2500,
  boat: 900,
  frigate: 3500,
  freighter: 2200,
  flagship: 7000,
  submarine: 1500,
  truck: 500,
  flakTruck: 700,
  dish: 1800,
  battery: 900,
  searchlight: 500,
  fuelTank: 700,
  helicopter: 1600,
  raft: 250,
  lighthouse: 900,
  fieldGun: 700,
  bridge: 1600,
};

const EXPECTED_PARTS = {
  bomber: ['engineL', 'engineR'],
  gunship: ['gunL', 'gunR', 'gunTail', 'bridge', 'magazine'],
  fortress: [
    'turret0', 'turret1', 'turret2', 'turret3', 'turret4', 'turret5',
    'engine0', 'engine1', 'engine2', 'engine3', 'core',
  ],
  boat: ['gun'],
  frigate: ['gun0', 'gun1'],
  flagship: ['turret0', 'turret1', 'turret2', 'turret3', 'bridge'],
  flakTruck: ['gun'],
  dish: ['dish'],
  battery: ['launcher'],
  searchlight: ['lamp'],
  lighthouse: ['lamp'],
  fieldGun: ['gun'],
};

const DIRECTIONAL_KINDS = [
  'bomber',
  'torpedo',
  'gunship',
  'fortress',
  'helicopter',
  'ferry',
  'boat',
  'frigate',
  'freighter',
  'flagship',
  'submarine',
];

const GROUNDED_KINDS = [
  'truck',
  'flakTruck',
  'dish',
  'battery',
  'searchlight',
  'fuelTank',
  'lighthouse',
  'fieldGun',
];

function collectMeshes(root) {
  const meshes = [];
  root.traverse((obj) => {
    if (obj.isMesh) meshes.push(obj);
  });
  return meshes;
}

function triangleCount(root) {
  let tris = 0;
  for (const m of collectMeshes(root)) {
    const g = m.geometry;
    tris += g.index ? g.index.count / 3 : g.attributes.position.count / 3;
  }
  return tris;
}

function worldVertices(root) {
  root.updateMatrixWorld(true);
  const verts = [];
  const v = new T.Vector3();
  for (const m of collectMeshes(root)) {
    const pos = m.geometry.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i).applyMatrix4(m.matrixWorld);
      verts.push([v.x, v.y, v.z]);
    }
  }
  return verts;
}

test('kinds lists all 22 expected machines', () => {
  assert.deepEqual([...kinds].sort(), Object.keys(BUDGETS).sort());
  assert.throws(() => model('nonexistentKind'));
});

test('all kinds share the exact same hull and light material instances', () => {
  let sharedHullMat = null;
  let sharedLightMat = null;

  for (const kind of kinds) {
    const g = model(kind);
    const hull = g.getObjectByName('hull');
    assert.ok(hull && hull.isMesh, `${kind} missing hull mesh`);
    if (!sharedHullMat) {
      sharedHullMat = hull.material;
      assert.equal(sharedHullMat.isMeshStandardMaterial, true);
      assert.equal(sharedHullMat.vertexColors, true);
      assert.ok(Math.abs(sharedHullMat.roughness - 0.62) < 1e-6);
      assert.ok(Math.abs(sharedHullMat.metalness - 0.18) < 1e-6);
    }

    for (const m of collectMeshes(g)) {
      if (m.material.isMeshBasicMaterial) {
        if (!sharedLightMat) {
          sharedLightMat = m.material;
          assert.equal(sharedLightMat.vertexColors, true);
          assert.equal(sharedLightMat.toneMapped, false);
        }
        assert.equal(m.material, sharedLightMat, `${kind}:${m.name} should share lightMat`);
      } else {
        assert.equal(m.material, sharedHullMat, `${kind}:${m.name} should share hullMat`);
      }
    }
  }
  assert.ok(sharedHullMat && sharedLightMat);
});

for (const kind of kinds) {
  test(`kind "${kind}": geometry, normals, budget, parts, spins and caching`, () => {
    const g1 = model(kind);
    const g2 = model(kind);

    assert.ok(g1.isGroup && g2.isGroup);
    assert.notEqual(g1, g2, 'each model() call must return a new Group');
    assert.ok(Number.isFinite(g1.userData.size) && g1.userData.size > 0, `${kind} size must be positive finite`);

    const m1 = collectMeshes(g1);
    const m2 = collectMeshes(g2);
    assert.equal(m1.length, m2.length);
    for (let i = 0; i < m1.length; i++) {
      assert.notEqual(m1[i], m2[i], `${kind} mesh wrapper should be fresh`);
      assert.equal(m1[i].geometry, m2[i].geometry, `${kind}:${m1[i].name} must share geometry`);
      assert.equal(m1[i].material, m2[i].material, `${kind}:${m1[i].name} must share material`);
    }

    // Validate finite positions, unit normals and color bounds on every mesh
    for (const m of m1) {
      const { position, normal, color } = m.geometry.attributes;
      assert.ok(position && normal && color, `${kind}:${m.name} missing attributes`);
      assert.equal(position.count, normal.count);
      assert.equal(position.count, color.count);
      assert.ok(position.count > 0);
      assert.equal(position.count % 3, 0);

      for (let i = 0; i < position.count; i++) {
        const px = position.getX(i), py = position.getY(i), pz = position.getZ(i);
        assert.ok(
          Number.isFinite(px) && Number.isFinite(py) && Number.isFinite(pz),
          `${kind}:${m.name} non-finite position at vertex ${i}`,
        );
        const nx = normal.getX(i), ny = normal.getY(i), nz = normal.getZ(i);
        const nl = Math.hypot(nx, ny, nz);
        assert.ok(
          Number.isFinite(nl) && Math.abs(nl - 1) < 1e-3,
          `${kind}:${m.name} non-unit normal (${nx},${ny},${nz}) len=${nl} at vertex ${i}`,
        );
        const r = color.getX(i), g = color.getY(i), b = color.getZ(i);
        assert.ok(
          Number.isFinite(r) && Number.isFinite(g) && Number.isFinite(b),
          `${kind}:${m.name} non-finite color at vertex ${i}`,
        );
        assert.ok(
          r >= 0 && r <= 1.0001 && g >= 0 && g <= 1.0001 && b >= 0 && b <= 1.0001,
          `${kind}:${m.name} color out of [0,1] (${r},${g},${b})`,
        );
      }
    }

    // Triangle budget check: strictly between budget*0.3 and budget*1.15
    const budget = BUDGETS[kind];
    const tris = triangleCount(g1);
    assert.ok(
      tris > budget * 0.3 && tris < budget * 1.15,
      `${kind} triangle count ${tris} outside (${Math.round(budget * 0.3)}, ${Math.round(budget * 1.15)}) for budget ${budget}`,
    );

    // Parts check
    const parts = g1.userData.parts;
    assert.ok(parts && typeof parts === 'object');
    for (const req of EXPECTED_PARTS[kind] || []) {
      assert.ok(req in parts, `${kind} missing required part "${req}" in userData.parts`);
    }
    for (const [name, info] of Object.entries(parts)) {
      const obj = g1.getObjectByName(name);
      assert.ok(obj, `${kind} missing child object for part "${name}"`);
      assert.ok(Array.isArray(info.pos) && info.pos.length === 3);
      assert.ok(Number.isFinite(info.radius) && info.radius > 0);
      assert.ok(Math.abs(obj.position.x - info.pos[0]) < 1e-5);
      assert.ok(Math.abs(obj.position.y - info.pos[1]) < 1e-5);
      assert.ok(Math.abs(obj.position.z - info.pos[2]) < 1e-5);
    }

    // Spin check
    const spin = g1.userData.spin;
    assert.ok(Array.isArray(spin));
    for (const s of spin) {
      assert.ok(['x', 'y', 'z'].includes(s.axis), `${kind} invalid spin axis ${s.axis}`);
      assert.ok(Number.isFinite(s.rate) && s.rate !== 0, `${kind} invalid spin rate ${s.rate}`);
      assert.ok(g1.getObjectByName(s.name), `${kind} missing spin child "${s.name}"`);
    }
  });
}

test('specific spin and part contracts match specification', () => {
  assert.equal(model('torpedo').userData.spin.length, 2);
  assert.equal(model('gunship').userData.spin.length, 6);

  const fortress = model('fortress');
  assert.equal(fortress.userData.parts.core.radius, 16);
  assert.equal(fortress.userData.spin.length, 8);
  for (const s of fortress.userData.spin) assert.equal(s.axis, 'y');

  const frigate = model('frigate');
  assert.ok(frigate.userData.spin.some((s) => s.axis === 'y'));

  const dish = model('dish');
  assert.deepEqual(dish.userData.spin, [{ name: 'dish', axis: 'y', rate: 0.5 }]);

  const heli = model('helicopter');
  assert.deepEqual(heli.userData.spin, [
    { name: 'rotor', axis: 'y', rate: 30 },
    { name: 'tailRotor', axis: 'x', rate: 40 },
  ]);
});

test('forward is -Z for all ships and aircraft (bow narrower than stern)', () => {
  for (const kind of DIRECTIONAL_KINDS) {
    const verts = worldVertices(model(kind));
    let minZ = Infinity, maxZ = -Infinity;
    for (const [, , z] of verts) {
      if (z < minZ) minZ = z;
      if (z > maxZ) maxZ = z;
    }
    const len = maxZ - minZ;
    const bowCut = minZ + len * 0.15;
    const sternCut = maxZ - len * 0.15;

    let bowMinX = Infinity, bowMaxX = -Infinity;
    let sternMinX = Infinity, sternMaxX = -Infinity;
    for (const [x, , z] of verts) {
      if (z <= bowCut) {
        if (x < bowMinX) bowMinX = x;
        if (x > bowMaxX) bowMaxX = x;
      }
      if (z >= sternCut) {
        if (x < sternMinX) sternMinX = x;
        if (x > sternMaxX) sternMaxX = x;
      }
    }
    const bowWidth = bowMaxX - bowMinX;
    const sternWidth = sternMaxX - sternMinX;
    assert.ok(
      bowWidth < sternWidth,
      `${kind}: expected bow (-Z) width ${bowWidth.toFixed(2)} < stern (+Z) width ${sternWidth.toFixed(2)}`,
    );
  }
});

test('key spatial conventions (ground, bridge piers, submarine waterline)', () => {
  for (const kind of GROUNDED_KINDS) {
    const verts = worldVertices(model(kind));
    const minY = verts.reduce((m, [, y]) => Math.min(m, y), Infinity);
    assert.ok(Math.abs(minY) < 0.25, `${kind} should rest on y=0, got minY=${minY}`);
  }

  const bridgeVerts = worldVertices(model('bridge'));
  let bMinX = Infinity, bMaxX = -Infinity, bMinY = Infinity;
  for (const [x, y] of bridgeVerts) {
    if (x < bMinX) bMinX = x;
    if (x > bMaxX) bMaxX = x;
    if (y < bMinY) bMinY = y;
  }
  assert.ok(Math.abs((bMaxX - bMinX) - 130) < 2, `bridge span along X should be ~130 m, got ${bMaxX - bMinX}`);
  assert.ok(bMinY <= -39.5 && bMinY >= -41, `bridge piers should go ~40 m down, got minY=${bMinY}`);

  const subVerts = worldVertices(model('submarine'));
  let sMinY = Infinity, sMinZ = Infinity, sMaxZ = -Infinity;
  for (const [, y, z] of subVerts) {
    if (y < sMinY) sMinY = y;
    if (z < sMinZ) sMinZ = z;
    if (z > sMaxZ) sMaxZ = z;
  }
  assert.ok(Math.abs((sMaxZ - sMinZ) - 96) < 2, `submarine length should be ~96 m`);
  assert.ok(sMinY < -5, `submarine keel should be well below waterline, got ${sMinY}`);
});

test('no names of real aircraft, ships, weapons, armies or countries in war-models.js', () => {
  const src = readFileSync(SOURCE_PATH, 'utf8');
  const forbidden = [
    // Countries & alliances
    /\b(russia|russian|soviet|ussr|norway|norwegian|sweden|swedish|finland|finnish|germany|german|britain|british|england|english|america|american|usa|france|french|japan|japanese|china|chinese|italy|italian|canada|canadian|poland|polish|ukraine|nato)\b/i,
    // Armies & services
    /\b(luftwaffe|wehrmacht|kriegsmarine|red\s+army|royal\s+navy|usaf|raf|usn|marines|bundeswehr)\b/i,
    // Real aircraft
    /\b(f-?16|f-?15|f-?18|f-?22|f-?35|b-?17|b-?29|b-?52|b-?2|mig-?\d*|sukhoi|su-?\d+|spitfire|mustang|hawker|hurricane|lancaster|mosquito|catalina|sunderland|boeing|airbus|sikorsky|antonov|ilyushin|tupolev|dornier|heinkel|junkers|messerschmitt|chinook|blackhawk|huey|apache|harrier|concorde|falcon)\b/i,
    // Real ships
    /\b(bismarck|tirpitz|yamato|musashi|nimitz|iowa|missouri|kirov|kuznetsov|typhoon|akula|arleigh|burke|dreadnought|titanic|lusitania|scharnhorst|graf\s+spee|u-?boat|enterprise|yorktown)\b/i,
    // Real weapons
    /\b(bofors|oerlikon|exocet|tomahawk|harpoon|patriot|sidewinder|kalashnikov|phalanx|katyusha|vulcan|aim-?\d+|sam-?\d+|s-?300|s-?400|himars|javelin|stinger|hellfire)\b/i,
  ];
  for (const re of forbidden) {
    const m = src.match(re);
    assert.equal(m, null, `Forbidden real-world name found in war-models.js: "${m?.[0]}"`);
  }
});
