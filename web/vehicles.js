// Taşıtlar: gövdeler, sürüş fiziği (gaz / direksiyon / el freni-drift), yapay zekâ girişleri,
// sürücü girdisi (klavye + dokunmatik), binecek araç seçimi ve hıza göre FOV'u değişen takip kamerası.
import { THREE } from './three.js';
import { pushOut, groundY, onBlock, WALL, roadPos, ROAD } from './world.js';

const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const rnd = (a, b) => a + Math.random() * (b - a);
const pick = a => a[Math.floor(Math.random() * a.length)];
const angDiff = a => ((a + Math.PI) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2) - Math.PI;
const BOUND = [-WALL, WALL];

export const KINDS = {
  sedan: { max: 44, acc: 16, grip: 8.4, gripH: 1.8, turn: 2.15, r: 1.95, cd: 0.00052, label: 'TAKSİ' },
  sport: { max: 57, acc: 22, grip: 9.4, gripH: 2.3, turn: 2.4, r: 1.9, cd: 0.0006, label: 'SPOR' },
  van: { max: 36, acc: 12.5, grip: 7.2, gripH: 1.5, turn: 1.75, r: 2.2, cd: 0.0004, label: 'KAMYONET' },
  bike: { max: 53, acc: 24, grip: 6.4, gripH: 1.5, turn: 2.8, r: 1.2, cd: 0.00035, label: 'MOTOSİKLET' },
  police: { max: 51, acc: 21, grip: 9.0, gripH: 2.0, turn: 2.3, r: 2.0, cd: 0.00055, label: 'POLİS ARACI' },
};

/* ---------------- gövdeler ---------------- */
const wheelGeo = (() => {
  const g = new THREE.CylinderGeometry(0.42, 0.42, 0.32, 12);
  g.rotateZ(Math.PI / 2);
  return g;
})();
const bikeWheelGeo = (() => {
  const g = new THREE.CylinderGeometry(0.4, 0.4, 0.16, 12);
  g.rotateZ(Math.PI / 2);
  return g;
})();

