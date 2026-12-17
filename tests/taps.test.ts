import { describe, expect, it } from 'vitest';
import { TAP, TapControls } from '../src/game/taps';
import { Skier, STRIDE } from '../src/sim/skier';
import { ALL_EVENTS } from '../src/world/courses';
import { BUNNY } from '../src/world/courses/bunny';
import { World } from '../src/world/world';
import { simulate } from './helpers';

const W = 400; // screen width: x < 200 is the left side
const L = 100, R = 300;

/** Sample every frame from t0 to t1 and collect strides and whether jump was ever held. */
function run(c: TapControls, t0: number, t1: number, airborne = false) {
  const strides: number[] = [];
  let jump = false, jumpFrames = 0;
  for (let t = t0; t <= t1 + 1e-9; t += 1 / 60) {
    const s = c.sample(t, airborne);
    if (s.jump) { jump = true; jumpFrames++; }
    while (c.peekStride()) { strides.push(c.peekStride()); c.takeStride(); }
  }
  return { strides, jump, jumpFrames };
}

describe('tap controls', () => {
  it('turns alternating taps into alternating strides', () => {
    const c = new TapControls();
    for (let i = 0; i < 6; i++) {
      const t = i * 0.2, id = i;
      c.down(id, i % 2 ? R : L, 300, t, W);
      c.up(id);
    }
    const r = run(c, 0, 1.4);
    expect(r.strides).toEqual([1, -1, 1, -1, 1, -1]);
    expect(r.jump).toBe(false);
  });

  it('makes a jump from taps on both sides inside the pair window, with no strides', () => {
    const c = new TapControls();
    c.down(1, L, 300, 1.0, W);
    expect(c.down(2, R, 300, 1.0 + TAP.pairWindow * 0.6, W)).toBe('jump');
    // Held: crouching.
    expect(c.sample(1.3, false).jump).toBe(true);
    c.up(1);
    // Let go of either finger and the jump is released (it pops).
    expect(c.sample(1.32, false).jump).toBe(false);
    c.up(2);
    expect(run(c, 1.32, 1.8).strides).toEqual([]);
  });

  it('keeps a lightning-quick double tap held long enough to hop', () => {
    const c = new TapControls();
    c.down(1, L, 300, 2.0, W); c.up(1);
    c.down(2, R, 300, 2.03, W); c.up(2);
    const r = run(c, 2.03, 2.4);
    expect(r.jump).toBe(true);
    expect(r.jumpFrames).toBeGreaterThanOrEqual(3);
    expect(r.strides).toEqual([]);
  });

  it('treats taps just outside the window, or on the same side, as strides', () => {
    const c = new TapControls();
    c.down(1, L, 300, 0, W); c.up(1);
    c.down(2, R, 300, TAP.pairWindow + 0.03, W); c.up(2);
    c.down(3, R, 300, 0.4, W); c.up(3);
    c.down(4, R, 300, 0.42, W); c.up(4);
    const r = run(c, 0, 0.8);
    expect(r.jump).toBe(false);
    expect(r.strides).toEqual([1, -1, -1, -1]);
  });

  it('steers toward a held side after a short delay, harder the longer it is held', () => {
    const c = new TapControls();
    c.down(1, L, 300, 0, W);
    expect(c.sample(0.1, false).steer).toBe(0);
    const early = c.sample(TAP.holdDelay + 0.02, false).steer, late = c.sample(1, false).steer;
    expect(early).toBeGreaterThan(0.5);
    expect(late).toBe(1);
    c.move(1, 300 + TAP.dragY + 5);
    expect(c.sample(1.1, false).down).toBe(true);
    c.up(1);
    expect(c.sample(1.2, false).steer).toBe(0);
  });

  it('spins with one side and grabs with both in the air', () => {
    const c = new TapControls();
    c.down(1, R, 300, 0, W);
    expect(c.sample(0.1, true).steer).toBe(-1);
    c.down(2, L, 300, 0.2, W);
    const s = c.sample(0.3, true);
    expect(s.grab).toBe(true);
    expect(s.steer).toBe(0);
    // Both thumbs down together in the air grab rather than queue a jump for landing.
    const d = new TapControls();
    d.down(1, L, 300, 0, W); d.down(2, R, 300, 0.02, W);
    expect(d.sample(0.05, true)).toMatchObject({ grab: true, jump: false });
    expect(d.sample(0.1, false).jump).toBe(false);
  });

  it('does not bank strides while airborne and caps the queue', () => {
    const c = new TapControls();
    c.down(1, L, 300, 0, W); c.up(1);
    expect(run(c, 0, 0.3, true).strides).toEqual([]);
    for (let i = 0; i < 6; i++) { c.down(10 + i, i % 2 ? R : L, 300, 1 + i * 0.1, W); c.up(10 + i); }
    for (let t = 1; t < 1.8; t += 1 / 60) c.sample(t, false);
    let n = 0;
    while (c.peekStride()) { c.takeStride(); n++; }
    expect(n).toBe(TAP.maxQueued);
  });
});

