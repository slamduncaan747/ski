import { describe, expect, it } from 'vitest';
import { cupDone, cupPlace, cupRace, cupTable, matchRivals, nextRating, POINTS, ratingSkill, scoreRace, startCup } from '../src/game/cup';
import { COURSES, CUPS } from '../src/world/courses';
import { cupLock, isUnlocked } from '../src/game/progress';
import { defaultSave } from '../src/game/save';

describe('cups', () => {
  it('every cup is four real power races', () => {
    for (const c of CUPS) {
      const run = startCup(c.id, 1000, 'rental', 1)!;
      expect(run, c.id).toBeTruthy();
      expect(c.races).toHaveLength(4);
      for (let i = 0; i < 4; i++) { run.i = i; expect(cupRace(run).event.kind).toBe('power'); }
      expect(cupDone(run)).toBe(true);
    }
  });

  it('scores races on points and ranks the table', () => {
    const run = startCup(CUPS[0].id, 1000, 'rental', 1)!;
    scoreRace(run, [2, 0, 1, 3, 4, 5]);
    expect(run.points[2]).toBe(POINTS[0]);
    expect(cupPlace(run)).toBe(2);
    scoreRace(run, [0, 1, 3, 4, 5, 2]);
    expect(run.points[0]).toBe(POINTS[1] + POINTS[0]);
    expect(cupTable(run)[0].id).toBe(0);
    expect(cupPlace(run)).toBe(1);
  });

  it('matches rivals to your rating, on your skis', () => {
    const lo = matchRivals(900, 'twin', 3), hi = matchRivals(1400, 'twin', 3);
    expect(lo.every(r => r.ski === 'twin' && !r.yeti)).toBe(true);
    const avg = (rs: typeof lo) => rs.reduce((a, r) => a + r.skill, 0) / rs.length;
    expect(avg(hi)).toBeGreaterThan(avg(lo) + 0.3);
    expect(ratingSkill(5000)).toBeLessThanOrEqual(0.97);
  });

  it('winning raises your rating, losing lowers it', () => {
    expect(nextRating(1000, 1, 6)).toBeGreaterThan(1000);
    expect(nextRating(1000, 6, 6)).toBeLessThan(1000);
    expect(nextRating(1000, 1, 6) - 1000).toBe(1000 - nextRating(1000, 6, 6));
  });

  it('later cups and their mountains open when the cup before is finished', () => {
    const s = defaultSave(), aurora = CUPS.find(c => c.requires)!, neon = COURSES.find(c => c.id === 'starroad')!;
    expect(cupLock(s, aurora)?.id).toBe(aurora.requires);
    expect(isUnlocked(s, neon)).toBe(false);
    s.cups[aurora.requires!] = 4;
    expect(cupLock(s, aurora)).toBeNull();
    expect(isUnlocked(s, neon)).toBe(true);
    expect(matchRivals(1000, 'rental', 1, aurora.level)[2].skill).toBeGreaterThan(matchRivals(1000, 'rental', 1)[2].skill);
  });
});
