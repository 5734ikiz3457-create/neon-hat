// Şehir zekâsı: kaldırımda yürüyen yayalar, kavşaklarda dönen trafik,
// aranma seviyesi ve oyuncuyu kuşatmaya çalışan polis araçları.
import { Ped, chaseInput } from './entities.js';
import { roadPos, pedNodes, LANE, WALL } from './world.js';

const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const rnd = (a, b) => a + Math.random() * (b - a);
const pick = a => a[Math.floor(Math.random() * a.length)];
const angDiff = a => ((a + Math.PI) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2) - Math.PI;

const N = roadPos.length;                                   // yol çizgisi sayısı
const DIRS = [[0, 1], [0, -1], [1, 0], [-1, 0]];             // birim yönler (x, z)
// (dx,dz) yönünde sürülen şeridin yol merkezinden sapması (sağdan trafik)
const laneOff = (dx, dz) => ({ x: dz * LANE, z: -dx * LANE });
const dist2 = (ax, az, bx, bz) => Math.hypot(ax - bx, az - bz);

/* ============================ yayalar ============================
   pedNodes kaldırırım çevresindeki düğümler; kenarlar bloklar arası
   geçişleri (yol kesmeleri) de içerir. Oyuncu uzaklaşınca yaya yeniden
   yakındaki bir kaldırıma taşınır, böylece etraf hep kalabalık kalır. */
const WALKABLE = pedNodes.filter(n => n.n.length > 0);
const PED_LEASH = 235;

function sidewalkNode(x, z, lo, hi) {
  for (let i = 0; i < 40; i++) {
    const n = pick(WALKABLE);
    const d = dist2(n.x, n.z, x, z);
    if (d > lo && d < hi) return n;
  }
  return pick(WALKABLE);
}

export function createCrowd(scene, count) {
  const peds = [];
  for (let i = 0; i < count; i++) peds.push(new Ped(scene));

  const place = (p, x, z) => p.spawn(sidewalkNode(x, z, 80, PED_LEASH - 20));

  return {
    peds,
    reset(x, z) { for (const p of peds) place(p, x, z); },
    // silah sesi: yakındaki herkes kaçışıyor
    panic(x, z, r) {
      for (const p of peds) {
        if (p.down) continue;
        if (dist2(p.x, p.z, x, z) < r) { p.flee = 3.5; p.retarget(x, z); }
      }
    },
    update(dt, th) {
      for (const p of peds) {
        if (dist2(p.x, p.z, th.x, th.z) > PED_LEASH) place(p, th.x, th.z);
        p.update(dt, th);
      }
    },
  };
}

/* ============================ trafik ============================
   Her araç bir şerit boyunca bir sonraki kavşağa sürer; kavşağa varınca
   yeni bir yön seçer ve o yönün şeridine geçerek döner. */
function turnFrom(v) {
  const opts = [];
  for (const [dx, dz] of DIRS) {
    if (dx === -v.dx && dz === -v.dz) continue;             // U dönüşü yok
    const ni = v.ni + dx, nj = v.nj + dz;
    if (ni < 0 || nj < 0 || ni >= N || nj >= N) continue;
    opts.push({ dx, dz, ni, nj, w: dx === v.dx && dz === v.dz ? 3.2 : 1 });
  }
  let tot = 0;
  for (const o of opts) tot += o.w;
  let r = Math.random() * tot, t = opts[0];
  for (const o of opts) { r -= o.w; if (r <= 0) { t = o; break; } }
  const o = laneOff(t.dx, t.dz);
  return {
    dx: t.dx, dz: t.dz, ni: t.ni, nj: t.nj,
    // varış kavşağında yeni şeride geçilen nokta
    cx: roadPos[v.ni] + o.x + t.dx * 9,
    cz: roadPos[v.nj] + o.z + t.dz * 9,
  };
}

