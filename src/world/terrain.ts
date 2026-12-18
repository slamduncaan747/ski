import { clamp, fbm, lerp, smooth } from '../core/math';
import { makeCx } from './path';
import type { CourseDef, Surface, TerrainFeature, ZoneDef } from './types';

export interface Pad { x: number; z: number; r: number; edge: number; drop?: number }
export type ForkDef = Extract<TerrainFeature, { kind: 'fork' }>;
type IceDef = Extract<TerrainFeature, { kind: 'ice' }>;

/** Where a fork stands at some z: how far it has opened (0..1) and where its two lanes are (lx). */
export interface ForkState {
  def: ForkDef;
  /** 0 before it splits, 1 once fully open. */
  f: number;
  /** Lane centre offsets from the centreline (always >= 0): the groomed lane swings wide, the chute stays closer to the fall line. */
  offG: number; offC: number;
  /** Centre (lx) and half-width of the groomed lane and of the chute. */
  groom: number; groomW: number;
  chute: number; chuteW: number;
  /** The forested ridge between the lanes: centre (lx) and half-width, which is <= 0 while the lanes still overlap. */
  ridge: number; ridgeW: number;
}

const FORK_RAMP = 45;

type Crevasse = Extract<TerrainFeature, { kind: 'crevasse' }>;
type Tunnel = Extract<TerrainFeature, { kind: 'tunnel' }>;

/** 0..1 how far open a crevasse is at (hx, z): 1 in the slot, 0 on the snow and on its bridges. */
function crevasseOpen(f: Crevasse, hx: number, z: number): number {
  const dz = Math.abs(z - f.z) - f.w / 2;
  if (dz >= 2 || hx <= f.lx0 - 2 || hx >= f.lx1 + 2) return 0;
  let open = smooth((hx - f.lx0 + 2) / 2) * (1 - smooth((hx - f.lx1) / 2));
  for (const [bx, bw] of f.bridges ?? []) open *= smooth((Math.abs(hx - bx) - bw) / 1.5);
  return open * (1 - smooth((dz + 2) / 2.2));
}

/** z range a feature can touch (for the per-row feature lists). */
function featRange(f: TerrainFeature): [number, number] {
  switch (f.kind) {
    case 'gully': case 'rollers': case 'berm': case 'luge': case 'tunnel': return [f.z0 - 40, f.z1 + 40];
    case 'fork': return [f.z0, f.z1];
    case 'cliff': return [f.z - (f.run ?? 70) - 5, f.z + 8];
    case 'mound': { const r = (f.rz ?? f.r) * 3.2; return [f.z - r, f.z + r]; }
    case 'crevasse': return [f.z - f.w / 2 - 26, f.z + f.w];
    default: return [-1e9, 1e9];
  }
}

/**
 * Heightfield for one course: a 1 m grid sampled from an analytic shape (slope profile + valley bowl +
 * walls + noise + features), then post-processed with flat pads. The grid follows the run: each row is
 * centred on the centreline at that z, so a course can wind about without the grid growing, and columns
 * are lateral offsets (lx) from it.
 */
export class Terrain {
  readonly def: CourseDef;
  /** Lateral (lx) extent of the grid either side of the centreline. */
  readonly lx0: number;
  readonly lx1: number;
  readonly z0: number;
  readonly z1: number;
  readonly nx: number;
  readonly nz: number;
  readonly data: Float32Array;
  private readonly prof: Float32Array;
  private readonly lakes: { x: number; z: number; r: number }[] = [];
  readonly forks: ForkDef[];
  private readonly ice: IceDef[];
  private readonly luges: Extract<TerrainFeature, { kind: 'luge' }>[];
  /** Crevasses on the course, for the sim's fall-in check. */
  readonly crevasses: Crevasse[];
  readonly tunnels: Tunnel[];
  private readonly zones: ZoneDef[];
  private readonly cxFn: (z: number) => number;
  /** Per-metre centreline x, run direction (yaw) and its cosine. */
  private readonly cxA: Float32Array;
  private readonly yawA: Float32Array;
  private readonly cosA: Float32Array;
  /** Steepest the run ever gets across the hill (smallest cos yaw). */
  readonly cosMin: number;
  private rowFeats: TerrainFeature[] = [];

