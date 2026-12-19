import * as THREE from 'three';
import { DS, F_GAP, F_ICE, F_KICK, type Track } from '../track/track';
import type { Library } from './assets';
import { Instancer } from './instancer';
import type { Look } from './themes';
import { arrows, checker, corduroy, fence } from './textures';

const tmp = { x: 0, y: 0, z: 0 };

/** Matrix placing a model on the track: X across (to the skier's left), Y banked up, Z down the track. */
export function trackFrame(t: Track, s: number, d: number, h: number, scale = 1, flip = false): THREE.Matrix4 {
  const i = t.idx(s);
  const p = t.point(s, d, h);
  const X = new THREE.Vector3(-t.rx[i], -t.ry[i], -t.rz[i]), Y = new THREE.Vector3(t.ux[i], t.uy[i], t.uz[i]), Z = new THREE.Vector3(t.tx[i], t.ty[i], t.tz[i]);
  if (flip) { X.negate(); Z.negate(); }
  const m = new THREE.Matrix4().makeBasis(X.multiplyScalar(scale), Y.multiplyScalar(scale), Z.multiplyScalar(scale));
  m.setPosition(p.x, p.y, p.z);
  return m;
}

/** Lateral offsets across one row of the ribbon: dense at the edges (lip, dye line), sparse inside. */
function crossOffsets(hw: number): number[] {
  const e = [0, 0.5, 1.2, 1.8, 2.0, 2.35, 4.0];
  const inner = [-0.5, 0, 0.5].map(f => f * (hw - 4.2));
  return [...e.map(v => -hw + v), ...inner, ...e.map(v => hw - v).reverse()];
}

/**
 * The track itself: groomed ribbon (with slab sides and underside for bridges and spirals), walls in the
 * world's style, tunnels, dash pads, start and finish, lip boards and hairpin signs.
 */
export class TrackView {
  readonly group = new THREE.Group();
  private padTex: THREE.Texture;

  constructor(readonly track: Track, readonly look: Look, lib: Library) {
    this.group.add(this.ribbon());
    this.group.add(this.slab());
    const f = this.fences();
    if (f) this.group.add(f);
    for (const tu of track.tunnels) this.group.add(this.tunnel(tu.s0, tu.s1, tu.kind));
    this.padTex = arrows();
    this.group.add(this.pads());
    this.group.add(this.lines());
    const inst = new Instancer(lib);
    this.props(inst);
    this.group.add(inst.build({ shadows: true, double: new Set(['sign_chevron']) }));
  }

  update(dt: number): void { this.padTex.offset.y -= dt * 2.4; }

  /** Sample rows to draw: every other metre, but every metre around lips and gaps. */
  private rows(): number[] {
    const t = this.track, out: number[] = [];
    for (let i = 0; i < t.n; i++) {
      const sharp = ((t.flags[i] | t.flags[Math.max(0, i - 1)] | t.flags[Math.min(t.n - 1, i + 1)]) & (F_GAP | 2)) !== 0;
      if (i % 2 === 0 || sharp || i === t.n - 1) out.push(i);
    }
    return out;
  }