export function assignLane(v, x, z) {
  for (let k = 0; k < 16; k++) {
    const i = (Math.random() * N) | 0, j = (Math.random() * N) | 0;
    const [dx, dz] = pick(DIRS);
    const ni = i + dx, nj = j + dz;
    if (ni < 0 || nj < 0 || ni >= N || nj >= N) continue;
    const o = laneOff(dx, dz), back = rnd(4, 44);
    const px = roadPos[i] + o.x - dx * back, pz = roadPos[j] + o.z - dz * back;
    const d = dist2(px, pz, x, z);
    if (d < 60 || d > 300) continue;                        // gözün önünde belirmesin
    v.dx = dx; v.dz = dz; v.ni = ni; v.nj = nj; v.wp = 0;
    v.tx = roadPos[ni] + o.x; v.tz = roadPos[nj] + o.z;
    v.want = rnd(11, 20);
    v.place(px, pz, Math.atan2(dx, dz));
    v.mesh.visible = true;
    return true;
  }
  return false;
}

function driveInput(v) {
  const gx = v.tx - v.pos.x, gz = v.tz - v.pos.z;
  const err = angDiff(Math.atan2(gx, gz) - v.heading);
  const want = v.want * (Math.abs(err) > 0.45 ? 0.5 : 1);   // virajda yavaşla
  const sp = v.speed;
  return {
    gas: sp < want && Math.abs(err) < 1.2,
    back: sp > want * 1.4 || Math.abs(err) > 2.2,
    steer: clamp(-err * 2.4, -1, 1),
    hand: false,
  };
}

export function createTraffic(list) {
  return {
    list,
    reset(x, z) { for (const v of list) assignLane(v, x, z); },
    update(dt, ctx) {
      const ride = ctx.ride;
      for (const v of list) {
        if (v === ride || !v.mesh.visible) continue;
        if (v.wp === undefined) { assignLane(v, ctx.x, ctx.z); continue; }

        // kavşak / dönüş adımları
        const gd = dist2(v.tx, v.tz, v.pos.x, v.pos.z);
        if (gd < (v.wp ? 8 : 9)) {
          if (v.wp) {
            const o = laneOff(v.dx, v.dz);
            v.tx = roadPos[v.ni] + o.x; v.tz = roadPos[v.nj] + o.z; v.wp = 0;
          } else {
            const t = turnFrom(v);
            v.dx = t.dx; v.dz = t.dz; v.ni = t.ni; v.nj = t.nj;
            v.tx = t.cx; v.tz = t.cz; v.wp = 1;
          }
        }

        const inp = driveInput(v);
        // önümüzdeki araç / yaya / oyuncu: gazı kes
        const fx = Math.sin(v.heading), fz = Math.cos(v.heading);
        let blocked = false;
        const watch = (ox, oz, side, reach) => {
          if (blocked) return;
          const dx = ox - v.pos.x, dz = oz - v.pos.z;
          if (dx * fx + dz * fz > 0 && dx * fx + dz * fz < reach &&
              Math.abs(dx * fz - dz * fx) < side) blocked = true;
        };
        if (ride && ride.kind !== 'plane') watch(ride.pos.x, ride.pos.z, 3.4, 15);
        for (const o of list) if (o !== v && o !== ride && o.mesh.visible) watch(o.pos.x, o.pos.z, 3.2, 14);
        if (!blocked && ctx.peds) for (const p of ctx.peds) if (!p.down) watch(p.x, p.z, 2.1, 10);
        if (blocked) { inp.gas = false; if (v.speed > 3.5) inp.back = true; }

        v.step(dt, inp);

        if (Math.abs(v.pos.x) > WALL - 1 || Math.abs(v.pos.z) > WALL - 1 ||
            dist2(v.pos.x, v.pos.z, ctx.x, ctx.z) > 330) { assignLane(v, ctx.x, ctx.z); continue; }

        // birbirinin içine geçmesinler
        for (const o of list) {
          if (o === v || o === ride || !o.mesh.visible) continue;
          const ox = v.pos.x - o.pos.x, oz = v.pos.z - o.pos.z;
          const d = Math.hypot(ox, oz);
          if (d < 4.8 && d > 1e-3) {
            const ux = ox / d, uz = oz / d, pen = (4.8 - d) * 0.5;
            v.pos.x += ux * pen; v.pos.z += uz * pen;
            o.pos.x -= ux * pen; o.pos.z -= uz * pen;
            v.vel.x *= 0.9; v.vel.z *= 0.9;
          }
        }

        // oyuncunun aracına çarpma
        if (ride && ride.kind !== 'plane') {
          const px = ride.pos.x - v.pos.x, pz = ride.pos.z - v.pos.z;
          const d = Math.hypot(px, pz), min = (ride.k ? ride.k.r : 2) + v.k.r;
          if (d < min && d > 1e-3) {
            const ux = px / d, uz = pz / d, pen = min - d;
            ride.pos.x += ux * pen * 0.65; ride.pos.z += uz * pen * 0.65;
            v.pos.x -= ux * pen * 0.35; v.pos.z -= uz * pen * 0.35;
            const vn = (ride.vel.x - v.vel.x) * ux + (ride.vel.z - v.vel.z) * uz;
            if (vn > 0) {
              v.vel.x += ux * vn * 0.55; v.vel.z += uz * vn * 0.55;
              ride.vel.x *= 1 - clamp(vn / 60, 0, 0.35); ride.vel.z *= 1 - clamp(vn / 60, 0, 0.35);
              ctx.bump(vn);
              if (vn > 12) ctx.crime(1, 'TRAFİK KAZASI');
            }
          }
        }
      }
    },
  };
}

