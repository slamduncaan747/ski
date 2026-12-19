import { clamp, smooth } from '../core/math';
import type { Feat, SideStyle, TrackDef, Walls } from './def';

/** Sample spacing along the centreline (m). */
export const DS = 1;
/** Raised lip at walled edges: height and width (m). */
export const LIP_H = 0.9;
export const LIP_W = 1.8;
/** Most a turn banks (rad). */
const MAX_BANK = 0.62;

export const F_GAP = 1, F_LIP = 2, F_ICE = 4, F_TUNNEL = 8, F_KICK = 16;
const SIDES: SideStyle[] = ['hill', 'canyon', 'ridge', 'cliffL', 'cliffR', 'cave', 'open'];

export interface Box { s: number; d: number }
export interface Pad { s0: number; s1: number; d0: number; d1: number }
export interface Divider { s0: number; s1: number; d0: number; d1: number; kind: string }
export interface Tunnel { s0: number; s1: number; kind: string }
export interface Zone { s: number; name: string }
export interface Prop { s: number; d: number; model: string; rot: number; scale: number }
export interface Kick { s0: number; s1: number; h: number; gap: number }

/** Result of a ground query (reused; read it before the next query). */
export class Hit {
  i = 0; t = 0; s = 0;
  /** Lateral offset (m), + is right. */
  d = 0;
  /** Height above the surface along its normal (negative: below). */
  h = 0;
  hw = 8;
  ground = true;
  wallL = true; wallR = true;
  ice = false;
  /** Surface point under the query. */
  px = 0; py = 0; pz = 0;
  /** Surface normal (lip slopes included). */
  nx = 0; ny = 1; nz = 0;
  /** Track frame: tangent (downhill along the track), banked right, banked up. */
  tx = 0; ty = 0; tz = 1;
  rx = -1; ry = 0; rz = 0;
  ux = 0; uy = 1; uz = 0;
}

/**
 * A track built from its definition: a centreline sampled every metre with a banked frame, half width,
 * walls and features. Everything that skis on it asks `query` where the snow is, starting from the index
 * it was at last frame, so tracks may cross over themselves (spirals, bridges).
 */
export class Track {
  readonly def: TrackDef;
  readonly n: number;
  readonly cx: Float32Array; readonly cy: Float32Array; readonly cz: Float32Array;
  readonly tx: Float32Array; readonly ty: Float32Array; readonly tz: Float32Array;
  readonly rx: Float32Array; readonly ry: Float32Array; readonly rz: Float32Array;
  readonly ux: Float32Array; readonly uy: Float32Array; readonly uz: Float32Array;
  readonly hw: Float32Array;
  readonly kap: Float32Array;
  readonly bank: Float32Array;
  /** Base height before jumps and rollers (terrain follows it). */
  readonly by: Float32Array;
  readonly flags: Uint8Array;
  readonly wallL: Uint8Array; readonly wallR: Uint8Array;
  readonly side: Uint8Array;
  /** Racing line lateral offset per sample (for the rivals). */
  readonly line: Float32Array;
  readonly boxes: Box[] = [];
  readonly pads: Pad[] = [];
  readonly dividers: Divider[] = [];
  readonly tunnels: Tunnel[] = [];
  readonly zones: Zone[] = [];
  readonly props: Prop[] = [];
  readonly kicks: Kick[] = [];
  /** Where the finish line is (m along the track). */
  readonly finishS: number;
  readonly length: number;