  constructor(def: CourseDef, pads: Pad[] = []) {
    this.def = def;
    this.forks = def.features.filter((f): f is ForkDef => f.kind === 'fork');
    this.ice = def.features.filter((f): f is IceDef => f.kind === 'ice');
    this.luges = def.features.filter((f): f is Extract<TerrainFeature, { kind: 'luge' }> => f.kind === 'luge');
    this.crevasses = def.features.filter((f): f is Crevasse => f.kind === 'crevasse');
    this.tunnels = def.features.filter((f): f is Tunnel => f.kind === 'tunnel');
    this.zones = def.zones ?? [];
    this.z0 = -110; this.z1 = Math.ceil(def.length + 230);
    this.nz = this.z1 - this.z0 + 1;
    this.cxFn = makeCx(def.center, def.path);
    this.cxA = new Float32Array(this.nz); this.yawA = new Float32Array(this.nz); this.cosA = new Float32Array(this.nz);
    let cmin = 1;
    for (let k = 0; k < this.nz; k++) this.cxA[k] = this.cxFn(this.z0 + k);
    for (let k = 0; k < this.nz; k++) {
      const z = this.z0 + k, yaw = Math.atan2(this.cxFn(z + 18) - this.cxFn(z - 18), 36);
      this.yawA[k] = yaw; this.cosA[k] = Math.cos(yaw); cmin = Math.min(cmin, this.cosA[k]);
    }
    this.cosMin = cmin;
    // Wide enough for the valley walls even where the run cuts steeply across the hill.
    const half = Math.ceil((def.wall.w + def.wall.amp) / Math.max(cmin, 0.5) + 100);
    this.lx0 = -half; this.lx1 = half;
    this.nx = this.lx1 - this.lx0 + 1;

    // Integrate the gradient profile into a height profile, blending smoothly between segments.
    this.prof = new Float32Array(this.nz);
    let h = 0;
    const S = def.slopes;
    for (let k = 0; k < this.nz; k++) {
      const z = this.z0 + k;
      let s = S[0][1];
      for (let i = 1; i < S.length; i++) s = lerp(s, S[i][1], smooth((z - S[i][0] + 16) / 32));
      this.prof[k] = h; h -= s;
    }
    // Re-zero so the start gate sits at y = 0.
    const off = this.profAt(0);
    for (let k = 0; k < this.nz; k++) this.prof[k] -= off;

    this.data = new Float32Array(this.nx * this.nz);
    const ranges = def.features.map(featRange);
    for (let k = 0; k < this.nz; k++) {
      const z = this.z0 + k, c = this.cxA[k];
      this.rowFeats = def.features.filter((_, j) => z >= ranges[j][0] && z <= ranges[j][1]);
      for (let i = 0; i < this.nx; i++) this.data[i + k * this.nx] = this.shape(c + this.lx0 + i, z);
    }
    this.rowFeats = def.features;
    for (const f of def.features) if (f.kind === 'lake') {
      const x = this.cx(f.z) + f.lx;
      this.lakes.push({ x, z: f.z, r: f.r });
      pads.push({ x, z: f.z, r: f.r, edge: 12, drop: 0.6 });
    } else if (f.kind === 'pad') pads.push({ x: this.cx(f.z) + f.lx, z: f.z, r: f.r, edge: f.edge });
    for (const p of pads) this.flatten(p);
  }

  /** Centreline x of the run at z. */
  cx(z: number): number {
    const f = z - this.z0;
    if (!(f >= 0 && f < this.nz - 1)) return this.cxFn(z);
    const i = Math.floor(f);
    return this.cxA[i] + (this.cxA[i + 1] - this.cxA[i]) * (f - i);
  }

  /** How square the run is to the hill at z: 1 straight down, smaller where it cuts across. */
  cosYaw(z: number): number {
    return this.cosA[clamp(Math.round(z - this.z0), 0, this.nz - 1)];
  }

