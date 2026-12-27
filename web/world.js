// Şehir: ızgara, binalar, dükkanlar + içleri, çarpışma dünyası, yaya grafiği.
import { THREE } from './three.js';

export const LINES = 11, PITCH = 60, ROAD = 16, BLOCK = PITCH - ROAD;
export const NB = LINES - 1;
export const LANE = 3.9;
export const roadPos = Array.from({ length: LINES }, (_, i) => (i - (LINES - 1) / 2) * PITCH);
export const blockPos = Array.from({ length: NB }, (_, i) => (i - (NB - 1) / 2) * PITCH);
export const HALF = roadPos[LINES - 1] + PITCH / 2;
export const WALL = HALF - 1.5;
// havalimanı blokları (ızgaranın doğu kenarı)
export const AIR = { x0: 185, x1: 297, z0: -117, z1: 117 };
export const PLANE_SPAWN = { x: 240, z: -78, h: 0 };

const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const rnd = (a, b) => a + Math.random() * (b - a);
const rint = (a, b) => Math.floor(rnd(a, b + 1));
const pick = a => a[Math.floor(Math.random() * a.length)];

/* ---------------- çarpışma ızgarası ---------------- */
const CELL = 30, grid = new Map();
export const boxes = [];

export function addBox(x0, z0, x1, z1, kind = 'b', top = 0) {
  const b = { x0, z0, x1, z1, kind, top, seen: false };
  boxes.push(b);
  for (let i = Math.floor(x0 / CELL); i <= Math.floor(x1 / CELL); i++)
    for (let j = Math.floor(z0 / CELL); j <= Math.floor(z1 / CELL); j++) {
      const k = i + ',' + j;
      if (!grid.has(k)) grid.set(k, []);
      grid.get(k).push(b);
    }
  return b;
}
const found = [];
export function nearBoxes(x, z, r) {
  found.length = 0;
  for (let i = Math.floor((x - r) / CELL); i <= Math.floor((x + r) / CELL); i++)
    for (let j = Math.floor((z - r) / CELL); j <= Math.floor((z + r) / CELL); j++) {
      const arr = grid.get(i + ',' + j);
      if (arr) for (const b of arr) if (!b.seen) { b.seen = true; found.push(b); }
    }
  for (const b of found) b.seen = false;
  return found;
}
// daireyi kutulardan dışarı iter; çarpıyorsa normal + nüfuz
export function pushOut(p, r) {
  let nx = 0, nz = 0, pen = 0, hit = false;
  for (let pass = 0; pass < 2; pass++) {
    for (const b of nearBoxes(p.x, p.z, r)) {
      const cx = clamp(p.x, b.x0, b.x1), cz = clamp(p.z, b.z0, b.z1);
      const dx = p.x - cx, dz = p.z - cz, d2 = dx * dx + dz * dz;
      if (d2 > r * r) continue;
      let ux, uz, dp;
      if (d2 > 1e-6) { const d = Math.sqrt(d2); ux = dx / d; uz = dz / d; dp = r - d; }
      else {
        const l = p.x - b.x0, rr = b.x1 - p.x, k = p.z - b.z0, f = b.z1 - p.z;
        const m = Math.min(l, rr, k, f);
        ux = m === l ? -1 : m === rr ? 1 : 0;
        uz = m === k ? -1 : m === f ? 1 : 0;
        dp = m + r;
      }
      p.x += ux * dp; p.z += uz * dp;
      nx += ux; nz += uz; pen = Math.max(pen, dp); hit = true;
    }
  }
  if (!hit) return null;
  const len = Math.hypot(nx, nz) || 1;
  return { nx: nx / len, nz: nz / len, pen };
}
export function onBlock(x, z) {
  const bi = Math.round(x / PITCH + (NB - 1) / 2), bj = Math.round(z / PITCH + (NB - 1) / 2);
  if (bi < 0 || bj < 0 || bi > NB - 1 || bj > NB - 1) return false;
  return Math.abs(x - blockPos[bi]) < BLOCK / 2 && Math.abs(z - blockPos[bj]) < BLOCK / 2;
}
export const groundY = (x, z) => onBlock(x, z) ? 0.26 : 0.02;
// mermi testi: bu xz'de bina varsa tavan yüksekliği, yoksa 0
export function roofAt(x, z) {
  let top = 0;
  for (const b of nearBoxes(x, z, 0.1))
    if (b.kind === 'b' && x > b.x0 && x < b.x1 && z > b.z0 && z < b.z1 && b.top > top) top = b.top;
  return top;
}
export function randomRoadPoint(from, minD = 0) {
  for (let i = 0; i < 60; i++) {
    const v = Math.random() < 0.5;
    const line = pick(roadPos), along = rnd(-WALL + 22, WALL - 22);
    const p = v ? { x: line + rnd(-3, 3), z: along } : { x: along, z: line + rnd(-3, 3) };
    if (!from || Math.hypot(p.x - from.x, p.z - from.z) > minD) return p;
  }
  return { x: pick(roadPos), z: 0 };
}

