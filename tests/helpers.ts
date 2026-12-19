import { makeRng } from '../src/core/math';
import { Bot } from '../src/sim/bot';
import { Skier } from '../src/sim/skier';
import { Track } from '../src/track/track';
import type { TrackDef } from '../src/track/def';

export interface BotRun { time: number; finished: boolean; falls: number; walls: number; turbos: number; tricks: number; avg: number; max: number; stuckAt: number }

/** Run one rival alone down a track at a fixed 120 Hz step. */
export function runBot(def: TrackDef | Track, skill: number, seed = 1, limit = 400): BotRun {
  const t = def instanceof Track ? def : new Track(def);
  const sk = new Skier(t), bot = new Bot(skill, makeRng(seed));
  sk.place(8, 0, 0);
  const dt = 1 / 120;
  let time = 0, falls = 0, walls = 0, turbos = 0, tricks = 0, max = 0;
  while (time < limit && sk.s < t.finishS) {
    sk.step(dt, bot.think(sk, dt));
    for (const e of sk.events) {
      if (e.k === 'fall') falls++;
      else if (e.k === 'wall') walls++;
      else if (e.k === 'turbo') turbos++;
      else if (e.k === 'trick') tricks++;
    }
    sk.events.length = 0;
    max = Math.max(max, sk.speed);
    time += dt;
  }
  return { time, finished: sk.s >= t.finishS, falls, walls, turbos, tricks, avg: t.finishS / time, max, stuckAt: sk.s };
}

/** Pairs of far-apart samples that sit on top of each other without the height to pass. */
export function overlaps(t: Track, clear = 7): { a: number; b: number; dist: number; dy: number }[] {
  const out: { a: number; b: number; dist: number; dy: number }[] = [];
  for (let a = 0; a < t.n; a += 3) {
    for (let b = a + 80; b < t.n; b += 3) {
      const dist = Math.hypot(t.cx[a] - t.cx[b], t.cz[a] - t.cz[b]);
      if (dist < t.hw[a] + t.hw[b] + 6 && Math.abs(t.cy[a] - t.cy[b]) < clear) out.push({ a, b, dist, dy: t.cy[a] - t.cy[b] });
    }
  }
  return out;
}