  /** The fork the run is split by at z, if any. */
  forkAt(z: number): ForkState | null {
    for (const def of this.forks) {
      if (z <= def.z0 || z >= def.z1) continue;
      const f = smooth((z - def.z0) / FORK_RAMP) * (1 - smooth((z - def.z1 + FORK_RAMP) / FORK_RAMP));
      if (f <= 0) return null;
      const offG = def.split * f, offC = (def.chuteSplit ?? def.split * 0.55) * f, groomW = def.laneW ?? this.def.pisteW * 0.62, chuteW = def.chuteW ?? 5;
      // Along u = lx * chute the groomed lane's inner edge is at a, the chute's at b; the ridge fills the gap.
      const a = groomW - offG, b = offC - chuteW;
      return { def, f, offG, offC, groom: -def.chute * offG, groomW, chute: def.chute * offC, chuteW, ridge: (def.chute * (a + b)) / 2, ridgeW: (b - a) / 2 };
    }
    return null;
  }

  /** 0..1: how much the zone at z wants an open ridge instead of a valley. Blends over 260 m, so walls rise gradually. */
  openAt(z: number): number {
    let o = this.zones[0]?.open ?? 0;
    for (let i = 1; i < this.zones.length; i++) o = lerp(o, this.zones[i].open ?? 0, smooth((z - this.zones[i].z + 130) / 260));
    return o;
  }

  /**
   * Signed lateral distance (m) from the groomed run at (x, z): negative inside it. Fork-aware, so the ridge
   * between the lanes counts as outside.
   */
  pisteDist(x: number, z: number): number {
    const lx = x - this.cx(z), W = this.def.pisteW, fk = this.forkAt(z);
    if (!fk) return Math.abs(lx) * this.cosYaw(z) - W;
    const u = lx * fk.def.chute, outG = Math.max(fk.offG + fk.groomW, W * (1 - fk.f)), outC = Math.max(fk.offC + fk.chuteW, W * (1 - fk.f));
    const d = Math.max(-u - outG, u - outC);
    return fk.ridgeW > 0 ? Math.max(d, fk.ridgeW - Math.abs(lx - fk.ridge)) : d;
  }

  /** Yaw of the run direction (0 = straight down +z). */
  fallYaw(z: number): number {
    const f = z - this.z0;
    if (!(f >= 0 && f < this.nz - 1)) return Math.atan2(this.cxFn(z + 18) - this.cxFn(z - 18), 36);
    const i = Math.floor(f);
    return this.yawA[i] + (this.yawA[i + 1] - this.yawA[i]) * (f - i);
  }

  wallW(z: number): number {
    const w = this.def.wall;
    return w.w + w.amp * Math.sin(z * w.freq);
  }

  profAt(z: number): number {
    const f = clamp(z - this.z0, 0, this.nz - 1.001), i = Math.floor(f);
    return lerp(this.prof[i], this.prof[i + 1], f - i);
  }