/* ---------------- yaya yürüyüş grafiği ---------------- */
export const pedNodes = [];
export const lots = [];
{
  const parkSet = new Set(), lotSet = new Set();
  while (parkSet.size < 12) parkSet.add(rint(0, NB * NB - 1));
  while (lotSet.size < 9) lotSet.add(rint(0, NB * NB - 1));
  const inAir = (x, z) => x > AIR.x0 && x < AIR.x1 && z > AIR.z0 && z < AIR.z1;
  for (let i = 0; i < NB; i++) for (let j = 0; j < NB; j++) {
    const id = i * NB + j, x = blockPos[i], z = blockPos[j];
    lots.push({
      x, z,
      kind: inAir(x, z) ? 'air' : parkSet.has(id) ? 'park' : lotSet.has(id) ? 'lot' : 'city',
    });
  }
  const r = BLOCK / 2 - 1.6;
  for (const l of lots) {
    if (l.kind === 'air') continue;
    for (const [dx, dz] of [[-r, -r], [r, -r], [r, r], [-r, r], [-r, 0], [r, 0], [0, -r], [0, r]])
      pedNodes.push({ x: l.x + dx, z: l.z + dz, n: [] });
  }
  for (let i = 0; i < pedNodes.length; i++) for (let j = i + 1; j < pedNodes.length; j++) {
    const a = pedNodes[i], b = pedNodes[j];
    if (Math.abs(a.x - b.x) > 32 || Math.abs(a.z - b.z) > 32) continue;
    if (Math.hypot(a.x - b.x, a.z - b.z) < 30) { a.n.push(b); b.n.push(a); }
  }
}

/* ---------------- şehir dokusu ---------------- */
const dummy = new THREE.Object3D();
const PAL = [0xd98555, 0xc4653f, 0xe8b06a, 0xf0d3a8, 0x8c6b93, 0x5f6f92, 0xa8574f, 0xdfa07a, 0xb98a6a];
const blist = [];
export const shops = [];
export const tlMat = [
  new THREE.MeshBasicMaterial({ color: 0xff3b30 }),
  new THREE.MeshBasicMaterial({ color: 0x3ef0b4 }),
];

const SHOP_DEFS = [
  { name: 'BÜFE', col: 0x49d6c0, item: 'cash', wall: 0xd8c3a8 },
  { name: 'SİLAHÇI', col: 0xff6b4a, item: 'gun', wall: 0xc9b4b0 },
  { name: 'BANKA', col: 0x8fd9ff, item: 'bank', wall: 0xcfd6e6 },
  { name: 'BURGER', col: 0xffc14d, item: 'snack', wall: 0xe0c69c },
  { name: 'GARAJ', col: 0x7aa2ff, item: 'repair', wall: 0xb6b2c4 },
  { name: 'EV', col: 0xc58bff, item: 'home', wall: 0xd2bcd0 },
];