/* ======================= aranma seviyesi =======================
   Isı 0..5 arasında biriken bir değer; yıldız sayısı tavana vurmuş hâli.
   Suç işlenince yükselir, ~18 sn sakin kalınınca bir yıldız düşer. */
export class Wanted {
  constructor(onChange) {
    this.onChange = onChange || (() => { });
    this.heat = 0;
    this.since = 99;
  }
  get level() { return clamp(Math.ceil(this.heat - 1e-6), 0, 5); }
  raise(n, reason) {
    const was = this.level;
    this.heat = clamp(this.heat + n, 0, 5);
    this.since = 0;
    const now = this.level;
    // mesaj yalnızca yıldız gerçekten artınca görünür (aynı suçta bağırmasın)
    this.onChange(now, now > was ? reason : null);
  }
  clear() {
    const was = this.level;
    this.heat = 0; this.since = 99;
    if (was) this.onChange(0, null);
  }
  cool(dt) {
    if (this.heat <= 0) { this.since = 99; return; }
    this.since += dt;
    if (this.since > 18) {
      this.since = 0;
      this.heat = Math.max(0, this.heat - 1);
      this.onChange(this.level, null);
    }
  }
}

/* ============================ polis ============================
   Seviye kadar araç devreye girer. En yakın birim oyuncunun peşine takılır,
   diğerleri önüne geçip yolu kesmeye (kafes kurmaya) çalışır. */
function parkOnRoad(p, ctx) {
  const ang = rnd(0, 6.28), d = rnd(85, 150);
  const x = clamp(ctx.x + Math.sin(ang) * d, -WALL + 8, WALL - 8);
  const z = clamp(ctx.z + Math.cos(ang) * d, -WALL + 8, WALL - 8);
  p.place(x, z, Math.atan2(ctx.x - x, ctx.z - z));
  p.toRoad();
}