function buildBody(kind, color) {
  const g = new THREE.Group();
  const body = new THREE.MeshLambertMaterial({ color, flatShading: true });
  const dark = new THREE.MeshLambertMaterial({ color: 0x1b1826 });
  const glass = new THREE.MeshLambertMaterial({ color: 0x2a3350 });
  const tailM = new THREE.MeshBasicMaterial({ color: 0xff4433 });
  const lightM = new THREE.MeshBasicMaterial({ color: 0xfff2cc });
  const wheels = [];
  const box = (w, h, l, mat, x, y, z, shadow = true) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, l), mat);
    m.position.set(x, y, z); m.castShadow = shadow; g.add(m); return m;
  };
  const wheel = (x, z, geo, front) => {
    const p = new THREE.Group();
    p.position.set(x, geo.parameters.radiusTop, z);
    const w = new THREE.Mesh(geo, dark);
    w.castShadow = true; p.add(w); g.add(p);
    wheels.push({ spin: w, front });
    return p;
  };

  if (kind === 'bike') {
    box(0.36, 0.44, 1.5, body, 0, 0.84, 0);
    box(0.32, 0.3, 0.66, dark, 0, 1.1, -0.42);
    box(0.14, 0.12, 0.12, lightM, 0, 1.02, 0.84, false);
    wheel(0, -0.74, bikeWheelGeo, false);
    const fp = wheel(0, 0.76, bikeWheelGeo, true);
    const part = (w, h, l, mat, y, z) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, l), mat);
      m.position.set(0, y, z); m.castShadow = true; fp.add(m);
    };
    part(0.12, 0.9, 0.1, dark, 0.45, -0.12);
    part(0.76, 0.09, 0.12, dark, 0.84, -0.18);
    part(0.2, 0.16, 0.12, lightM, 0.74, -0.3);
    return { group: g, wheels, tailMat: tailM, frontPivot: fp };
  }

  const van = kind === 'van';
  const sport = kind === 'sport';
  const L = van ? 5.1 : sport ? 4.5 : 4.3;
  const W = van ? 2.2 : 2.0;
  box(W, van ? 0.7 : 0.62, L, body, 0, van ? 0.82 : 0.62);
  box(W - 0.14, 0.24, L - 0.4, dark, 0, van ? 0.44 : 0.34);
  if (van) {
    box(2.06, 1.5, 2.9, new THREE.MeshLambertMaterial({ color: 0xe8e2ea }), 0, 1.9, -0.9);
    box(1.8, 0.5, 1.6, glass, 0, 1.35, 1.15);
  } else {
    box(W - 0.32, 0.52, L * 0.44, glass, 0, sport ? 1.12 : 1.16, -0.2);
    box(W - 0.5, 0.12, L * 0.36, body, 0, sport ? 1.36 : 1.44, -0.2);
    box(W - 0.1, 0.1, 0.42, body, 0, sport ? 1.24 : 1.16, -L / 2 + 0.1);
  }
  for (const s of [-1, 1]) {
    box(0.42, 0.16, 0.1, lightM, s * (W / 2 - 0.4), van ? 0.9 : 0.72, L / 2 + 0.02, false);
    box(0.5, 0.14, 0.1, tailM, s * (W / 2 - 0.45), van ? 0.94 : 0.74, -L / 2 - 0.02, false);
    box(0.16, 0.14, 0.3, dark, s * (W / 2 + 0.1), 0.95, 0.9);
  }
  for (const [x, z] of [[-1, L / 2 - 0.72], [1, L / 2 - 0.72], [-1, -L / 2 + 0.72], [1, -L / 2 + 0.72]])
    wheel(x * (W / 2 - 0.06), z, wheelGeo, z > 0);

  let bar = null;
  if (kind === 'police') {
    box(1.7, 0.42, 1.9, new THREE.MeshLambertMaterial({ color: 0xf2f2f6 }), 0, 1.72, -0.2);
    const rl = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.2, 0.44), new THREE.MeshBasicMaterial({ color: 0xff2b2b }));
    const bl = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.2, 0.44), new THREE.MeshBasicMaterial({ color: 0x2b6bff }));
    rl.position.set(-0.45, 2.0, -0.2); bl.position.set(0.45, 2.0, -0.2);
    g.add(rl, bl);
    bar = { r: rl.material, b: bl.material };
  }
  return { group: g, wheels, tailMat: tailM, bar };
}

/* ---------------- taşıt ---------------- */
export class Vehicle {
  constructor(kind, color) {
    const k = KINDS[kind];
    const b = buildBody(kind, color);
    this.kind = kind; this.k = k;
    this.mesh = b.group; this.wheels = b.wheels; this.tailMat = b.tailMat;
    this.bar = b.bar; this.frontPivot = b.frontPivot || null;
    this.pos = { x: 0, z: 0 }; this.vel = { x: 0, z: 0 };
    this.heading = 0; this.steerVis = 0; this.spin = 0; this.lean = 0;
    this.lat = 0; this.fwdVel = 0; this.steerAmt = 0;
    this.drift = 0; this.drift01 = 0; this.offroad = false;
    // ai: 'lane' (trafik) | 'chase' (polis) | 'roll' (terk edildi, süzülüyor) | 'parked' (sabit) | null (oyuncuda)
    this.ai = null;
    this.laneH = 0; this.want = 14;
  }
  get speed() { return Math.hypot(this.vel.x, this.vel.z); }
  get fwd() { return { x: Math.sin(this.heading), z: Math.cos(this.heading) }; }
  get parked() { return this.ai === 'parked'; }