  constructor(def: TrackDef) {
    this.def = def;
    // 1. Walk the segments, one sample per metre, carrying the sticky settings.
    const kapL: number[] = [], gradeL: number[] = [], wL: number[] = [], wallsL: Walls[] = [], sideL: SideStyle[] = [], bankL: number[] = [];
    const feats: { s: number; f: Feat }[] = [];
    let grade = 0.15, w = 9, walls: Walls = 'both', side: SideStyle = 'hill';
    for (const g of def.segs) {
      grade = g.grade ?? grade; w = g.w ?? w; walls = g.walls ?? walls; side = g.side ?? side;
      const s0 = kapL.length * DS;
      for (const f of g.feats ?? []) feats.push({ s: s0 + f.at, f });
      let ks: number[];
      if (g.k === 'S') ks = new Array(Math.max(1, Math.round((g.len ?? 10) / DS))).fill(0);
      else {
        const A = (g.deg ?? 90) * Math.PI / 180, r = g.r ?? 20;
        // Ease curvature in and out over a quarter of the turn each side, peak at 1/r.
        const L = r * Math.abs(A) / 0.75, m = Math.max(4, Math.round(L / DS));
        const shape = Array.from({ length: m }, (_, i) => { const u = (i + 0.5) / m; return smooth(Math.min(1, u / 0.25, (1 - u) / 0.25)); });
        const sum = shape.reduce((a, b) => a + b, 0);
        // Positive degrees turn right, which is clockwise from above: heading decreases.
        ks = shape.map(v => -A * v / (sum * DS));
      }
      for (const k of ks) { kapL.push(k); gradeL.push(grade); wL.push(w); wallsL.push(walls); sideL.push(side); bankL.push(g.bank ?? 1); }
    }
    // Run-out past the finish.
    for (let i = 0; i < 60; i++) { kapL.push(0); gradeL.push(Math.min(grade, 0.06)); wL.push(w); wallsL.push(walls); sideL.push(side); bankL.push(1); }
    const n = this.n = kapL.length;
    this.length = n * DS;
    this.finishS = (n - 50) * DS;
    const A = () => new Float32Array(n);
    this.cx = A(); this.cy = A(); this.cz = A(); this.tx = A(); this.ty = A(); this.tz = A();
    this.rx = A(); this.ry = A(); this.rz = A(); this.ux = A(); this.uy = A(); this.uz = A();
    this.hw = A(); this.kap = A(); this.bank = A(); this.by = A(); this.line = A();
    this.flags = new Uint8Array(n); this.wallL = new Uint8Array(n); this.wallR = new Uint8Array(n); this.side = new Uint8Array(n);

    // 2. Integrate the plan view and the base height.
    let th = (def.heading ?? 0) * Math.PI / 180, x = 0, z = 0, y = def.y0 ?? 0;
    const yRaw = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const k = kapL[i];
      const mid = th + k * DS / 2;
      this.cx[i] = x; this.cz[i] = z; yRaw[i] = y;
      x += Math.sin(mid) * DS; z += Math.cos(mid) * DS; th += k * DS; y -= gradeL[i] * DS;
      this.kap[i] = k;
      this.wallL[i] = wallsL[i] === 'both' || wallsL[i] === 'L' ? 1 : 0;
      this.wallR[i] = wallsL[i] === 'both' || wallsL[i] === 'R' ? 1 : 0;
      this.side[i] = SIDES.indexOf(sideL[i]);
    }
    const ys = boxBlur(yRaw, 8), ws = boxBlur(Float32Array.from(wL), 10);
    this.by.set(ys); this.hw.set(ws);