  /** The analytic terrain shape before pads. */
  private shape(x: number, z: number): number {
    // Width (walls, piste, berms) is measured square to the run, so a run cutting across the hill keeps its width.
    // Features are placed by their horizontal offset hx, like everything else on the course.
    const d = this.def, hx = x - this.cx(z), lx = hx * this.cosYaw(z), alx = Math.abs(lx);
    const open = this.openAt(z);
    let h = this.profAt(z) + lx * lx * 0.0006 * (1 - open);
    const e = Math.min(alx - this.wallW(z), 85);
    if (e > 0) h += (e * e * 0.011 + e * 0.3) * (1 - open) * (d.wall.h ?? 1);
    // Open zones: no valley walls; the mountain falls away either side of a broad ridge.
    const e2 = alx - d.pisteW - 16;
    if (open > 0 && e2 > 0) h -= open * (e2 * 0.45 + e2 * e2 * 0.004);
    const fk = this.forkAt(z);
    if (fk) {
      // A forested ridge splits the run; the chute side is a narrow trench with raised rims.
      const q = (hx - fk.ridge) / (fk.ridgeW + 4);
      if (fk.ridgeW > 0 && q * q < 1) h += (fk.def.ridge ?? 5) * fk.f * smooth(fk.ridgeW / 6) * Math.pow(1 - q * q, 0.8);
      const dd = Math.abs(hx - fk.chute), w = fk.chuteW;
      if (dd < w + 5) h += fk.f * (dd < w ? -2.4 * (1 - (dd / w) ** 2) : 1.2 * Math.sin((Math.PI * (dd - w)) / 5));
    }
    const pd = fk ? this.pisteDist(x, z) : alx - d.pisteW, piste = 1 - smooth(pd / 16);
    // A floating road: nothing past its edges but a long way down.
    if (d.floating && pd > 0.5) h -= (pd - 0.5) * 3 + (pd - 0.5) ** 2 * 0.25;
    h += d.bumps * (0.3 * piste + (1 - piste)) * fbm(x / 34, z / 34, 3, d.seed);
    h += d.bumps * 0.9 * Math.sin(x * 0.028 + z * 0.009) * Math.sin(z * 0.017 + 0.5);
    if (z < -24) h += (z + 24) * (z + 24) * 0.014;
    for (const f of this.rowFeats) {
      switch (f.kind) {
        case 'gully': {
          const fade = smooth((z - f.z0) / 30) * (1 - smooth((z - f.z1) / 30));
          if (fade > 0) {
            const dd = Math.abs(hx - f.lx);
            if (dd < f.w + 6) {
              const q = Math.min(1, dd / f.w);
              h += fade * (-f.d * (1 - q * q) + (dd > f.w ? 1.3 * Math.sin(Math.PI * (dd - f.w) / 6) : 0));
            }
          }
          break;
        }
        case 'cliff': {
          const run = f.run ?? 70, dz = z - f.z;
          if (dz > -run && dz < 4) {
            const w = smooth((hx - f.lx0) / 12) * (1 - smooth((hx - f.lx1) / 12));
            h += f.drop * w * smooth((dz + run) / (run * 0.64)) * (1 - smooth(dz / 2.4));
          }
          break;
        }
        case 'rollers': {
          if (z > f.z0 - 14 && z < f.z1 + 14 && alx < f.halfW + 14) {
            let b = 0;
            const sig = f.spacing * 0.29;
            for (let zz = f.z0; zz <= f.z1; zz += f.spacing) { const q = (z - zz) / sig; b += f.amp * Math.exp(-q * q); }
            h += b * (1 - smooth((alx - f.halfW) / 12));
          }
          break;
        }
        case 'berm': {
          // Banked turn: the snow curls up the outside edge so you can rail the corner at full speed.
          const fade = smooth((z - f.z0) / 25) * (1 - smooth((z - f.z1) / 25));
          const w = f.w ?? 10, e = f.side * lx - (d.pisteW - w);
          if (fade > 0 && e > 0) { const q = Math.min(1, e / (w + 6)); h += fade * f.h * q * q; }
          break;
        }
        case 'luge': {
          // U-shaped chute: a flat icy floor, walls that curl up hard, a lip on top.
          const fade = smooth((z - f.z0) / 30) * (1 - smooth((z - f.z1) / 30));
          if (fade > 0 && alx < f.w + 8) {
            const q = Math.min(1, alx / f.w);
            h += fade * (-f.d * (1 - q ** 4) + (alx > f.w ? 1.6 * Math.sin((Math.PI * (alx - f.w)) / 8) : 0));
          }
          break;
        }
        case 'crevasse': {
          h -= f.d * crevasseOpen(f, hx, z);
          // The snow ramps up into a lip on the near side, so speed carries you across instead of into the far wall.
          const u = z - (f.z - f.w / 2 - 22);
          if (u > 0 && u < 24 && hx > f.lx0 - 6 && hx < f.lx1 + 6) h += 1.3 * smooth(u / 22) * (1 - smooth((u - 22) / 1.5)) * smooth((hx - f.lx0 + 6) / 6) * (1 - smooth((hx - f.lx1) / 6));
          break;
        }
        case 'tunnel': {
          // Sheer cave walls: the run can't be left until the far portal.
          const fade = smooth((z - f.z0 + 12) / 12) * (1 - smooth((z - f.z1) / 12));
          if (fade > 0 && alx > f.w) h += fade * Math.min(16, (alx - f.w) * 4.5);
          break;
        }
        case 'mound': {
          const dx = (hx - f.lx) / f.r, dz = (z - f.z) / (f.rz ?? f.r), q = dx * dx + dz * dz;
          if (q < 9) h += f.h * Math.exp(-q);
          break;
        }
        default: break;
      }
    }
    return h;
  }