  place(x, z, h) {
    this.pos.x = x; this.pos.z = z;
    this.vel.x = this.vel.z = 0;
    this.heading = h; this.drift = this.drift01 = 0;
    pushOut(this.pos, this.k.r);
  }
  // terk edilirken: motor boştayken süzülüp park halini alır
  abandon() {
    this.ai = this.speed > 0.8 ? 'roll' : 'parked';
    this.drift = this.drift01 = 0;
  }
  stop() {
    this.vel.x = this.vel.z = 0;
    this.fwdVel = this.lat = this.drift = this.drift01 = 0;
  }
  toRoad() {
    let best = 1e9, axis = 0, line = roadPos[0];
    for (const rp of roadPos) {
      const dx = Math.abs(this.pos.x - rp), dz = Math.abs(this.pos.z - rp);
      if (dx < best) { best = dx; axis = 0; line = rp; }
      if (dz < best) { best = dz; axis = 1; line = rp; }
    }
    const other = clamp(axis === 0 ? this.pos.z : this.pos.x, -WALL + 8, WALL - 8);
    const lane = 3.9 * Math.sign((axis === 0 ? this.pos.x : this.pos.z) - line || 1);
    if (axis === 0) { this.pos.x = line + lane; this.pos.z = other; this.heading = lane > 0 ? 0 : Math.PI; }
    else { this.pos.z = line + lane; this.pos.x = other; this.heading = lane > 0 ? -Math.PI / 2 : Math.PI / 2; }
    this.stop();
    pushOut(this.pos, this.k.r);
  }

  step(dt, inp) {
    // ince adımlı hareket: yüksek hızda duvar/direk içinden geçmeyi keser
    let impact = 0;
    const n = clamp(Math.ceil(dt / 0.005), 1, 5);
    for (let s = 0; s < n; s++) impact = Math.max(impact, this.substep(dt / n, inp));

    this.drift = Math.abs(this.lat);
    this.drift01 = clamp((this.drift - 3.2) / 12, 0, 1);
    const sp = Math.abs(this.fwdVel);
    this.spin += this.fwdVel * dt / 0.42;
    this.steerVis += (this.steerAmt * 0.45 - this.steerVis) * Math.min(1, dt * 12);
    for (const w of this.wheels) w.spin.rotation.x = this.spin;
    if (this.frontPivot) this.frontPivot.rotation.y = -this.steerVis;
    const y = groundY(this.pos.x, this.pos.z);
    this.mesh.position.set(this.pos.x, y, this.pos.z);
    this.mesh.rotation.set(0, this.heading, 0);
    const target = -this.steerVis * (this.kind === 'bike' ? 0.55 : 0.09) * clamp(sp / 16, 0, 1);
    this.lean += (target - this.lean) * Math.min(1, dt * 8);
    this.mesh.rotation.z = this.lean;
    return { impact, drift01: this.drift01 };
  }

  substep(dt, inp) {
    const k = this.k;
    const f = this.fwd, sx = f.z, sz = -f.x;
    let fwd = this.vel.x * f.x + this.vel.z * f.z;
    let lat = this.vel.x * sx + this.vel.z * sz;

    this.offroad = onBlock(this.pos.x, this.pos.z);
    const off = this.offroad ? 4.2 : 0;

    if (inp.gas) fwd += k.acc * dt * (1 - clamp(fwd / k.max, 0, 1));
    else if (inp.back) {
      if (fwd > 0.5) fwd -= 30 * dt;
      else fwd = Math.max(fwd - k.acc * 0.6 * dt, -13);
    } else fwd -= Math.sign(fwd) * Math.min(Math.abs(fwd), (2.4 + off) * dt);
    // el freni: hız keser, arka lastik tutunmayı kaybeder → drift
    if (inp.hand) fwd -= Math.sign(fwd) * Math.min(Math.abs(fwd), 7.5 * dt);
    fwd -= fwd * Math.abs(fwd) * k.cd * dt;

    const grip = inp.hand ? k.gripH : this.offroad ? k.grip * 0.55 : k.grip;
    lat -= lat * Math.min(1, grip * dt);

    const sp = Math.abs(fwd);
    const steer = clamp(inp.steer, -1, 1) * clamp(sp / 4.2, 0, 1) * (1 - 0.4 * clamp(sp / k.max, 0, 1));
    this.heading -= steer * k.turn * dt * (inp.hand ? 1.3 : 1) * Math.sign(fwd || 0);
    this.steerAmt = steer; this.fwdVel = fwd; this.lat = lat;

    const nf = { x: Math.sin(this.heading), z: Math.cos(this.heading) };
    const ns = { x: nf.z, z: -nf.x };
    this.vel.x = nf.x * fwd + ns.x * lat;
    this.vel.z = nf.z * fwd + ns.z * lat;
    const s2 = Math.hypot(this.vel.x, this.vel.z), cap = k.max * 1.12;
    if (s2 > cap) { this.vel.x *= cap / s2; this.vel.z *= cap / s2; }
    this.pos.x += this.vel.x * dt; this.pos.z += this.vel.z * dt;

    let impact = 0;
    const hit = pushOut(this.pos, k.r);
    if (hit) {
      const vn = this.vel.x * hit.nx + this.vel.z * hit.nz;
      if (vn < 0) {
        impact = -vn;
        this.vel.x -= vn * hit.nx * 1.55; this.vel.z -= vn * hit.nz * 1.55;
        this.vel.x *= 0.86; this.vel.z *= 0.86;
      }
    }
    for (const ax of ['x', 'z']) {
      const lo = ax === 'x' ? BOUND[0] : BOUND[0], hi = ax === 'x' ? BOUND[1] : BOUND[1];
      if (this.pos[ax] > hi) { this.pos[ax] = hi; if (this.vel[ax] > 0) { impact = Math.max(impact, this.vel[ax]); this.vel[ax] *= -0.3; } }
      if (this.pos[ax] < lo) { this.pos[ax] = lo; if (this.vel[ax] < 0) { impact = Math.max(impact, -this.vel[ax]); this.vel[ax] *= -0.3; } }
    }
    return impact;
  }
}

