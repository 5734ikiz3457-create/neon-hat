import { THREE } from './three.js';
import * as W from './world.js';
import { Vehicle, Plane, makeHuman, buildPlane } from './entities.js';
import { createCrowd, createTraffic, createPolice, Wanted } from './ai.js';
import { createAudio } from './audio.js';
import { createControls } from './controls.js';

const { HALF, WALL, PITCH, ROAD, roadPos, lots, shops, tlMat, pushOut, groundY, onBlock,
        roofAt, randomRoadPoint, buildCity, PLANE_SPAWN, AIR } = W;

const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const lerp = (a, b, t) => a + (b - a) * t;
const rnd = (a, b) => a + Math.random() * (b - a);
const pick = a => a[Math.floor(Math.random() * a.length)];
const angDiff = a => ((a + Math.PI) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2) - Math.PI;
const el = id => document.getElementById(id);

/* ============ render sahnesi ============ */
const canvas = el('scene');
const small = matchMedia('(pointer: coarse)').matches;
const renderer = new THREE.WebGLRenderer({ canvas, antialias: !small, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio, small ? 1.6 : 2));
renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.1;
renderer.setClearColor(0x1a1426);

const scene = new THREE.Scene();
const HAZE = 0xe89a72;
scene.fog = new THREE.Fog(HAZE, 120, 520);
const camera = new THREE.PerspectiveCamera(63, innerWidth / innerHeight, 0.35, 2600);

addEventListener('resize', () => {
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
});

const skyGroup = new THREE.Group();
scene.add(skyGroup);
const SUN = new THREE.Vector3(-0.55, 0.6, 0.58).normalize();
const SUN_OFF = { x: SUN.x * 160, y: SUN.y * 160, z: SUN.z * 160 };
{
  const c = document.createElement('canvas'); c.width = 8; c.height = 256;
  const cx = c.getContext('2d');
  const g = cx.createLinearGradient(0, 0, 0, 256);
  g.addColorStop(0, '#181240'); g.addColorStop(0.3, '#472760');
  g.addColorStop(0.42, '#8f3c6d'); g.addColorStop(0.48, '#e2664f');
  g.addColorStop(0.515, '#ffb45c'); g.addColorStop(0.55, '#ffd89a');
  g.addColorStop(0.62, '#e7b08c'); g.addColorStop(1, '#a3766a');
  cx.fillStyle = g; cx.fillRect(0, 0, 8, 256);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const disc = new THREE.Vector3(SUN.x, 0.17, SUN.z).normalize();
  const sun = new THREE.Mesh(new THREE.CircleGeometry(48, 40),
    new THREE.MeshBasicMaterial({ color: 0xfff0cf, fog: false, transparent: true, opacity: 0.95 }));
  sun.position.copy(disc).multiplyScalar(1400); sun.lookAt(0, 0, 0);
  const halo = new THREE.Mesh(new THREE.CircleGeometry(165, 40),
    new THREE.MeshBasicMaterial({ color: 0xffb066, fog: false, transparent: true, opacity: 0.3,
      blending: THREE.AdditiveBlending, depthWrite: false }));
  halo.position.copy(disc).multiplyScalar(1390); halo.lookAt(0, 0, 0);
  const sky = new THREE.Mesh(new THREE.SphereGeometry(1600, 32, 24),
    new THREE.MeshBasicMaterial({ map: tex, side: THREE.BackSide, fog: false, depthWrite: false }));
  skyGroup.add(sky, sun, halo);
}
scene.add(new THREE.HemisphereLight(0xffd2a6, 0x4a3f63, 0.85));
const sunLight = new THREE.DirectionalLight(0xffd2a0, 2.6);
sunLight.castShadow = true;
Object.assign(sunLight.shadow, { bias: -0.0007, normalBias: 0.7 });
Object.assign(sunLight.shadow.camera, { left: -95, right: 95, top: 95, bottom: -95, near: 5, far: 380 });
sunLight.shadow.mapSize.set(small ? 1024 : 2048, small ? 1024 : 2048);
sunLight.shadow.camera.updateProjectionMatrix();
scene.add(sunLight, sunLight.target);
scene.add(new THREE.AmbientLight(0x7a6390, 0.42));

buildCity(scene);

/* ============ efektler ============ */
const dummy = new THREE.Object3D();

const SKID_N = 500;
let skidHead = 0;
const skids = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.36, 1.4),
  new THREE.MeshBasicMaterial({ color: 0x120e18, transparent: true, opacity: 0.5, depthWrite: false }), SKID_N);
skids.frustumCulled = false;
scene.add(skids);
const hideSkids = () => {
  dummy.position.set(0, -60, 0); dummy.rotation.set(0, 0, 0); dummy.scale.setScalar(0); dummy.updateMatrix();
  for (let i = 0; i < SKID_N; i++) skids.setMatrixAt(i, dummy.matrix);
  skids.instanceMatrix.needsUpdate = true;
};
hideSkids();
function stampSkid(x, z, rot) {
  dummy.position.set(x, groundY(x, z) + 0.015, z);
  dummy.rotation.set(-Math.PI / 2, 0, -rot);
  dummy.scale.set(1, 1, 1); dummy.updateMatrix();
  skids.setMatrixAt(skidHead, dummy.matrix);
  skidHead = (skidHead + 1) % SKID_N;
  skids.instanceMatrix.needsUpdate = true;
}

const DUST_N = 300;
const dPos = new Float32Array(DUST_N * 3), dCol = new Float32Array(DUST_N * 3), dust = [];
for (let i = 0; i < DUST_N; i++) { dPos[i * 3 + 1] = -200; dust.push({ life: 0, vx: 0, vy: 0, vz: 0 }); }
const dGeo = new THREE.BufferGeometry();
dGeo.setAttribute('position', new THREE.BufferAttribute(dPos, 3));
dGeo.setAttribute('color', new THREE.BufferAttribute(dCol, 3));
const dustTex = (() => {
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const x = c.getContext('2d');
  const g = x.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, 'rgba(255,238,210,1)'); g.addColorStop(0.45, 'rgba(255,200,150,.45)');
  g.addColorStop(1, 'rgba(255,170,110,0)');
  x.fillStyle = g; x.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
})();
const dustPts = new THREE.Points(dGeo, new THREE.PointsMaterial({ size: 1.7, map: dustTex, transparent: true,
  vertexColors: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
dustPts.frustumCulled = false;
scene.add(dustPts);
let dustHead = 0;
function puff(x, y, z, n, spread = 1.4) {
  for (let i = 0; i < n; i++) {
    const d = dust[dustHead];
    d.life = 1; d.vx = rnd(-spread, spread); d.vy = rnd(0.6, 2.6); d.vz = rnd(-spread, spread);
    dPos[dustHead * 3] = x; dPos[dustHead * 3 + 1] = y; dPos[dustHead * 3 + 2] = z;
    dustHead = (dustHead + 1) % DUST_N;
  }
}
function updateDust(dt) {
  for (let i = 0; i < DUST_N; i++) {
    const d = dust[i];
    if (d.life <= 0) continue;
    d.life -= dt * 1.4; d.vy -= 1.5 * dt;
    dPos[i * 3] += d.vx * dt; dPos[i * 3 + 1] += d.vy * dt; dPos[i * 3 + 2] += d.vz * dt;
    const f = Math.max(0, d.life);
    dCol[i * 3] = f; dCol[i * 3 + 1] = f * 0.72; dCol[i * 3 + 2] = f * 0.52;
    if (d.life <= 0) dPos[i * 3 + 1] = -200;
  }
  dGeo.attributes.position.needsUpdate = true;
  dGeo.attributes.color.needsUpdate = true;
}

// mermi izleri + namlu parlaması
const tracers = [];
for (let i = 0; i < 8; i++) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.06, 1),
    new THREE.MeshBasicMaterial({ color: 0xffe6a8, transparent: true, opacity: 0.9, fog: false,
      blending: THREE.AdditiveBlending, depthWrite: false }));
  m.visible = false; scene.add(m);
  tracers.push({ mesh: m, t: 0 });
}
const flash = new THREE.Mesh(new THREE.SphereGeometry(0.34, 8, 6),
  new THREE.MeshBasicMaterial({ color: 0xffe8b0, transparent: true, opacity: 0, fog: false,
    blending: THREE.AdditiveBlending, depthWrite: false }));
scene.add(flash);
function tracer(a, b) {
  const t = tracers.find(x => x.t <= 0) || tracers[0];
  const mid = new THREE.Vector3().addVectors(a, b).multiplyScalar(0.5);
  t.mesh.position.copy(mid);
  t.mesh.lookAt(b);
  t.mesh.scale.set(1, 1, a.distanceTo(b));
  t.mesh.visible = true;
  t.t = 0.07;
  flash.position.copy(a);
  flash.material.opacity = 0.9;
}

/* ============ hedef işaretçisi ============ */
const markMat = new THREE.MeshBasicMaterial({ color: 0x3ef0b4, fog: false });
const beamMat = new THREE.MeshBasicMaterial({ color: 0x3ef0b4, transparent: true, opacity: 0.15,
  side: THREE.DoubleSide, blending: THREE.AdditiveBlending, depthWrite: false, fog: false });