  private flatten(p: Pad): void {
    const level = this.heightAt(p.x, p.z) - (p.drop ?? 0), R = p.r + p.edge;
    const kz0 = Math.max(0, Math.floor(p.z - R - this.z0)), kz1 = Math.min(this.nz - 1, Math.ceil(p.z + R - this.z0));
    for (let k = kz0; k <= kz1; k++) {
      const ox = this.cxA[k] + this.lx0;
      const ix0 = Math.max(0, Math.floor(p.x - R - ox)), ix1 = Math.min(this.nx - 1, Math.ceil(p.x + R - ox));
      for (let i = ix0; i <= ix1; i++) {
        const dd = Math.hypot(ox + i - p.x, this.z0 + k - p.z), t = smooth((R - dd) / p.edge);
        if (t > 0) this.data[i + k * this.nx] = lerp(this.data[i + k * this.nx], level, t);
      }
    }
  }

  /** One grid row, sampled at world x. */
  private rowAt(k: number, x: number): number {
    const f = clamp(x - this.cxA[k] - this.lx0, 0, this.nx - 1.001), i = Math.floor(f), p = i + k * this.nx;
    return this.data[p] + (this.data[p + 1] - this.data[p]) * (f - i);
  }

  heightAt(x: number, z: number): number {
    const fz = clamp(z - this.z0, 0, this.nz - 1.001), k = Math.floor(fz), v = fz - k;
    return this.rowAt(k, x) * (1 - v) + this.rowAt(k + 1, x) * v;
  }

  /** Height gradient (dh/dx, dh/dz) sampled over +-e metres. */
  grad(x: number, z: number, e = 1.5): [number, number] {
    return [(this.heightAt(x + e, z) - this.heightAt(x - e, z)) / (2 * e), (this.heightAt(x, z + e) - this.heightAt(x, z - e)) / (2 * e)];
  }

  slopeAt(x: number, z: number): number {
    const [gx, gz] = this.grad(x, z, 1);
    return Math.hypot(gx, gz);
  }

  /** The crevasse whose slot (x, z) is over, and how deep into it a point at height y is (m), or null. */
  crevasseAt(x: number, z: number): { f: Crevasse; open: number } | null {
    for (const f of this.crevasses) {
      if (Math.abs(z - f.z) > f.w / 2 + 2) continue;
      const open = crevasseOpen(f, x - this.cx(z), z);
      if (open > 0) return { f, open };
    }
    return null;
  }

  /** The tunnel over z (with 0..1 depth into it, fading at the portals), or null. */
  tunnelAt(z: number): { f: Tunnel; k: number } | null {
    for (const f of this.tunnels) {
      if (z < f.z0 - 14 || z > f.z1 + 14) continue;
      return { f, k: smooth((z - f.z0 + 6) / 14) * (1 - smooth((z - f.z1 + 8) / 14)) };
    }
    return null;
  }

  onLake(x: number, z: number): boolean {
    for (const l of this.lakes) if ((x - l.x) ** 2 + (z - l.z) ** 2 < l.r * l.r) return true;
    return false;
  }

  onIce(x: number, z: number): boolean {
    if (this.onLake(x, z)) return true;
    for (const p of this.ice) {
      const dx = (x - this.cx(p.z) - p.lx) / p.r, dz = (z - p.z) / (p.rz ?? p.r);
      if (dx * dx + dz * dz < 1) return true;
    }
    for (const f of this.luges) if (z > f.z0 && z < f.z1 && Math.abs(x - this.cx(z)) * this.cosYaw(z) < f.w + 1) return true;
    const fk = this.forkAt(z);
    return !!fk && fk.f > 0.5 && Math.abs(x - this.cx(z) - fk.chute) < fk.chuteW + 0.5;
  }

  surfaceAt(x: number, z: number): Surface {
    if (this.onIce(x, z)) return 'ice';
    return this.pisteDist(x, z) > 5 ? 'powder' : 'piste';
  }
}
