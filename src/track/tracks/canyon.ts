import { S, T, type TrackDef } from '../def';

/**
 * Sunset Canyon: narrow red-rock twists, a triple gap jump over chasms, a trestle bridge across the
 * gorge, an old mine tunnel, hairpins cut into a cliff face, a split around a sandstone spire and one
 * last leap into the sunset.
 */
export const CANYON: TrackDef = {
  id: 'canyon',
  name: 'Sunset Canyon',
  blurb: 'Gap jumps, a trestle bridge and cliff-face hairpins at golden hour.',
  theme: 'canyon',
  y0: 2600,
  heading: -40,
  music: { root: 110, bpm: 142 },
  segs: [
    S(60, { grade: 0.1, w: 10, walls: 'both', side: 'hill', feats: [{ f: 'boxes', at: 45 }] }),
    T(70, 40, { grade: 0.15, side: 'canyon' }),
    S(40, { w: 9, feats: [{ f: 'zone', at: 0, name: 'Red Rock Twists' }] }),
    T(-100, 24),
    T(100, 24),
    T(-100, 24),
    S(70, { grade: 0.2, feats: [{ f: 'kick', at: 20, h: 1.8, len: 10, gap: 8 }, { f: 'zone', at: 20, name: 'Triple Gap' }] }),
    S(55, { feats: [{ f: 'kick', at: 12, h: 1.8, len: 10, gap: 9 }] }),
    S(65, { feats: [{ f: 'kick', at: 12, h: 2.0, len: 10, gap: 10 }, { f: 'boxes', at: 55 }] }),
    T(160, 22, { grade: 0.12, w: 10 }),
    S(110, { grade: 0.1, w: 9, side: 'open', feats: [{ f: 'zone', at: 0, name: 'Gorge Bridge' }, { f: 'boost', at: 50 }] }),
    T(-90, 30, { side: 'canyon' }),
    S(60, { grade: 0.14, feats: [{ f: 'zone', at: 0, name: 'Dust Devil Twists' }, { f: 'boxes', at: 40 }] }),
    T(95, 25),
    T(-95, 25),
    T(95, 25),
    S(110, { w: 13, feats: [{ f: 'zone', at: 0, name: 'Hoodoo Valley' }, { f: 'divide', at: 12, len: 85, d0: 2.0, d1: -2.0, kind: 'hoodoo' }, { f: 'boost', at: 45, d: -7.5 }] }),
    T(-150, 24, { w: 10 }),
    S(90, { grade: 0.22, feats: [{ f: 'kick', at: 30, h: 1.9, len: 10, gap: 10 }] }),
    T(110, 28, { grade: 0.14 }),
    S(100, { grade: 0.17, feats: [{ f: 'roll', at: 10, len: 80, amp: 0.7, wl: 14 }] }),
    T(-90, 32, { feats: [{ f: 'zone', at: 0, name: 'Waterfall Drop' }] }),
    S(80, { grade: 0.3, feats: [{ f: 'boxes', at: 65 }] }),
    T(70, 40, { grade: 0.15 }),
    S(85, { feats: [{ f: 'tunnel', at: 5, len: 75, kind: 'rock' }, { f: 'zone', at: 5, name: 'Old Mine' }, { f: 'boxes', at: 40 }] }),
    T(130, 24),
    T(-130, 24, { side: 'cliffL', feats: [{ f: 'zone', at: 0, name: 'Cliff Hairpins' }] }),
    S(50, { grade: 0.2, side: 'cliffR' }),
    T(120, 25, { grade: 0.14 }),
    S(95, { w: 13, side: 'canyon', feats: [{ f: 'divide', at: 10, len: 75, d0: -1.8, d1: 1.8, kind: 'hoodoo' }, { f: 'boost', at: 40, d: 7.5 }] }),
    T(-80, 34, { w: 10 }),
    S(75, { grade: 0.22, feats: [{ f: 'kick', at: 30, h: 2.2, len: 11, gap: 12 }, { f: 'zone', at: 30, name: 'Sunset Leap' }] }),
    T(60, 40, { w: 12, side: 'hill', grade: 0.15 }),
    S(165, { grade: 0.13, feats: [{ f: 'boxes', at: 30 }, { f: 'boost', at: 70 }] }),
  ],
};
