import { describe, expect, it } from 'vitest';
import { HOLD, HoldControls, type HoldSample } from '../src/game/hold';
import { Skier, type SkierInput } from '../src/sim/skier';
import { worldFor } from './helpers';

const W = 400, L = 50, R = 350, Y = 600;

describe('hold controls', () => {
  it('hands off runs straight and tucked', () => {
    const h = new HoldControls();
    expect(h.sample(0, false)).toMatchObject({ steer: 0, up: true, jump: false });
  });

  it('carves towards a held side, deeper the longer it is held', () => {
    const h = new HoldControls();
    h.down(1, L, Y, 0, W);
    const a = h.sample(0.01, false), b = h.sample(HOLD.edgeRamp + 0.05, false);
    expect(a.steer).toBeCloseTo(HOLD.edgeStart, 1);
    expect(a.up).toBe(false);
    expect(b.steer).toBe(1);
    h.up(1, 1); h.down(2, R, Y, 1, W);
    expect(h.sample(1.5, false).steer).toBe(-1);
    expect(h.marks.map(m => m.kind)).toEqual(['touch', 'touch']);
  });

  it('a quick side switch overlapping both thumbs does not jump', () => {
    const h = new HoldControls();
    h.down(1, L, Y, 0, W); h.down(2, R, Y, 0.5, W);
    expect(h.sample(0.55, false).jump).toBe(false);
    h.up(1, 0.58);
    const s = h.sample(0.6, false);
    expect(s.jump).toBe(false);
    expect(s.steer).toBeLessThan(0);
    expect(h.marks.some(m => m.kind === 'pop')).toBe(false);
  });

  it('holding both a beat loads a jump; lifting either thumb pops', () => {
    const h = new HoldControls();
    h.down(1, L, Y, 0, W); h.down(2, R, Y, 0.02, W);
    expect(h.sample(0.02 + HOLD.armTime + 0.05, false)).toMatchObject({ up: true, jump: true, steer: 0 });
    h.up(1, 0.4);
    const after = h.sample(0.41, false);
    expect(after.jump).toBe(false);
    expect(after.steer).toBeLessThan(0); // carrying on with the thumb still down
    expect(h.marks.filter(m => m.kind === 'pop')).toHaveLength(1);
    h.up(2, 0.5);
    expect(h.marks.filter(m => m.kind === 'pop')).toHaveLength(1);
  });

  it('swiping a thumb up fires the held item once', () => {
    const h = new HoldControls();
    h.down(1, L, Y, 0, W); h.move(1, Y - HOLD.dragY - 10);
    expect(h.sample(0.1, false).item).toBe(true);
    expect(h.sample(0.12, false).item).toBe(false);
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
    expect(h.sample(HOLD.edgeRamp + 0.05, false)).toMatchObject({ down: true, steer: 1 });
  });
});

describe('hold controls drive the skier', () => {
  const ride = (frames: (t: number) => SkierInput, secs: number, v = 12) => {
    const w = worldFor('bunny'), s = new Skier(w, { speed: 1, turn: 1, pop: 1, spin: 1 });
    const z = 120;
    s.reset(w.cx(z), z, w.terrain.fallYaw(z), v);
    let air = false, peak = 0;
    for (let t = 0; t < secs; t += 1 / 60) {
      s.tick(1 / 60, frames(t));
      air ||= s.airborne;
      peak = Math.max(peak, Math.abs(s.heading - w.terrain.fallYaw(s.z)));
    }
    return { air, peak, off: Math.abs(s.heading - w.terrain.fallYaw(s.z)) };
  };
  const inp = (o: Partial<SkierInput>): SkierInput => ({ steer: 0, up: false, down: false, jump: false, grab: false, ...o });

  it('letting the loaded jump go pops an ollie', () => {
    expect(ride(t => (t < 0.4 ? inp({ up: true, jump: true }) : inp({})), 1.2).air).toBe(true);
  });

  it('a cancel (drop) lets the crouch go without a jump', () => {
    expect(ride(t => (t < 0.4 ? inp({ up: true, jump: true }) : inp({ steer: -1, drop: t < 0.42 })), 1.2).air).toBe(false);
  });

  it('letting go of a turn holds the line instead of snapping back down the hill', () => {
    const held = ride(t => inp({ steer: t < 0.5 ? 1 : 0 }), 0.5).off;
    const after = ride(t => inp({ steer: t < 0.5 ? 1 : 0 }), 0.9).off;
    expect(held).toBeGreaterThan(0.5);
    expect(after).toBeGreaterThan(held * 0.75);
  });

  it('hands off, the skis drift back down the run over a few seconds', () => {
    // Not all the way: off to the side of the run, the valley's tilt angles you back toward the middle.
    expect(ride(t => inp({ steer: t < 0.5 ? 1 : 0 }), 6).off).toBeLessThan(0.45);
  });

  it('a held turn keeps turning', () => {
    const { peak } = ride(() => inp({ steer: 1 }), 1.2, 14);
    expect(peak).toBeGreaterThan(1.6);
  });
});
