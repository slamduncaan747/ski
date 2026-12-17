import { autoRun, type AutoOpts } from '../src/game/autorun';
import type { Run, RunResult } from '../src/game/run';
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

export type SimOpts = AutoOpts;

/** Play an event (or free ride) start to finish with a bot at the controls. */
export function simulate(course: CourseDef, event: EventDef | null, o: SimOpts = {}): { run: Run; result: RunResult } {
  const { run, result } = autoRun(worldFor(course), event, o);
  if (!result) throw new Error(`${event?.id ?? course.id} did not finish (z=${run.player.z.toFixed(0)} / ${course.length})`);
  return { run, result };
}