const marker = new THREE.Group();
{
  const ring = new THREE.Mesh(new THREE.TorusGeometry(5.4, 0.36, 8, 44), markMat);
  ring.rotation.x = -Math.PI / 2; ring.position.y = 0.4;
  const ring2 = new THREE.Mesh(new THREE.TorusGeometry(4.4, 0.14, 6, 40), markMat);
  ring2.rotation.x = -Math.PI / 2; ring2.position.y = 1.7;
  const beam = new THREE.Mesh(new THREE.CylinderGeometry(5, 5, 90, 20, 1, true), beamMat);
  beam.position.y = 45;
  const gem = new THREE.Mesh(new THREE.OctahedronGeometry(0.95), markMat);
  gem.position.y = 3.2;
  marker.add(ring, ring2, beam, gem);
}
scene.add(marker);
function setMark(x, z, col = 0x3ef0b4) {
  marker.position.set(x, 0.02, z);
  marker.visible = true;
  markMat.color.setHex(col); beamMat.color.setHex(col);
}

/* havada geçilecek halkalar, çantalı toplananlar, patlatılacak variller */
const skyRings = [];
for (let i = 0; i < 3; i++) {
  const m = new THREE.Mesh(new THREE.TorusGeometry(11, 0.7, 8, 28),
    new THREE.MeshBasicMaterial({ color: 0x8ef0ff, fog: false }));
  m.visible = false; scene.add(m); skyRings.push(m);
}
const packs = [];
for (let i = 0; i < 8; i++) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.7, 0.5),
    new THREE.MeshLambertMaterial({ color: 0xffd166 }));
  m.visible = false; scene.add(m); packs.push({ mesh: m, on: false });
}
const barrels = [];
for (let i = 0; i < 6; i++) {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(0.6, 0.6, 1.5, 10),
    new THREE.MeshLambertMaterial({ color: 0xff6b2c }));
  m.visible = false; scene.add(m); barrels.push({ mesh: m, on: false });
}

/* ============ varlıklar ============ */
const audio = createAudio();
const VEH = [];            // tüm karayolu taşıtları
const AIRCRAFT = [];       // uçaklar
let ride = null;           // bindiğimiz taşıt
let traffic = [], police = [];

function mkVeh(kind, color) {
  const v = new Vehicle(kind, color);
  scene.add(v.mesh);
  VEH.push(v);
  return v;
}
const TRAF_COLORS = [0x2ec4b6, 0xf2c14e, 0x9b5de5, 0xe0e0e6, 0xff7a5c, 0x3d5a80, 0x8fd694, 0xd94f70];
const playerCar = mkVeh('sedan', 0xff3b30);
mkVeh('van', 0xe8e2ea);
for (let i = 0; i < 22; i++) {
  const k = Math.random() < 0.14 ? 'van' : Math.random() < 0.16 ? 'bike' : Math.random() < 0.3 ? 'sport' : 'sedan';
  const t = mkVeh(k, pick(TRAF_COLORS));
  t.ai = 'lane';
  traffic.push(t);
}
for (let i = 0; i < 7; i++) {
  const p = mkVeh('police', 0x1f2b4d);
  p.ai = null; p.mesh.visible = false; p.on = false; p.retire = 0; p.stuck = 0; p.hitCd = 0;
  police.push(p);
}
for (let i = 0; i < 2; i++) {
  const pl = new Plane(scene, i ? 0xdfe6ef : 0xf7f7fb);
  AIRCRAFT.push(pl);
}
const plane = AIRCRAFT[0];
ride = playerCar;

// uçan uçaklar (dekor)
const trafficPlanes = [];
for (let i = 0; i < 3; i++) {
  const b = buildPlane(pick([0xf2f2f6, 0xffd166, 0x9ad1ff]));
  scene.add(b.group);
  trafficPlanes.push({ mesh: b.group, prop: b.prop, a: rnd(0, 6.28), r: rnd(380, 620), y: rnd(150, 260), s: rnd(0.035, 0.06) });
}

const guy = (() => {
  const h = makeHuman(true);
  scene.add(h.group);
  return { mesh: h.group, limbs: h.limbs, armR: h.armR, x: 0, z: 0, face: 0, phase: 0, speed: 0, vy: 0 };
})();
hider: {
  guy.mesh.visible = false;
  break hider;
}

const crowd = createCrowd(scene, small ? 16 : 30);
const trafficAI = createTraffic(traffic);
const policeAI = createPolice(police);

/* ============ oyun durumu ============ */
let state = 'menu';            // menu | play | paused | over
let score = 0, timeLeft = 110, best = 0;
let arrestT = 0;
// aranma seviyesi: suç işlendikçe ısınır, sakin kalınca söner
const wanted = new Wanted((lvl, reason) => {
  syncStars(lvl);
  if (reason) toast(reason, true);
});
let chain = 0, chainIdle = 0, mult = 1;
let room = null;               // girilen dükkan
let gunMode = 'pistol', gunCool = 0, fireHeat = 0;
let mission = null, missionN = 0, lastKind = '';
try { best = +(localStorage.getItem('openhat.best') || 0) || 0; } catch { }

const MIS_LIST = [
  { k: 'ring', t: 'HALKA TESTİ', d: 'İşaretli halkaya sür', pay: 320, add: 10 },
  { k: 'drop', t: 'TESLİMAT', d: 'Paketi işaretli dükkâna götür, içeri gir', pay: 460, add: 12 },
  { k: 'chain', t: 'ZAMAN YARIŞI', d: '4 halkayı arka arkaya geç', pay: 700, add: 8 },
  { k: 'steal', t: 'ÖZEL ARABA', d: 'İşaretli aracı çal, garaja götür', pay: 620, add: 14 },
  { k: 'escape', t: 'KAÇIŞ', d: 'Peşindeki polislerden kurtul', pay: 660, add: 10 },
  { k: 'cash', t: 'PARA ÇANTALARI', d: 'Sokaklara saçılan çantaları topla', pay: 540, add: 12 },
  { k: 'range', t: 'HEDEF VURUŞU', d: 'Havalimanındaki varilleri vur', pay: 500, add: 10 },
  { k: 'taxi', t: 'YOLCU', d: 'Yolcuyu al, hedef noktasına bırak', pay: 520, add: 12 },
  { k: 'flight', t: 'UÇUŞ ROTASI', d: 'Uçağı kaldır, 3 gök halkasından geç', pay: 950, add: 18 },
];

let toastT = 0;
const ui = {
  speed: el('speed'), bar: el('speedbar'), score: el('score'), time: el('time'), best: el('best'),
  drift: el('driftbar'), dlabel: el('driftlabel'), obj: el('objective'), toast: el('toast'),
  mis: el('mission'), stars: el('wanted'), reticle: el('reticle'), veh: el('vehname'),
  prompt: el('prompt'), hint: '', cash: el('cash'),
  mbox: el('missionbox'), mpay: el('missionpay'), mbar: el('missionbar'),
  hp: el('hpwrap'), hpbar: el('hpbar'), dmg: el('dmg'),
};
// görev şeridi: başlık + ödül + ilerleme (tek yazıcı burası)
function syncMission(prog = 0) {
  if (!ui.mbox) return;
  ui.mbox.classList.toggle('hidden', !mission);
  if (!mission) return;
  ui.mis.textContent = `${missionN}. ${mission.t}`;
  ui.mpay.textContent = '+' + Math.round(mission.pay * mult);
  ui.mbar.style.width = clamp(prog, 0, 1) * 100 + '%';
}
function toast(msg, warn) {
  ui.toast.textContent = msg;
  ui.toast.classList.toggle('warn', !!warn);
  ui.toast.classList.add('show');
  toastT = 1.5;
}
function crime(n, msg) { if (n > 0) wanted.raise(n, msg); }
function syncStars(lvl = wanted.level) {
  ui.stars.classList.toggle('on', lvl > 0);
  for (let i = 0; i < 5; i++) ui.stars.children[i].classList.toggle('on', i < lvl);
}

/* ============ can, hasar, bayılma ============ */
let hp = 100, hurtT = 0, deadT = 0, dmgFlash = 0, dmgShown = -1;
function syncHp() {
  ui.hpbar.style.width = clamp(hp, 0, 100) + '%';
  ui.hp.classList.toggle('low', hp <= 35);
}
function hurt(n, why) {
  if (n <= 0 || deadT > 0 || state !== 'play') return;
  hp -= n; hurtT = 6;
  dmgFlash = clamp(0.3 + n / 70, 0.3, 0.9);
  if (why) toast(why, true);
  if (hp <= 0) { hp = 0; syncHp(); knockOut(); } else syncHp();
}
function knockOut() {
  deadT = 1.5;
  if (ride && ride.kind === 'plane') plane.place(PLANE_SPAWN.x, PLANE_SPAWN.z, 0);
  if (ride) exitRide();
  const s = subjectState();
  puff(s.x, s.y + 0.7, s.z, 20, 3);
  guy.mesh.rotation.x = -1.45;               // yere seril
  audio.crash(1);
  cam.shake = Math.min(0.6, cam.shake + 0.4);
  score = Math.max(0, score - 150);
  timeLeft = Math.max(8, timeLeft - 15);
  toast('BAYILDIN  -15 SN', true);
}
function wakeUp() {
  deadT = 0; hp = 55; hurtT = 7;
  guy.mesh.rotation.x = 0;
  wanted.clear();
  const s = subjectState();
  for (const p of police) {                  // kuşatma dağılır
    if (!p.on) continue;
    const a = rnd(0, 6.28);
    p.place(clamp(s.x + Math.sin(a) * 250, -WALL, WALL), clamp(s.z + Math.cos(a) * 250, -WALL, WALL), 0);
  }
  syncHp();
  toast('AYAKTASIN');
}

