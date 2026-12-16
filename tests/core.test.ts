import { describe, expect, it } from 'vitest';
import { clamp, fmtInt, fmtTime, makeRng, wrapAngle } from '../src/core/math';
import { Combo } from '../src/game/combo';
import { airTrick, grindTrick, rotations } from '../src/sim/tricks';

describe('math', () => {
  it('clamps and wraps', () => {
    expect(clamp(5, 0, 1)).toBe(1);
    expect(clamp(-5, 0, 1)).toBe(0);
    expect(wrapAngle(Math.PI * 3)).toBeCloseTo(Math.PI);
    expect(wrapAngle(-Math.PI * 2.5)).toBeCloseTo(-Math.PI / 2);
  });
  it('rng is deterministic per seed', () => {
    const a = makeRng(42), b = makeRng(42), c = makeRng(43);
    const sa = [a(), a(), a()], sb = [b(), b(), b()];
    expect(sa).toEqual(sb);
    expect(c()).not.toBe(sa[0]);
    for (const v of sa) { expect(v).toBeGreaterThanOrEqual(0); expect(v).toBeLessThan(1); }
  });
  it('formats times and numbers', () => {
    expect(fmtTime(65.43)).toBe('1:05.4');
    expect(fmtTime(9.96)).toMatch(/^0:(09\.9|10\.0)$/);
    expect(fmtInt(12345.6)).toBe('12,346');
  });
});

describe('tricks', () => {
  it('names spins, flips and grabs', () => {
    expect(rotations(Math.PI * 2, 0).spinDeg).toBe(360);
    expect(airTrick(Math.PI * 2, 0, [], 1)?.name).toBe('360');
    expect(airTrick(0, -Math.PI * 2, [], 1.2)?.name).toBe('Backflip');
    expect(airTrick(Math.PI * 2, -Math.PI * 2, [], 1.4)?.name).toBe('Cork 360');
    expect(airTrick(0, 0, [{ type: 'mute', t: 1 }], 1)?.name).toBe('Tweaked Mute');
    expect(airTrick(0, 0, [{ type: 'indy', t: 0.4 }], 0.8)?.name).toBe('Indy');
  });
  it('ignores small hops but rewards big air', () => {
    expect(airTrick(0, 0, [], 0.4)).toBeNull();
    expect(airTrick(0, 0, [], 1.2)?.name).toBe('Big Air');
  });
  it('scores harder tricks higher', () => {
    const s360 = airTrick(Math.PI * 2, 0, [], 1)!.pts, s720 = airTrick(Math.PI * 4, 0, [], 1)!.pts, cork = airTrick(Math.PI * 2, -Math.PI * 2, [], 1)!.pts;
    expect(s720).toBeGreaterThan(s360);
    expect(cork).toBeGreaterThan(s720);
    expect(grindTrick('rail', 2).pts).toBeGreaterThan(grindTrick('rail', 0.5).pts);
  });
});

describe('combo', () => {
  it('multiplies chained tricks and banks when the timer runs out', () => {
    const c = new Combo();
    c.add('360', 260); c.add('Mute', 300);
    expect(c.total).toBe(560 * 2);
    expect(c.tick(1, true)).toBe(0); // held in the air
    expect(c.tick(Combo.WINDOW + 0.1, false)).toBe(1120);
    expect(c.active).toBe(false);
  });
  it('extras extend the chain without adding multiplier', () => {
    const c = new Combo();
    c.add('Close Call', 75, false);
    expect(c.mult).toBe(0);
    expect(c.total).toBe(75);
    c.timer = 0.1; c.extend(1.2);
    expect(c.timer).toBeCloseTo(1.2);
  });
  it('drops on a bail', () => {
    const c = new Combo();
    c.add('360', 260);
    c.drop();
    expect(c.total).toBe(0);
  });
});
