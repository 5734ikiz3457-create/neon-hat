// İnsanlar (oyuncu + yayalar) ve uçak. Karayolu taşıtları vehicles.js içinde.
import { THREE } from './three.js';
import { pushOut, groundY, pedNodes } from './world.js';

// taşıtlar vehicles.js'e taşındı; game.js ve ai.js buradan import etmeye devam eder
export { KINDS, Vehicle, laneInput, chaseInput } from './vehicles.js';

const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const rnd = (a, b) => a + Math.random() * (b - a);
const pick = a => a[Math.floor(Math.random() * a.length)];
const angDiff = a => ((a + Math.PI) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2) - Math.PI;

/* ---------------- insanlar ---------------- */
const SKINS = [0xe8b48c, 0xc98d68, 0x8d5a3b, 0xf0cba6];
const JACKETS = [0xffd166, 0x2ec4b6, 0xef476f, 0x7aa2ff, 0xf0f0f5, 0x6a8f5a, 0xc58bff, 0xff8a5c];
const PANTS = [0x35405e, 0x2b2b33, 0x6b5b4a, 0x40404f];

export function makeHuman(withGun) {
  const g = new THREE.Group();
  const skin = new THREE.MeshLambertMaterial({ color: pick(SKINS) });
  const jack = new THREE.MeshLambertMaterial({ color: pick(JACKETS) });
  const pant = new THREE.MeshLambertMaterial({ color: pick(PANTS) });
  const head = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.32, 0.28), skin);
  head.position.y = 1.72; head.castShadow = true; g.add(head);
  const hair = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.1, 0.3),
    new THREE.MeshLambertMaterial({ color: 0x2a2028 }));
  hair.position.y = 1.9; g.add(hair);
  const torso = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.66, 0.3), jack);
  torso.position.y = 1.24; torso.castShadow = true; g.add(torso);
  const limbs = [];
  const limb = (mat, w, h, x, y) => {
    const p = new THREE.Group();
    p.position.set(x, y, 0);
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, w), mat);
    m.position.y = -h / 2; m.castShadow = true; p.add(m); g.add(p); limbs.push(p);
    return p;
  };
  limb(pant, 0.2, 0.78, -0.14, 0.92);
  limb(pant, 0.2, 0.78, 0.14, 0.92);
  limb(jack, 0.16, 0.6, -0.35, 1.52);
  const armR = limb(jack, 0.16, 0.6, 0.35, 1.52);
  let gun = null;
  if (withGun) {
    gun = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.2, 0.52),
      new THREE.MeshLambertMaterial({ color: 0x24212b }));
    gun.position.set(0, -0.62, 0.2);
    armR.add(gun);
  }
  return { group: g, limbs, armR, gun };
}

