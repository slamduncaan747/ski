import { S, T, type TrackDef } from '../def';

/**
 * Aurora Summit: the cup finale at night. A lantern-lit ridge with nothing either side, three tight
 * switchbacks down the north face, an ice village split, the Big Leap and a last wall-free run under
 * the aurora.
 */
export const SUMMIT: TrackDef = {
  id: 'summit',
  name: 'Aurora Summit',
  blurb: 'A wall-free ridge, switchbacks and the Big Leap under the northern lights.',
  theme: 'summit',
  y0: 4200,
  heading: 120,
  music: { root: 123.5, bpm: 148 },
  segs: [
    S(60, { grade: 0.08, w: 11, walls: 'both', side: 'hill', feats: [{ f: 'boxes', at: 45 }] }),
    T(-60, 45, { grade: 0.14 }),
    S(95, { walls: 'none', side: 'ridge', w: 10, feats: [{ f: 'zone', at: 0, name: 'Starlight Ridge' }, { f: 'boost', at: 50 }] }),
    T(70, 42, { walls: 'none' }),
    S(65, { walls: 'none', feats: [{ f: 'kick', at: 25, h: 1.4, len: 9 }] }),
    T(-50, 50, { walls: 'both', side: 'hill' }),
    S(30, { w: 11 }),
    T(170, 22, { grade: 0.1, side: 'cliffL', feats: [{ f: 'zone', at: 0, name: 'Switchbacks' }] }),
    S(50, { grade: 0.22, side: 'cliffR' }),
    T(-170, 22, { grade: 0.1, side: 'cliffR' }),
    S(50, { grade: 0.22, side: 'cliffL' }),
    T(170, 22, { grade: 0.1, side: 'cliffL' }),
    S(70, { grade: 0.16, w: 12, side: 'hill', feats: [{ f: 'boxes', at: 40 }] }),
    T(-80, 36),
    S(125, { grade: 0.12, w: 14, feats: [{ f: 'zone', at: 5, name: 'Ice Village' }, { f: 'divide', at: 15, len: 85, d0: -2.4, d1: 2.4, kind: 'chalet' }, { f: 'boost', at: 50, d: -9 }] }),
    T(100, 30, { w: 11 }),
    S(60, { grade: 0.15, feats: [{ f: 'boxes', at: 40 }] }),
    T(-360, 26, { grade: 0.14, feats: [{ f: 'zone', at: 0, name: 'Aurora Corkscrew' }, { f: 'boost', at: 120 }] }),
    S(110, { walls: 'none', side: 'ridge', w: 10, feats: [{ f: 'zone', at: 0, name: 'Glacier Ridge' }] }),
    T(80, 40, { walls: 'none' }),
    S(80, { walls: 'none', feats: [{ f: 'kick', at: 30, h: 1.5, len: 9 }] }),
    T(-120, 26, { walls: 'both', side: 'hill' }),
    S(90, { w: 11, feats: [{ f: 'boxes', at: 30 }, { f: 'ice', at: 45, len: 40 }] }),
    T(130, 24),
    S(70, { grade: 0.18 }),
    T(-100, 28, { w: 11 }),
    S(95, { grade: 0.24, feats: [{ f: 'kick', at: 45, h: 3.0, len: 13, gap: 18 }, { f: 'zone', at: 40, name: 'The Big Leap' }] }),
    T(-90, 34, { walls: 'none', side: 'ridge', grade: 0.15 }),
    S(75, { walls: 'none', side: 'ridge', w: 10 }),
    T(90, 34, { walls: 'both', side: 'hill' }),
    S(165, { grade: 0.14, w: 12, feats: [{ f: 'boxes', at: 30 }, { f: 'roll', at: 70, len: 60, amp: 0.6, wl: 13 }] }),
  ],
};