/* ============ kasa, silah, soygun ============ */
const PRICE = { pistol: 400, smg: 1500 };
let cash = 0, armed = false, robT = 0, robShop = null;
const CRATE = {
  gun: { col: 0xff6b4a, label: 'TABANCA' },
  smg: { col: 0xffa94a, label: 'MAŞINALI TABANCA' },
  med: { col: 0x3ef0b4, label: 'İLK YARDIM' },
};
const crates = [];

function syncCash(flash) {
  ui.cash.textContent = '₺' + cash;
  if (!flash) return;
  ui.cash.classList.remove('up', 'down');
  void ui.cash.offsetWidth;                       // animasyonu baştan tetikle
  ui.cash.classList.add(flash);
}
function earn(n) { cash += n; syncCash('up'); }
function spend(n) { if (cash < n) return false; cash -= n; syncCash('down'); return true; }

// silah gökten inmez: sokaklara bırakılmış sandıkları bulmak ya da SİLAHÇI'ya para vermek gerekir
function spawnCrates() {
  const kinds = ['gun', 'med', 'smg'];
  const src = ride ? { x: ride.pos.x, z: ride.pos.z } : { x: 0, z: 0 };
  for (let i = 0; i < kinds.length; i++) {
    let c = crates[i];
    if (!c) {
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(0.85, 0.55, 0.85),
        new THREE.MeshBasicMaterial({ color: CRATE[kinds[i]].col }));
      scene.add(mesh);
      c = crates[i] = { mesh, on: false, kind: kinds[i], x: 0, z: 0 };
    }
    const p = randomRoadPoint(src, 130 + i * 110);
    c.kind = kinds[i]; c.x = p.x; c.z = p.z; c.on = true;
    c.mesh.position.set(p.x, groundY(p.x, p.z) + 0.5, p.z);
    c.mesh.visible = true;
  }
}
function crateTick(dt) {
  const s = subjectState();
  for (const c of crates) {
    if (!c.on) continue;
    c.mesh.rotation.y += dt * 1.7;
    c.mesh.position.y = groundY(c.x, c.z) + 0.5 + Math.sin(performance.now() / 380 + c.x) * 0.12;
    if (Math.hypot(c.x - s.x, c.z - s.z) > 2.6) continue;
    if (c.kind === 'med') {
      if (hp >= 100) continue;
      hp = Math.min(100, hp + 45); syncHp();
    } else if (c.kind === 'smg') {
      if (armed && gunMode === 'smg') continue;
      armed = true; gunMode = 'smg';
    } else {
      if (armed) continue;
      armed = true; gunMode = 'pistol';
    }
    c.on = false; c.mesh.visible = false;
    puff(c.x, 1, c.z, 14, 2.2);
    audio.reward();
    toast(CRATE[c.kind].label + ' ALINDI');
  }
}
function robberyTick(dt) {
  if (robT <= 0) return;
  const it = robShop.item;
  if (!room || room !== robShop || Math.hypot(it.x - guy.x, it.z - guy.z) > 2.4) {
    robT = 0; toast('SOYGUN YARIDA KALDI', true); return;
  }
  robT -= dt;
  if (robT > 0) return;
  robT = 0;
  const loot = 900 + Math.round(rnd(0, 700));
  it.cool = 120;
  earn(loot);
  crime(4, 'BANKA SOYGUNU');
  crowd.panic(it.x, it.z, 48);
  puff(it.x, 1.2, it.z, 24, 2.8);
  audio.reward();
  toast(`KASA BOŞALTILDI +₺${loot}`);
}

/* ============ kamera ============ */
const cam = { yaw: 0, pitch: 0.1, shake: 0, fov: 63, pos: new THREE.Vector3(0, 8, -30), look: new THREE.Vector3() };
const _want = new THREE.Vector3(), _look = new THREE.Vector3();   // kare içi yeniden kullanım
function subjectState() {
  if (ride) {
    const y = ride.kind === 'plane' ? ride.y : groundY(ride.pos.x, ride.pos.z);
    return { x: ride.pos.x, y, z: ride.pos.z, yaw: ride.heading, sp: ride.speed };
  }
  return { x: guy.x, y: groundY(guy.x, guy.z), z: guy.z, yaw: guy.face, sp: guy.speed };
}
function updateCam(dt, follow, stiff) {
  const s = subjectState();
  if (follow) cam.yaw += angDiff(s.yaw - cam.yaw) * Math.min(1, dt * stiff);
  const fly = s.y > 1.5 || (ride && ride.kind === 'plane');
  const dist = ride ? (ride.kind === 'plane' ? 26 : 9.4 + s.sp * 0.17) : 5.4 + Math.max(0, cam.pitch) * 2;
  const base = ride ? (ride.kind === 'plane' ? 7.5 : 3.5 + s.sp * 0.03) : 2.3;
  const cp = Math.cos(cam.pitch), sp2 = Math.sin(cam.pitch);
  const want = _want.set(
    s.x - Math.sin(cam.yaw) * dist * cp,
    s.y + base + sp2 * dist * 0.7,
    s.z - Math.cos(cam.yaw) * dist * cp);
  if (!fly) {
    const p = pushOut({ x: want.x, z: want.z }, 1.3);
    if (p) { want.x += p.nx * p.pen; want.z += p.nz * p.pen; }
    want.y = Math.max(want.y, groundY(want.x, want.z) + 0.9);
  }
  cam.pos.lerp(want, 1 - Math.exp(-(fly ? 7 : 5.5) * dt));
  const ahead = ride ? 4 + s.sp * 0.14 : 1.2;
  cam.look.lerp(_look.set(s.x + Math.sin(s.yaw) * ahead, s.y + 1.5 - cam.pitch * 4,
    s.z + Math.cos(s.yaw) * ahead), 1 - Math.exp(-10 * dt));
  if (renderer.xr.isPresenting) {              // VR'da başlığın kendi pozu geçerli, sehpayı biz taşırız
    cam.shake = Math.max(0, cam.shake - cam.shake * Math.min(1, dt * 7));
    vrRig.position.set(cam.pos.x, Math.max(0.2, cam.pos.y - 1.6), cam.pos.z);
    vrRig.rotation.y = cam.yaw;
    return;
  }
  camera.position.copy(cam.pos);
  if (cam.shake > 0.001) {
    camera.position.x += rnd(-1, 1) * cam.shake;
    camera.position.y += rnd(-1, 1) * cam.shake;
    cam.shake = Math.max(0, cam.shake - cam.shake * Math.min(1, dt * 7));
  }
  camera.lookAt(cam.look);
  const wf = ride ? (ride.kind === 'plane' ? 74 : 62 + clamp(s.sp / 46, 0, 1) * 17) : 57;
  if (Math.abs(wf - cam.fov) > 0.04) {
    cam.fov = lerp(cam.fov, wf, Math.min(1, dt * 4));
    camera.fov = cam.fov; camera.updateProjectionMatrix();
  }
}
function bump(v) {
  if (v < 3) return;
  cam.shake = Math.min(0.6, cam.shake + v * 0.017);
  audio.crash(clamp(v / 26, 0, 1));
  if (v > 9) {
    if (chain > 20) { toast('DRIFT KAYBI', true); chain = 0; mult = 1; }
    const p = subjectState();
    puff(p.x, 0.7, p.z, 8, 2.6);
  }
}
/* taşıt hasarı: 45'in altına düşünce duman, 0'da patlar ve sürücüyü savurur */
function damageRide(v, n) {
  if (v.kind === 'plane') return;
  v.hp = (v.hp === undefined ? 100 : v.hp) - n;
}
function wreckTick(v, dt) {
  if (v.kind === 'plane' || v.wreck) return;
  if (v.hp === undefined) v.hp = 100;
  if (v.hp > 45) return;
  const w = 1 - v.hp / 45;                       // 0..1 kötüleşme
  if (Math.random() < dt * (10 + w * 30))
    puff(v.pos.x, 1.3, v.pos.z, w > 0.6 ? 3 : 1, 1.5 + w * 1.6);
  if (v.hp > 0) return;
  v.wreck = true;
  puff(v.pos.x, 1.4, v.pos.z, 36, 5.5);
  puff(v.pos.x, 3, v.pos.z, 14, 3);
  audio.crash(1);
  cam.shake = Math.min(0.6, cam.shake + 0.5);
  timeLeft = Math.max(8, timeLeft - 10);
  if (ride === v) hurt(50);
  v.mesh.rotation.z = rnd(-0.1, 0.1);            // yanmış gövde hafif yatık
  v.stop(); v.abandon();
  toast('ARAÇ PARÇALANDI  -10 SN', true);
}

