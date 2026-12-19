import { S, T, type TrackDef } from '../def';

/**
 * Pinewood Pass: the friendly opener. Wide groomed snow through a sunny pine forest: a big banked berm,
 * a whoops section to pump, a slalom of S-bends, a split around a pine island, a covered bridge, a chalet
 * village and a gap jump over a frozen creek to a crowd at the finish.
 */
export const PINEWOOD: TrackDef = {
  id: 'pinewood',
  name: 'Pinewood Pass',
  blurb: 'Big berms, a covered bridge and a creek jump through the pines.',
  theme: 'pines',
  y0: 2400,
  music: { root: 130.8, bpm: 132 },
  segs: [
    S(70, { grade: 0.1, w: 11, walls: 'both', side: 'hill', feats: [{ f: 'boxes', at: 52 }] }),
    T(55, 50, { grade: 0.14 }),
    S(60, { feats: [{ f: 'boost', at: 25 }] }),
    T(-165, 22, { grade: 0.12, feats: [{ f: 'zone', at: 0, name: 'Big Pine Berm' }] }),
    S(50, { grade: 0.19 }),
    T(115, 27, { grade: 0.15 }),
    S(110, { grade: 0.17, feats: [{ f: 'roll', at: 10, len: 90, amp: 0.85, wl: 15 }] }),
    T(-75, 40),
    S(80, { grade: 0.18, feats: [{ f: 'kick', at: 30, h: 1.8, len: 10 }, { f: 'boxes', at: 70 }] }),
    T(85, 30, { grade: 0.15, feats: [{ f: 'zone', at: 0, name: 'Slalom Woods' }] }),
    T(-90, 29),
    T(90, 29),
    T(-60, 40),
    S(115, { w: 15, feats: [
      { f: 'divide', at: 12, len: 88, d0: -2.6, d1: 2.6, kind: 'trees' },
      { f: 'boost', at: 45, d: -9 }, { f: 'boxes', at: 40, n: 5 },
    ] }),
    T(170, 24, { w: 11, grade: 0.12 }),
    S(70, { grade: 0.16, feats: [{ f: 'tunnel', at: 8, len: 50, kind: 'wood' }, { f: 'zone', at: 8, name: 'Covered Bridge' }] }),
    T(-105, 30),
    S(55, { grade: 0.21 }),
    T(125, 26, { grade: 0.14 }),
    S(160, { grade: 0.11, w: 12, feats: [
      { f: 'zone', at: 5, name: 'Pinewood Village' }, { f: 'boxes', at: 35 },
      { f: 'roll', at: 70, len: 60, amp: 0.55, wl: 12 }, { f: 'boost', at: 135, d: 4 },
    ] }),
    T(-120, 30, { grade: 0.13 }),
    S(85, { grade: 0.12, feats: [{ f: 'ice', at: 5, len: 75 }, { f: 'zone', at: 0, name: 'Frozen Pond' }, { f: 'boxes', at: 40 }] }),
    T(140, 26, { grade: 0.12 }),
    S(70, { grade: 0.18, feats: [{ f: 'kick', at: 30, h: 1.6, len: 9 }] }),
    T(-95, 30, { feats: [{ f: 'zone', at: 0, name: 'Lumber Yard' }] }),
    T(95, 30),
    S(90, { grade: 0.17, w: 13, feats: [{ f: 'divide', at: 10, len: 70, d0: 2.4, d1: -2.4, kind: 'rocks' }, { f: 'boost', at: 35, d: 7 }] }),
    T(-75, 40, { grade: 0.15, w: 11 }),
    S(45),
    T(95, 31),
    S(75, { grade: 0.2, feats: [{ f: 'kick', at: 25, h: 2.0, len: 11, gap: 9 }, { f: 'zone', at: 25, name: 'Creek Jump' }] }),
    T(-60, 45, { grade: 0.16 }),
    T(70, 42),
    S(170, { grade: 0.14, w: 12, feats: [{ f: 'boost', at: 20 }, { f: 'boxes', at: 45 }, { f: 'kick', at: 90, h: 1.5, len: 9 }] }),
  ],
};
