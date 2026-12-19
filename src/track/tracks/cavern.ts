import { S, T, type TrackDef } from '../def';

/**
 * Crystal Cavern: a bright glacier run that dives into a glowing ice cave, corkscrews down the Great
 * Spiral, slaloms between crystal columns, splits around an ice pillar, leaps an underground abyss and
 * shoots out along a frozen river into daylight.
 */
export const CAVERN: TrackDef = {
  id: 'cavern',
  name: 'Crystal Cavern',
  blurb: 'Dive into a glowing ice cave and corkscrew down the Great Spiral.',
  theme: 'cavern',
  y0: 3000,
  heading: 30,
  music: { root: 146.8, bpm: 138 },
  segs: [
    S(65, { grade: 0.1, w: 11, walls: 'both', side: 'hill', feats: [{ f: 'boxes', at: 48 }] }),
    T(-80, 40, { grade: 0.15 }),
    S(70, { feats: [{ f: 'boost', at: 30 }, { f: 'zone', at: 0, name: 'Glacier Run' }] }),
    T(120, 27),
    S(55, { grade: 0.18, feats: [{ f: 'kick', at: 22, h: 1.6, len: 9 }] }),
    T(-70, 34),
    S(90, { w: 10, side: 'cave', feats: [{ f: 'tunnel', at: 10, len: 80, kind: 'ice' }, { f: 'zone', at: 10, name: 'Crystal Cavern' }, { f: 'ice', at: 30, len: 40 }] }),
    T(560, 23, { grade: 0.13, w: 10, side: 'cave', feats: [{ f: 'zone', at: 0, name: 'The Great Spiral' }, { f: 'boxes', at: 140 }, { f: 'boost', at: 250 }] }),
    S(45, { grade: 0.16 }),
    T(-90, 27, { feats: [{ f: 'zone', at: 0, name: 'Crystal Slalom' }] }),
    T(90, 27),
    T(-90, 27),
    S(105, { w: 13, feats: [{ f: 'divide', at: 10, len: 85, d0: -2.2, d1: 2.2, kind: 'ice' }, { f: 'ice', at: 0, len: 105 }, { f: 'boxes', at: 50, n: 4 }] }),
    T(140, 24, { w: 10 }),
    S(80, { grade: 0.2, feats: [{ f: 'kick', at: 30, h: 2.0, len: 10, gap: 10 }, { f: 'zone', at: 30, name: 'Abyss Jump' }] }),
    T(-110, 28, { grade: 0.14 }),
    S(125, { grade: 0.17, feats: [{ f: 'roll', at: 10, len: 105, amp: 0.7, wl: 14 }, { f: 'ice', at: 10, len: 105 }, { f: 'zone', at: 5, name: 'Frozen River' }] }),
    T(-100, 26, { grade: 0.13 }),
    S(75, { w: 10, side: 'cave', feats: [{ f: 'tunnel', at: 0, len: 75, kind: 'ice' }, { f: 'zone', at: 0, name: 'Crystal Mines' }, { f: 'boxes', at: 40 }] }),
    T(130, 23, { side: 'cave' }),
    T(-130, 23),
    S(90, { grade: 0.2, side: 'cave', feats: [{ f: 'kick', at: 30, h: 1.9, len: 10, gap: 9 }] }),
    T(80, 32, { grade: 0.14 }),
    S(100, { grade: 0.16, w: 11, feats: [{ f: 'roll', at: 10, len: 80, amp: 0.65, wl: 13 }, { f: 'boost', at: 92 }] }),
    T(-150, 25, { grade: 0.12, feats: [{ f: 'zone', at: 0, name: 'Glacier Hairpin' }] }),
    S(80, { grade: 0.16, feats: [{ f: 'boxes', at: 30 }, { f: 'ice', at: 40, len: 40 }] }),
    T(80, 36),
    S(60, { side: 'hill', feats: [{ f: 'tunnel', at: 0, len: 40, kind: 'ice' }] }),
    T(-60, 45, { grade: 0.15, w: 12 }),
    S(160, { grade: 0.14, feats: [{ f: 'boost', at: 20 }, { f: 'boxes', at: 40 }, { f: 'kick', at: 85, h: 1.6, len: 9 }] }),
  ],
};