export function buildCity(scene) {
  // zemin
  {
    const c = document.createElement('canvas'); c.width = c.height = 128;
    const g = c.getContext('2d');
    g.fillStyle = '#7c7890'; g.fillRect(0, 0, 128, 128);
    for (let i = 0; i < 2600; i++) {
      g.fillStyle = `rgba(${255 * Math.random() | 0},${230 * Math.random() | 0},220,${Math.random() * 0.05})`;
      g.fillRect(Math.random() * 128, Math.random() * 128, 2, 2);
    }
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping; tex.repeat.set(96, 96);
    const gnd = new THREE.Mesh(new THREE.PlaneGeometry(HALF * 2 + 160, HALF * 2 + 160),
      new THREE.MeshLambertMaterial({ map: tex, color: 0xbdb6c6 }));
    gnd.rotation.x = -Math.PI / 2; gnd.receiveShadow = true;
    scene.add(gnd);
  }
  // kaldırım plakaları (sadece şehir blokları) + park çimi
  {
    const slab = new THREE.BoxGeometry(BLOCK, 0.26, BLOCK);
    const nCity = lots.filter(l => l.kind === 'city').length;
    const nPark = lots.filter(l => l.kind === 'park').length;
    const mCity = new THREE.InstancedMesh(slab, new THREE.MeshLambertMaterial({ color: 0x8d8697 }), nCity);
    const mPark = new THREE.InstancedMesh(slab, new THREE.MeshLambertMaterial({ color: 0x4e7d4a }), nPark);
    let a = 0, b = 0;
    for (const l of lots) {
      if (l.kind !== 'city' && l.kind !== 'park') continue;
      dummy.position.set(l.x, 0.13, l.z); dummy.rotation.set(0, 0, 0); dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      (l.kind === 'city' ? mCity : mPark).setMatrixAt(l.kind === 'city' ? a++ : b++, dummy.matrix);
    }
    mCity.castShadow = mPark.castShadow = true;
    mCity.receiveShadow = mPark.receiveShadow = true;
    scene.add(mCity, mPark);
  }
  // binalar
  {
    for (const l of lots) {
      if (l.kind !== 'city') continue;
      const off = BLOCK / 4;
      for (const ox of [-off, off]) for (const oz of [-off, off]) {
        if (Math.random() < 0.08) continue;
        const w = rnd(13, 18.5), d = rnd(13, 18.5);
        const x = l.x + ox, z = l.z + oz;
        const near = 1 - clamp(Math.hypot(x, z) / 360, 0, 1);
        blist.push({ x, z, w, d, lot: l, h: rnd(9, 18) + near * near * rnd(8, 48), c: pick(PAL) });
      }
    }
    const geo = new THREE.BoxGeometry(1, 1, 1);
    const mesh = new THREE.InstancedMesh(geo, new THREE.MeshLambertMaterial({ color: 0xffffff }), blist.length);
    const band = new THREE.InstancedMesh(geo, new THREE.MeshLambertMaterial({ color: 0xffffff }), blist.length);
    mesh.castShadow = mesh.receiveShadow = band.receiveShadow = true;
    const caps = [];
    blist.forEach((b, i) => {
      dummy.rotation.set(0, 0, 0);
      dummy.position.set(b.x, 0.26 + b.h / 2, b.z);
      dummy.scale.set(b.w, b.h, b.d); dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
      mesh.setColorAt(i, new THREE.Color(b.c));
      dummy.position.set(b.x, 0.26 + 2, b.z);
      dummy.scale.set(b.w + 0.34, 4, b.d + 0.34); dummy.updateMatrix();
      band.setMatrixAt(i, dummy.matrix);
      band.setColorAt(i, new THREE.Color(pick([0x2f3a52, 0x3a4260, 0x2b4a44, 0x4a3b56, 0x50372f])));
      b.box = addBox(b.x - b.w / 2, b.z - b.d / 2, b.x + b.w / 2, b.z + b.d / 2, 'b', 0.26 + b.h);
      if (b.h > 26 && Math.random() < 0.8) caps.push(b);
    });
    mesh.instanceMatrix.needsUpdate = band.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    if (band.instanceColor) band.instanceColor.needsUpdate = true;
    scene.add(mesh, band);

    const capM = new THREE.InstancedMesh(geo, new THREE.MeshLambertMaterial({ color: 0x534a5e }), caps.length);
    capM.castShadow = true;
    caps.forEach((b, i) => {
      dummy.position.set(b.x + rnd(-2, 2), 0.26 + b.h + 0.9, b.z + rnd(-2, 2));
      dummy.scale.set(b.w * rnd(0.3, 0.55), 1.8, b.d * rnd(0.3, 0.55));
      dummy.updateMatrix(); capM.setMatrixAt(i, dummy.matrix);
    });
    capM.instanceMatrix.needsUpdate = true;
    scene.add(capM);
  }
  // yol kesme çizgileri
  {
    const d = [];
    for (const rp of roadPos) for (let s = -HALF + ROAD / 2; s < HALF - ROAD / 2; s += 6.6) {
      if (roadPos.some(c => Math.abs(s + 3.3 - c) < ROAD / 2 + 2)) continue;
      d.push({ x: rp, z: s + 3.3, v: true }, { x: s + 3.3, z: rp, v: false });
    }
    const m = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.3, 2.8),
      new THREE.MeshBasicMaterial({ color: 0xf6e6c8 }), d.length);
    d.forEach((q, i) => {
      dummy.position.set(q.x, 0.03, q.z);
      dummy.rotation.set(-Math.PI / 2, 0, q.v ? 0 : Math.PI / 2);
      dummy.scale.set(1, 1, 1); dummy.updateMatrix();
      m.setMatrixAt(i, dummy.matrix);
    });
    m.instanceMatrix.needsUpdate = true;
    scene.add(m);
  }
  // yaya geçitleri + trafik lambaları
  {
    const st = [], li = [];
    for (const a of roadPos) for (const c of roadPos) {
      for (let k = -2; k <= 2; k++) {
        st.push({ x: a + k * 1.6, z: c - ROAD / 2 - 2.2, r: 0 });
        st.push({ x: a - ROAD / 2 - 2.2, z: c + k * 1.6, r: 1 });
      }
      li.push({ x: a + ROAD / 2 - 1, z: c + ROAD / 2 - 1, g: Math.round((a + c) / PITCH) & 1 });
    }
    const cw = new THREE.InstancedMesh(new THREE.PlaneGeometry(3.4, 0.64),
      new THREE.MeshBasicMaterial({ color: 0xece2cf }), st.length);
    st.forEach((s, i) => {
      dummy.position.set(s.x, 0.035, s.z);
      dummy.rotation.set(-Math.PI / 2, 0, s.r ? Math.PI / 2 : 0);
      dummy.scale.set(1, 1, 1); dummy.updateMatrix();
      cw.setMatrixAt(i, dummy.matrix);
    });
    cw.instanceMatrix.needsUpdate = true;
    scene.add(cw);

    const pole = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.16, 0.2, 5.4, 6),
      new THREE.MeshLambertMaterial({ color: 0x302b3c }), li.length);
    const headA = new THREE.InstancedMesh(new THREE.BoxGeometry(0.46, 0.9, 0.34), tlMat[0], li.length);
    const headB = new THREE.InstancedMesh(new THREE.BoxGeometry(0.46, 0.9, 0.34), tlMat[1], li.length);
    pole.castShadow = true;
    let na = 0, nb = 0;
    li.forEach((p, i) => {
      dummy.position.set(p.x, 2.7, p.z); dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, 1, 1); dummy.updateMatrix();
      pole.setMatrixAt(i, dummy.matrix);
      if (p.g) headB.setMatrixAt(nb++, dummy.matrix); else headA.setMatrixAt(na++, dummy.matrix);
      addBox(p.x - 0.34, p.z - 0.34, p.x + 0.34, p.z + 0.34, 'post', 5.6);
    });
    pole.instanceMatrix.needsUpdate = true;
    headA.count = na; headB.count = nb;
    headA.instanceMatrix.needsUpdate = headB.instanceMatrix.needsUpdate = true;
    scene.add(pole, headA, headB);
  }
  // sokak lambaları
  {
    const pts = [], off = BLOCK / 2 - 1.3;
    for (const l of lots) {
      if (l.kind !== 'city') continue;
      for (const sx of [-1, 1]) for (const sz of [-1, 1])
        if (Math.random() < 0.5) pts.push({ x: l.x + sx * off, z: l.z + sz * off });
    }
    const pole = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.13, 0.17, 7, 6),
      new THREE.MeshLambertMaterial({ color: 0x3b3546 }), pts.length);
    const head = new THREE.InstancedMesh(new THREE.BoxGeometry(1.6, 0.22, 0.55),
      new THREE.MeshBasicMaterial({ color: 0xffdca6 }), pts.length);
    pole.castShadow = true;
    pts.forEach((p, i) => {
      dummy.rotation.set(0, 0, 0); dummy.scale.set(1, 1, 1);
      dummy.position.set(p.x, 3.5, p.z); dummy.updateMatrix(); pole.setMatrixAt(i, dummy.matrix);
      dummy.position.set(p.x, 7.05, p.z); dummy.updateMatrix(); head.setMatrixAt(i, dummy.matrix);
      addBox(p.x - 0.22, p.z - 0.22, p.x + 0.22, p.z + 0.22, 'post', 7.2);
    });
    pole.instanceMatrix.needsUpdate = head.instanceMatrix.needsUpdate = true;
    scene.add(pole, head);
  }
  // park ağaçları
  {
    const pts = [];
    for (const l of lots) if (l.kind === 'park')
      for (let i = 0; i < 11; i++) pts.push({ x: l.x + rnd(-19, 19), z: l.z + rnd(-19, 19) });
    const trunk = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.24, 0.34, 2.6, 5),
      new THREE.MeshLambertMaterial({ color: 0x6b4a33 }), pts.length);
    const leaf = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(2.1, 0),
      new THREE.MeshLambertMaterial({ color: 0x69a85c, flatShading: true }), pts.length);
    trunk.castShadow = leaf.castShadow = true;
    pts.forEach((p, i) => {
      const s = rnd(0.85, 1.6);
      dummy.rotation.set(0, rnd(0, 3), 0); dummy.scale.set(1, 1, 1);
      dummy.position.set(p.x, 1.6, p.z); dummy.updateMatrix(); trunk.setMatrixAt(i, dummy.matrix);
      dummy.position.set(p.x, 2.8 + s * 1.3, p.z); dummy.scale.setScalar(s); dummy.updateMatrix();
      leaf.setMatrixAt(i, dummy.matrix);
    });
    trunk.instanceMatrix.needsUpdate = leaf.instanceMatrix.needsUpdate = true;
    scene.add(trunk, leaf);
  }
  // sınır bariyeri
  {
    const e = HALF + 1.1;
    const wall = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 2.2, 1),
      new THREE.MeshLambertMaterial({ color: 0xb0a9b8 }), 4);
    const sides = [
      { x: 0, z: -e, sx: HALF * 2 + 4, sz: 1.1 }, { x: 0, z: e, sx: HALF * 2 + 4, sz: 1.1 },
      { x: -e, z: 0, sx: 1.1, sz: HALF * 2 + 4 }, { x: e, z: 0, sx: 1.1, sz: HALF * 2 + 4 },
    ];
    sides.forEach((s, i) => {
      dummy.position.set(s.x, 1.1, s.z); dummy.rotation.set(0, 0, 0);
      dummy.scale.set(s.sx, 1, s.sz); dummy.updateMatrix();
      wall.setMatrixAt(i, dummy.matrix);
      addBox(s.x - s.sx / 2, s.z - s.sz / 2, s.x + s.sx / 2, s.z + s.sz / 2, 'wall', 2.4);
    });
    wall.instanceMatrix.needsUpdate = true;
    wall.castShadow = wall.receiveShadow = true;
    scene.add(wall);
  }
  buildAirfield(scene);
  buildShops(scene);
}