/* ============ silah ============ */
const camDir = new THREE.Vector3(), camOrigin = new THREE.Vector3();
function shoot() {
  if (!armed) {
    gunCool = 0.7;
    toast('SİLAH YOK — SOKAK SANDIĞI BUL VEYA SİLAHÇIYA GİT', true);
    return;
  }
  camera.getWorldDirection(camDir);
  camOrigin.copy(camera.position);
  const auto = gunMode === 'smg';
  gunCool = auto ? 0.085 : 0.15;
  audio.shot();
  cam.shake = Math.min(0.25, cam.shake + 0.07);
  const shots = auto ? 1 : 1;
  for (let s = 0; s < shots; s++) {
    const dir = camDir.clone();
    dir.x += rnd(-0.008, 0.008); dir.y += rnd(-0.008, 0.008); dir.z += rnd(-0.008, 0.008);
    dir.normalize();
    rayfire(camOrigin, dir);
  }
  const r = subjectState();
  tracer(new THREE.Vector3(r.x + Math.sin(guy.face) * 0.6, 1.35, r.z + Math.cos(guy.face) * 0.6),
    camOrigin.clone().add(camDir.clone().multiplyScalar(6)));
  for (const l of [0, 1, 2, 3]) guy.armR.rotation.x = l === 3 ? -1.55 : guy.armR.rotation.x;
  if (!room) {                       // sokakta silah sıkmak başlı başına suç
    crowd.panic(r.x, r.z, 30);
    if (fireHeat <= 0) { fireHeat = 2.2; crime(1, 'SOKAKTA ATEŞ'); }
  }
}
function rayfire(o, d) {
  const hit = { x: 0, y: 0, z: 0 };
  for (let t = 1.2; t < 90; t += 0.45) {
    const x = o.x + d.x * t, y = o.y + d.y * t, z = o.z + d.z * t;
    for (const p of crowd.peds) {
      if (p.down) continue;
      if (Math.hypot(p.x - x, p.z - z) < 0.55 && y > 0.3 && y < 2) {
        p.hit(); puff(p.x, 1.1, p.z, 6, 1.4);
        crowd.panic(p.x, p.z, 26);
        crime(2, 'SİVİL VURDUN');
        audio.blip(false);
        return;
      }
    }
    for (const v of VEH) {
      if (!v.mesh.visible) continue;
      const lx = (x - v.pos.x) * Math.cos(v.heading) - (z - v.pos.z) * -Math.sin(v.heading);
      const lz = (x - v.pos.x) * -Math.sin(v.heading) + (z - v.pos.z) * Math.cos(v.heading);
      if (Math.abs(lx) < 1.35 && Math.abs(lz) < 2.7 && y < 2.3) {
        puff(x, y, z, 4, 1.2);
        audio.crash(0.35);
        if (v.kind === 'police' && v !== ride) crime(1, 'POLİSE ATEŞ');
        hit.x = x; hit.y = y; hit.z = z;
        return;
      }
    }
    for (const b of barrels) {
      if (!b.on) continue;
      if (Math.hypot(b.mesh.position.x - x, b.mesh.position.z - z) < 0.9 && y < 2.2) {
        b.on = false; b.mesh.visible = false;
        puff(b.mesh.position.x, 1, b.mesh.position.z, 18, 3.4);
        puff(b.mesh.position.x, 2.4, b.mesh.position.z, 10, 2);
        audio.crash(0.9);
        cam.shake = Math.min(0.5, cam.shake + 0.2);
        if (mission && mission.k === 'range') {
          mission.sub++;
          if (mission.sub >= mission.need) completeMission();
        }
        return;
      }
    }
    if (y < groundY(x, z) || y < roofAt(x, z)) {
      puff(x, Math.max(y, groundY(x, z)), z, 3, 0.9);
      return;
    }
  }
}

/* ============ taşıtlara biniş ============ */
function nearestRide(maxExtra = 2.8) {
  let best = null, bd = 1e9;
  const all = VEH.concat(AIRCRAFT);
  for (const v of all) {
    if (!v.mesh.visible || v === ride || v.wreck) continue;   // yanık enkaz sürülmez
    const r = v.k ? v.k.r : 3.4;
    const d = Math.hypot(v.pos.x - guy.x, v.pos.z - guy.z) - r;
    if (d < maxExtra && d < bd) { bd = d; best = v; }
  }
  return best;
}
function exitRide() {
  if (ride && ride.kind === 'plane' && ride.y > 3.5) { toast('ÖNCE ALÇAK UÇ', true); return; }
  const v = ride;
  const side = Math.cos(v.heading) * 2.3, back = -Math.sin(v.heading) * 2.3;
  guy.x = v.pos.x + side; guy.z = v.pos.z + back;
  if (pushOut(guy, 0.45)) { }
  guy.face = v.heading;
  if (v.kind === 'plane') guy.x = v.pos.x + 3.2;
  ride = null;
  guy.mesh.visible = true;
  guy.mesh.position.set(guy.x, groundY(guy.x, guy.z), guy.z);
  audio.blip(true);
  refreshVehName();
}
function enterRide() {
  const v = nearestRide();
  if (!v) { toast('YAKINDA ARAÇ YOK', true); return; }
  if (v.kind === 'police' && v.ai === 'chase') { crime(2, 'POLİS ARACI ÇALINDI'); }
  else if (v.ai === 'lane') { }
  v.ai = null;
  v.hp = 100;
  ride = v;
  guy.mesh.visible = false;
  if (v.kind !== 'plane') v.vel.x = v.vel.z = 0;
  audio.blip(true);
  toast(v.k ? v.k.label : 'UÇAK');
  refreshVehName();
}
function refreshVehName() {
  ui.veh.textContent = ride ? (ride.k ? ride.k.label : 'UÇAK') : 'YAYA';
}
function doAction(kind) {
  if (state !== 'play') return;
  if (kind === 'enter') {
    if (room) { leaveRoom(); return; }
    if (ride) { exitRide(); return; }
    const s = shopAt(guy.x, guy.z, 2.6);
    if (s) { enterRoom(s); return; }
    if (useItem()) return;
    enterRide();
  }
  if (kind === 'reset') {
    if (ride && ride.kind !== 'plane') { ride.toRoad(); toast('YOLA DÖNDÜ', true); }
    else if (ride) { plane.place(PLANE_SPAWN.x, PLANE_SPAWN.z, PLANE_SPAWN.h); toast('HAVAALANINA DÖNDÜ', true); }
    else { const p = randomRoadPoint(guy, 0); guy.x = p.x; guy.z = p.z; toast('YOLA ÇIKTIN', true); }
  }
}

/* ============ dükkan içleri ============ */
function shopAt(x, z, r) {
  for (const s of shops) if (Math.hypot(s.doorOut.x - x, s.doorOut.z - z) < r) return s;
  return null;
}
function enterRoom(s) {
  room = s;
  s.group.visible = true;
  s.door.visible = false;
  s.itemMesh.visible = true;
  guy.x = s.doorIn.x; guy.z = s.doorIn.z;
  guy.face = Math.atan2(s.item.x - s.doorIn.x, s.item.z - s.doorIn.z);
  cam.yaw = guy.face;
  audio.blip(true);
  toast(s.name);
}
function leaveRoom() {
  const s = room;
  room = null;
  s.group.visible = false;
  s.door.visible = true;
  s.itemMesh.visible = false;
  guy.x = s.doorOut.x; guy.z = s.doorOut.z;
  guy.face = Math.atan2(s.doorOut.x - s.bounds.x0, s.doorOut.z - s.bounds.z0);
  audio.blip(true);
  if (mission && mission.k === 'drop' && mission.shop === s) completeMission();
}
function useItem() {
  if (!room || robT > 0) return false;
  const it = room.item;
  if (Math.hypot(it.x - guy.x, it.z - guy.z) > 2) return false;
  if (room.kind === 'bank') {
    if (it.cool > 0) { toast(`KASA BOŞ — ${Math.ceil(it.cool)} SN`, true); return false; }
    robShop = room; robT = 4;
    audio.blip(false);
    toast('SOYGUN SÜRÜYOR — KIPIRDAMA', true);
    return true;
  }
  if (it.cool > 0) return false;
  if (room.kind === 'cash') { earn(260); toast('+₺260'); }
  if (room.kind === 'snack') {
    if (!spend(80)) { toast('BURGER ₺80 — PARA YETMİYOR', true); return false; }
    timeLeft = Math.min(180, timeLeft + 12); hp = Math.min(100, hp + 10); syncHp(); toast('+12 SANİYE');
  }
  if (room.kind === 'repair') {
    if (!spend(150)) { toast('BOYA ₺150 — PARA YETMİYOR', true); return false; }
    police.forEach(p => { if (p.on) p.retire = 1; }); wanted.clear();
    if (ride) { ride.hp = 100; ride.wreck = false; ride.mesh.rotation.z = 0; }
    toast('BOYA DEĞİŞTİ — ARAMA YOK');
  }
  if (room.kind === 'home') { timeLeft = Math.min(180, timeLeft + 15); toast('Kaydedildi: +15 SANİYE'); }
  if (room.kind === 'gun') {
    if (!armed) {
      if (!spend(PRICE.pistol)) { toast(`TABANCA ₺${PRICE.pistol} — PARA YETMİYOR`, true); return false; }
      armed = true; gunMode = 'pistol'; toast('TABANCA ALINDI');
    } else if (gunMode === 'pistol') {
      if (!spend(PRICE.smg)) { toast(`MAŞINALI TABANCA ₺${PRICE.smg} — PARA YETMİYOR`, true); return false; }
      gunMode = 'smg'; toast('MAŞINALI TABANCA ALINDI');
    } else { toast('CEPHANE TAM'); return false; }
  }
  it.cool = 30;
  audio.blip(true);
  puff(it.x, 1.2, it.z, 10, 1.6);
  return true;
}

