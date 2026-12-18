import { describe, expect, it } from 'vitest';
import { applyResult, COIN, isUnlocked, nextEvent } from '../src/game/progress';
import type { RunResult } from '../src/game/run';
import { decodeGhost, defaultSave, totalStars } from '../src/game/save';
import { COURSES, findEvent } from '../src/world/courses';

const result = (o: Partial<RunResult> = {}): RunResult => ({
  kind: 'race', failed: false, metric: 50, higherIsBetter: false, headline: '', detail: '', stars: 1, time: 50, score: 0,
  place: null, goals: null, tricks: 0, bestCombo: 0, nearMisses: 0, crashes: 0, gaps: [], flakes: [], secret: false,
  penguins: 0, coins: 0, beatYeti: false, ghost: null, items: null, ...o,
});

describe('progression', () => {
  it('banks coins picked up during the run', () => {
    const s = defaultSave(), { course: c, event: e } = findEvent('pine-race')!;
    const r = applyResult(s, c, e, result({ stars: 0, coins: 23 }));
    expect(r.coins).toBe(COIN.finish + 23);
    expect(r.lines.some(l => l.label.startsWith('Coins collected'))).toBe(true);
  });

  const { course, event } = findEvent('pine-race')!;

  it('awards stars once and only improves', () => {
    const s = defaultSave();
    const r1 = applyResult(s, course, event, result({ stars: 2, metric: 46 }));
    expect(r1.newStars).toBe(2);
    expect(r1.coins).toBe(COIN.finish + 2 * COIN.perStar);
    expect(s.stars['pine-race']).toBe(2);
    const r2 = applyResult(s, course, event, result({ stars: 1, metric: 50 }));
    expect(r2.newStars).toBe(0);
    expect(s.stars['pine-race']).toBe(2);
    expect(s.best['pine-race']).toBe(46);
    const r3 = applyResult(s, course, event, result({ stars: 3, metric: 42 }));
    expect(r3.newStars).toBe(1);
    expect(r3.personalBest).toBe(true);
    expect(s.coins).toBe(r1.coins + r2.coins + r3.coins);
  });

  it('keeps the ghost of the best race only', () => {
    const s = defaultSave();
    const ghost = Array.from({ length: 16 }, (_, i) => i);
    applyResult(s, course, event, result({ metric: 45, ghost }));
    expect(decodeGhost(s.ghosts['pine-race'])!.length).toBe(16);
    applyResult(s, course, event, result({ metric: 48, ghost: [1, 2, 3, 4, 5, 6, 7, 8] }));
    expect(decodeGhost(s.ghosts['pine-race'])!.length).toBe(16);
  });

  it('does not record a failed run', () => {
    const s = defaultSave();
    const r = applyResult(s, course, event, result({ failed: true, stars: 0 }));
    expect(r.coins).toBe(COIN.fail);
    expect(s.best['pine-race']).toBeUndefined();
    expect(s.stats.runs).toBe(1);
  });

  it('pays for new flakes, gaps and secrets only once', () => {
    const s = defaultSave();
    const r = result({ flakes: ['bunny:a', 'bunny:b'], gaps: ['g1'], secret: true, score: 1000 });
    const a = applyResult(s, course, null, r);
    expect(a.coins).toBe(COIN.finish + 4 + 2 * COIN.perFlake + COIN.perGap + COIN.secret);
    const b = applyResult(s, course, null, r);
    expect(b.coins).toBe(COIN.finish + 4);
  });

  it('caps style coins', () => {
    const s = defaultSave();
    expect(applyResult(s, course, null, result({ score: 1e7 })).coins).toBe(COIN.finish + COIN.scoreCap);
  });

  it('unlocks courses as stars accumulate', () => {
    const s = defaultSave();
    expect(isUnlocked(s, COURSES[0])).toBe(true);
    // Cup courses are open from the start; the rest unlock with stars.
    const locked = COURSES.find(c => c.unlock > 0)!;
    expect(isUnlocked(s, locked)).toBe(false);
    const bunny = findEvent('bunny-tutorial')!;
    const r = applyResult(s, bunny.course, bunny.event, result({ kind: 'tutorial', stars: 3, metric: 4, higherIsBetter: true }));
    expect(totalStars(s)).toBe(3);
    expect(r.unlockedCourses.map(c => c.id)).toEqual(COURSES.filter(c => c.unlock > 0 && c.unlock <= 3).map(c => c.id));
    expect(isUnlocked(s, locked)).toBe(locked.unlock <= 3);
  });

  it('beating the yeti unlocks the horns', () => {
    const s = defaultSave();
    const r = applyResult(s, course, event, result({ beatYeti: true }));
    expect(r.unlockedHat).toBe('horns');
    expect(s.owned.hats).toContain('horns');
    expect(applyResult(s, course, event, result({ beatYeti: true })).unlockedHat).toBeNull();
  });

  it('offers the next event, then the next unlocked course', () => {
    const s = defaultSave();
    const first = COURSES[0];
    expect(nextEvent(s, first.events[0].id)?.event.id).toBe(first.events[1].id);
    // After a course's last event comes the next open course (the cup courses are open from the start).
    const last = first.events[first.events.length - 1].id;
    expect(nextEvent(s, last)?.course.id).toBe(COURSES[1].id);
    const lastOpen = [...COURSES].reverse().find(c => c.unlock === 0)!, after = COURSES[COURSES.indexOf(lastOpen) + 1];
    const end = lastOpen.events[lastOpen.events.length - 1].id;
    expect(nextEvent(s, end)).toBeNull();
    s.stars['x'] = after.unlock;
    expect(nextEvent(s, end)?.course.id).toBe(after.id);
  });
});