function buildAirfield(scene) {
  const M = c => new THREE.MeshLambertMaterial({ color: c });
  const flat = new THREE.Euler(-Math.PI / 2, 0, 0);
  const plane = (w, l, c, x, z, y = 0.02) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, l), M(c));
    m.rotation.copy(flat); m.position.set(x, y, z); m.receiveShadow = true;
    scene.add(m); return m;
  };
  plane(52, 228, 0x3b3846, 240, 0);
  plane(1.0, 190, 0xe8dcc0, 240, 0, 0.03);
  plane(40, 1.1, 0xe8dcc0, 240, -108, 0.03);
  plane(40, 1.1, 0xe8dcc0, 240, 108, 0.03);
  plane(34, 96, 0x46424f, 284, 0, 0.022);

  const hangar = new THREE.Mesh(new THREE.BoxGeometry(28, 11, 22), M(0x8f8ea0));
  hangar.position.set(284, 5.5, -66); hangar.castShadow = hangar.receiveShadow = true;
  const roof = new THREE.Mesh(new THREE.BoxGeometry(29.5, 1.2, 23.5), M(0x6a6478));
  roof.position.set(284, 11.6, -66); roof.castShadow = true;
  const tower = new THREE.Mesh(new THREE.BoxGeometry(9, 28, 9), M(0xa8a2b4));
  tower.position.set(284, 14, 64); tower.castShadow = true;
  const top = new THREE.Mesh(new THREE.BoxGeometry(15, 6.5, 15), new THREE.MeshLambertMaterial({ color: 0x2f3a52 }));
  top.position.set(284, 30.5, 64); top.castShadow = true;
  const sign = new THREE.Mesh(new THREE.BoxGeometry(20, 2.2, 0.5), new THREE.MeshBasicMaterial({ color: 0x49d6c0 }));
  sign.position.set(284, 12.6, -54.6);
  scene.add(hangar, roof, tower, top, sign);
  addBox(284 - 14, -66 - 11, 284 + 14, -66 + 11, 'b', 12);
  addBox(284 - 4.5, 64 - 4.5, 284 + 4.5, 64 + 4.5, 'b', 34);
}