    // 3. Features.
    const off = new Float32Array(n);
    const at = (s: number) => clamp(Math.round(s / DS), 0, n - 1);
    for (const { s, f } of feats) {
      switch (f.f) {
        case 'kick': {
          const L = f.len ?? 9, h = f.h ?? 1.6, gap = f.gap ?? 0;
          const a = at(s), b = at(s + L);
          for (let i = a; i <= b; i++) { const u = (i - a) / Math.max(1, b - a); off[i] += h * Math.pow(u, 1.7); this.flags[i] |= F_KICK; }
          this.flags[b] |= F_LIP;
          for (let i = b + 1; i <= at(s + L + gap) && gap > 0; i++) this.flags[i] |= F_GAP;
          this.kicks.push({ s0: a * DS, s1: b * DS, h, gap });
          break;
        }
        case 'roll': {
          const amp = f.amp ?? 0.9, wl = f.wl ?? 16, a = at(s), b = at(s + f.len);
          for (let i = a; i <= b; i++) {
            const u = (i - a) * DS, env = smooth(Math.min(1, u / wl, (f.len - u) / wl));
            off[i] += amp * env * Math.sin(u / wl * Math.PI * 2);
          }
          break;
        }
        case 'boost': {
          const d = f.d ?? 0, hwid = (f.w ?? 3.2) / 2;
          this.pads.push({ s0: s, s1: s + (f.len ?? 7), d0: d - hwid, d1: d + hwid });
          break;
        }
        case 'boxes': {
          const hw = this.hw[at(s)], m = f.n ?? (hw > 9 ? 5 : 4);
          for (let k = 0; k < m; k++) this.boxes.push({ s, d: (k / (m - 1) - 0.5) * 2 * (hw - 2.6) });
          break;
        }
        case 'divide': this.dividers.push({ s0: s, s1: s + f.len, d0: f.d0, d1: f.d1, kind: f.kind ?? 'trees' }); break;
        case 'tunnel':
          for (let i = at(s); i <= at(s + f.len); i++) this.flags[i] |= F_TUNNEL;
          this.tunnels.push({ s0: s, s1: s + f.len, kind: f.kind });
          break;
        case 'ice': for (let i = at(s); i <= at(s + f.len); i++) this.flags[i] |= F_ICE; break;
        case 'zone': this.zones.push({ s, name: f.name }); break;
        case 'prop': this.props.push({ s, d: f.d, model: f.model, rot: f.rot ?? 0, scale: f.scale ?? 1 }); break;
      }
    }
    for (let i = 0; i < n; i++) this.cy[i] = this.by[i] + off[i];

    // 4. Frames: tangent (one-sided at lips and gap edges), bank from curvature, right and up.
    const bankRaw = new Float32Array(n);
    for (let i = 0; i < n; i++) bankRaw[i] = MAX_BANK * Math.tanh(this.kap[i] * 26) * bankL[i];
    this.bank.set(boxBlur(bankRaw, 12));
    for (let i = 0; i < n; i++) {
      const cut = (j: number) => (this.flags[j] & (F_LIP | F_GAP)) !== 0;
      let a = Math.max(0, i - 1), b = Math.min(n - 1, i + 1);
      if (cut(i)) b = i; else if (i > 0 && cut(i - 1)) a = i;
      if (a === b) { a = Math.max(0, i - 1); b = i; if (a === b) b = i + 1; }
      let tx = this.cx[b] - this.cx[a], ty = this.cy[b] - this.cy[a], tz = this.cz[b] - this.cz[a];
      const tl = Math.hypot(tx, ty, tz) || 1; tx /= tl; ty /= tl; tz /= tl;
      // Flat right = T x up; flat up = right x T.
      let rx = -tz, rz = tx; const rl = Math.hypot(rx, rz) || 1; rx /= rl; rz /= rl;
      const fux = 0 * tz - rz * ty, fuy = rz * tx - rx * tz, fuz = rx * ty - 0 * tx;
      const ph = this.bank[i], c = Math.cos(ph), sn = Math.sin(ph);
      const Rx = c * rx + sn * fux, Ry = sn * fuy, Rz = c * rz + sn * fuz;
      this.tx[i] = tx; this.ty[i] = ty; this.tz[i] = tz;
      this.rx[i] = Rx; this.ry[i] = Ry; this.rz[i] = Rz;
      this.ux[i] = Ry * tz - Rz * ty; this.uy[i] = Rz * tx - Rx * tz; this.uz[i] = Rx * ty - Ry * tx;
      if (this.flags[i] & F_GAP) { this.wallL[i] = 0; this.wallR[i] = 0; }
    }

