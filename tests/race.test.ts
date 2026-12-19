import { describe, expect, it } from 'vitest';
import { makeRng } from '../src/core/math';
import { CHARS } from '../src/game/chars';
import { Bot } from '../src/sim/bot';
import { COUNTDOWN, Race, type RaceEvent, type RacerInfo } from '../src/sim/race';
import { Track } from '../src/track/track';
import { PINEWOOD } from '../src/track/tracks/pinewood';

const track = new Track(PINEWOOD);
const grid = (): RacerInfo[] => CHARS.map((c, i) => ({ id: c.id, name: c.name, human: i === 5 }));
const DT = 1 / 120;

describe('race', () => {
  it('runs a whole race: everyone is placed, items are picked up and used', () => {
    const race = new Race(track, grid(), 'blue', 4);
    const auto = new Bot(0.9, makeRng(2));
    const seen = new Set<RaceEvent['k']>();
    let t = 0;
    while (race.phase !== 'done' && t < 300) {
      const me = race.player;
      race.step(DT, auto.think(me.sk, DT), !!me.item && me.roulette <= 0 && Math.random() < 0.02);
      for (const e of race.events) seen.add(e.k);
      race.events.length = 0;
      for (const r of race.racers) r.sk.events.length = 0;
      t += DT;
    }
    expect(race.phase).toBe('done');
    const places = race.racers.map(r => r.place).sort();
    expect(places).toEqual([1, 2, 3, 4, 5, 6]);
    for (const r of race.racers) expect(r.finishT).not.toBeNull();
    for (const k of ['count', 'go', 'pickup', 'got', 'use', 'zone', 'finish', 'done'] as const) expect(seen.has(k)).toBe(true);
    // Finishing order matches finish times.
    const o = race.ordered();
    for (let i = 1; i < o.length; i++) expect(o[i].finishT!).toBeGreaterThanOrEqual(o[i - 1].finishT!);
  });

  const startWith = (hopAt: number) => {
    const race = new Race(track, grid(), 'blue', 1);
    let fired = false;
    while (race.phase === 'count') {
      const hop = !fired && race.time >= hopAt;
      if (hop) fired = true;
      race.step(DT, { steer: 0, hop }, false);
    }
    return race.player.sk;
  };

  it('rewards a well-timed rocket start and punishes a jump start', () => {
    expect(startWith(-0.4).boosting).toBe(true);
    expect(startWith(-2).stunned).toBe(true);
    const none = startWith(1);
    expect(none.boosting || none.stunned).toBe(false);
  });

  it('starts with a countdown and the player at the back of the grid', () => {
    const race = new Race(track, grid(), 'green', 1);
    expect(race.time).toBe(-COUNTDOWN);
    expect(race.player.place).toBe(6);
  });

  it('class strength shows: black-diamond rivals beat green-circle rivals', () => {
    const lead = (cls: 'green' | 'black') => {
      const race = new Race(track, CHARS.map(c => ({ id: c.id, name: c.name, human: false })), cls, 9);
      for (let t = 0; t < 70; t += DT) { race.step(DT, { steer: 0, hop: false }, false); race.events.length = 0; for (const r of race.racers) r.sk.events.length = 0; }
      return race.racers.reduce((a, r) => a + r.sk.s, 0) / 6;
    };
    expect(lead('black')).toBeGreaterThan(lead('green') + 60);
  });
});