/* ---------------- yapay zekâ girişleri ---------------- */
export function laneInput(v) {
  const err = angDiff(v.laneH - v.heading);
  const sp = v.speed;
  return {
    gas: Math.abs(err) < 0.5 && sp < v.want,
    back: sp > v.want * 1.25 || Math.abs(err) > 1.4,
    steer: clamp(-err * 2.4, -1, 1),
    hand: false,
  };
}
export function chaseInput(v, tx, tz, top) {
  const err = angDiff(Math.atan2(tx - v.pos.x, tz - v.pos.z) - v.heading);
  const d = Math.hypot(tx - v.pos.x, tz - v.pos.z);
  const sp = v.speed;
  const want = d > 26 ? top : d > 9 ? top * 0.55 : 6;
  return {
    gas: sp < want && Math.abs(err) < 1.0,
    back: sp > want * 1.4 || (d < 7 && sp > 8),
    steer: clamp(-err * 2.6, -1, 1),
    hand: Math.abs(err) > 1.1 && sp > 16,
  };
}
// oyuncunun bıraktığı araç: el freniyle süzülüp durur, sonra sabit engeldir
export function rollInput(v) {
  return { gas: false, back: false, steer: v.steerAmt * 0.8, hand: true };
}

/* ---------------- sürücü girdisi ---------------- */
// Aynı tuşlar üç bağlamda da geçerli; mod değişince çağrılan bağlam fonksiyonu seçilir.
export function createDriveInput(ctl) {
  const axes = () => ({
    x: clamp(ctl.out.axisX + (ctl.held('KeyD', 'ArrowRight') ? 1 : 0) - (ctl.held('KeyA', 'ArrowLeft') ? 1 : 0), -1, 1),
    y: clamp(ctl.out.axisY + (ctl.held('KeyW', 'ArrowUp') ? 1 : 0) - (ctl.held('KeyS', 'ArrowDown') ? 1 : 0), -1, 1),
  });
  return {
    car() {
      const a = axes();
      return {
        gas: a.y > 0.25 || ctl.held('KeyW', 'ArrowUp'),
        back: a.y < -0.3 || ctl.held('KeyS', 'ArrowDown'),
        steer: a.x,
        hand: ctl.out.hand || ctl.held('Space'),
      };
    },
    foot() {
      const a = axes();
      return { fwd: a.y, str: a.x, run: ctl.out.run || ctl.held('ShiftLeft', 'ShiftRight') };
    },
    plane() {
      const a = axes();
      return {
        gas: a.y > 0.25 || ctl.held('KeyW', 'ArrowUp'),
        back: ctl.held('KeyS', 'ArrowDown') ? true : a.y < -0.6,
        steer: a.x,
        hand: false,
        // ileri itme = burun aşağı, geri çekme = burun yukarı
        pitch: clamp((ctl.held('KeyS', 'ArrowDown') ? 1 : 0) - (ctl.held('KeyW', 'ArrowUp') ? 1 : 0) - ctl.out.axisY, -1, 1),
      };
    },
  };
}

