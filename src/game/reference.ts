import { Bot } from '../sim/bot';
import { Skier } from '../sim/skier';
import type { World } from '../world/world';
import { SKIS } from './gear';

const cache = new Map<string, Float32Array>();
export const REF_HZ = 10;

/**
 * A clean bot run down the course (rental skis, no tricks), sampled as z(t) at 10 Hz.
 * The avalanche follows this trajectory, slowed by the event's pace, so it is always beatable.
 */
export function referenceRun(world: World): Float32Array {
  const hit = cache.get(world.def.id);
  if (hit) return hit;
  const s = new Skier(world, SKIS[0]);
  s.reset(world.cx(0), 0, 0, 0);
  const bot = new Bot(world, { skill: 1, line: 0, tricks: false, seed: 3 });
  const out: number[] = [s.z];
  const dt = 1 / 60;
  let t = 0;
  while (s.z < world.length + 60 && t < 240) {
    s.tick(dt, bot.think(s, dt));
    s.events.length = 0;
    t += dt;
    if (Math.round(t * 60) % (60 / REF_HZ) === 0) out.push(s.z);
  }
  const arr = new Float32Array(out);
  cache.set(world.def.id, arr);
  return arr;
}

export function refZ(ref: Float32Array, t: number): number {
  const f = t * REF_HZ, i = Math.floor(f);
  if (i >= ref.length - 1) return ref[ref.length - 1] + (f - ref.length + 1) * ((ref[ref.length - 1] - ref[ref.length - 11]) / 10);
  if (i < 0) return ref[0];
  return ref[i] + (ref[i + 1] - ref[i]) * (f - i);
}

/** Speed (m/s, downhill) of the reference run as it passes `z`. */
export function refSpeedAt(ref: Float32Array, z: number): number {
  for (let i = 1; i < ref.length; i++) if (ref[i] >= z) return Math.max(6, (ref[i] - ref[i - 1]) * REF_HZ);
  return 15;
}

/** Time (s) at which the reference run reaches `z`. */
export function refTimeAt(ref: Float32Array, z: number): number {
  if (z <= ref[0]) return 0;
  for (let i = 1; i < ref.length; i++) if (ref[i] >= z) return (i - 1 + (z - ref[i - 1]) / Math.max(1e-3, ref[i] - ref[i - 1])) / REF_HZ;
  return ref.length / REF_HZ;
}