export function createPolice(list) {
  let cool = 0;

  const off = p => { p.on = false; p.ai = null; p.mesh.visible = false; };

  // rol dağıtımı: en yakın birim kovalar, kalanlar yanlardan önüne geçer
  const reassign = ctx => {
    const on = list.filter(q => q.on && q !== ctx.ride);
    on.sort((a, b) => dist2(a.pos.x, a.pos.z, ctx.x, ctx.z) - dist2(b.pos.x, b.pos.z, ctx.x, ctx.z));
    on.forEach((q, i) => {
      q.slot = i;
      q.side = i % 2 ? 1 : -1;
      q.role = (i === 0 || ctx.level < 2) ? 'chase' : 'block';
    });
  };

  const target = (p, ctx) => {
    if (p.role !== 'block') return { x: ctx.x, z: ctx.z, top: 56 };
    const sp = Math.hypot(ctx.vx, ctx.vz);
    const hx = sp > 1 ? ctx.vx / sp : Math.sin(ctx.yaw), hz = sp > 1 ? ctx.vz / sp : Math.cos(ctx.yaw);
    const lead = 12 + 5 * p.slot, lat = p.side * (5 + 4 * (p.slot >> 1));
    return { x: ctx.x + hx * lead - hz * lat, z: ctx.z + hz * lead + hx * lat, top: 54 };
  };

  return {
    list,
    reset() {
      cool = 0;
      for (const p of list) { off(p); p.retire = 0; p.stuck = 0; p.hitCd = 0; }
    },
    // ctx: { x, z, yaw, vx, vz, ride, level, bump(), crime() } → { nearest, contact }
    update(dt, ctx) {
      cool -= dt;
      let active = 0;
      for (const p of list) if (p.on && p !== ctx.ride) active++;
      const need = ctx.level > 0 ? Math.min(list.length, ctx.level + (ctx.level >= 4 ? 1 : 0)) : 0;

      for (const p of list) {
        if (!p.on) {
          if (active < need && cool <= 0) {
            parkOnRoad(p, ctx);
            p.mesh.visible = true; p.on = true; p.ai = 'chase';
            p.retire = 0; p.stuck = 0; p.hitCd = 0; p.roleT = 0;
            active++; cool = 5.5; reassign(ctx);
          }
          continue;
        }
        if (p === ctx.ride) { off(p); reassign(ctx); continue; }
        if (p.hitCd > 0) p.hitCd -= dt;

        if (ctx.level === 0) {
          p.retire -= dt;
          if (p.retire <= 0 && dist2(p.pos.x, p.pos.z, ctx.x, ctx.z) > 80) { off(p); reassign(ctx); continue; }
        } else if (p.retire > 0) p.retire = 0;

        const t = target(p, ctx);
        const r = p.step(dt, chaseInput(p, t.x, t.z, t.top));
        if (r.impact > 4) ctx.bump(r.impact * 0.45);

        if (p.speed < 2.5) p.stuck += dt; else p.stuck = Math.max(0, p.stuck - dt * 2);
        if (p.stuck > 4) { parkOnRoad(p, ctx); p.stuck = 0; }

        const fl = (performance.now() / 130 | 0) % 2;
        if (p.bar) {
          p.bar.r.color.setHex(fl ? 0xff2b2b : 0x401010);
          p.bar.b.color.setHex(fl ? 0x101040 : 0x2b6bff);
        }
      }

      // temas, en yakın mesafe ve yakalama durumu
      const car = ctx.ride && ctx.ride.kind !== 'plane' ? ctx.ride : null;
      let nearest = 999;
      for (const p of list) {
        if (!p.on || p === ctx.ride) continue;
        const dx = ctx.x - p.pos.x, dz = ctx.z - p.pos.z;
        const d = Math.hypot(dx, dz) || 1e-3;
        if (d < nearest) nearest = d;
        const min = 4.2;
        if (car && d < min) {
          const ux = dx / d, uz = dz / d, pen = min - d;
          p.pos.x -= ux * pen * 0.5; p.pos.z -= uz * pen * 0.5;
          car.pos.x += ux * pen * 0.5; car.pos.z += uz * pen * 0.5;
          const vn = (car.vel.x - p.vel.x) * ux + (car.vel.z - p.vel.z) * uz;
          if (vn > 0) {
            p.vel.x += ux * vn * 0.6; p.vel.z += uz * vn * 0.6;
            car.vel.x *= 1 - clamp(vn / 50, 0, 0.3); car.vel.z *= 1 - clamp(vn / 50, 0, 0.3);
            ctx.bump(vn);
            if (vn > 9 && p.hitCd <= 0) { p.hitCd = 1.6; ctx.crime(1, 'POLİS ARACINA ÇARPTIN'); }
          }
        }
      }
      const reach = car ? 7 : 5;
      const slow = car ? car.speed < 2.6 : true;
      return { nearest, contact: ctx.level > 0 && slow && nearest < reach };
    },
  };
}