    // 5. Racing line: inside of what is coming, kept off the walls, around dividers on the wide side.
    const raw = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      let k = 0;
      for (let j = i; j < Math.min(n, i + 28); j++) k += this.kap[j];
      k /= 28;
      const lim = this.hw[i] - 2.8;
      raw[i] = clamp(-k * 240, -lim, lim);
    }
    this.line.set(boxBlur(raw, 14));
    for (const dv of this.dividers) {
      for (let i = at(dv.s0 - 30); i <= at(dv.s1 + 10); i++) {
        const hw = this.hw[i], left = dv.d0 + hw, right = hw - dv.d1;
        const target = left > right ? (dv.d0 - hw) / 2 : (dv.d1 + hw) / 2;
        const u = smooth(Math.min(1, (i * DS - (dv.s0 - 30)) / 25, ((dv.s1 + 10) - i * DS) / 12));
        this.line[i] = this.line[i] * (1 - u) + target * u;
      }
    }
  }

  /** Nearest sample index to a point, searching everything (spawns, tests). */
  nearest(x: number, y: number, z: number): number {
    let best = 0, bd = Infinity;
    for (let i = 0; i < this.n; i++) {
      const d = (this.cx[i] - x) ** 2 + (this.cy[i] - y) ** 2 * 4 + (this.cz[i] - z) ** 2;
      if (d < bd) { bd = d; best = i; }
    }
    return best;
  }

  /** Lip height across the track at lateral offset d, given which side walls exist. */
  prof(d: number, hw: number, wl: boolean, wr: boolean): number {
    if ((d < 0 && !wl) || (d > 0 && !wr)) return 0;
    const u = (Math.abs(d) - (hw - LIP_W)) / LIP_W;
    if (u <= 0) return 0;
    const q = Math.min(u, 1.4);
    return LIP_H * q * q;
  }

  /** Where the snow is under/around (x, y, z), walking from sample `hint`. Fills and returns `out`. */
  query(x: number, y: number, z: number, hint: number, out: Hit): Hit {
    const n = this.n, cx = this.cx, cy = this.cy, cz = this.cz, tx = this.tx, ty = this.ty, tz = this.tz;
    let i = clamp(hint | 0, 0, n - 2);
    const f = (j: number) => (x - cx[j]) * tx[j] + (y - cy[j]) * ty[j] + (z - cz[j]) * tz[j];
    let guard = 0;
    while (i > 0 && f(i) < 0 && guard++ < 400) i--;
    while (i < n - 2 && f(i + 1) >= 0 && guard++ < 800) i++;
    const f0 = f(i), f1 = f(i + 1);
    const t = clamp(f0 / ((f0 - f1) || 1), 0, 1), u = 1 - t, j = i + 1;
    const Cx = cx[i] * u + cx[j] * t, Cy = cy[i] * u + cy[j] * t, Cz = cz[i] * u + cz[j] * t;
    let Tx = tx[i] * u + tx[j] * t, Ty = ty[i] * u + ty[j] * t, Tz = tz[i] * u + tz[j] * t;
    let Rx = this.rx[i] * u + this.rx[j] * t, Ry = this.ry[i] * u + this.ry[j] * t, Rz = this.rz[i] * u + this.rz[j] * t;
    let Ux = this.ux[i] * u + this.ux[j] * t, Uy = this.uy[i] * u + this.uy[j] * t, Uz = this.uz[i] * u + this.uz[j] * t;
    const tl = Math.hypot(Tx, Ty, Tz) || 1; Tx /= tl; Ty /= tl; Tz /= tl;
    const rl = Math.hypot(Rx, Ry, Rz) || 1; Rx /= rl; Ry /= rl; Rz /= rl;
    const ul = Math.hypot(Ux, Uy, Uz) || 1; Ux /= ul; Uy /= ul; Uz /= ul;
    const near = t < 0.5 ? i : j;
    const hw = this.hw[i] * u + this.hw[j] * t;
    const wl = this.wallL[near] === 1, wr = this.wallR[near] === 1;
    const qx = x - Cx, qy = y - Cy, qz = z - Cz;
    const d = qx * Rx + qy * Ry + qz * Rz;
    const hN = qx * Ux + qy * Uy + qz * Uz;
    const p = this.prof(d, hw, wl, wr);
    const dp = (this.prof(d + 0.05, hw, wl, wr) - this.prof(d - 0.05, hw, wl, wr)) / 0.1;
    let nx = Ux - Rx * dp, ny = Uy - Ry * dp, nz = Uz - Rz * dp;
    const nl = Math.hypot(nx, ny, nz) || 1; nx /= nl; ny /= nl; nz /= nl;
    const fl = this.flags[near];
    out.i = i; out.t = t; out.s = (i + t) * DS; out.d = d; out.h = hN - p; out.hw = hw;
    out.wallL = wl; out.wallR = wr;
    out.ground = (fl & F_GAP) === 0 && !(d < -hw && !wl) && !(d > hw && !wr);
    out.ice = (fl & F_ICE) !== 0;
    out.px = Cx + Rx * d + Ux * p; out.py = Cy + Ry * d + Uy * p; out.pz = Cz + Rz * d + Uz * p;
    out.nx = nx; out.ny = ny; out.nz = nz;
    out.tx = Tx; out.ty = Ty; out.tz = Tz; out.rx = Rx; out.ry = Ry; out.rz = Rz; out.ux = Ux; out.uy = Uy; out.uz = Uz;
    return out;
  }

  /** World position of track coordinates (s along, d across, lifted h along the banked up). */
  point(s: number, d: number, h = 0, out = { x: 0, y: 0, z: 0 }): { x: number; y: number; z: number } {
    const f = clamp(s / DS, 0, this.n - 1.001), i = Math.floor(f), t = f - i, u = 1 - t, j = i + 1;
    const near = t < 0.5 ? i : j;
    const hw = this.hw[near], p = this.prof(d, hw, this.wallL[near] === 1, this.wallR[near] === 1);
    out.x = this.cx[i] * u + this.cx[j] * t + (this.rx[i] * u + this.rx[j] * t) * d + (this.ux[i] * u + this.ux[j] * t) * (h + p);
    out.y = this.cy[i] * u + this.cy[j] * t + (this.ry[i] * u + this.ry[j] * t) * d + (this.uy[i] * u + this.uy[j] * t) * (h + p);
    out.z = this.cz[i] * u + this.cz[j] * t + (this.rz[i] * u + this.rz[j] * t) * d + (this.uz[i] * u + this.uz[j] * t) * (h + p);
    return out;
  }

  /** Heading (yaw, 0 = +Z) of the track at s. */
  heading(s: number): number {
    const i = clamp(Math.round(s / DS), 0, this.n - 1);
    return Math.atan2(this.tx[i], this.tz[i]);
  }

  /** Index of the sample at s. */
  idx(s: number): number { return clamp(Math.round(s / DS), 0, this.n - 1); }

  sideAt(i: number): SideStyle { return SIDES[this.side[clamp(i, 0, this.n - 1)]]; }

  /** Is (s, d) inside a divider island (with margin r)? Returns the lateral push to get out, or 0. */
  dividerPush(s: number, d: number, r: number): number {
    for (const dv of this.dividers) {
      if (s < dv.s0 || s > dv.s1) continue;
      // Islands taper to a point at both ends.
      const taper = smooth(Math.min(1, (s - dv.s0) / 10, (dv.s1 - s) / 6));
      const mid = (dv.d0 + dv.d1) / 2, half = (dv.d1 - dv.d0) / 2 * taper;
      const a = mid - half - r, b = mid + half + r;
      if (d > a && d < b) return d < mid ? a - d : b - d;
    }
    return 0;
  }

  /** Total drop from start to finish (m). */
  drop(): number { return this.cy[0] - this.cy[this.idx(this.finishS)]; }
}

/** Moving average with radius r samples (edges clamp). */
export function boxBlur(a: ArrayLike<number>, r: number): Float32Array {
  const n = a.length, out = new Float32Array(n);
  const pre = new Float64Array(n + 1);
  for (let i = 0; i < n; i++) pre[i + 1] = pre[i] + a[i];
  for (let i = 0; i < n; i++) {
    const lo = Math.max(0, i - r), hi = Math.min(n - 1, i + r);
    out[i] = (pre[hi + 1] - pre[lo]) / (hi - lo + 1);
  }
  return out;
}