export class Ped {
  constructor(scene) {
    const h = makeHuman(false);
    this.mesh = h.group;
    this.limbs = h.limbs;
    scene.add(this.mesh);
    this.x = 0; this.z = 0; this.a = null; this.b = null;
    this.t = 0; this.flee = 0; this.down = false; this.downT = 0;
    this.face = 0; this.phase = Math.random() * 6; this.moving = true;
  }
  spawn(node) {
    this.a = node; this.b = pick(node.n) || node; this.t = 0;
    this.x = node.x; this.z = node.z;
    this.flee = 0; this.down = false; this.downT = 0;
    this.mesh.rotation.set(0, this.face, 0);
    this.mesh.visible = true;
    this.mesh.position.set(this.x, groundY(this.x, this.z), this.z);
  }
  retarget(fearX, fearZ) {
    let best = null, bestD = -1;
    for (const n of pedNodes) {
      const d = Math.hypot(n.x - this.x, n.z - this.z);
      if (d > 4 && d < 34) {
        const away = Math.hypot(n.x - fearX, n.z - fearZ);
        if (away > bestD) { bestD = away; best = n; }
      }
    }
    if (!best) return false;
    this.a = { x: this.x, z: this.z }; this.b = best; this.t = 0;
    return true;
  }
  hit() { this.down = true; this.downT = 0; }
  update(dt, threat) {
    if (this.down) {
      this.downT += dt;
      this.mesh.rotation.x += (Math.PI / 2 - this.mesh.rotation.x) * Math.min(1, dt * 9);
      this.mesh.position.set(this.x, groundY(this.x, this.z) + 0.15, this.z);
      if (this.downT > 7) { this.mesh.rotation.x = 0; this.spawn(farNode(threat)); }
      return;
    }
    if (!this.b) this.spawn(farNode(threat));
    if (threat) {
      const d = Math.hypot(this.x - threat.x, this.z - threat.z);
      if (d < 11 && threat.sp > 7) { this.flee = 2.4; this.retarget(threat.x, threat.z); }
    }
    if (this.flee > 0) this.flee -= dt;
    const sp = this.flee > 0 ? 4.6 : 1.5;
    const idle = this.t < 0;
    const len = Math.hypot(this.b.x - this.a.x, this.b.z - this.a.z) || 1;
    this.t += sp * dt / len;
    if (this.t >= 1) {
      const prev = this.a;
      this.a = this.b;
      const opts = this.b.n.filter(n => n !== prev);
      this.b = pick(opts.length ? opts : this.b.n) || this.a;
      this.t = 0;
      if (this.flee <= 0 && Math.random() < 0.18) { this.b = this.a; this.t = -rnd(0.4, 1.4); }
    }
    const t = clamp(this.t, 0, 1);
    const nx = this.a.x + (this.b.x - this.a.x) * t;
    const nz = this.a.z + (this.b.z - this.a.z) * t;
    const dx = nx - this.x, dz = nz - this.z;
    this.x = nx; this.z = nz;
    const p = { x: this.x, z: this.z };
    pushOut(p, 0.42);
    this.x = p.x; this.z = p.z;
    if (Math.hypot(dx, dz) > 0.001) this.face = Math.atan2(dx, dz);
    const eff = idle ? 0 : sp;
    this.phase += eff * dt * 2.6;
    const sw = Math.sin(this.phase) * 0.75 * clamp(eff / 4, 0, 1);
    this.limbs[0].rotation.x = sw; this.limbs[1].rotation.x = -sw;
    this.limbs[2].rotation.x = -sw * 0.8; this.limbs[3].rotation.x = sw * 0.8;
    this.mesh.position.set(this.x, groundY(this.x, this.z), this.z);
    this.mesh.rotation.y += angDiff(this.face - this.mesh.rotation.y) * Math.min(1, dt * 10);
  }
}
const nodePool = pedNodes.filter(n => n.n.length > 2);
function farNode(threat) {
  if (threat) for (let i = 0; i < 40; i++) {
    const n = pick(nodePool);
    if (Math.hypot(n.x - threat.x, n.z - threat.z) > 120) return n;
  }
  return pick(nodePool);
}

/* ---------------- uçak ---------------- */
const STALL = 23, TOP = 84;

export function buildPlane(color = 0xf2f2f6) {
  const g = new THREE.Group();
  const body = new THREE.MeshLambertMaterial({ color, flatShading: true });
  const trim = new THREE.MeshLambertMaterial({ color: 0xff5a3c });
  const glass = new THREE.MeshLambertMaterial({ color: 0x2a3350 });
  const dark = new THREE.MeshLambertMaterial({ color: 0x2a2733 });
  const put = (w, h, l, mat, x, y, z) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, l), mat);
    m.position.set(x, y, z); m.castShadow = true; g.add(m); return m;
  };
  put(1.7, 1.6, 9.2, body, 0, 1.7, 0);
  put(1.5, 1.3, 2.4, trim, 0, 1.7, -4.4);
  put(1.1, 0.7, 2.2, glass, 0, 2.6, 1.5);
  put(0.45, 0.45, 0.5, dark, 0, 1.7, 4.85);
  put(17.5, 0.28, 2.4, body, 0, 1.5, 0.3);
  put(1.9, 0.24, 1.5, trim, -7.6, 1.5, 0.3);
  put(1.9, 0.24, 1.5, trim, 7.6, 1.5, 0.3);
  put(0.22, 2.6, 2.0, trim, 0, 3.3, -4.1);
  put(6.2, 0.2, 1.6, body, 0, 2.0, -4.3);
  put(0.34, 0.9, 0.34, dark, -1.5, 0.5, 2.4);
  put(0.34, 0.9, 0.34, dark, 1.5, 0.5, 2.4);
  put(0.34, 0.9, 0.34, dark, 0, 0.5, -2.6);
  const prop = new THREE.Group();
  prop.position.set(0, 1.7, 5.2);
  for (const s of [-1, 1]) {
    const b = new THREE.Mesh(new THREE.BoxGeometry(0.2, 3.6, 0.12), dark);
    b.position.y = s * 1.8; prop.add(b);
  }
  g.add(prop);
  return { group: g, prop };
}