/* ============ görevler ============ */
function clearProps() {
  packs.forEach(p => { p.on = false; p.mesh.visible = false; });
  barrels.forEach(b => { b.on = false; b.mesh.visible = false; });
  skyRings.forEach(r => r.visible = false);
  if (mission && mission.ped) { mission.ped.mesh.visible = true; mission.ped = null; }
}
function nextMission() {
  clearProps();
  let def;
  do { def = pick(MIS_LIST); } while (def.k === lastKind);
  lastKind = def.k;
  missionN++;
  const src = ride ? ride.pos : guy;
  mission = { k: def.k, t: def.t, d: def.d, pay: def.pay, add: def.add, sub: 0, need: 1,
    target: randomRoadPoint(src, 150), phase: 0, timer: 0, veh: null, shop: null, ped: null, pts: [] };
  if (def.k === 'drop') {
    mission.shop = pick(shops.filter(s => Math.hypot(s.doorOut.x - src.x, s.doorOut.z - src.z) > 120)) || pick(shops);
    mission.target = { x: mission.shop.doorOut.x, z: mission.shop.doorOut.z };
  }
  if (def.k === 'chain') { mission.need = 4; mission.d = `4 halka kaldı`; }
  if (def.k === 'steal') {
    const kinds = ['sport', 'van', 'bike', 'police'];
    mission.wantKind = pick(kinds);
    let v = VEH.find(x => x.kind === mission.wantKind && x.ai !== 'chase' && x !== ride);
    if (!v) { v = mkVeh(mission.wantKind, mission.wantKind === 'police' ? 0x1f2b4d : pick(TRAF_COLORS)); v.ai = null; }
    const p = randomRoadPoint(src, 160);
    v.place(p.x, p.z, 0);
    v.mesh.visible = true;
    if (v.ai === 'lane') v.ai = null;
    mission.veh = v;
  }
  if (def.k === 'escape') { crime(3, 'POLİS PEŞİNDE — KAÇ!'); mission.timer = 34; }
  if (def.k === 'cash') {
    mission.need = 6;
    for (let i = 0; i < mission.need; i++) {
      const p = randomRoadPoint(src, 60);
      const pk = packs[i];
      pk.on = true; pk.mesh.visible = true;
      pk.mesh.position.set(p.x, 0.8, p.z);
      mission.pts.push(p);
    }
  }
  if (def.k === 'range') {
    mission.need = 5;
    for (let i = 0; i < mission.need; i++) {
      const b = barrels[i];
      b.on = true; b.mesh.visible = true;
      const x = AIR.x0 + 55 + (i % 3) * 12, z = -70 + Math.floor(i / 3) * 14 + rnd(-3, 3);
      b.mesh.position.set(x, 0.75, z);
    }
    mission.target = { x: AIR.x0 + 70, z: -60 };
    setMark(mission.target.x, mission.target.z, 0xff6b4a);
  }
  if (def.k === 'taxi') {
    const p = pick(crowd.peds.filter(q => !q.down)) || crowd.peds[0];
    mission.ped = p; mission.need = 2;
    mission.pick = { x: p.x, z: p.z };
    mission.target = { x: p.x, z: p.z };
  }
  if (def.k === 'flight') {
    mission.need = 3;
    plane.place(PLANE_SPAWN.x, PLANE_SPAWN.z, PLANE_SPAWN.h);
    skyRings.forEach((r, i) => {
      r.visible = true;
      r.position.set(120 - i * 90, 46 + i * 12, -60 + i * 130);
      r.rotation.y = rnd(0, 3);
    });
    mission.target = { x: PLANE_SPAWN.x, z: PLANE_SPAWN.z };
    setMark(mission.target.x, mission.target.z, 0x8ef0ff);
    mission.d = 'Uçağa bin (havalimanı, doğu)';
  }
  mission.d0 = Math.max(1, Math.hypot(mission.target.x - src.x, mission.target.z - src.z));
  if (def.k !== 'range' && def.k !== 'flight')
    setMark(mission.target.x, mission.target.z, def.k === 'drop' ? 0xffd166 : 0x3ef0b4);
  syncMission(0);
  toast(`YENİ GÖREV: ${mission.t}`);
}
function completeMission() {
  if (!mission) return;
  const gain = Math.round(mission.pay * mult);
  score += gain;
  earn(gain);
  timeLeft = Math.min(180, timeLeft + mission.add);
  toast(`GÖREV BİTTİ +${gain}`);
  audio.blip(true);
  const s = subjectState();
  puff(s.x, s.y + 1, s.z, 24, 3.5);
  mission = null;
  syncMission(1);
  setTimeout(() => { if (state === 'play') nextMission(); }, 900);
}
// görev şerideki ilerleme çubuğu: adımlı görevler adıma, tek hedefli görevler yakınlığa göre dolar
function missionProgress(m, dist) {
  if (m.k === 'cash' || m.k === 'range' || m.k === 'chain' || m.k === 'flight') return m.sub / m.need;
  if (m.k === 'escape') return 1 - clamp(m.timer / 34, 0, 1);
  if (m.k === 'taxi') return m.phase ? 1 - clamp(dist / (m.d1 || 1), 0, 1) : 0.08;
  return 1 - clamp(dist / (m.d0 || 1), 0, 1);
}
function missionTick(dt) {
  if (!mission) return;
  const m = mission;
  const s = subjectState();
  const riding = ride && ride.kind !== 'plane';
  const dist = Math.hypot(s.x - m.target.x, s.z - m.target.z);
  let mark = true, mcol = 0x3ef0b4;

  if (m.k === 'ring' && riding && dist < 7) { completeMission(); return; }
  if (m.k === 'chain' && riding && dist < 7) {
    m.sub++;
    audio.blip(true);
    score += 60;
    if (m.sub >= m.need) { completeMission(); return; }
    m.target = randomRoadPoint(s, 130);
    setMark(m.target.x, m.target.z, 0x3ef0b4);
    m.d = `${m.need - m.sub} halka kaldı`;
    toast(`HALKA ${m.sub}/${m.need}`);
    return;
  }
  if (m.k === 'steal') {
    if (m.phase === 0) {
      if (ride === m.veh) {
        m.phase = 1;
        const g = shops.find(x => x.kind === 'repair') || pick(shops);
        m.target = { x: g.doorOut.x, z: g.doorOut.z };
        m.d = 'Aracı garaja götür';
        setMark(m.target.x, m.target.z, 0x7aa2ff);
      } else { m.target = m.veh.pos; mcol = 0xff6b4a; }   // işaret ve mesafa hedef aracın kendisini izler
    } else if (ride === m.veh && dist < 8) { completeMission(); return; }
  }
  if (m.k === 'escape') {
    m.timer -= dt;
    mcol = 0xff6b4a;
    if (wanted.level === 0 || m.timer <= 0) { wanted.clear(); completeMission(); return; }
    m.d = `Kurtul — ${Math.ceil(m.timer)} sn · ${wanted.level}★`;
  }
  if (m.k === 'cash') {
    let left = 0, near = null, nd = 1e9;
    packs.forEach((p, i) => {
      if (!p.on) return;
      p.mesh.rotation.y += dt * 2;
      const d = Math.hypot(p.mesh.position.x - s.x, p.mesh.position.z - s.z);
      if (d < 3.2) {
        p.on = false; p.mesh.visible = false;
        score += 70; audio.blip(true); puff(p.mesh.position.x, 1, p.mesh.position.z, 8, 1.6);
      } else { left++; if (d < nd) { nd = d; near = p.mesh.position; } }
    });
    m.sub = m.need - left;
    m.d = `${left} çanta kaldı`;
    if (near) setMark(near.x, near.z, 0xffd166);
    if (left === 0) { completeMission(); return; }
    mark = false;
  }
  if (m.k === 'range') {
    let left = 0, near = null, nd = 1e9;
    barrels.forEach(b => {
      if (!b.on) return;
      left++;
      const d = Math.hypot(b.mesh.position.x - s.x, b.mesh.position.z - s.z);
      if (d < nd) { nd = d; near = b.mesh.position; }
    });
    m.d = `${left} varil kaldı (yaya ateş et)`;
    if (near) setMark(near.x, near.z, 0xff6b4a);
    mark = false;
  }
  if (m.k === 'taxi') {
    if (m.phase === 0) {
      m.target.x = m.ped.x; m.target.z = m.ped.z;    // yolcu yürüdükçe işaret de yürüsün
      m.d = 'Yolcuyu al';
      if (riding && dist < 7 && s.sp < 8) {
        m.phase = 1;
        m.ped.mesh.visible = false;
        m.target = randomRoadPoint(s, 180);
        m.d1 = Math.max(1, Math.hypot(m.target.x - s.x, m.target.z - s.z));
        setMark(m.target.x, m.target.z, 0x3ef0b4);
        m.d = 'Yolcuyu bırak';
        audio.blip(true);
      }
    } else if (riding && dist < 7) { completeMission(); return; }
  }
  if (m.k === 'flight') {
    let done = 0;
    skyRings.forEach((r, i) => {
      if (!r.visible) return;
      r.rotation.z += dt * 0.6;
      const d = Math.hypot(r.position.x - plane.x, r.position.z - plane.z);
      if (plane.kind === 'plane' && ride === plane && d < 12 && Math.abs(plane.y - r.position.y) < 13) {
        r.visible = false; done++;
        score += 120; audio.blip(true);
        puff(r.position.x, r.position.y, r.position.z, 14, 3);
      }
    });
    const left = skyRings.filter(r => r.visible);
    m.sub = m.need - left.length;
    m.d = ride === plane ? `Gök halkası ${m.sub}/${m.need}` : 'Havalimanına git, uçağa bin';
    if (ride !== plane) setMark(PLANE_SPAWN.x, PLANE_SPAWN.z, 0x8ef0ff);
    else if (left.length) setMark(left[0].position.x, left[0].position.z, 0x8ef0ff);
    mark = false;
    if (left.length === 0) { completeMission(); return; }
  }
  if (m.k === 'drop') m.d = `${room === m.shop ? 'Eşyayı kullan' : m.shop.name + ' dükkânına gir'}`;
  if (mark) setMark(m.target.x, m.target.z, mcol);
  ui.obj.textContent = `${m.d} · ${Math.round(dist)} m`;
  syncMission(missionProgress(m, dist));
}
/* ============ şehir zekâsı: trafik, yaya, polis ============ */
const aiCtx = { x: 0, z: 0, yaw: 0, sp: 0, vx: 0, vz: 0, ride: null, level: 0,
                peds: crowd.peds, bump, crime };
