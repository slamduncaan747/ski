import * as THREE from 'three';
import { clamp, fbm, makeRng, smooth } from '../core/math';
import type { SideStyle } from '../track/def';
import { F_GAP, LIP_H, type Track } from '../track/track';
import type { Library } from './assets';
import { Instancer } from './instancer';
import type { Look } from './themes';
import { powder } from './textures';

interface Near { i: number; dist: number; d: number }

/**
 * The world around the track: a heightfield shaped by each stretch's side style (gentle banks, canyon
 * walls, a ridge falling away, a gorge under a bridge), coloured snow and rock, then scattered with the
 * world's trees, rocks and set dressing, and ringed by far peaks or mesas.
 */
export class Land {
  readonly group = new THREE.Group();
  private cell = 24;
  private grid = new Map<string, number[]>();
  readonly x0: number; readonly z0: number; readonly x1: number; readonly z1: number;

  constructor(readonly track: Track, readonly look: Look, lib: Library, phone: boolean) {
    const t = track;
    let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
    for (let i = 0; i < t.n; i++) {
      x0 = Math.min(x0, t.cx[i]); x1 = Math.max(x1, t.cx[i]); z0 = Math.min(z0, t.cz[i]); z1 = Math.max(z1, t.cz[i]);
      const k = Math.floor(t.cx[i] / this.cell) + ',' + Math.floor(t.cz[i] / this.cell);
      let a = this.grid.get(k);
      if (!a) this.grid.set(k, (a = []));
      a.push(i);
    }
    const M = 260;
    this.x0 = x0 - M; this.x1 = x1 + M; this.z0 = z0 - M; this.z1 = z1 + M;
    this.group.add(this.terrain(phone ? 7 : 5.5));
    this.group.add(this.scatter(lib, phone));
    this.group.add(this.backdrop(lib));
  }

  /** Nearest track samples from distinct stretches (spiral levels count separately). */
  near(x: number, z: number, R = 150): Near[] {
    const t = this.track, c = this.cell, out: Near[] = [];
    const cx = Math.floor(x / c), cz = Math.floor(z / c), r = Math.ceil(R / c);
    const best: { i: number; d2: number }[] = [];
    for (let a = -r; a <= r; a++) for (let b = -r; b <= r; b++) {
      const list = this.grid.get((cx + a) + ',' + (cz + b));
      if (!list) continue;
      for (const i of list) {
        const d2 = (t.cx[i] - x) ** 2 + (t.cz[i] - z) ** 2;
        if (d2 > R * R) continue;
        const sameStretch = best.find(q => Math.abs(q.i - i) < 70);
        if (sameStretch) { if (d2 < sameStretch.d2) { sameStretch.i = i; sameStretch.d2 = d2; } } else best.push({ i, d2 });
      }
    }
    for (const q of best) {
      const i = q.i;
      // Lateral offset along the flat right vector, and the distance from the centreline.
      const rx = -t.tz[i], rz = t.tx[i], rl = Math.hypot(rx, rz) || 1;
      const d = ((x - t.cx[i]) * rx + (z - t.cz[i]) * rz) / rl;
      out.push({ i, dist: Math.sqrt(q.d2), d });
    }
    out.sort((a, b) => a.dist - b.dist);
    return out;
  }

  private rise(style: SideStyle, dd: number, side: number, wall: boolean): number {
    let st = style;
    if (st === 'cliffL') st = side < 0 ? 'canyon' : 'ridge';
    if (st === 'cliffR') st = side > 0 ? 'canyon' : 'ridge';
    if (!wall && st !== 'canyon' && st !== 'cave') st = 'ridge';
    switch (st) {
      case 'canyon': case 'cave': return 30 * smooth(dd / 15) + 0.4 * dd;
      case 'ridge': return -Math.min(80, 0.6 * dd + 0.01 * dd * dd) + 0.3 * Math.max(0, dd - 130);
      case 'open': return Math.max(-45, -2 - 1.6 * dd) + 0.35 * Math.max(0, dd - 70);
      default: return 7 * smooth(dd / 26) + 0.14 * dd;
    }
  }

  private coarseMap: Int32Array | null = null;
  private coarseCell = 30;

