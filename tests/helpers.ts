import { Run, type RunResult } from '../src/game/run';
import { Bot } from '../src/sim/bot';
import { COURSES } from '../src/world/courses';
import type { CourseDef, EventDef } from '../src/world/types';
import { World } from '../src/world/world';

const worlds = new Map<string, World>();
/** Worlds are deterministic and immutable apart from transient ride state, so tests share them. */
export function worldFor(c: CourseDef | string): World {
  const def = typeof c === 'string' ? COURSES.find(k => k.id === c)! : c;
  let w = worlds.get(def.id);
  if (!w) { w = new World(def); worlds.set(def.id, w); }
  return w;
}

export interface SimOpts {
  skill?: number; tricks?: boolean; seed?: number; line?: number; maxTime?: number; ghost?: Float32Array | null;
  /** Casual-player model: never tucks (except to skate off the flats). */
  casual?: boolean;
  /** Touch-tapper model: no tuck, alternate-side skating strides at this many taps per second instead. */
  taps?: number;
}

/** Play an event (or free ride) start to finish with a bot at the controls. */
export function simulate(course: CourseDef, event: EventDef | null, o: SimOpts = {}): { run: Run; result: RunResult } {
  const world = worldFor(course);
  const run = new Run(world, event, { stats: { speed: 1, turn: 1, pop: 1, spin: 1 }, ghost: o.ghost ?? null });
  const wantsTricks = o.tricks ?? (event?.kind === 'trick' || event?.kind === 'tutorial' || event?.kind === 'collect' || !event);
  const bot = new Bot(world, {
    skill: o.skill ?? 0.9, line: o.line ?? 0, tricks: wantsTricks, seed: o.seed ?? 1,
    gates: run.gates.length ? run.gates : undefined, pickups: run.tokens.length ? run.tokens : undefined,
  });
  const dt = 1 / 60, max = (o.maxTime ?? 200) / dt;
  const every = o.taps ? Math.max(1, Math.round(1 / (o.taps * dt))) : 0;
  let side = 1;
  for (let i = 0; i < max && !run.done; i++) {
    const inp = bot.think(run.player, dt);
    if (o.casual && run.player.speed > 5) inp.up = false;
    inp.stride = 0;
    if (every) { inp.up = false; if (i % every === 0) { inp.stride = side; side = -side; } }
    run.tick(dt, inp);
    run.events.length = 0;
  }
  if (!run.result) throw new Error(`${event?.id ?? course.id} did not finish (z=${run.player.z.toFixed(0)} / ${course.length})`);
  return { run, result: run.result };
}