let sirenVol = 0;

function aiTick(dt) {
  const s = subjectState();
  Object.assign(aiCtx, { x: s.x, z: s.z, yaw: s.yaw, sp: s.sp, level: wanted.level });
  aiCtx.ride = ride && ride.kind !== 'plane' ? ride : null;
  aiCtx.vx = aiCtx.ride ? ride.vel.x : Math.sin(s.yaw) * s.sp;
  aiCtx.vz = aiCtx.ride ? ride.vel.z : Math.cos(s.yaw) * s.sp;

  wanted.cool(dt);
  aiCtx.level = wanted.level;
  trafficAI.update(dt, aiCtx);

  crowd.update(dt, s);
  if (aiCtx.ride && ride.speed > 5) {
    for (const p of crowd.peds) {
      if (p.down || Math.hypot(p.x - s.x, p.z - s.z) > ride.k.r + 0.7) continue;
      p.hit();
      crime(2, 'YAYAYA ÇARPTIN');
      score = Math.max(0, score - 120);
      timeLeft = Math.max(5, timeLeft - 4);
      cam.shake = Math.min(0.5, cam.shake + 0.16);
      audio.crash(0.6);
    }
  }

  if (!ride && deadT <= 0) {                     // yaya iken araba çarpması
    for (const v of VEH) {
      if (!v.mesh.visible || v === ride) continue;
      const sp = Math.hypot(v.vel.x, v.vel.z);
      if (sp < 4) continue;
      if (Math.hypot(v.pos.x - guy.x, v.pos.z - guy.z) > (v.k ? v.k.r : 3) + 1.2) continue;
      hurt(clamp(sp * 2.4, 10, 80), sp > 16 ? 'EZİLDİN' : '');
      cam.shake = Math.min(0.6, cam.shake + 0.3);
      audio.crash(0.5);
      guy.x += (guy.x - v.pos.x) * 0.8;          // çarpıp savrul
      guy.z += (guy.z - v.pos.z) * 0.8;
      v.vel.x *= 0.7; v.vel.z *= 0.7;
      break;
    }
  }

  const pol = policeAI.update(dt, aiCtx);
  sirenVol = pol.nearest < 34 ? clamp(1 - pol.nearest / 34, 0, 1) * (0.05 + aiCtx.level * 0.012) : 0;
  if (pol.contact) {
    arrestT += dt;
    if (arrestT > 1.6) arrested();
  } else arrestT = Math.max(0, arrestT - dt * 1.5);
}
function arrested() {
  arrestT = 0;
  wanted.clear();
  timeLeft = Math.max(6, timeLeft - 20);
  score = Math.max(0, score - 200);
  toast('YAKALANDIN  -20 SN', true);
  audio.blip(false);
  if (ride) exitRide();
  const s = subjectState();
  for (const p of police) {
    if (!p.on) continue;
    const a = rnd(0, 6.28);
    p.place(s.x + Math.sin(a) * 220, s.z + Math.cos(a) * 220, 0);
  }
}

/* ============ yaya ============ */
function updateGuy(dt, inp) {
  const fx = Math.sin(cam.yaw), fz = Math.cos(cam.yaw);
  let mx = fx * inp.fwd - fz * inp.str;
  let mz = fz * inp.fwd + fx * inp.str;
  const len = Math.hypot(mx, mz);
  const run = inp.run ? 9.6 : 5.4;
  if (len > 0.01) { mx /= len; mz /= len; }
  guy.speed = len > 0.01 ? run : 0;
  const ny = guy.y + 0;
  guy.x += mx * guy.speed * dt;
  guy.z += mz * guy.speed * dt;
  if (room) {
    const b = room.bounds;
    guy.x = clamp(guy.x, b.x0, b.x1);
    guy.z = clamp(guy.z, b.z0, b.z1);
  } else {
    pushOut(guy, 0.45);
    guy.x = clamp(guy.x, -WALL, WALL);
    guy.z = clamp(guy.z, -WALL, WALL);
  }
  if (guy.speed > 0) guy.face = Math.atan2(mx, mz);
  guy.phase += guy.speed * dt * 2.2;
  const sw = Math.sin(guy.phase) * 0.7 * clamp(guy.speed / 6, 0, 1);
  guy.limbs[0].rotation.x = sw; guy.limbs[1].rotation.x = -sw;
  guy.limbs[2].rotation.x = -sw * 0.8;
  if (gunCool <= 0) guy.armR.rotation.x = lerp(guy.armR.rotation.x, -0.15, Math.min(1, dt * 8));
  guy.mesh.position.set(guy.x, groundY(guy.x, guy.z), guy.z);
  guy.mesh.rotation.y += angDiff(guy.face - guy.mesh.rotation.y) * Math.min(1, dt * 14);
  guy.mesh.visible = true;
  // yakındaki etkileşim ipucu
  if (!room) {
    const s = shopAt(guy.x, guy.z, 2.8);
    if (s) { ui.hint = `GİR: ${s.name}`; return; }
    const near = nearestRide();
    ui.hint = near ? 'BİN' : '';
  } else {
    const it = room.item;
    if (robT > 0) ui.hint = `SOYGUN ${Math.ceil(robT)}`;
    else if (room.kind === 'bank' && it.cool > 0) ui.hint = `KASA ${Math.ceil(it.cool)}`;
    else ui.hint = Math.hypot(it.x - guy.x, it.z - guy.z) < 2 && it.cool <= 0 ? 'KULLAN' : 'ÇIK';
  }
}

/* ============ başlat / bitir ============ */
let lastMode = 'car';            // dokunmatik butonlar mod değişince yeniden etiketlenir
function startGame() {
  score = 0; timeLeft = 110; chain = 0; mult = 1; chainIdle = 0;
  arrestT = 0; missionN = 0; lastKind = '';
  gunMode = 'pistol'; gunCool = 0; fireHeat = 0;
  wanted.clear();
  hp = 100; hurtT = 0; deadT = 0; dmgFlash = 0; dmgShown = -1;
  cash = 0; armed = false; robT = 0; robShop = null; syncCash();
  lookT = 0; ctl.look.dx = ctl.look.dy = 0;
  guy.mesh.rotation.x = 0;
  ui.dmg.style.opacity = '0';
  for (const v of VEH) { v.hp = 100; v.wreck = false; v.mesh.rotation.z = 0; }
  if (room) leaveRoom();
  ride = playerCar;
  playerCar.place(0, -HALF + 80, 0);
  playerCar.ai = null;
  playerCar.mesh.visible = true;
  spawnCrates();
  guy.mesh.visible = false;
  trafficAI.reset(playerCar.pos.x, playerCar.pos.z);
  policeAI.reset();
  crowd.reset(playerCar.pos.x, playerCar.pos.z);
  plane.place(PLANE_SPAWN.x, PLANE_SPAWN.z, PLANE_SPAWN.h);
  hideSkids();
  cam.yaw = 0; cam.pitch = 0.06; cam.shake = 0;
  cam.pos.set(playerCar.pos.x, 4, playerCar.pos.z - 10);
  el('hud').classList.remove('hidden');
  el('menu').classList.add('hidden');
  el('over').classList.add('hidden');
  el('pause').classList.add('hidden');
  refreshVehName();
  syncHp();
  ctl.setMode('car');
  lastMode = 'car';
  state = 'play';
  audio.unlock();
  nextMission();
}
function gameOver() {
  state = 'over';
  for (const c of crates) { c.on = false; c.mesh.visible = false; }
  robT = 0;
  audio.engine(0, 0, false); audio.drift(0); audio.siren(0, 700);
  el('finalScore').textContent = score;
  el('finalMissions').textContent = missionN;
  const rec = score > best;
  if (rec) { best = score; try { localStorage.setItem('openhat.best', best); } catch { } }
  el('newRecord').classList.toggle('hidden', !rec);
  el('over').classList.remove('hidden');
  audio.blip(false);
}
function togglePause() {
  if (state === 'play') {
    state = 'paused'; el('pause').classList.remove('hidden');
    audio.engine(0, 0, false); audio.drift(0); audio.siren(0, 700);
  } else if (state === 'paused') {
    state = 'play'; el('pause').classList.add('hidden');
  }
}

