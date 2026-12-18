/**
 * Calibration report: how bots of different skill score on every event, next to its star
 * thresholds. Run with `npm run calibrate`. The assertions keep the career beatable but not trivial:
 * a strong bot earns at least one star, and a sloppy one doesn't walk away with three.
 */
import { describe, expect, it } from 'vitest';
import { ALL_EVENTS } from '../src/world/courses';
import { fmtMetric } from '../src/ui/format';
import { expectedSkis } from '../src/game/gear';
import { simulate } from './helpers';

describe('calibration', () => {
  for (const { course, event } of ALL_EVENTS) {
    // Ride the best skis a player could own by the time the course unlocks.
    const stats = expectedSkis(course.unlock);
    if (event.kind === 'power') {
      // Power races are chaotic by design (one snowball can cost you three places), so judge them over a spread of seeds.
      it(`${event.id} is winnable on average but not a walkover`, () => {
        const seeds = [1, 2, 3, 4, 5, 6, 7, 8];
        const strong = seeds.map(seed => simulate(course, event, { skill: 1, seed, risk: 1, stats }).result);
        const weak = seeds.map(seed => simulate(course, event, { skill: 0.6, seed, tricks: false, casual: true, stats }).result);
        const places = (rs: typeof strong) => rs.map(r => r.place ?? 0).join(' ');
        const avg = (rs: typeof strong) => rs.reduce((n, r) => n + r.stars, 0) / rs.length;
        console.log(`${event.id.padEnd(18)} stars ${event.stars.map(t => fmtMetric(event, t)).join(' / ').padEnd(28)} strong places ${places(strong)} (${avg(strong).toFixed(1)}★ avg)   weak ${places(weak)} (${avg(weak).toFixed(1)}★ avg)`);
        expect(avg(strong)).toBeGreaterThanOrEqual(1);
        expect(avg(weak)).toBeLessThan(avg(strong));
        expect(weak.filter(r => r.stars === 3).length).toBeLessThanOrEqual(2);
      }, 60000);
      continue;
    }
    it(`${event.id} is beatable but not trivial`, () => {
      const strong = simulate(course, event, { skill: 1, seed: 3, risk: 1, stats }).result;
      const weak = simulate(course, event, { skill: 0.6, seed: 4, tricks: false, casual: true, stats }).result;
      const fmt = (r: typeof strong) => `${r.failed ? 'FAILED' : fmtMetric(event, r.metric)} (${r.stars}★, ${r.time.toFixed(1)}s, ${r.crashes} crashes)`;
      console.log(`${event.id.padEnd(18)} stars ${event.stars.map(t => fmtMetric(event, t)).join(' / ').padEnd(28)} strong ${fmt(strong).padEnd(36)} weak ${fmt(weak)}`);
      expect(strong.stars).toBeGreaterThanOrEqual(1);
      expect(weak.stars).toBeLessThan(3);
    });
  }
});