describe('skating strides', () => {
  const stats = { speed: 1, turn: 1, pop: 1, spin: 1 };
  /** A plain, gently sloped test hill: no features, trees or props to get in the way. */
  const hill = new World({
    ...BUNNY, id: 'test-hill', center: [], slopes: [[-200, 0.05], [3000, 0.05]], bumps: 0, features: [], kickers: [], rails: [],
    trees: { density: 0, islands: [] }, rocks: [], props: [], gaps: [], flakes: [], events: [],
  });
  /** Ride the test hill for `secs`, pushing at `rate` per second. */
  function skate(rate: number, secs: number, alternate = true): number {
    const s = new Skier(hill, stats);
    s.reset(0, 50, 0, 4);
    const every = Math.round(60 / rate);
    let side = 1;
    for (let i = 0; i < secs * 60; i++) {
      const push = rate > 0 && i % every === 0;
      s.tick(1 / 60, { steer: 0, up: false, down: false, jump: false, grab: false, stride: push ? side : 0 });
      if (push && alternate) side = -side;
    }
    return s.speed;
  }

  it('goes faster the faster you tap', () => {
    const none = skate(0, 4), slow = skate(2.5, 4), fast = skate(6, 4);
    expect(slow).toBeGreaterThan(none + 1);
    expect(fast).toBeGreaterThan(slow + 1);
  });

  it('rewards alternating feet over pushing with one', () => {
    expect(skate(5, 4, true)).toBeGreaterThan(skate(5, 4, false) + 1);
  });

  it('cannot push past the stride cap', () => {
    const ride = (stride: number) => {
      const s = new Skier(hill, stats);
      s.reset(0, 50, 0, STRIDE.cap + 2);
      s.tick(1 / 60, { steer: 0, up: false, down: false, jump: false, grab: false, stride });
      return s.speed;
    };
    expect(ride(1)).toBeCloseTo(ride(0), 6);
  });
});

describe('touch balance', () => {
  // A steady four taps a second should ride about as fast as a keyboard tuck; frantic tapping
  // pays off, with diminishing returns, but must not make the star times trivial.
  for (const id of ['pine-race', 'glacier-race', 'bunny-slalom']) {
    it(`${id}: tapping is fair against tucking`, () => {
      const { course, event } = ALL_EVENTS.find(e => e.event.id === id)!;
      const time = (o: object) => simulate(course, event, { skill: 1, seed: 3, ...o }).result.time;
      const tuck = time({}), tap4 = time({ taps: 4 }), tap10 = time({ taps: 10 });
      expect(Math.abs(tap4 / tuck - 1)).toBeLessThan(0.04);
      expect(tap10).toBeLessThan(tap4);
      expect(tap10 / tuck).toBeGreaterThan(0.9);
    });
  }
});
