import type { Kicker, World } from '../world/world';
import { Skier } from './skier';

export interface PathPoint { x: number; y: number; z: number }

/**
 * The airborne path off a kicker at a given approach speed, holding the pop through the lip.
 * Used to hang pickups where a real jump actually goes, instead of on a hand-drawn arc.
 */
export function kickerFlight(world: World, k: Kicker, speed: number): PathPoint[] {
  const s = new Skier(world, { speed: 1, turn: 1, pop: 1, spin: 1 });
  s.reset(k.x, k.z - k.len / 2 - 3, 0, speed);
  const inp = { steer: 0, up: false, down: false, jump: true, grab: false };
  const out: PathPoint[] = [];
  for (let i = 0; i < 600; i++) {
    s.tick(1 / 60, inp);
    if (s.airborne) out.push({ x: s.x, y: s.y, z: s.z });
    else if (out.length || s.tumble > 0) break;
  }
  return out;
}
