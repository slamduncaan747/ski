import { describe, expect, it } from 'vitest';
import { HOLD, HoldControls, type HoldSample } from '../src/game/hold';
import { Skier, type SkierInput } from '../src/sim/skier';
import { worldFor } from './helpers';

const W = 400, L = 50, R = 350, Y = 600;

describe('hold controls', () => {
  it('steers towards a held side, biting harder the longer it is held', () => {
    const h = new HoldControls();
    h.down(1, L, Y, 0, W);
    const a = h.sample(0.01, false), b = h.sample(HOLD.edgeRamp + 0.05, false);
    expect(a.steer).toBeCloseTo(HOLD.edgeStart, 1);
    expect(b.steer).toBe(1);
    h.up(1, 1); h.down(2, R, Y, 1, W);
    expect(h.sample(1.5, false).steer).toBe(-1);
    expect(h.marks.map(m => m.kind)).toEqual(['touch', 'touch']);
  });

  it('holding both tucks and loads; lifting both together pops', () => {
    const h = new HoldControls();
    h.down(1, L, Y, 0, W); h.down(2, R, Y, 0.02, W);
    const held = h.sample(0.4, false);
    expect(held).toMatchObject({ up: true, jump: true, steer: 0 });
    h.up(1, 0.5); h.up(2, 0.55);
    const after = h.sample(0.56, false);
    expect(after.jump).toBe(false);
    expect(after.drop).toBe(false);
    expect(h.marks.some(m => m.kind === 'pop')).toBe(true);
  });

  it('lifting one finger first hands off into a carve without a jump', () => {
    const h = new HoldControls();
    h.down(1, L, Y, 0, W); h.down(2, R, Y, 0.02, W);
    h.sample(0.3, false);
    h.up(1, 0.4);
    const inWindow = h.sample(0.45, false);
    expect(inWindow.jump).toBe(true); // still loaded while the pop window is open
    expect(inWindow.steer).toBeLessThan(0); // already leaning onto the finger still down
    const late = h.sample(0.4 + HOLD.releaseWindow + 0.02, false);
    expect(late.drop).toBe(true);
    expect(late.jump).toBe(false);
    h.up(2, 0.9);
    expect(h.sample(0.95, false).jump).toBe(false);
    expect(h.marks.some(m => m.kind === 'pop')).toBe(false);
  });

  it('in the air: one side spins, both flip, hands-off grabs on a big air', () => {
    const h = new HoldControls();
    h.sample(0, true);
    h.down(1, L, Y, 0.1, W);
    expect(h.sample(0.15, true).steer).toBe(1);
    h.down(2, R, Y, 0.2, W);
    const both: HoldSample = h.sample(0.25, true);
    expect(both.down).toBe(true);
    expect(both.steer).toBe(0);
    h.up(1, 0.3); h.up(2, 0.3);
    expect(h.sample(0.35, true).grab).toBe(false);
    expect(h.sample(HOLD.autoGrab + 0.1, true).grab).toBe(true);
  });

  it('dragging a held finger down brakes', () => {
    const h = new HoldControls();
    h.down(1, L, Y, 0, W); h.move(1, Y + HOLD.dragY + 10);
    expect(h.sample(0.3, false)).toMatchObject({ down: true, steer: 1 });
  });
});

describe('hold controls drive the skier', () => {
  const ride = (frames: (t: number) => SkierInput, secs: number) => {
    const w = worldFor('bunny'), s = new Skier(w, { speed: 1, turn: 1, pop: 1, spin: 1 });
    const z = 120;
    s.reset(w.cx(z), z, w.terrain.fallYaw(z), 12);
    let air = false;
    for (let t = 0; t < secs; t += 1 / 60) { s.tick(1 / 60, frames(t)); air ||= s.airborne; }
    return air;
  };
  const inp = (o: Partial<SkierInput>): SkierInput => ({ steer: 0, up: false, down: false, jump: false, grab: false, ...o });

  it('lifting both fingers pops an ollie', () => {
    expect(ride(t => (t < 0.4 ? inp({ up: true, jump: true }) : inp({})), 1.2)).toBe(true);
  });

  it('a hand-off (drop) lets the crouch go without a jump', () => {
    expect(ride(t => (t < 0.4 ? inp({ up: true, jump: true }) : inp({ steer: -1, drop: t < 0.42 })), 1.2)).toBe(false);
  });
});
