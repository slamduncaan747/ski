import { Bot } from '../sim/bot';
import type { EventDef } from '../world/types';
import type { World } from '../world/world';
import { Run, type RunResult } from './run';

export interface AutoOpts {
  skill?: number; tricks?: boolean; seed?: number; line?: number; maxTime?: number; ghost?: Float32Array | null;
  /** Casual-player model: never tucks (except to skate off the flats). */
  casual?: boolean;
  /** Takes the chute at forks when >= 0.5. */
  risk?: number;
}

/**
 * Play an event (or free ride) start to finish with a bot at the controls, headlessly. Used by the
 * calibration tests and by the level editor's "auto-set star targets". Returns a null result if the bot
 * never reached the bottom.
 */
export function autoRun(world: World, event: EventDef | null, o: AutoOpts = {}): { run: Run; result: RunResult | null } {
  const run = new Run(world, event, { stats: { speed: 1, turn: 1, pop: 1, spin: 1 }, ghost: o.ghost ?? null, seed: o.seed ?? 1, tune: { autoItems: true } });
  const wantsTricks = o.tricks ?? (event?.kind === 'trick' || event?.kind === 'tutorial' || event?.kind === 'collect' || !event);
  const bot = new Bot(world, {
    skill: o.skill ?? 0.9, line: o.line ?? 0, tricks: wantsTricks, seed: o.seed ?? 1, risk: o.risk,
    gates: run.gates.length ? run.gates : undefined, pickups: run.tokens.length ? run.tokens : undefined,
    dyn: () => run.dynamic(), seek: () => run.power?.wants(0) ?? [],
  });
  const dt = 1 / 60, max = (o.maxTime ?? 200) / dt;
  for (let i = 0; i < max && !run.done; i++) {
    const inp = bot.think(run.player, dt);
    if (o.casual && run.player.speed > 5) inp.up = false;
    run.tick(dt, inp);
    run.events.length = 0;
  }
  return { run, result: run.result };
}

const r1 = (v: number) => Math.round(v * 10) / 10;
const r100 = (v: number) => Math.max(100, Math.round(v / 100) * 100);

/**
 * Star targets for an event, measured by letting a strong and a sloppy bot ski it: three stars sits just
 * behind a near-perfect run, one star is in reach of a casual one. Places for races against rivals.
 */
export function suggestStars(world: World, ev: EventDef): [number, number, number] {
  if (ev.kind === 'rivals' || ev.kind === 'power') return [3, 2, 1];
  if (ev.kind === 'tutorial' || ev.kind === 'collect') return ev.stars;
  const strong = autoRun(world, ev, { skill: 1, seed: 3, risk: 1 }).result;
  const weak = autoRun(world, ev, { skill: 0.6, seed: 4, tricks: false, casual: true }).result;
  if (!strong) return ev.stars;
  const m = strong.metric;
  if (ev.kind === 'race' || ev.kind === 'slalom') {
    const w = weak && !weak.failed ? weak.metric : m * 1.35;
    const three = r1(m * 1.04), one = r1(Math.max(m * 1.25, w * 1.03));
    return [one, r1(Math.min(one - 0.5, Math.max(three + 0.5, m * 1.12))), three];
  }
  if (ev.kind === 'trick') return [r100(m * 0.2), r100(Math.max(m * 0.5, m * 0.2 + 200)), r100(Math.max(m * 0.9, m * 0.5 + 400))];
  // Avalanche: metres of lead at the finish.
  if (strong.failed) return [0, 20, 40];
  const two = Math.max(10, Math.round(m * 0.4 / 5) * 5);
  return [0, two, Math.max(two + 10, Math.round(m * 0.75 / 5) * 5)];
}