  /** Nearest sample for points beyond the fine search (far terrain), from a coarse precomputed map. */
  private coarse(x: number, z: number): number {
    const t = this.track, c = this.coarseCell;
    const nx = Math.ceil((this.x1 - this.x0) / c) + 1, nz = Math.ceil((this.z1 - this.z0) / c) + 1;
    if (!this.coarseMap) {
      const m = this.coarseMap = new Int32Array(nx * nz);
      for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
        const px = this.x0 + i * c, pz = this.z0 + j * c;
        let best = 0, bd = Infinity;
        for (let k = 0; k < t.n; k += 2) { const d2 = (t.cx[k] - px) ** 2 + (t.cz[k] - pz) ** 2; if (d2 < bd) { bd = d2; best = k; } }
        m[j * nx + i] = best;
      }
    }
    const i = clamp(Math.round((x - this.x0) / c), 0, nx - 1), j = clamp(Math.round((z - this.z0) / c), 0, nz - 1);
    return this.coarseMap[j * nx + i];
  }

  /** Terrain height at (x, z) and how far it is outside the nearest track edge. */
  height(x: number, z: number): { h: number; dd: number; style: SideStyle; gap: boolean } {
    const t = this.track;
    let ns = this.near(x, z);
    if (!ns.length) {
      const i = this.coarse(x, z), rx = -t.tz[i], rz = t.tx[i], rl = Math.hypot(rx, rz) || 1;
      ns = [{ i, dist: Math.hypot(x - t.cx[i], z - t.cz[i]), d: ((x - t.cx[i]) * rx + (z - t.cz[i]) * rz) / rl }];
    }
    let wsum = 0, hsum = 0, under = Infinity, gapH = Infinity, bestDd = Infinity, style: SideStyle = 'hill', gap = false;
    for (const n of ns) {
      const i = n.i, hw = t.hw[i], side = Math.sign(n.d) || 1;
      const along = Math.sqrt(Math.max(0, n.dist * n.dist - n.d * n.d));
      // Past the ends of the track, measure plain distance.
      const dd = (i <= 0 || i >= t.n - 1) && along > 2 ? n.dist - hw : Math.abs(n.d) - hw;
      const wall = (side < 0 ? t.wallL : t.wallR)[i] === 1;
      const ry = t.ry[i];
      const isGap = (t.flags[i] & F_GAP) !== 0 || (t.flags[Math.min(t.n - 1, i + 2)] & F_GAP) !== 0 || (t.flags[Math.max(0, i - 2)] & F_GAP) !== 0;
      if (dd < 0) under = Math.min(under, t.cy[i] + ry * n.d - 1.6);
      else {
        const edge = t.cy[i] + ry * side * hw + (wall ? LIP_H - 0.6 : -0.8);
        // Blend side styles over neighbouring samples so canyons don't start like a cliff.
        let r = 0, ws = 0;
        for (let k = -12; k <= 12; k += 4) {
          const j = clamp(i + k, 0, t.n - 1), w = 1 - Math.abs(k) / 16;
          r += this.rise(t.sideAt(j), dd, side, wall) * w; ws += w;
        }
        const hc = edge + r / ws + fbm(x / 70, z / 70, 3, 5) * 5 * smooth(dd / 30) + fbm(x / 340, z / 340, 3, 9) * 60 * smooth((dd - 90) / 240);
        const w = 1 / ((dd + 3) * (dd + 3));
        wsum += w; hsum += w * hc;
      }
      if (isGap && dd < 48) gapH = Math.min(gapH, t.by[i] - 28 * smooth(1 - Math.max(0, dd) / 48));
      if (dd < bestDd) { bestDd = dd; style = t.sideAt(i); gap = isGap && dd < 48; }
    }
    const h = Math.min(wsum > 0 ? hsum / wsum : under, under, gapH);
    return { h, dd: bestDd, style, gap };
  }

  private terrain(res: number): THREE.Mesh {
    const nx = Math.ceil((this.x1 - this.x0) / res) + 1, nz = Math.ceil((this.z1 - this.z0) / res) + 1;
    const pos = new Float32Array(nx * nz * 3), uv = new Float32Array(nx * nz * 2), col = new Float32Array(nx * nz * 3);
    const H = new Float32Array(nx * nz);
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
      const x = this.x0 + i * res, z = this.z0 + j * res, k = j * nx + i;
      const h = this.height(x, z).h;
      H[k] = h;
      pos[k * 3] = x; pos[k * 3 + 1] = h; pos[k * 3 + 2] = z;
      uv[k * 2] = x / 18; uv[k * 2 + 1] = z / 18;
    }
    const idx: number[] = [];
    for (let j = 0; j < nz - 1; j++) for (let i = 0; i < nx - 1; i++) {
      const a = j * nx + i, b = a + 1, c = a + nx, d = c + 1;
      idx.push(a, c, b, b, c, d);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    g.setIndex(idx);
    g.computeVertexNormals();
    const nrm = g.attributes.normal as THREE.BufferAttribute;
    const L = this.look.land, snow = new THREE.Color(L.snow), rock = new THREE.Color(L.rock), rock2 = new THREE.Color(L.rock2), c = new THREE.Color();
    for (let k = 0; k < nx * nz; k++) {
      const ny = nrm.getY(k), y = H[k];
      const steep = smooth((0.86 - ny) / 0.18);
      const band = L.band ? (Math.sin(y * 0.45) * 0.5 + 0.5) : fbm(pos[k * 3] / 30, pos[k * 3 + 2] / 30, 2, 3) * 0.5 + 0.5;
      c.copy(rock).lerp(rock2, band);
      c.lerp(snow, 1 - steep);
      col[k * 3] = c.r; col[k * 3 + 1] = c.g; col[k * 3 + 2] = c.b;
    }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ map: powder(), vertexColors: true, roughness: 0.92, metalness: 0 }));
    m.receiveShadow = true;
    m.name = 'terrain';
    return m;
  }

  private pick(w: Record<string, number>, r: number): string {
    const keys = Object.keys(w), tot = keys.reduce((a, k) => a + w[k], 0);
    let x = r * tot;
    for (const k of keys) { x -= w[k]; if (x <= 0) return k; }
    return keys[keys.length - 1];
  }

  private scatter(lib: Library, phone: boolean): THREE.Group {
    const t = this.track, L = this.look, rnd = makeRng(t.def.id.length * 977 + 13), inst = new Instancer(lib);
    const step = phone ? 11 : 9;
    for (let z = this.z0; z < this.z1; z += step) for (let x = this.x0; x < this.x1; x += step) {
      const px = x + (rnd() - 0.5) * step * 0.9, pz = z + (rnd() - 0.5) * step * 0.9;
      const r = rnd();
      const hh = this.height(px, pz);
      if (hh.gap || hh.dd < 3.2) continue;
      const dd = hh.dd;
      const p = L.floraDensity * (dd < 10 ? 0.4 : dd < 55 ? 0.6 : dd < 140 ? 0.2 : 0.035) * (phone ? 0.7 : 1);
      if (r < p) {
        const name = dd > 70 && L.flora.pine_c ? 'pine_c' : this.pick(L.flora, rnd());
        const s = 0.75 + rnd() * 0.6;
        inst.put(name, px, hh.h - 0.2, pz, rnd() * Math.PI * 2, s);
      } else if (r < p + 0.04 && dd < 80) {
        inst.put(this.pick(L.rocks, rnd()), px, hh.h - 0.3, pz, rnd() * Math.PI * 2, 0.6 + rnd() * 1.1);
      }
    }
    // Track-side dressing per world.
    const id = t.def.theme;
    for (let s = 30; s < t.finishS; s += id === 'summit' ? 14 : 9) {
      const i = t.idx(s);
      if (t.flags[i] & F_GAP) continue;
      for (const side of [-1, 1]) {
        const hw = t.hw[i];
        if (id === 'summit') {
          const p = t.point(s, side * (hw + 0.6), 0);
          inst.put('lantern', p.x, p.y - 0.2, p.z, t.heading(s) + (side < 0 ? 0 : Math.PI), 1);
        } else if (id === 'cavern' && rnd() < 0.55) {
          const p = t.point(s + rnd() * 6, side * (hw + 2 + rnd() * 3), 0);
          inst.put(rnd() < 0.5 ? 'crystal_a' : 'crystal_b', p.x, p.y - 0.4, p.z, rnd() * 6, 0.8 + rnd() * 0.9);
        } else if (id === 'pines' && rnd() < 0.05) {
          const p = t.point(s, side * (hw + 4 + rnd() * 3), 0);
          inst.put('snowman', p.x, p.y, p.z, t.heading(s) + Math.PI, 1);
        }
      }
    }
    // Crowds at the start and finish.
    const fans = ['fan_a', 'fan_b', 'fan_c', 'fan_d'];
    for (const s0 of [4, t.finishS - 40]) {
      for (let s = s0; s < s0 + 40; s += 2.4) {
        const i = t.idx(s);
        for (const side of [-1, 1]) {
          for (let row = 0; row < 2; row++) {
            if (rnd() < 0.4) continue;
            const p = t.point(s + rnd(), side * (t.hw[i] + 2.2 + row * 1.6 + rnd() * 0.5), 0);
            const hh = this.height(p.x, p.z);
            inst.put(fans[(rnd() * 4) | 0], p.x, Math.max(hh.h, p.y) + row * 0.5, p.z, t.heading(s) + (side < 0 ? -Math.PI / 2 : Math.PI / 2) + (rnd() - 0.5), 1);
          }
        }
        if (Math.round(s) % 18 === 0) {
          const side = rnd() < 0.5 ? -1 : 1, p = t.point(s, side * (t.hw[i] + 9), 0);
          inst.put(rnd() < 0.5 ? 'tent_red' : 'tent_blue', p.x, p.y, p.z, t.heading(s), 1);
        }
      }
    }
    // Divider islands.
    for (const dv of t.dividers) {
      for (let s = dv.s0 + 8; s < dv.s1 - 5; s += dv.kind === 'chalet' ? 20 : 5) {
        const mid = (dv.d0 + dv.d1) / 2;
        const p = t.point(s, mid + (rnd() - 0.5) * (dv.d1 - dv.d0) * 0.4, 0);
        const model = dv.kind === 'trees' ? this.pick(L.flora, rnd()) : dv.kind === 'rocks' ? this.pick(L.rocks, rnd())
          : dv.kind === 'ice' ? (rnd() < 0.6 ? 'crystal_big' : 'stalagmite') : dv.kind === 'hoodoo' ? 'hoodoo_a' : 'chalet';
        const sc = dv.kind === 'trees' ? 0.8 + rnd() * 0.3 : dv.kind === 'ice' ? 0.7 : dv.kind === 'hoodoo' ? 0.55 : 1;
        inst.put(model, p.x, p.y - 0.2, p.z, rnd() * 6, sc);
      }
    }
    return inst.build({ shadows: true });
  }

  private backdrop(lib: Library): THREE.Object3D {
    const g = new THREE.Group();
    const cx = (this.x0 + this.x1) / 2, cz = (this.z0 + this.z1) / 2;
    const R = Math.max(this.x1 - this.x0, this.z1 - this.z0) / 2 + 500;
    const y0 = this.track.cy[this.track.n - 1];
    const rnd = makeRng(77);
    if (this.look.backdrop === 'mesas') {
      const inst = new Instancer(lib);
      for (let k = 0; k < 26; k++) {
        const a = k / 26 * Math.PI * 2 + rnd() * 0.2, r = R + rnd() * 400;
        inst.put('mesa', cx + Math.cos(a) * r, y0 - 40, cz + Math.sin(a) * r, rnd() * 6, 5 + rnd() * 5, undefined, 4 + rnd() * 8);
      }
      g.add(inst.build());
      return g;
    }
    // Far peaks: noisy cones, rock with snow caps.
    const L = this.look.land;
    const geo: THREE.BufferGeometry[] = [];
    for (let k = 0; k < 30; k++) {
      const a = k / 30 * Math.PI * 2 + rnd() * 0.15, r = R + rnd() * 600;
      const h = 380 + rnd() * 520, w = 300 + rnd() * 320;
      const cone = new THREE.ConeGeometry(w, h, 9, 5);
      const p = cone.attributes.position as THREE.BufferAttribute;
      const col = new Float32Array(p.count * 3);
      const snow = new THREE.Color(L.snow), rock = new THREE.Color(L.rock2), c = new THREE.Color();
      for (let v = 0; v < p.count; v++) {
        const y = p.getY(v) + h / 2, f = y / h;
        const jit = 1 + (Math.sin(v * 12.9898 + k) * 0.5) * 0.22;
        if (f > 0.02 && f < 0.98) { p.setX(v, p.getX(v) * jit); p.setZ(v, p.getZ(v) * jit); }
        c.copy(rock).lerp(snow, smooth((f - 0.45 + Math.sin(v * 3.1) * 0.08) / 0.12));
        col[v * 3] = c.r; col[v * 3 + 1] = c.g; col[v * 3 + 2] = c.b;
      }
      cone.setAttribute('color', new THREE.BufferAttribute(col, 3));
      cone.translate(cx + Math.cos(a) * r, y0 - 120 + h / 2, cz + Math.sin(a) * r);
      geo.push(cone.toNonIndexed());
    }
    const merged = mergeAll(geo);
    merged.computeVertexNormals();
    const m = new THREE.Mesh(merged, new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.95, fog: true }));
    g.add(m);
    return g;
  }
}

function mergeAll(gs: THREE.BufferGeometry[]): THREE.BufferGeometry {
  let n = 0;
  for (const g of gs) n += g.attributes.position.count;
  const pos = new Float32Array(n * 3), col = new Float32Array(n * 3);
  let o = 0;
  for (const g of gs) {
    pos.set(g.attributes.position.array as Float32Array, o * 3);
    col.set(g.attributes.color.array as Float32Array, o * 3);
    o += g.attributes.position.count;
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  out.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return out;
}
