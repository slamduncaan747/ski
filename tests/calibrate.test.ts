/**
 * Calibration report: how bots of different skill score on every event, next to its star
 * thresholds. Run with `npm run calibrate`. The assertions keep the career beatable but not trivial:
 * a strong bot earns at least one star, and a sloppy one doesn't walk away with three.
 */
import { describe, expect, it } from 'vitest';
import { ALL_EVENTS } from '../src/world/courses';
import { fmtMetric } from '../src/ui/format';
import { simulate } from './helpers';

describe('calibration', () => {
  for (const { course, event } of ALL_EVENTS) {
    it(`${event.id} is beatable but not trivial`, () => {
      const strong = simulate(course, event, { skill: 1, seed: 3, risk: 1 }).result;
      const weak = simulate(course, event, { skill: 0.6, seed: 4, tricks: false, casual: true }).result;
      const fmt = (r: typeof strong) => `${r.failed ? 'FAILED' : fmtMetric(event, r.metric)} (${r.stars}★, ${r.time.toFixed(1)}s, ${r.crashes} crashes)`;
      console.log(`${event.id.padEnd(18)} stars ${event.stars.map(t => fmtMetric(event, t)).join(' / ').padEnd(28)} strong ${fmt(strong).padEnd(36)} weak ${fmt(weak)}`);
      expect(strong.stars).toBeGreaterThanOrEqual(1);
      expect(weak.stars).toBeLessThan(3);
    });
  }
});
