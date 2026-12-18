import { describe, expect, it } from 'vitest';
import { ALL_EVENTS, COURSES, CUPS, findEvent, MAX_STARS } from '../src/world/courses';
import { worldFor } from './helpers';

describe('course data', () => {
  it('has unique ids and a sensible unlock curve', () => {
    const ids = ALL_EVENTS.map(e => e.event.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(new Set(COURSES.map(c => c.id)).size).toBe(COURSES.length);
    expect(COURSES[0].unlock).toBe(0);
    // Cup courses are open from the start; the other mountains unlock one by one with stars.
    const inCup = new Set(CUPS.flatMap(c => c.races.map(r => findEvent(r)!.course.id)));
    for (const id of inCup) expect(COURSES.find(c => c.id === id)!.unlock).toBe(0);
    const ladder = COURSES.filter(c => !inCup.has(c.id));
    for (let i = 1; i < ladder.length; i++) {
      expect(ladder[i].unlock).toBeGreaterThan(ladder[i - 1].unlock);
      // Each course is unlockable with the stars available before it.
      const before = COURSES.slice(0, COURSES.indexOf(ladder[i])).reduce((n, c) => n + c.events.length * 3, 0);
      expect(ladder[i].unlock).toBeLessThanOrEqual(before * 0.7);
    }
    expect(MAX_STARS).toBe(ALL_EVENTS.length * 3);
  });

  it('star thresholds get harder in the right direction', () => {
    for (const { event: e } of ALL_EVENTS) {
      const [a, b, c] = e.stars;
      const lowerIsBetter = e.kind === 'race' || e.kind === 'slalom' || e.kind === 'rivals' || e.kind === 'power';
      if (lowerIsBetter) { expect(a, e.id).toBeGreaterThan(b); expect(b, e.id).toBeGreaterThan(c); }
      else { expect(a, e.id).toBeLessThan(b); expect(b, e.id).toBeLessThan(c); }
      if (e.kind === 'rivals' || e.kind === 'power') expect(e.rivals?.length, e.id).toBeGreaterThanOrEqual(2);
      if (e.kind === 'collect') expect(e.pickups?.length, e.id).toBeGreaterThan(0);
      if (e.kind === 'slalom') expect(e.slalom, e.id).toBeTruthy();
      if (e.kind === 'avalanche') expect(e.avalanche, e.id).toBeTruthy();
    }
  });
});

describe.each(COURSES.map(c => [c.id, c] as const))('world %s', (_id, def) => {
  const w = worldFor(def);
  const T = w.terrain;

  it('has a finite, downhill heightfield', () => {
    let prev = Infinity;
    for (let z = 0; z <= def.length; z += 25) {
      // A floating road can split into two ribbons with nothing between them: skip the void.
      if (def.floating && T.pisteDist(T.cx(z), z) > 0) continue;
      const h = T.heightAt(T.cx(z), z);
      expect(Number.isFinite(h)).toBe(true);
      expect(h).toBeLessThan(prev + 3);
      prev = h;
    }
    expect(T.heightAt(T.cx(def.length), def.length)).toBeLessThan(T.heightAt(T.cx(0), 0) - def.length * 0.05);
  });

  /** Trees actually within `rad` of a point (near() is only a broad-phase lookup). */
  const treesAt = (x: number, z: number, rad: number) => w.near(x, z, rad).filter(o => o.kind === 'tree' && Math.hypot(o.x - x, o.z - z) < rad + o.r);

  it('keeps the start gate and features clear of obstacles', () => {
    expect(w.near(T.cx(0), 0, 6).filter(o => Math.hypot(o.x - T.cx(0), o.z) < 6 + o.r)).toEqual([]);
    for (const k of w.kickers) expect(treesAt(k.x, k.z, k.hw + 1), `kicker @${k.z}`).toEqual([]);
    for (const r of w.rails) expect(treesAt(r.x, r.z, 1.5), `rail @${r.z}`).toEqual([]);
    for (const { event } of ALL_EVENTS.filter(e => e.course.id === def.id)) {
      for (const g of w.makeGates(event)) {
        expect(Math.abs(g.x - T.cx(g.z)), `${event.id} gate ${g.i}`).toBeLessThan(def.pisteW);
        expect(treesAt(g.x, g.z, g.w / 2), `${event.id} gate ${g.i}`).toEqual([]);
      }
    }
  });

  it('places pickups above the snow', () => {
    const specs = [...def.flakes, ...def.events.flatMap(e => e.pickups ?? [])];
    for (const p of w.resolvePickups(specs, 'x')) {
      expect(p.y).toBeGreaterThan(w.heightAt(p.x, p.z));
      expect(Number.isFinite(p.x + p.y + p.z)).toBe(true);
    }
  });

  it('has its secret off the main line but inside the valley', () => {
    const lx = Math.abs(def.secret.lx);
    expect(lx).toBeGreaterThan(def.pisteW * 0.5);
    expect(lx).toBeLessThan(T.wallW(def.secret.z) + 4);
  });
});
