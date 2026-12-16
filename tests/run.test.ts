import { describe, expect, it } from 'vitest';
import { Run } from '../src/game/run';
import { decodeGhost, encodeGhost, GHOST_FIELDS } from '../src/game/save';
import { NO_INPUT } from '../src/sim/skier';
import { ALL_EVENTS, COURSES, findEvent } from '../src/world/courses';
import { simulate, worldFor } from './helpers';

const STATS = { speed: 1, turn: 1, pop: 1, spin: 1 };
const tickN = (run: Run, n: number, inp = NO_INPUT) => { for (let i = 0; i < n; i++) { run.tick(1 / 60, inp); } };

describe('run flow', () => {
  it('holds everyone in the gate during the countdown, then goes', () => {
    const { course, event } = findEvent('pine-rivals')!;
    const run = new Run(worldFor(course), event, { stats: STATS });
    expect(run.state).toBe('countdown');
    const z0 = run.racers.map(r => r.skier.z);
    tickN(run, 120, { ...NO_INPUT, up: true, steer: 1 });
    expect(run.racers.map(r => r.skier.z)).toEqual(z0);
    expect(run.time).toBe(0);
    tickN(run, 120, { ...NO_INPUT, up: true });
    expect(run.state).toBe('running');
    expect(run.player.z).toBeGreaterThan(z0[0]);
    const banners = run.events.filter(e => e.k === 'banner').map(e => (e as { title: string }).title);
    expect(banners).toEqual(['3', '2', '1', 'GO!']);
  });

  it('free ride starts rolling immediately', () => {
    const run = new Run(worldFor(COURSES[0]), null, { stats: STATS });
    expect(run.state).toBe('running');
    tickN(run, 30, { ...NO_INPUT, up: true });
    expect(run.player.speed).toBeGreaterThan(3);
  });

  it.each(ALL_EVENTS.map(e => [e.event.id, e] as const))('%s plays to a sane result', (_id, { course, event }) => {
    const { run, result } = simulate(course, event, { skill: 0.9, seed: 7 });
    const p = run.player;
    for (const v of [p.x, p.y, p.z, p.vx, p.vy, p.vz]) expect(Number.isFinite(v)).toBe(true);
    expect(result.stars).toBeGreaterThanOrEqual(0);
    expect(result.stars).toBeLessThanOrEqual(3);
    expect(result.time).toBeGreaterThan(20);
    if (!result.failed) expect(p.z).toBeGreaterThanOrEqual(course.length);
    if (event.kind === 'rivals') expect(result.place).toBeGreaterThanOrEqual(1);
  });

  it('the avalanche catches a skier who stops', () => {
    const { course, event } = findEvent('glacier-avalanche')!;
    const run = new Run(worldFor(course), event, { stats: STATS });
    tickN(run, 60 * 40, { ...NO_INPUT, down: true });
    expect(run.state).toBe('failed');
    expect(run.result?.failed).toBe(true);
    expect(run.result?.stars).toBe(0);
  });

  it('misses slalom gates with a time penalty', () => {
    const { course, event } = findEvent('bunny-slalom')!;
    const run = new Run(worldFor(course), event, { stats: STATS });
    for (let i = 0; i < 60 * 120 && !run.done; i++) { run.tick(1 / 60, { ...NO_INPUT, up: true, steer: Math.sin(i / 50) * 0.2 }); run.events.length = 0; run.player.tumble = 0; }
    expect(run.misses).toBeGreaterThan(0);
    expect(run.penalties).toBe(run.misses * (event.slalom!.penalty ?? 3));
  });

  it('respawns to the last safe spot', () => {
    const run = new Run(worldFor(COURSES[0]), null, { stats: STATS });
    tickN(run, 300, { ...NO_INPUT, up: true });
    const safe = { ...run.player.safe };
    run.player.x += 80;
    run.respawn();
    expect(run.player.x).toBeCloseTo(safe.x);
    expect(run.player.z).toBeCloseTo(safe.z);
  });

  it('records a ghost that can be raced next time', () => {
    const { course, event } = findEvent('pine-race')!;
    const { result } = simulate(course, event, { skill: 1, seed: 2 });
    expect(result.ghost!.length % GHOST_FIELDS).toBe(0);
    const ghost = decodeGhost(encodeGhost(result.ghost!));
    const run = new Run(worldFor(course), event, { stats: STATS, ghost });
    const g = run.ghostAt(result.time / 2)!;
    expect(g[2]).toBeGreaterThan(100);
    expect(g[2]).toBeLessThan(course.length);
  });

  it('collects free-ride snowflakes and the secret', () => {
    const course = COURSES[0], w = worldFor(course);
    const run = new Run(w, null, { stats: STATS });
    const f = run.flakes[0];
    run.player.reset(f.x, f.z - 0.5, 0, 0);
    run.player.y = f.y - 0.9;
    tickN(run, 2);
    expect(run.flakesGot).toContain(f.key);
    const sx = w.cx(course.secret.z) + course.secret.lx;
    run.player.reset(sx, course.secret.z, 0, 0);
    tickN(run, 2);
    expect(run.secretGot).toBe(true);
    // Already-collected flakes and a found secret stay collected next time.
    const again = new Run(w, null, { stats: STATS, flakesTaken: new Set([f.key]), secretFound: true });
    expect(again.flakes.find(q => q.key === f.key)!.got).toBe(true);
    expect(again.secretVisible).toBe(false);
  });

  it('coaches the tutorial and tracks its goals', () => {
    const { course, event } = findEvent('bunny-tutorial')!;
    const { run, result } = simulate(course, event, { skill: 1, seed: 1 });
    expect(result.goals!.filter(g => g.done).length).toBe(result.metric);
    expect(run.coach!.finished).toBe(true);
  });
});