  private ribbon(): THREE.Mesh {
    const t = this.track, L = this.look.track;
    const C = crossOffsets(10).length;
    const pos: number[] = [], col: number[] = [], uv: number[] = [], idx: number[] = [];
    const snow = new THREE.Color(L.snow), line = new THREE.Color(L.line), ice = new THREE.Color(L.ice), lip = new THREE.Color(this.look.land.snow);
    const kick = new THREE.Color(L.snow).multiply(new THREE.Color(0xe6eeff));
    const c = new THREE.Color();
    const rows = this.rows();
    rows.forEach((i, r) => {
      const s = i * DS, hw = t.hw[i], fl = t.flags[i];
      const offs = crossOffsets(hw);
      for (let k = 0; k < C; k++) {
        const d = offs[k], fromEdge = hw - Math.abs(d);
        t.point(s, d, 0, tmp);
        pos.push(tmp.x, tmp.y, tmp.z);
        if (fromEdge < 1.85 && (d < 0 ? t.wallL[i] : t.wallR[i])) c.copy(lip);
        else if (fromEdge >= 1.95 && fromEdge <= 2.4) c.copy(line);
        else if (fl & F_ICE) c.copy(ice);
        else if (fl & F_KICK) c.copy(kick);
        else c.copy(snow);
        col.push(c.r, c.g, c.b);
        uv.push(d / 3, s / 3);
      }
      const j = rows[r + 1];
      if (j !== undefined) {
        let gap = false;
        for (let q = i; q <= j; q++) if (t.flags[q] & F_GAP) gap = true;
        if (!gap) {
          const a = r * C, b = (r + 1) * C;
          for (let k = 0; k < C - 1; k++) idx.push(a + k, b + k, a + k + 1, a + k + 1, b + k, b + k + 1);
        }
      }
    });
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx);
    g.computeVertexNormals();
    const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ map: corduroy(), vertexColors: true, roughness: 0.78, metalness: 0 }));
    m.receiveShadow = true;
    m.name = 'ribbon';
    return m;
  }

  /** Sides and underside, so the track reads as a solid slab on bridges, kickers and spiral levels. */
  private slab(): THREE.Mesh {
    const t = this.track, depth = 2.8;
    const pos: number[] = [], idx: number[] = [], col: number[] = [];
    const top = new THREE.Color(this.look.land.snow), bot = new THREE.Color(this.look.land.snow).multiplyScalar(0.62);
    for (let i = 0; i < t.n; i++) {
      const s = i * DS, hw = t.hw[i];
      t.point(s, -hw, 0, tmp); pos.push(tmp.x, tmp.y, tmp.z); col.push(top.r, top.g, top.b);
      pos.push(tmp.x, tmp.y - depth, tmp.z); col.push(bot.r, bot.g, bot.b);
      t.point(s, hw, 0, tmp); pos.push(tmp.x, tmp.y - depth, tmp.z); col.push(bot.r, bot.g, bot.b);
      pos.push(tmp.x, tmp.y, tmp.z); col.push(top.r, top.g, top.b);
      if (i < t.n - 1 && !((t.flags[i] | t.flags[i + 1]) & F_GAP)) {
        const a = i * 4, b = a + 4;
        for (let k = 0; k < 3; k++) idx.push(a + k, a + k + 1, b + k, a + k + 1, b + k + 1, b + k);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, side: THREE.DoubleSide }));
    m.receiveShadow = true;
    return m;
  }

  private fences(): THREE.Group | null {
    const t = this.track, kind = this.look.track.fence;
    const H = kind === 'ice' ? 1.7 : kind === 'rope' ? 1.1 : 1.25;
    const g = new THREE.Group();
    const map = fence(kind);
    const mat = new THREE.MeshStandardMaterial({
      map, transparent: kind === 'ice', opacity: kind === 'ice' ? 0.8 : 1, alphaTest: kind === 'ice' ? 0 : 0.4,
      side: THREE.DoubleSide, roughness: kind === 'ice' ? 0.2 : 0.8, depthWrite: kind !== 'ice',
      emissive: kind === 'ice' ? new THREE.Color(0x3a8fd0) : new THREE.Color(0), emissiveIntensity: 0.35,
    });
    for (const side of [-1, 1]) {
      const pos: number[] = [], uv: number[] = [], idx: number[] = [];
      const has = side < 0 ? t.wallL : t.wallR;
      for (let i = 0; i < t.n; i++) {
        const s = i * DS, hw = t.hw[i];
        t.point(s, side * (hw + 0.05), 0, tmp);
        pos.push(tmp.x, tmp.y - 0.3, tmp.z);
        pos.push(tmp.x + t.ux[i] * (H + 0.3), tmp.y + t.uy[i] * (H + 0.3) - 0.3, tmp.z + t.uz[i] * (H + 0.3));
        uv.push(s / 4, 0, s / 4, 1);
        if (i < t.n - 1 && has[i] && has[i + 1]) {
          const a = i * 2, b = a + 2;
          idx.push(a, b, a + 1, a + 1, b, b + 1);
        }
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
      geo.setIndex(idx);
      geo.computeVertexNormals();
      const m = new THREE.Mesh(geo, mat);
      m.castShadow = kind !== 'ice';
      g.add(m);
    }
    return g;
  }

  private tunnel(s0: number, s1: number, kind: string): THREE.Mesh {
    const t = this.track, seg = 14;
    const pos: number[] = [], col: number[] = [], idx: number[] = [];
    const cA = new THREE.Color(kind === 'wood' ? 0x7d4f32 : kind === 'ice' ? 0x8fd6ff : 0x6b5a50);
    const cB = new THREE.Color(kind === 'wood' ? 0x5e3a24 : kind === 'ice' ? 0x5fb4f0 : 0x4e4038);
    const roof = new THREE.Color(kind === 'wood' ? 0xb8413a : kind === 'ice' ? 0xcff0ff : 0x7a6a60);
    const rows = Math.max(2, Math.round((s1 - s0) / 1.5));
    const shells = [0, 1];
    const per = (seg + 1) * shells.length;
    for (let r = 0; r <= rows; r++) {
      const s = s0 + (s1 - s0) * r / rows, i = t.idx(s), hw = t.hw[i];
      for (const sh of shells) {
        const R = hw + 0.4 + sh * 0.7, H = (kind === 'ice' ? 8 : 6.2) + sh * 0.7;
        for (let k = 0; k <= seg; k++) {
          const a = Math.PI * k / seg;
          const n = kind === 'wood' ? 0 : Math.sin(s * 0.7 + k * 1.3) * 0.35;
          t.point(s, -Math.cos(a) * (R + n), Math.sin(a) * (H + n) - 0.3, tmp);
          pos.push(tmp.x, tmp.y, tmp.z);
          const c = sh ? roof : (kind === 'wood' ? (r % 2 ? cA : cB) : (k + r) % 3 ? cA : cB);
          col.push(c.r, c.g, c.b);
        }
      }
      if (r < rows) {
        for (let sh = 0; sh < shells.length; sh++) {
          const a = r * per + sh * (seg + 1), b = a + per;
          for (let k = 0; k < seg; k++) idx.push(a + k, b + k, a + k + 1, a + k + 1, b + k, b + k + 1);
        }
      }
    }
    // End rims joining inner and outer shells.
    for (const r of [0, rows]) {
      const a = r * per, b = a + seg + 1;
      for (let k = 0; k < seg; k++) idx.push(a + k, b + k, a + k + 1, a + k + 1, b + k, b + k + 1);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    const ice = kind === 'ice';
    const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({
      vertexColors: true, side: THREE.DoubleSide, roughness: ice ? 0.25 : 0.85, flatShading: kind !== 'wood',
      transparent: ice, opacity: ice ? 0.88 : 1, emissive: ice ? new THREE.Color(0x2a78c0) : new THREE.Color(0), emissiveIntensity: 0.4,
    }));
    m.castShadow = true; m.receiveShadow = true;
    return m;
  }

  private pads(): THREE.Group {
    const t = this.track, g = new THREE.Group();
    const mat = new THREE.MeshBasicMaterial({ map: this.padTex, transparent: true, depthWrite: false, toneMapped: false, polygonOffset: true, polygonOffsetFactor: -2 });
    for (const p of t.pads) {
      const pos: number[] = [], uv: number[] = [], idx: number[] = [];
      const rows = Math.max(2, Math.round(p.s1 - p.s0));
      for (let r = 0; r <= rows; r++) {
        const s = p.s0 + (p.s1 - p.s0) * r / rows;
        for (const [k, d] of [[0, p.d0], [1, p.d1]]) { t.point(s, d, 0.05, tmp); pos.push(tmp.x, tmp.y, tmp.z); uv.push(k, -(s - p.s0) / 3.2); }
        if (r < rows) { const a = r * 2; idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); }
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
      geo.setIndex(idx);
      g.add(new THREE.Mesh(geo, mat));
    }
    return g;
  }

  /** Start and finish lines. */
  private lines(): THREE.Group {
    const t = this.track, g = new THREE.Group(), map = checker();
    for (const s of [20, t.finishS]) {
      const hw = t.idx(s) >= 0 ? t.hw[t.idx(s)] : 10;
      const pos: number[] = [], uv: number[] = [];
      for (const [ds, v] of [[-0.8, 0], [0.8, 1]]) for (const [d, u] of [[-hw, 0], [hw, hw / 2]]) { t.point(s + ds, d, 0.04, tmp); pos.push(tmp.x, tmp.y, tmp.z); uv.push(u, v); }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
      geo.setIndex([0, 2, 1, 1, 2, 3]);
      const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ map, polygonOffset: true, polygonOffsetFactor: -2 }));
      g.add(m);
    }
    return g;
  }

  private props(inst: Instancer): void {
    const t = this.track;
    // Start and finish arches, kicker lip boards.
    inst.add('start_arch', trackFrame(t, 20, 0, 0, t.hw[t.idx(20)] + 0.6, true));
    inst.add('finish_arch', trackFrame(t, t.finishS, 0, 0, t.hw[t.idx(t.finishS)] + 0.6, true));
    for (const k of t.kicks) {
      const hw = t.hw[t.idx(k.s1)];
      const m = trackFrame(t, k.s1 - 0.1, 0, -0.05);
      m.multiply(new THREE.Matrix4().makeScale(hw, 1, 1));
      inst.add('kicker_board', m);
    }
    for (const z of t.zones) {
      if (z.s < 30) continue;
      inst.add('zone_arch', trackFrame(t, z.s, 0, 0, t.hw[t.idx(z.s)] + 0.6));
    }
    // Hairpin chevrons on the outside of every big turn, facing the skier.
    let i = 0;
    while (i < t.n) {
      if (Math.abs(t.kap[i]) < 0.022) { i++; continue; }
      let j = i, ang = 0;
      while (j < t.n && Math.abs(t.kap[j]) >= 0.022 && Math.sign(t.kap[j]) === Math.sign(t.kap[i])) { ang += t.kap[j] * DS; j++; }
      if (Math.abs(ang) > 1.1) {
        const right = ang < 0, outside = right ? -1 : 1;
        for (let s = i * DS + 6; s < j * DS - 4; s += 13) {
          const hw = t.hw[t.idx(s)];
          if ((outside < 0 ? t.wallL : t.wallR)[t.idx(s)] === 0) continue;
          const m = trackFrame(t, s, outside * (hw + 1.4), 0.4, 1.1, true);
          if (!right) m.multiply(new THREE.Matrix4().makeScale(-1, 1, 1));
          inst.add('sign_chevron', m);
        }
      }
      i = j;
    }
    // Flags lining the walls at turns and jumps.
    const cols = [0xe8383d, 0xffd43b, 0x2f7bff, 0x35c46a, 0xff8a1c].map(c => new THREE.Color(c));
    let n = 0;
    for (let s = 40; s < t.finishS; s += 22) {
      const i2 = t.idx(s);
      if (Math.abs(t.kap[i2]) < 0.012 && !(t.flags[i2] & F_KICK)) continue;
      for (const side of [-1, 1]) {
        if ((side < 0 ? t.wallL : t.wallR)[i2] === 0) continue;
        const p = t.point(s, side * (t.hw[i2] + 1.0), 0);
        inst.put('flag', p.x, p.y + 0.4, p.z, t.heading(s) + (side < 0 ? Math.PI / 2 : -Math.PI / 2), 1, cols[n++ % cols.length]);
      }
    }
    // Props written into the track definition.
    for (const p of t.props) {
      const m = trackFrame(t, p.s, p.d, 0, p.scale);
      m.multiply(new THREE.Matrix4().makeRotationY(p.rot));
      inst.add(p.model, m);
    }
  }
}
