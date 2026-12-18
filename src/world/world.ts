import { clamp, lerp, makeRng, smooth } from '../core/math';
import { Terrain, type Pad } from './terrain';
import type { CourseDef, EventDef, GapDef, MoverDef, PickupSpec, Surface, ZoneDef } from './types';

export type ObstacleKind = 'tree' | 'rock' | 'post' | 'hut';
export interface Obstacle { id: number; x: number; z: number; r: number; kind: ObstacleKind }
export interface Tree { x: number; y: number; z: number; s: number; larch: boolean }
export interface Rock { x: number; y: number; z: number; s: number; ry: number }
export interface Kicker { x: number; z: number; hw: number; len: number; h: number; big: boolean }
export interface Rail { id: number; x: number; z: number; len: number; h: number; kind: 'rail' | 'box' | 'log'; y0: number; y1: number }
export interface Gate { i: number; x: number; z: number; w: number; color: 'red' | 'blue'; passed: boolean; missed: boolean }
export interface Pickup { x: number; y: number; z: number; got: boolean; key: string }
export interface Lift { a: { x: number; z: number }; b: { x: number; z: number }; towers: { x: number; z: number; top: number }[] }
export interface Boost { x: number; z: number; w: number; len: number }
export interface Mover { id: number; kind: MoverDef['kind']; ax: number; az: number; bx: number; bz: number; period: number; phase: number; r: number; dur: number }
/** A mover's pose at some moment. `on` is false while a boulder waits between rolls. */
export interface MoverPose { x: number; z: number; vx: number; vz: number; heading: number; on: boolean; roll: number }

const CELL = 8;

/**
 * Everything the simulation needs to know about a course: terrain, obstacles, kickers, rails,
 * gaps and pickups. Deterministic for a given CourseDef, so the renderer and the physics agree.
 */
export class World {
  readonly def: CourseDef;
  readonly terrain: Terrain;
  readonly trees: Tree[] = [];
  readonly rocks: Rock[] = [];
  readonly obstacles: Obstacle[] = [];
  readonly kickers: Kicker[] = [];
  readonly rails: Rail[] = [];
  readonly gaps: GapDef[];
  readonly pads: Pad[] = [];
  readonly lifts: Lift[] = [];
  readonly boosts: Boost[] = [];
  readonly movers: Mover[] = [];
  readonly secretRocks: { x: number; z: number; s: number }[] = [];
  private grid = new Map<number, Obstacle[]>();
  private clearings: { x: number; z: number; r: number }[] = [];
  /** Set by rideY: the kicker under the last query, if any. */
  ramp: Kicker | null = null;

  constructor(def: CourseDef) {
    this.def = def;
    // Pads must exist before the terrain is sampled for anything else.
    const cxProbe = (z: number) => def.center.reduce((x, [a, f, p]) => x + a * Math.sin(z * f + p), 0);
    for (const p of def.props) {
      if (p.kind === 'hut') { const s = p.s ?? 1; this.pads.push({ x: cxProbe(p.z) + p.lx, z: p.z, r: 5 * s, edge: 7 }); }
    }
    this.pads.push({ x: cxProbe(-6), z: -6, r: 14, edge: 14 });
    this.terrain = new Terrain(def, this.pads);
    this.gaps = def.gaps;
    const T = this.terrain;

    for (const k of def.kickers) {
      const len = k.len ?? Math.max(7, k.h * 2.6);
      this.kickers.push({ x: T.cx(k.z) + k.lx, z: k.z, hw: k.hw ?? 3.6, len, h: k.h, big: k.h > 2.4 });
    }
    def.rails.forEach((r, id) => {
      const x = T.cx(r.z) + r.lx;
      const lift = r.kind === 'box' ? 0.3 : r.kind === 'log' ? 0.42 : 0.15;
      this.rails.push({ id, x, z: r.z, len: r.len, h: r.h, kind: r.kind, y0: T.heightAt(x, r.z - r.len / 2) + r.h + lift, y1: T.heightAt(x, r.z + r.len / 2) + r.h + lift });
    });
    for (const b of def.boosts ?? []) this.boosts.push({ x: T.cx(b.z) + b.lx, z: b.z, w: b.w ?? 4, len: 5 });
    (def.movers ?? []).forEach((m, id) => {
      const z1 = m.z1 ?? m.z0, ax = T.cx(m.z0) + m.lx0, bx = T.cx(z1) + m.lx1, dist = Math.hypot(bx - ax, z1 - m.z0);
      const boulder = m.kind === 'boulder', ghost = m.kind === 'ghost';
      this.movers.push({
        id, kind: m.kind, ax, az: m.z0, bx, bz: z1, phase: m.phase ?? 0, r: boulder ? 2.3 : ghost ? 1.5 : 2.7,
        period: m.period ?? (boulder ? 7 : ghost ? 6 : 22), dur: boulder ? dist / 15 : 0,
      });
    });
    this.buildClearings();
    this.placeForest();
    this.placeProps();
  }