/* ============ girdi ============ */
const ctl = createControls(a => {
  if (a === 'pause') togglePause();
  if (a === 'mute') toggleMute();
  else doAction(a);
});
function syncMute() {
  const m = audio.muted;
  const b = el('muteBtn'), b2 = el('muteBtn2');
  b.textContent = m ? 'SES KAPALI' : 'SES AÇIK';
  b.classList.toggle('off', m);
  b.setAttribute('aria-pressed', m ? 'true' : 'false');
  if (b2) b2.textContent = m ? 'SES: KAPALI' : 'SES: AÇIK';
}
function toggleMute() { audio.unlock(); audio.toggle(); syncMute(); }
el('playBtn').onclick = () => { audio.unlock(); startGame(); };
el('againBtn').onclick = () => startGame();
el('resumeBtn').onclick = () => togglePause();
el('restartBtn').onclick = () => startGame();
el('muteBtn').onclick = () => toggleMute();
if (el('muteBtn2')) el('muteBtn2').onclick = () => toggleMute();
syncMute();

/* ============ sanal gerçeklik (destekleyen tarayıcıda görünür) ============ */
const vrRig = new THREE.Group();
vrRig.add(camera);
scene.add(vrRig);
if (navigator.xr && navigator.xr.isSessionSupported) {
  navigator.xr.isSessionSupported('immersive-vr').then(ok => {
    if (!ok) return;
    const b = el('vrBtn');
    b.classList.remove('hidden');
    b.onclick = async () => {
      if (renderer.xr.isPresenting) { renderer.xr.getSession().end(); return; }
      try {
        const s = await navigator.xr.requestSession('immersive-vr', { optionalFeatures: ['local-floor'] });
        renderer.xr.enabled = true;
        await renderer.xr.setSession(s);
        b.textContent = 'VR ÇIK';
        s.addEventListener('end', () => {
          renderer.xr.enabled = false;
          vrRig.position.set(0, 0, 0); vrRig.rotation.y = 0;   // düz ekrana dönüş
          camera.position.set(0, 8, -30);
          b.textContent = 'VR MODU';
        });
      } catch { toast('VR BAŞLATILAMADI', true); }
    };
  }).catch(() => { });
}
addEventListener('visibilitychange', () => { if (document.hidden && state === 'play') togglePause(); });

function carInput() {
  const k = ctl;
  const st = clamp(k.out.axisX + (k.held('KeyD', 'ArrowRight') ? 1 : 0) - (k.held('KeyA', 'ArrowLeft') ? 1 : 0), -1, 1);
  const th = clamp(k.out.axisY + (k.held('KeyW', 'ArrowUp') ? 1 : 0) - (k.held('KeyS', 'ArrowDown') ? 1 : 0), -1, 1);
  return {
    gas: th > 0.25 || k.held('KeyW', 'ArrowUp'),
    back: th < -0.3 || k.held('KeyS', 'ArrowDown'),
    steer: st,
    hand: k.out.hand || k.held('Space'),
    pitch: clamp(-th * 0.9, -1, 1),
  };
}
function footInput() {
  const k = ctl;
  return {
    fwd: clamp(k.out.axisY + (k.held('KeyW', 'ArrowUp') ? 1 : 0) - (k.held('KeyS', 'ArrowDown') ? 1 : 0), -1, 1),
    str: clamp(k.out.axisX + (k.held('KeyD', 'ArrowRight') ? 1 : 0) - (k.held('KeyA', 'ArrowLeft') ? 1 : 0), -1, 1),
    run: k.out.run || k.held('ShiftLeft', 'ShiftRight'),
  };
}

/* ============ minimap ============ */
const mm = el('minimap'), MMS = 190;
const dprr = Math.min(devicePixelRatio, 2);
mm.width = mm.height = MMS * dprr;
const mc = mm.getContext('2d');
mc.scale(dprr, dprr);
const MMW = 2 * (HALF + 8), MMS_ = MMS / MMW;
const mmx = x => (x + HALF + 8) * MMS_, mmz = z => (z + HALF + 8) * MMS_;
const mmBase = document.createElement('canvas');
mmBase.width = mmBase.height = MMS * dprr;
{
  const b = mmBase.getContext('2d');
  b.scale(dprr, dprr);
  b.fillStyle = '#1b1727'; b.fillRect(0, 0, MMS, MMS);
  b.fillStyle = '#2e2a3c';
  for (const rp of roadPos) {
    b.fillRect(mmx(rp) - ROAD / 2 * MMS_, 0, ROAD * MMS_, MMS);
    b.fillRect(0, mmz(rp) - ROAD / 2 * MMS_, MMS, ROAD * MMS_);
  }
  for (const l of lots) {
    const s = W.BLOCK * MMS_;
    b.fillStyle = l.kind === 'park' ? '#3d6b3f' : l.kind === 'city' ? '#57506a' : '#2a2734';
    if (l.kind === 'air' || l.kind === 'lot') continue;
    b.fillRect(mmx(l.x) - s / 2, mmz(l.z) - s / 2, s, s);
  }
  b.fillStyle = '#3f3b4d';
  b.fillRect(mmx(AIR.x0), mmz(AIR.z0), (AIR.x1 - AIR.x0) * MMS_, (AIR.z1 - AIR.z0) * MMS_);
  b.fillStyle = '#7c7488';
  b.fillRect(mmx(240) - 2, mmz(-112), 4, 224 * MMS_);
  for (const s of shops) {
    b.fillStyle = '#' + s.col.toString(16).padStart(6, '0');
    b.fillRect(mmx(s.doorOut.x) - 2.5, mmz(s.doorOut.z) - 2.5, 5, 5);
  }
}
function drawMap() {
  mc.clearRect(0, 0, MMS, MMS);
  mc.drawImage(mmBase, 0, 0, MMS, MMS);
  // trafik: soluk küçük kare — kalabalık ama gözü yormaz
  mc.fillStyle = 'rgba(206,196,228,.55)';
  for (const t of traffic) if (t.mesh.visible && t !== ride) mc.fillRect(mmx(t.pos.x) - 1.2, mmz(t.pos.z) - 1.2, 2.4, 2.4);
  // sandıklar: elmas
  for (const c of crates) {
    if (!c.on) continue;
    const x = mmx(c.x), y = mmz(c.z);
    mc.fillStyle = '#' + CRATE[c.kind].col.toString(16).padStart(6, '0');
    mc.beginPath(); mc.moveTo(x, y - 3.2); mc.lineTo(x + 3.2, y); mc.lineTo(x, y + 3.2); mc.lineTo(x - 3.2, y);
    mc.closePath(); mc.fill();
  }
  // polis: lacivert kare + üstte canlı tepe lambası
  for (const p of police) {
    if (!p.on) continue;
    const x = mmx(p.pos.x), y = mmz(p.pos.z);
    mc.fillStyle = '#12336f'; mc.fillRect(x - 2.8, y - 2.8, 5.6, 5.6);
    mc.fillStyle = Math.sin(performance.now() / 130) > 0 ? '#7fc0ff' : '#ff5a6e';
    mc.fillRect(x - 2.8, y - 2.8, 5.6, 2);
  }
  // hedef: renkli halka + orta nokta (küçük karelerden ayırt edilsin)
  if (marker.visible) {
    const x = mmx(marker.position.x), y = mmz(marker.position.z);
    mc.strokeStyle = '#' + markMat.color.getHexString();
    mc.lineWidth = 2;
    mc.beginPath(); mc.arc(x, y, 5 + Math.sin(performance.now() / 170) * 1.3, 0, 7); mc.stroke();
    mc.fillStyle = '#' + markMat.color.getHexString();
    mc.beginPath(); mc.arc(x, y, 1.8, 0, 7); mc.fill();
  }
  // oyuncu: konturlu ok
  const s = subjectState();
  mc.save();
  mc.translate(mmx(s.x), mmz(s.z));
  mc.rotate(-s.yaw);
  mc.lineJoin = 'round'; mc.lineWidth = 2.6; mc.strokeStyle = 'rgba(12,8,20,.9)';
  mc.fillStyle = ride ? '#ff5a3c' : '#ffe9c9';
  mc.beginPath(); mc.moveTo(0, 7); mc.lineTo(-4.6, -4.4); mc.lineTo(4.6, -4.4); mc.closePath();
  mc.stroke(); mc.fill();
  mc.restore();
}