/* ---------------- binecek araç seçimi ---------------- */
export function nearestVehicle(list, x, z, maxExtra = 2.8, skip = null) {
  let best = null, bd = 1e9;
  for (const v of list) {
    if (!v.mesh.visible || v === skip) continue;
    const r = (v.k ? v.k.r : 3.4) + 0.4;
    const d = Math.hypot(v.pos.x - x, v.pos.z - z) - r;
    if (d < maxExtra && d < bd) { bd = d; best = v; }
  }
  return best;
}

// araçtan inilecek boş nokta: sol, sağ, arka, ön — ilki uygunsa o
export function exitSpot(v, r = 0.45) {
  const f = { x: Math.sin(v.heading), z: Math.cos(v.heading) };
  const tryList = [[f.z, -f.x], [-f.z, f.x], [-f.x, -f.z], [f.x, f.z]];
  let last = null;
  for (const [sx, sz] of tryList) {
    const p = { x: v.pos.x + sx * 2.2, z: v.pos.z + sz * 2.2 };
    const hit = pushOut(p, r);
    if (!hit) return p;
    last = p;
  }
  return last;
}

// kaldırım kenarında park noktası
export function parkedSpot(avoid = []) {
  for (let i = 0; i < 60; i++) {
    const axis = Math.random() < 0.5 ? 0 : 1;
    const line = pick(roadPos), side = pick([-1, 1]);
    const off = side * (ROAD / 2 - 2.2);
    const along = rnd(-WALL + 22, WALL - 22);
    const p = axis === 0 ? { x: line + off, z: along } : { x: along, z: line + off };
    p.h = axis === 0 ? (side > 0 ? 0 : Math.PI) : (side > 0 ? -Math.PI / 2 : Math.PI / 2);
    if (onBlock(p.x, p.z)) continue;
    let ok = true;
    for (const a of avoid) if (Math.hypot(a.x - p.x, a.z - p.z) < (a.r || 10)) { ok = false; break; }
    if (ok) return p;
  }
  return null;
}

/* ---------------- takip kamerası ----------------
   Hıza göre FOV, araca göre mesafe/yükseklik. Tüm hedefler yumuşatıldığı için
   yaya↔araç↔uçak geçişinde kamera/kontrol anlık sıçramaz; onSwitch() geçiş anında
   kısa bir "dolly + geniş FOV" penceresi açar ve direksiyon açısını yumuşatır. */
const VIEWS = {
  foot: {
    dist: 5.2, distK: 0.5, base: 2.2, baseK: 0.08, pitch: 0.11,
    fov: 57, fovK: 8, yaw: 2.3, dead: 0.62, rate: 8, lookK: 12, eye: 1.25, ahead: 0.9, hug: true,
  },
  car: {
    dist: 9.0, distK: 0.2, base: 3.3, baseK: 0.04, pitch: 0.06,
    fov: 61, fovK: 20, yaw: 3.9, dead: 0, rate: 7.5, lookK: 10, eye: 1.55, ahead: 4.2, hug: true,
  },
  plane: {
    dist: 24, distK: 0.1, base: 7.4, baseK: 0.02, pitch: 0.1,
    fov: 73, fovK: 8, yaw: 2.6, dead: 0, rate: 5, lookK: 8, eye: 2.0, ahead: 13, hug: false,
  },
};
const SWAP_T = 0.55;