  /** Solid props: huts, bridge posts, snowmen, lift towers and the boulder ring around the secret. */
  private placeProps(): void {
    const T = this.terrain, d = this.def;
    for (const p of d.props) {
      if (p.kind === 'hut') this.addObstacle(T.cx(p.z) + p.lx, p.z, 3.6 * (p.s ?? 1), 'hut');
      else if (p.kind === 'snowman') this.addObstacle(T.cx(p.z) + p.lx, p.z, 1.1, 'rock');
      else if (p.kind === 'bridge') { const c = T.cx(p.z) + p.lx; for (const px of [c - p.len / 2, c + p.len / 2]) this.addObstacle(px, p.z, 0.7, 'post'); }
      else if (p.kind === 'chairlift') {
        const a = { x: T.cx(p.z1) + p.lx, z: p.z1 }, b = { x: T.cx(p.z0) + p.lx, z: p.z0 };
        const len = Math.hypot(b.x - a.x, b.z - a.z), n = Math.ceil(len / 95), towers: Lift['towers'] = [];
        for (let i = 0; i <= n; i++) { const t = i / n, x = lerp(a.x, b.x, t), z = lerp(a.z, b.z, t); towers.push({ x, z, top: T.heightAt(x, z) + (i === 0 || i === n ? 7 : 12) }); }
        for (let pass = 0; pass < 4; pass++) for (let i = 0; i < n; i++) {
          const A = towers[i], B = towers[i + 1];
          for (let k = 1; k < 10; k++) { const t = k / 10, x = lerp(A.x, B.x, t), z = lerp(A.z, B.z, t), y = lerp(A.top, B.top, t), cl = y - T.heightAt(x, z); if (cl < 6) { A.top += 6 - cl; B.top += 6 - cl; } }
        }
        for (const t of towers) this.addObstacle(t.x, t.z, 0.7, 'post');
        this.lifts.push({ a, b, towers });
      }
    }
    const x = T.cx(d.secret.z) + d.secret.lx, z = d.secret.z, flip = d.secret.lx < 0 ? -1 : 1;
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      if (Math.cos(a) < -0.6) continue; // open towards the run
      const r = { x: x + Math.cos(a) * 7 * flip, z: z + Math.sin(a) * 7, s: 2 + (i % 3) * 0.7 };
      this.secretRocks.push(r); this.addObstacle(r.x, r.z, r.s * 0.8, 'rock');
    }
  }

  get length(): number { return this.def.length; }

  /** The boost pad under (x, z), if any. */
  boostAt(x: number, z: number): Boost | null {
    for (const b of this.boosts) if (Math.abs(z - b.z) < b.len / 2 && Math.abs(x - b.x) < b.w / 2) return b;
    return null;
  }

  /** Where a mover is at time t (seconds since the run started). Pure, so every racer sees the same thing. */
  moverAt(m: Mover, t: number, out: MoverPose = { x: 0, z: 0, vx: 0, vz: 0, heading: 0, on: true, roll: 0 }): MoverPose {
    const dx = m.bx - m.ax, dz = m.bz - m.az;
    let u: number, du: number;
    if (m.kind !== 'boulder') {
      // Grooming back and forth, easing at each end.
      const w = (Math.PI * 2) / m.period, a = w * t + m.phase * Math.PI * 2;
      u = (1 - Math.cos(a)) / 2; du = (Math.sin(a) * w) / 2;
      out.on = true;
    } else {
      // A boulder rolls across, then the next one comes a few seconds later.
      const tc = ((t + m.phase * m.period) % m.period + m.period) % m.period;
      u = clamp(tc / m.dur, 0, 1); du = tc < m.dur ? 1 / m.dur : 0;
      out.on = tc < m.dur + 0.4;
      out.roll = tc * 15 / m.r;
    }
    out.x = m.ax + dx * u; out.z = m.az + dz * u; out.vx = dx * du; out.vz = dz * du;
    if (Math.abs(du) > 1e-4) out.heading = Math.atan2(out.vx, out.vz);
    return out;
  }
  /** The zone covering z, if the course has zones. */
  zoneAt(z: number): ZoneDef | null {
    let out: ZoneDef | null = null;
    for (const zn of this.def.zones ?? []) if (z >= zn.z) out = zn;
    return out;
  }
  cx(z: number): number { return this.terrain.cx(z); }
  heightAt(x: number, z: number): number { return this.terrain.heightAt(x, z); }
  surfaceAt(x: number, z: number): Surface { return this.terrain.surfaceAt(x, z); }

  /** Ride height including kicker ramps. Sets `this.ramp`. */
  rideY(x: number, z: number): number {
    let y = this.terrain.heightAt(x, z);
    this.ramp = null;
    for (const k of this.kickers) {
      const dz = z - k.z;
      if (Math.abs(dz) > k.len / 2 || Math.abs(x - k.x) >= k.hw) continue;
      y += k.h * Math.pow(Math.max(0, (dz + k.len / 2) / k.len), 1.7);
      this.ramp = k;
    }
    return y;
  }

  // ---------- Obstacles ----------
  private key(ix: number, iz: number): number { return (ix + 2048) * 8192 + (iz + 2048); }
  addObstacle(x: number, z: number, r: number, kind: ObstacleKind): Obstacle {
    const o: Obstacle = { id: this.obstacles.length, x, z, r, kind };
    this.obstacles.push(o);
    const i0 = Math.floor((x - r) / CELL), i1 = Math.floor((x + r) / CELL), k0 = Math.floor((z - r) / CELL), k1 = Math.floor((z + r) / CELL);
    for (let i = i0; i <= i1; i++) for (let k = k0; k <= k1; k++) {
      const key = this.key(i, k);
      let l = this.grid.get(key);
      if (!l) this.grid.set(key, l = []);
      l.push(o);
    }
    return o;
  }
  /** Obstacles whose cells touch a circle of radius `rad` around (x, z). May contain duplicates-free list. */
  near(x: number, z: number, rad: number, out: Obstacle[] = []): Obstacle[] {
    out.length = 0;
    const i0 = Math.floor((x - rad) / CELL), i1 = Math.floor((x + rad) / CELL), k0 = Math.floor((z - rad) / CELL), k1 = Math.floor((z + rad) / CELL);
    for (let i = i0; i <= i1; i++) for (let k = k0; k <= k1; k++) {
      const l = this.grid.get(this.key(i, k));
      if (l) for (const o of l) if (!out.includes(o)) out.push(o);
    }
    return out;
  }

  // ---------- Forest ----------
  private buildClearings(): void {
    const T = this.terrain, d = this.def, C = this.clearings;
    for (const k of this.kickers) for (let dz = -k.len / 2 - 12; dz <= k.len / 2 + 18; dz += 4) C.push({ x: k.x, z: k.z + dz, r: k.hw + 5 });
    for (const r of this.rails) for (let dz = -r.len / 2 - 6; dz <= r.len / 2 + 8; dz += 3) C.push({ x: r.x, z: r.z + dz, r: 5 });
    for (const p of this.pads) C.push({ x: p.x, z: p.z, r: p.r + 4 });
    C.push({ x: T.cx(d.secret.z) + d.secret.lx, z: d.secret.z, r: 9 });
    for (const p of d.props) {
      if (p.kind === 'bridge') for (let dx = -p.len / 2; dx <= p.len / 2; dx += 4) C.push({ x: T.cx(p.z) + p.lx + dx, z: p.z, r: 7 });
      if (p.kind === 'chairlift') for (let z = p.z0; z <= p.z1; z += 6) C.push({ x: T.cx(z) + p.lx, z, r: 7 });
      if (p.kind === 'sign' || p.kind === 'snowman') C.push({ x: T.cx(p.z) + p.lx, z: p.z, r: 4 });
      if (p.kind === 'penguins') C.push({ x: T.cx(p.z) + p.lx, z: p.z, r: p.r + 6 });
    }
    for (const f of T.forks) C.push({ x: T.cx(f.z0 + 18), z: f.z0 + 18, r: 5 });
    for (const b of this.boosts) C.push({ x: b.x, z: b.z, r: b.w / 2 + 4 });
    for (const m of this.movers) {
      const n = Math.ceil(Math.hypot(m.bx - m.ax, m.bz - m.az) / 4);
      for (let i = 0; i <= n; i++) C.push({ x: lerp(m.ax, m.bx, i / n), z: lerp(m.az, m.bz, i / n), r: m.r + 4 });
    }
    for (const ev of d.events) for (const z of ev.kind === 'power' ? this.boxRows(ev) : []) for (const b of this.boxSpots(z)) C.push({ x: b.x, z: b.z, r: 3.5 });
    for (const f of d.features) {
      if (f.kind === 'lake') C.push({ x: T.cx(f.z) + f.lx, z: f.z, r: f.r + 7 });
      if (f.kind === 'gully') for (let z = f.z0 - 16; z <= f.z1 + 16; z += 5) C.push({ x: T.cx(z) + f.lx, z, r: f.w + 11 });
      // Cliff landings: whatever line you take off the edge, the run-out is free of trees.
      if (f.kind === 'cliff') for (let z = f.z + 4; z <= f.z + 64; z += 5) for (let lx = f.lx0; lx <= f.lx1; lx += 6) C.push({ x: T.cx(z) + lx, z, r: 5 });
    }
    // Slalom gates and pickup lines get corridors so they are never buried in trees.
    for (const ev of d.events) for (const g of this.makeGates(ev)) C.push({ x: g.x, z: g.z, r: g.w / 2 + 5 });
    for (const spec of [...d.flakes, ...(d.coins ?? []), ...d.events.flatMap(e => e.pickups ?? [])]) for (const p of this.resolvePickups([spec], 'probe')) C.push({ x: p.x, z: p.z, r: 3.5 });
  }

  private cleared(x: number, z: number): boolean {
    const T = this.terrain, d = this.def, lx = x - T.cx(z);
    if (z < 26 && Math.abs(lx) < d.pisteW + 18) return true;
    if (z > d.length - 40 && Math.abs(lx) < d.pisteW + 30) return true;
    if (z > d.length + 60) return true;
    for (const c of this.clearings) if (Math.abs(c.z - z) < c.r && (c.x - x) ** 2 + (c.z - z) ** 2 < c.r * c.r) return true;
    return false;
  }

  private placeForest(): void {
    const T = this.terrain, d = this.def, rnd = makeRng(d.seed * 7 + 3);
    const startZ = d.trees.startZ ?? 40, glade = d.trees.glade ?? 0;
    const tree = (x: number, z: number, s: number, larch: boolean) => {
      this.trees.push({ x, y: T.heightAt(x, z), z, s, larch });
      this.addObstacle(x, z, 0.62 * s, 'tree');
    };
    const rock = (x: number, z: number, s: number) => {
      this.rocks.push({ x, y: T.heightAt(x, z), z, s, ry: rnd() * 6 });
      this.addObstacle(x, z, s * 0.85, 'rock');
    };
    const step = 3.4;
    for (let z = -70; z < d.length + 200; z += step) for (let lx0 = T.lx0 + 8; lx0 < T.lx1 - 8; lx0 += step) {
      const jx = T.cx(z) + lx0 + (rnd() - 0.5) * 3, jz = z + (rnd() - 0.5) * 3;
      const lx = jx - T.cx(jz), alx = Math.abs(lx), pd = T.pisteDist(jx, jz), inPiste = pd < 1.5;
      const r1 = rnd(), r2 = rnd(), r3 = rnd();
      const fk = T.forkAt(jz), chute = !!fk && Math.abs(lx - fk.chute) < fk.chuteW + 1.5;
      if (inPiste && (glade <= 0 || jz < 40 || jz > d.length - 60 || chute || fk)) continue;
      if (this.cleared(jx, jz)) continue;
      const tun = T.tunnelAt(jz);
      if (tun && alx < tun.f.w + 30) continue; // the cave's rock roof covers it
      const s = T.slopeAt(jx, jz);
      if (s > 0.95) continue;
      const alt = 0.25 + 0.75 * smooth((jz - startZ) / 160);
      const patch = Math.sin(jx * 0.045) * Math.sin(jz * 0.037) + Math.sin(jx * 0.013 + jz * 0.021);
      let p = alt * d.trees.density * (this.zoneAt(jz)?.trees ?? 1) * (patch > -0.3 ? 0.32 : 0.07);
      if (inPiste) p = glade * 0.05 * (alx < 5 ? 0.3 : 1) * Math.min(1, this.zoneAt(jz)?.trees ?? 1);
      else if (fk && fk.ridgeW > 0 && Math.abs(lx - fk.ridge) < fk.ridgeW) p = 0.4 * fk.f; // the ridge between the lanes is thick forest
      // A clear margin right at the edge, then a dense wall of pines: the run reads as a corridor that streams past.
      else if (pd < 3.5) p *= 0.25;
      else if (pd < 11) p = Math.max(p, 0.22 * alt * Math.min(1.2, d.trees.density) * (this.zoneAt(jz)?.trees ?? 1));
      if (alx > T.wallW(jz) + 50) p *= 0.4;
      if (r1 < p) tree(jx, jz, 0.75 + r2 * 0.65, r3 < 0.03);
      else if (!inPiste && r2 < 0.005 + (1 - alt) * 0.012) rock(jx, jz, 1 + r3 * 2);
    }
    for (const [lx, z, n] of d.trees.islands) for (let i = 0; i < n; i++) {
      const tz = z + (rnd() - 0.5) * 9;
      const tx = T.cx(tz) + lx + (rnd() - 0.5) * 7;
      if (!this.cleared(tx, tz)) tree(tx, tz, 0.8 + rnd() * 0.3, false);
    }
    for (const [lx, z, s] of d.rocks) rock(T.cx(z) + lx, z, s);
    // Fork chutes are lined with rocks: tight, and close calls everywhere.
    for (const f of T.forks) for (let z = f.z0 + 50; z < f.z1 - 45; z += 6.5) {
      const fk = T.forkAt(z);
      if (!fk || fk.f < 0.8) continue;
      for (const sd of [-1, 1]) if (rnd() < 0.55) {
        const x = T.cx(z) + fk.chute + sd * (fk.chuteW + 1.6 + rnd() * 1.6);
        if (!this.cleared(x, z)) rock(x, z + (rnd() - 0.5) * 3, 0.7 + rnd() * 0.8);
      }
    }
    for (const f of d.features) if (f.kind === 'cliff') for (let lx = f.lx0 + 4; lx < f.lx1 - 2; lx += 10) rock(T.cx(f.z) + lx + rnd() * 4, f.z + 5 + rnd() * 2, 1.2 + rnd() * 1.4);
  }

  // ---------- Pickups ----------
  /**
   * Turn pickup specs into world positions. `flight`, when given, supplies the real jump path off a
   * kicker so lip arcs hang where a skier actually flies.
   */
  resolvePickups(specs: PickupSpec[], prefix: string, flight?: (k: Kicker) => { x: number; y: number; z: number }[]): Pickup[] {
    const T = this.terrain, out: Pickup[] = [];
    const add = (x: number, y: number, z: number) => out.push({ x, y, z, got: false, key: prefix + ':' + Math.round(x) + ',' + Math.round(z) });
    for (const s of specs) {
      if (s.kind === 'line') for (let i = 0; i < s.n; i++) {
        const t = s.n === 1 ? 0 : i / (s.n - 1), z = lerp(s.z0, s.z1, t), x = T.cx(z) + lerp(s.lx0, s.lx1, t);
        add(x, this.rideY(x, z) + (s.h ?? 1.3), z);
      } else if (s.kind === 'arc') {
        const kx = T.cx(s.z0) + s.lx;
        const k = s.base === 'lip' && flight ? this.kickers.find(q => Math.abs(q.x - kx) < q.hw + 3 && Math.abs(q.z + q.len / 2 - s.z0) < 14) : undefined;
        const path = k ? flight!(k) : [];
        if (path.length > 8) {
          for (let i = 0; i < s.n; i++) {
            const p = path[Math.floor((0.12 + (0.76 * (i + 0.5)) / s.n) * (path.length - 1))];
            add(p.x, p.y + 1.0, p.z);
          }
          continue;
        }
        const xs = T.cx(s.z0) + s.lx, ys = s.base === 'lip' ? this.rideY(xs, s.z0 - 0.2) : T.heightAt(xs, s.z0);
        for (let i = 0; i < s.n; i++) {
          const t = (i + 0.5) / s.n, z = lerp(s.z0, s.z1, t), x = T.cx(z) + s.lx;
          const base = s.base === 'lip' ? lerp(ys, T.heightAt(x, s.z1), t * t) : T.heightAt(x, z);
          add(x, Math.max(base + s.peak * 4 * t * (1 - t), T.heightAt(x, z)) + 1.4, z);
        }
      } else if (s.kind === 'point') {
        const x = T.cx(s.z) + s.lx;
        add(x, T.heightAt(x, s.z) + (s.h ?? 1.3), s.z);
      } else if (s.kind === 'rails') {
        for (const r of this.rails) add(r.x, (r.y0 + r.y1) / 2 + 1.3, r.z);
      }
    }
    return out;
  }

  /** Coins down the groomed lane of every fork. */
  forkCoins(prefix: string): Pickup[] {
    const T = this.terrain, out: Pickup[] = [];
    for (const f of T.forks) for (let z = f.z0 + 55; z < f.z1 - 50; z += 9) {
      const fk = T.forkAt(z);
      if (!fk || fk.f < 0.8) continue;
      const x = T.cx(z) + fk.groom + Math.sin(z * 0.05) * fk.groomW * 0.35;
      out.push({ x, y: this.rideY(x, z) + 1.2, z, got: false, key: `${prefix}:coin:${Math.round(x)},${Math.round(z)}` });
    }
    return out;
  }

  /** Rows of item boxes in a power race: the event's own, or one every ~170 m clear of the start and finish. */
  boxRows(ev: EventDef): number[] {
    if (ev.boxes?.length) return ev.boxes;
    const L = this.def.length, n = Math.max(2, Math.round((L - 260) / 330)), out: number[] = [];
    for (let i = 0; i < n; i++) out.push(Math.round(110 + ((L - 260) * i) / Math.max(1, n - 1)));
    return out;
  }

  /** Where the boxes of one row sit: spread across the piste, or across both lanes of a fork. */
  boxSpots(z: number): { x: number; z: number }[] {
    const T = this.terrain, fk = T.forkAt(z), c = T.cx(z), out: { x: number; z: number }[] = [];
    if (fk && fk.f > 0.3) {
      for (const lx of [fk.groom - fk.groomW * 0.4, fk.groom + fk.groomW * 0.4, fk.chute]) out.push({ x: c + lx, z });
    } else {
      const w = Math.min(this.def.pisteW * 0.62, 16);
      for (let i = 0; i < 5; i++) out.push({ x: c + lerp(-w, w, i / 4), z });
    }
    return out;
  }

  makeGates(ev: EventDef): Gate[] {
    const s = ev.slalom;
    if (!s) return [];
    const out: Gate[] = [];
    for (let i = 0, z = s.z0; z <= s.z1; i++, z += s.spacing) {
      const side = i % 2 ? 1 : -1, lx = side * s.amp * (0.75 + 0.25 * Math.sin(i * 1.7));
      out.push({ i, x: this.terrain.cx(z) + lx, z, w: s.width ?? 7, color: i % 2 ? 'blue' : 'red', passed: false, missed: false });
    }
    return out;
  }

  /** True if a point is inside a gap zone (lx measured from the centreline). */
  inZone(zone: { z0: number; z1: number; lx0: number; lx1: number }, x: number, z: number): boolean {
    if (z < zone.z0 || z > zone.z1) return false;
    const lx = x - this.terrain.cx(z);
    return lx >= zone.lx0 && lx <= zone.lx1;
  }

  /** Distance to the nearest rail along x for an airborne skier at (x, y, z), or null. */
  railUnder(x: number, y: number, z: number, reach: number): Rail | null {
    for (const r of this.rails) {
      if (Math.abs(x - r.x) > reach || Math.abs(z - r.z) > r.len / 2 - 0.4) continue;
      const ry = lerp(r.y0, r.y1, clamp((z - r.z + r.len / 2) / r.len, 0, 1));
      if (y - ry < 0.7 && y - ry > -1.2) return r;
    }
    return null;
  }

  railY(r: Rail, z: number): number { return lerp(r.y0, r.y1, clamp((z - r.z + r.len / 2) / r.len, 0, 1)); }
}