/* ============ döngü ============ */
let last = performance.now(), menuT = 0, tlT = 0, tlOn = 0, lastStamp = 0, lookT = 0, mapT = 0;
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000); last = now;

  if (state === 'play') {
    sirenVol = 0;
    gunCool = Math.max(0, gunCool - dt);
    fireHeat = Math.max(0, fireHeat - dt);
    if (room) room.item.cool = Math.max(0, room.item.cool - dt);

    // sağ tuşla serbest bakış: bırakınca kamera bir an sonra hedefe döner
    const lk = ctl.look;
    if (lk.dx || lk.dy) {
      cam.yaw -= lk.dx * 0.0026;
      cam.pitch = clamp(cam.pitch + lk.dy * 0.0022, -0.5, 1.0);
      lk.dx = lk.dy = 0;
      lookT = 1.2;
    }
    lookT = Math.max(0, lookT - dt);

    // can: baygınsan kıpırdayamazsın, altı saniye kuru yere kalırsan dolar
    if (deadT > 0) { if ((deadT -= dt) <= 0) wakeUp(); }
    else if (hurtT > 0) hurtT -= dt;
    else if (hp < 100) { hp = Math.min(100, hp + dt * 7); syncHp(); }
    if (dmgFlash > 0) dmgFlash = Math.max(0, dmgFlash - dt * 2.4);
    if (Math.abs(dmgFlash - dmgShown) > 0.01) { dmgShown = dmgFlash; ui.dmg.style.opacity = dmgFlash.toFixed(2); }

    if (ride && ride.kind === 'plane') {
      const i = carInput();
      i.pitch = clamp((ctl.held('KeyW') ? 0 : 0) - (ctl.held('ArrowUp') ? 1 : 0) - ctl.out.axisY * 1 + (ctl.held('ArrowDown') ? 1 : 0), -1, 1);
      const look = clamp(-cam.pitch * 2.4, -1, 1);
      i.pitch = clamp(look * 0.9 + (ctl.held('KeyS') ? 0.5 : 0) - (ctl.held('KeyW') ? 0 : 0), -1, 1);
      const r = plane.step(dt, i, roofAt, HALF + 40, HALF + 40);
      cam.yaw += angDiff(plane.heading - cam.yaw) * Math.min(1, dt * 3);
      if (r.crash) {
        puff(plane.pos.x, plane.y + 1, plane.pos.z, 30, 5);
        audio.crash(1);
        toast('UÇAK DÜŞTÜ  -12 SN', true);
        timeLeft = Math.max(8, timeLeft - 12);
        plane.place(PLANE_SPAWN.x, PLANE_SPAWN.z, PLANE_SPAWN.h);
        if (mission && mission.k === 'flight') { mission.sub = 0; skyRings.forEach(sg => sg.visible = true); }
      }
      if (r.landed) toast('İNDİ');
    } else if (ride) {
      const i = carInput();
      const r = ride.step(dt, i);
      if (r.impact > 2.2) bump(r.impact);
      if (r.impact > 5) { damageRide(ride, (r.impact - 5) * 1.6); hurt((r.impact - 5) * 1.1); }
      wreckTick(ride, dt);
      const drift01 = r.drift01;
      if (drift01 > 0.05) {
        chain += ride.drift * dt * 2.1; chainIdle = 0;
        mult = clamp(1 + chain / 280, 1, 5);
      } else if (chain > 0 && (chainIdle += dt) > 0.8) {
        if (chain > 20) { const g = Math.round(chain * mult); score += g; toast(`+${g} DRIFT x${mult.toFixed(1)}`); }
        chain = 0; mult = 1;
      }
      if (drift01 > 0.12 && now - lastStamp > 22) {
        lastStamp = now;
        const f = ride.fwd;
        for (const s of [-1, 1])
          stampSkid(ride.pos.x + f.z * 0.95 * s - f.x * 1.4, ride.pos.z - f.x * 0.95 * s - f.z * 1.4, ride.heading);
        puff(ride.pos.x - f.x * 1.9, 0.4, ride.pos.z - f.z * 1.9, 2, 1.5);
      }
      if (ride.offroad && ride.speed > 6) puff(ride.pos.x, 0.3, ride.pos.z, 1, 1.2);
      ride.tailMat.color.setHex(i.back ? 0xff6a52 : 0xb02a20);
      const sp = ride.speed, rpm = 0.2 + ((clamp(sp / ride.k.max, 0, 1) * 4) % 1) * 0.8;
      audio.engine(rpm, i.gas ? 1 : 0.25, true);
      audio.drift(drift01);
      cam.yaw += angDiff(ride.heading - cam.yaw) * Math.min(1, dt * (3.4 - 1.6 * drift01));
    } else if (deadT > 0) {
      guy.speed = 0;
      audio.engine(0.12, 0, false); audio.drift(0);
    } else {
      updateGuy(dt, footInput());
      audio.engine(0.12, 0, false); audio.drift(0);
      if (ctl.out.fire && gunCool <= 0) shoot();
    }
    const md = mode();
    if (md !== lastMode) { lastMode = md; ctl.setMode(md === 'foot' ? 'foot' : 'car'); }

    crateTick(dt);
    robberyTick(dt);
    aiTick(dt);
    // uçaklar (dekor)
    for (const tp of trafficPlanes) {
      tp.a += tp.s * dt * 6;
      tp.mesh.position.set(Math.sin(tp.a) * tp.r, tp.y, Math.cos(tp.a) * tp.r);
      tp.mesh.rotation.set(0, tp.a + Math.PI / 2, -0.15);
      tp.prop.rotation.z += 1.2;
    }
    missionTick(dt);
    updateCam(dt, lookT <= 0 && (ride !== null || guy.speed > 0.4), ride ? 4 : 2.4);
    timeLeft -= dt;
    if (timeLeft <= 0) { timeLeft = 0; gameOver(); }

    const s = subjectState();
    sunLight.position.set(s.x + SUN_OFF.x, SUN_OFF.y, s.z + SUN_OFF.z);
    sunLight.target.position.set(s.x, 0, s.z);
    sunLight.target.updateMatrixWorld();
    const sv = sirenVol;
    audio.siren(sv, (performance.now() / 420 | 0) % 2 ? 760 : 590);

    // HUD
    ui.speed.textContent = ride ? Math.round((ride.kind === 'plane' ? ride.speed : ride.speed) * 3.6) : Math.round(guy.speed * 3.6);
    const maxv = ride ? (ride.k ? ride.k.max : 84) : 10;
    ui.bar.style.width = clamp((ride ? ride.speed : guy.speed) / maxv * 100, 0, 100) + '%';
    ui.score.textContent = score;
    ui.best.textContent = Math.max(best, score);
    const t = Math.max(0, Math.ceil(timeLeft));
    ui.time.textContent = `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`;
    ui.time.classList.toggle('low', t <= 12);
    ui.drift.style.width = clamp(chain / 280, 0, 1) * 100 + '%';
    ui.dlabel.textContent = chain > 20 ? `ÇARPAN x${mult.toFixed(1)}` : 'AKIŞ';
    if (now - mapT > 45) { mapT = now; drawMap(); }   // ~22 Hz: göz kare hızından farkı yok, iş yükü çeyrek
    ui.reticle.classList.toggle('on', mode() === 'foot');
    ui.prompt.textContent = mode() === 'foot' && ui.hint ? `${ui.hint}  ·  E` : '';
  } else if (state === 'menu') {
    menuT += dt * 0.06;
    camera.position.set(Math.sin(menuT) * 150, 46, Math.cos(menuT) * 150 + 40);
    camera.lookAt(0, 12, 20);
    cam.yaw = menuT + Math.PI;
    sunLight.position.set(SUN_OFF.x, SUN_OFF.y, SUN_OFF.z);
    sunLight.target.position.set(0, 0, 0);
    sunLight.target.updateMatrixWorld();
    if (playerCar) cam.pos.copy(camera.position);
  }

  // ortak animasyonlar
  marker.rotation.y += dt * 0.6;
  marker.children[1].scale.setScalar(1 + Math.sin(now / 300) * 0.07);
  marker.children[3].position.y = 3.2 + Math.sin(now / 420) * 0.5;
  for (const t of tracers) if (t.t > 0 && (t.t -= dt) <= 0) t.mesh.visible = false;
  if (flash.material.opacity > 0) flash.material.opacity = Math.max(0, flash.material.opacity - dt * 14);
  tlT += dt;
  if (tlT > 6) { tlT = 0; tlOn ^= 1; tlMat[0].color.setHex(tlOn ? 0x3ef0b4 : 0xff3b30); tlMat[1].color.setHex(tlOn ? 0xff3b30 : 0x3ef0b4); }
  for (const s of shops) if (s.itemMesh.visible) s.itemMesh.rotation.y += dt * 1.6;
  updateDust(dt);
  if (toastT > 0 && (toastT -= dt) <= 0) ui.toast.classList.remove('show');

  skyGroup.position.copy(camera.position);
  renderer.render(scene, camera);
}
const mode = () => ride ? (ride.kind === 'plane' ? 'plane' : 'car') : 'foot';

el('loading').remove();
renderer.setAnimationLoop(frame);   // normal ekranda rAF, VR oturumunda başlığın kare döngüsü