export class Plane {
  constructor(scene, color) {
    const b = buildPlane(color);
    this.mesh = b.group; this.prop = b.prop;
    scene.add(this.mesh);
    this.x = 0; this.y = 0; this.z = 0;
    this.heading = 0; this.pitch = 0; this.roll = 0;
    this.speed = 0; this.throttle = 0; this.vy = 0;
    this.airborne = false; this.kind = 'plane';
    this.pos = { x: 0, z: 0 };
  }
  place(x, z, h) {
    this.x = x; this.z = z; this.y = 0.02; this.pos.x = x; this.pos.z = z;
    this.heading = h; this.pitch = this.roll = this.vy = this.speed = this.throttle = 0;
    this.airborne = false;
    this.sync();
  }
  sync() {
    this.pos.x = this.x; this.pos.z = this.z;
    this.mesh.position.set(this.x, this.y, this.z);
    this.mesh.rotation.set(this.pitch, this.heading, this.roll, 'YXZ');
    this.prop.rotation.z += this.speed * 0.05 + 0.3;
  }
  step(dt, inp, roofFn, ceilX, ceilZ) {
    this.throttle = clamp(this.throttle + ((inp.gas ? 1 : 0) - (inp.back ? 1 : 0)) * dt * 0.7, 0, 1);
    const top = TOP * this.throttle;
    this.speed += (top - this.speed) * dt * (this.airborne ? 0.3 : 0.5);
    this.speed = clamp(this.speed, 0, TOP);

    const bankIn = clamp(inp.steer, -1, 1);
    const pitIn = clamp(inp.pitch || 0, -1, 1);
    const q = clamp(this.speed / STALL, 0, 1.3);
    const air = this.airborne ? 1 : 0.25;

    const rollT = -bankIn * 0.85 * air;
    this.roll += (rollT - this.roll) * Math.min(1, dt * 3.2);
    const pitchT = pitIn * 0.45 * air;
    this.pitch += (pitchT - this.pitch) * Math.min(1, dt * 2.6);

    if (this.airborne) this.heading += this.roll * 1.15 * q * dt;
    else this.heading += -bankIn * 0.75 * clamp(this.speed / 12, 0, 1) * dt;

    const climb = Math.sin(this.pitch) * this.speed;
    const sink = clamp((STALL + 8 - this.speed) / STALL, 0, 1) * 11;
    this.vy += ((climb - sink) - this.vy) * Math.min(1, dt * 2.2);
    this.x += Math.sin(this.heading) * Math.cos(this.pitch) * this.speed * dt;
    this.z += Math.cos(this.heading) * Math.cos(this.pitch) * this.speed * dt;
    this.y += this.vy * dt;

    let crash = false, landed = false;
    const gy = groundY(this.x, this.z);
    const roof = roofFn(this.x, this.z);
    if (this.y < Math.max(gy, roof + 1.2) && this.y > gy + 0.05 && roof > gy) crash = true;

    if (this.y <= gy + 0.04) {
      const rough = Math.abs(this.roll) > 0.45 || Math.abs(this.pitch) > 0.3 || this.vy < -9;
      if (rough && this.speed > 20) crash = true;
      this.y = gy; this.vy = 0;
      if (this.airborne) landed = true;
      this.airborne = false;
      this.roll *= 1 - Math.min(1, dt * 6);
      this.pitch *= 1 - Math.min(1, dt * 6);
    } else if (this.speed > STALL * 0.9) this.airborne = true;

    this.x = clamp(this.x, -ceilX, ceilX);
    this.z = clamp(this.z, -ceilZ, ceilZ);
    this.sync();
    return { crash, landed, drift01: clamp(Math.abs(this.roll) * 0.8, 0, 1) };
  }
}
