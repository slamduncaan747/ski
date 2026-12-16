// Small, dependency-free math helpers shared by the simulation and the renderer.

export const TAU = Math.PI * 2;

export const clamp = (v: number, a: number, b: number): number => (v < a ? a : v > b ? b : v);
export const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
export const invLerp = (a: number, b: number, v: number): number => clamp((v - a) / (b - a), 0, 1);
/** Hermite smoothstep on 0..1, clamped. */
export const smooth = (t: number): number => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));
/** Wrap an angle to -PI..PI. */
export const wrapAngle = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a));
/** Frame-rate independent exponential smoothing factor. */
export const damp = (rate: number, dt: number): number => 1 - Math.exp(-rate * dt);
export const sign = (v: number): number => (v > 0 ? 1 : v < 0 ? -1 : 0);

/** Deterministic PRNG (mulberry32). Returns a function producing floats in [0, 1). */
export function makeRng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Hash two integers to 0..1. Used by value noise. */
function hash2(ix: number, iz: number, seed: number): number {
  let h = Math.imul(ix, 374761393) ^ Math.imul(iz, 668265263) ^ Math.imul(seed, 2246822519);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

/** Smooth 2D value noise in -1..1. */
export function valueNoise(x: number, z: number, seed = 0): number {
  const ix = Math.floor(x), iz = Math.floor(z);
  const fx = x - ix, fz = z - iz;
  const u = fx * fx * (3 - 2 * fx), v = fz * fz * (3 - 2 * fz);
  const a = hash2(ix, iz, seed), b = hash2(ix + 1, iz, seed), c = hash2(ix, iz + 1, seed), d = hash2(ix + 1, iz + 1, seed);
  return (lerp(lerp(a, b, u), lerp(c, d, u), v)) * 2 - 1;
}

/** Fractal value noise, a few octaves. */
export function fbm(x: number, z: number, octaves = 3, seed = 0): number {
  let sum = 0, amp = 1, freq = 1, norm = 0;
  for (let i = 0; i < octaves; i++) {
    sum += valueNoise(x * freq, z * freq, seed + i * 17) * amp;
    norm += amp; amp *= 0.5; freq *= 2.03;
  }
  return sum / norm;
}

/** m:ss.t race clock. */
export function fmtTime(t: number): string {
  if (!isFinite(t)) return '--:--.-';
  const neg = t < 0; t = Math.abs(t);
  const tenths = Math.round(t * 10), m = Math.floor(tenths / 600), s = (tenths - m * 600) / 10;
  return (neg ? '-' : '') + m + ':' + (s < 10 ? '0' : '') + s.toFixed(1);
}

/** Signed delta like +1.3 / -0.4 for split times. */
export function fmtDelta(d: number): string {
  return (d >= 0 ? '+' : '-') + Math.abs(d).toFixed(1);
}

export const fmtInt = (n: number): string => Math.round(n).toLocaleString('en-US');
