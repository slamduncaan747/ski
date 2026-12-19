import { describe, expect, it } from 'vitest';
import { Hit, Track } from '../src/track/track';
import { CUP, TRACKS } from '../src/track/tracks';
import { overlaps, runBot } from './helpers';

describe.each(TRACKS.map(d => [d.id, d] as const))('track %s', (_id, def) => {
  const t = new Track(def);

  it('is a full-length course (2.3–3.0 km)', () => {
    expect(t.length).toBeGreaterThan(2300);
    expect(t.length).toBeLessThan(3000);
    expect(t.drop()).toBeGreaterThan(200);
  });

  it('twists like a kart track: lots of turning, big banked corners', () => {
    let turn = 0, maxBank = 0;
    for (let i = 1; i < t.n; i++) {
      const a0 = Math.atan2(t.tx[i - 1], t.tz[i - 1]), a1 = Math.atan2(t.tx[i], t.tz[i]);
      let d = a1 - a0;
      d -= Math.round(d / (Math.PI * 2)) * Math.PI * 2;
      turn += Math.abs(d);
      maxBank = Math.max(maxBank, Math.abs(t.bank[i]));
    }
    expect(turn * 180 / Math.PI).toBeGreaterThan(1500);
    expect(maxBank).toBeGreaterThan(0.4);
  });

  it('never runs through itself', () => {
    expect(overlaps(t)).toEqual([]);
  });

  it('has orthonormal frames and a ground under the centre line', () => {
    const h = new Hit();
    for (let i = 0; i < t.n; i += 37) {
      const r = [t.rx[i], t.ry[i], t.rz[i]], u = [t.ux[i], t.uy[i], t.uz[i]], f = [t.tx[i], t.ty[i], t.tz[i]];
      const dot = (a: number[], b: number[]) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
      expect(Math.abs(dot(r, u))).toBeLessThan(1e-3);
      expect(Math.abs(dot(r, f))).toBeLessThan(1e-3);
      expect(Math.abs(dot(u, u) - 1)).toBeLessThan(1e-3);
      t.query(t.cx[i], t.cy[i] + 0.5, t.cz[i], i, h);
      expect(Math.abs(h.i - i)).toBeLessThanOrEqual(2);
      expect(Math.abs(h.d)).toBeLessThan(0.3);
    }
  });

  it('has item boxes, named zones and set pieces', () => {
    expect(t.boxes.length).toBeGreaterThanOrEqual(10);
    expect(t.zones.length).toBeGreaterThanOrEqual(5);
    expect(t.kicks.length).toBeGreaterThanOrEqual(2);
    expect(t.dividers.length).toBeGreaterThanOrEqual(1);
  });

  it('is raceable: rivals of any skill finish in 85–140 s without falling', () => {
    for (const skill of [1, 0.45]) {
      const r = runBot(t, skill, 3);
      expect(r.finished).toBe(true);
      expect(r.falls).toBe(0);
      expect(r.walls).toBeLessThan(6);
      expect(r.time).toBeGreaterThan(85);
      expect(r.time).toBeLessThan(140);
      expect(r.turbos).toBeGreaterThan(4);
    }
  });
});

describe('the cup', () => {
  it('has four tracks in four different worlds', () => {
    expect(CUP.tracks).toHaveLength(4);
    expect(new Set(TRACKS.map(t => t.theme)).size).toBe(4);
  });
});
