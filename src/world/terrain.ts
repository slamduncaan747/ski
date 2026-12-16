import { clamp, fbm, lerp, smooth } from '../core/math';
import type { CourseDef, Surface } from './types';

export interface Pad { x: number; z: number; r: number; edge: number; drop?: number }

/**
 * Heightfield for one course: a 1 m grid sampled from an analytic shape
 * (slope profile + valley bowl + walls + noise + features), then post-processed with flat pads.
 */
export class Terrain {
  readonly def: CourseDef;
  readonly x0: number;
  readonly x1: number;
  readonly z0: number;
  readonly z1: number;
  readonly nx: number;
  readonly nz: number;
  readonly data: Float32Array;
  private readonly prof: Float32Array;
  private readonly lakes: { x: number; z: number; r: number }[] = [];

  constructor(def: CourseDef, pads: Pad[] = []) {
    this.def = def;
    const ampSum = def.center.reduce((a, c) => a + Math.abs(c[0]), 0);
    const half = Math.ceil(def.wall.w + def.wall.amp + 105 + ampSum);
    this.x0 = -half; this.x1 = half;
    this.z0 = -110; this.z1 = Math.ceil(def.length + 230);
    this.nx = this.x1 - this.x0 + 1; this.nz = this.z1 - this.z0 + 1;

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
    for (let k = 0; k < this.nz; k++) {
      const z = this.z0 + k;
      for (let i = 0; i < this.nx; i++) this.data[i + k * this.nx] = this.shape(this.x0 + i, z);
    }
    for (const f of def.features) if (f.kind === 'lake') {
      const x = this.cx(f.z) + f.lx;
      this.lakes.push({ x, z: f.z, r: f.r });
      pads.push({ x, z: f.z, r: f.r, edge: 12, drop: 0.6 });
    } else if (f.kind === 'pad') pads.push({ x: this.cx(f.z) + f.lx, z: f.z, r: f.r, edge: f.edge });
    for (const p of pads) this.flatten(p);
  }

  /** Centreline x of the run at z. */
  cx(z: number): number {
    let x = 0;
    for (const [a, f, p] of this.def.center) x += a * Math.sin(z * f + p);
    return x;
  }

  /** Yaw of the run direction (0 = straight down +z). */
  fallYaw(z: number): number {
    return Math.atan2(this.cx(z + 18) - this.cx(z - 18), 36);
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
    const d = this.def, lx = x - this.cx(z), alx = Math.abs(lx);
    let h = this.profAt(z) + lx * lx * 0.0006;
    const e = Math.min(alx - this.wallW(z), 85);
    if (e > 0) h += e * e * 0.011 + e * 0.3;
    const piste = 1 - smooth((alx - d.pisteW) / 16);
    h += d.bumps * (0.3 * piste + (1 - piste)) * fbm(x / 34, z / 34, 3, d.seed);
    h += d.bumps * 0.9 * Math.sin(x * 0.028 + z * 0.009) * Math.sin(z * 0.017 + 0.5);
    if (z < -24) h += (z + 24) * (z + 24) * 0.014;
    for (const f of d.features) {
      switch (f.kind) {
        case 'gully': {
          const fade = smooth((z - f.z0) / 30) * (1 - smooth((z - f.z1) / 30));
          if (fade > 0) {
            const dd = Math.abs(lx - f.lx);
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
            const w = smooth((lx - f.lx0) / 12) * (1 - smooth((lx - f.lx1) / 12));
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
        case 'mound': {
          const dx = (lx - f.lx) / f.r, dz = (z - f.z) / (f.rz ?? f.r), q = dx * dx + dz * dz;
          if (q < 9) h += f.h * Math.exp(-q);
          break;
        }
        default: break;
      }
    }
    return h;
  }

  private flatten(p: Pad): void {
    const level = this.heightAt(p.x, p.z) - (p.drop ?? 0);
    const kz0 = Math.max(0, Math.floor(p.z - p.r - p.edge - this.z0)), kz1 = Math.min(this.nz - 1, Math.ceil(p.z + p.r + p.edge - this.z0));
    const ix0 = Math.max(0, Math.floor(p.x - p.r - p.edge - this.x0)), ix1 = Math.min(this.nx - 1, Math.ceil(p.x + p.r + p.edge - this.x0));
    for (let k = kz0; k <= kz1; k++) for (let i = ix0; i <= ix1; i++) {
      const dd = Math.hypot(this.x0 + i - p.x, this.z0 + k - p.z), t = smooth((p.r + p.edge - dd) / p.edge);
      if (t > 0) this.data[i + k * this.nx] = lerp(this.data[i + k * this.nx], level, t);
    }
  }

  heightAt(x: number, z: number): number {
    const fx = clamp(x - this.x0, 0, this.nx - 1.001), fz = clamp(z - this.z0, 0, this.nz - 1.001);
    const i = Math.floor(fx), k = Math.floor(fz), u = fx - i, v = fz - k, p = i + k * this.nx, D = this.data, nx = this.nx;
    return (D[p] * (1 - u) + D[p + 1] * u) * (1 - v) + (D[p + nx] * (1 - u) + D[p + nx + 1] * u) * v;
  }

  /** Height gradient (dh/dx, dh/dz) sampled over +-e metres. */
  grad(x: number, z: number, e = 1.5): [number, number] {
    return [(this.heightAt(x + e, z) - this.heightAt(x - e, z)) / (2 * e), (this.heightAt(x, z + e) - this.heightAt(x, z - e)) / (2 * e)];
  }

  slopeAt(x: number, z: number): number {
    const [gx, gz] = this.grad(x, z, 1);
    return Math.hypot(gx, gz);
  }

  onLake(x: number, z: number): boolean {
    for (const l of this.lakes) if ((x - l.x) ** 2 + (z - l.z) ** 2 < l.r * l.r) return true;
    return false;
  }

  surfaceAt(x: number, z: number): Surface {
    if (this.onLake(x, z)) return 'ice';
    return Math.abs(x - this.cx(z)) > this.def.pisteW + 5 ? 'powder' : 'piste';
  }
}