/* ---------------- dükkanlar ve içleri ---------------- */
function buildShops(scene) {
  const cand = blist
    .filter(b => Math.hypot(b.x, b.z) < 200)
    .sort((a, b) => Math.hypot(a.x, a.z) - Math.hypot(b.x, b.z));
  const taken = [];
  for (const b of cand) {
    if (taken.length >= SHOP_DEFS.length) break;
    if (taken.some(t => Math.hypot(t.x - b.x, t.z - b.z) < 95)) continue;
    taken.push(b);
  }
  taken.forEach((b, i) => makeShop(scene, b, SHOP_DEFS[i]));
}

function makeShop(scene, b, def) {
  const hx = b.w / 2, hz = b.d / 2;
  // blok merkezinden bakan kenar = cadde cephesi
  const dx = b.x - b.lot.x, dz = b.z - b.lot.z;
  const face = Math.abs(dx) >= Math.abs(dz) ? (dx >= 0 ? 0 : 1) : (dz >= 0 ? 2 : 3);
  const nrm = [[1, 0], [-1, 0], [0, 1], [0, -1]][face];
  const yaw = [Math.PI / 2, -Math.PI / 2, 0, Math.PI][face];
  const fd = face < 2 ? b.d : b.w;   // cephe boyunca (yerel x)
  const fs = face < 2 ? b.w : b.d;   // normal boyunca (yerel z)
  const fw = fd;

  const g = new THREE.Group();
  g.position.set(b.x, 0.31, b.z);
  g.rotation.y = yaw;
  g.visible = false;
  scene.add(g);

  const M = c => new THREE.MeshBasicMaterial({ color: c });
  const wallM = M(def.wall), flat = new THREE.Euler(-Math.PI / 2, 0, 0), down = new THREE.Euler(Math.PI / 2, 0, 0);
  const H = 4.3, DW = 2.5;
  const add = (geo, mat, x, y, z, rot) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    if (rot) m.rotation.copy(rot);
    g.add(m);
    return m;
  };
  add(new THREE.PlaneGeometry(fd, fs), M(0x5c4a52), 0, 0.02, 0, flat);
  add(new THREE.PlaneGeometry(fd, fs), M(0x8f8390), 0, H, 0, down);
  add(new THREE.PlaneGeometry(fd * 0.5, 0.55), M(0xfff4dc), 0, H - 0.07, 0, down);
  add(new THREE.BoxGeometry(fd, H, 0.3), wallM, 0, H / 2, -fs / 2 + 0.15);
  add(new THREE.BoxGeometry(0.3, H, fs), wallM, -fd / 2 + 0.15, H / 2, 0);
  add(new THREE.BoxGeometry(0.3, H, fs), wallM, fd / 2 - 0.15, H / 2, 0);
  const side = (fw - DW) / 2;
  add(new THREE.BoxGeometry(side, H, 0.3), wallM, -(DW + side) / 2, H / 2, fs / 2 - 0.15);
  add(new THREE.BoxGeometry(side, H, 0.3), wallM, (DW + side) / 2, H / 2, fs / 2 - 0.15);
  add(new THREE.BoxGeometry(fw, H - 3.1, 0.3), wallM, 0, 3.1 + (H - 3.1) / 2, fs / 2 - 0.15);

  const wood = M(0x7b5f4a), steel = M(0x43506b), soft = M(0x8a7f95);
  add(new THREE.BoxGeometry(3.4, 1.0, 0.9), wood, -fd / 4, 0.5, -fs / 4);
  add(new THREE.BoxGeometry(Math.min(3.6, fd - 2), 2.3, 0.5), steel, fd / 4, 1.15, -fs / 2 + 0.6);
  add(new THREE.BoxGeometry(1.1, 1.1, 1.1), soft, fd / 2 - 1.4, 0.55, fs / 2 - 2.0);
  add(new THREE.BoxGeometry(2.0, 0.75, 1.0), soft, -fd / 2 + 1.7, 0.38, fs / 2 - 2.3);
  add(new THREE.PlaneGeometry(3.2, 2.0), M(0x9c5a4a), 0.5, 0.04, 0.8, flat);

  // dışarıdan kapalı görünen kapı
  const fc = { x: b.x + nrm[0] * (face < 2 ? hx : hz), z: b.z + nrm[1] * (face < 2 ? hx : hz) };
  const door = new THREE.Mesh(new THREE.BoxGeometry(DW, 3.1, 0.18), M(0x33283a));
  door.position.set(fc.x - nrm[0] * 0.2, 1.86, fc.z - nrm[1] * 0.2);
  door.rotation.y = yaw;
  scene.add(door);

  // tabela
  const sw = Math.min(fw - 1.2, 6.6);
  const sc = document.createElement('canvas'); sc.width = 512; sc.height = 96;
  const sx = sc.getContext('2d');
  sx.fillStyle = '#' + def.col.toString(16).padStart(6, '0'); sx.fillRect(0, 0, 512, 96);
  sx.fillStyle = '#20182a'; sx.font = 'bold 58px system-ui,sans-serif';
  sx.textAlign = 'center'; sx.textBaseline = 'middle';
  sx.fillText(def.name, 256, 50);
  const st = new THREE.CanvasTexture(sc);
  st.colorSpace = THREE.SRGBColorSpace;
  const label = new THREE.Mesh(new THREE.PlaneGeometry(sw, sw * 96 / 512),
    new THREE.MeshBasicMaterial({ map: st }));
  label.position.set(fc.x + nrm[0] * 0.42, 5.0, fc.z + nrm[1] * 0.42);
  label.rotation.y = yaw;
  scene.add(label);

  const rotL = (x, z) => ({
    x: b.x + x * Math.cos(yaw) + z * Math.sin(yaw),
    z: b.z - x * Math.sin(yaw) + z * Math.cos(yaw),
  });
  const itemW = rotL(-fd / 4, -fs / 4);
  const itemMesh = new THREE.Mesh(
    def.item === 'gun' ? new THREE.BoxGeometry(0.78, 0.28, 0.22) :
      def.item === 'cash' ? new THREE.BoxGeometry(0.62, 0.16, 0.42) :
        def.item === 'snack' ? new THREE.BoxGeometry(0.4, 0.52, 0.4) :
          def.item === 'bank' ? new THREE.BoxGeometry(0.95, 0.55, 0.7) : new THREE.BoxGeometry(0.5, 0.5, 0.5),
    new THREE.MeshBasicMaterial({ color: def.col })
  );
  itemMesh.position.set(itemW.x, 1.25, itemW.z);
  g.add(itemMesh);

  shops.push({
    name: def.name, col: def.col, kind: def.item, group: g, door, label, itemMesh,
    doorOut: { x: fc.x + nrm[0] * 1.6, z: fc.z + nrm[1] * 1.6 },
    doorIn: rotL(0, fs / 2 - 1.5),
    bounds: { x0: b.x - hx + 0.55, x1: b.x + hx - 0.55, z0: b.z - hz + 0.55, z1: b.z + hz - 0.55 },
    item: { x: itemW.x, z: itemW.z, cool: 0 },
  });
}