export function createChaseCamera(camera) {
  const cam = {
    yaw: 0, pitch: 0.08, shake: 0, fov: 63,
    pos: new THREE.Vector3(0, 8, -30), look: new THREE.Vector3(),
  };
  const cur = { dist: 9, base: 3.3, pitch: 0.06, fov: 63 };
  const want = new THREE.Vector3(), look = new THREE.Vector3();
  let swap = 0;

  const place = (s, v, hold) => {
    const cp = Math.cos(cur.pitch), sp = Math.sin(cur.pitch);
    want.set(
      s.x - Math.sin(cam.yaw) * cur.dist * cp,
      s.y + cur.base + sp * cur.dist * 0.7,
      s.z - Math.cos(cam.yaw) * cur.dist * cp);
    if (v.hug && !hold) {
      const p = pushOut(want, 1.3);
      if (p) { want.x += p.nx * p.pen; want.z += p.nz * p.pen; }
      want.y = Math.max(want.y, groundY(want.x, want.z) + 0.9);
    }
    look.set(s.x + Math.sin(s.yaw) * v.ahead, s.y + v.eye - cur.pitch * 4, s.z + Math.cos(s.yaw) * v.ahead);
  };

  return {
    cam,
    // opt: { drift 0..1, yawScale, followYaw:false, hold:true (bina itmesi yok) }
    update(dt, s, mode, opt = {}) {
      const v = VIEWS[mode] || VIEWS.car;
      const rel = clamp(s.sp / (s.max || 1), 0, 1);
      const drift = clamp(opt.drift || 0, 0, 1);
      swap = Math.max(0, swap - dt / SWAP_T);
      const sw = swap * swap;

      if (opt.followYaw !== false) {
        const err = angDiff(s.yaw - cam.yaw);
        if (!v.dead || Math.abs(err) > v.dead) {
          // driftte ve geçişte kamera geç kalır → açılı geçiş
          cam.yaw += err * Math.min(1, dt * v.yaw * (1 - 0.55 * sw) * (1 - 0.5 * drift) * (opt.yawScale ?? 1));
        }
      }
      const k = 1 - Math.exp(-v.rate * dt);
      cur.dist += (v.dist + s.sp * v.distK + sw * 2.4 - cur.dist) * k;
      cur.base += (v.base + s.sp * v.baseK + sw * 0.9 - cur.base) * k;
      cur.pitch += (v.pitch - cur.pitch) * k;
      cur.fov += (v.fov + rel * v.fovK + drift * 4 + sw * 7 - cur.fov) * Math.min(1, dt * 3.4);

      place(s, v, opt.hold);
      cam.pos.lerp(want, k);
      cam.look.lerp(look, 1 - Math.exp(-v.lookK * dt));

      camera.position.copy(cam.pos);
      if (cam.shake > 0.001) {
        camera.position.x += (Math.random() * 2 - 1) * cam.shake;
        camera.position.y += (Math.random() * 2 - 1) * cam.shake;
        cam.shake = Math.max(0, cam.shake - cam.shake * Math.min(1, dt * 7));
      }
      camera.lookAt(cam.look);
      if (Math.abs(cur.fov - camera.fov) > 0.03) {
        camera.fov = cam.fov = cur.fov;
        camera.updateProjectionMatrix();
      }
    },
    // bindi/in/değiştirdi: kamera yumuşak biçinde yeni araca dolaşır
    onSwitch(power = 1) { swap = Math.max(swap, clamp(power, 0, 1)); },
    // ışınlanma sonrası (başlangıç, R ile yola dönme): pozisyonu anında taşı
    snap(s, mode) {
      const v = VIEWS[mode] || VIEWS.car;
      swap = 0; cam.yaw = s.yaw;
      cur.dist = v.dist + s.sp * v.distK;
      cur.base = v.base + s.sp * v.baseK;
      cur.pitch = v.pitch;
      place(s, v, !v.hug);
      cam.pos.copy(want); cam.look.copy(look);
      camera.position.copy(cam.pos);
      camera.lookAt(cam.look);
    },
    shake(v) { cam.shake = Math.min(0.7, cam.shake + v); },
    get swapping() { return swap > 0.02; },
  };
}
