import { THEMES } from '../themes';
import type { CourseDef } from '../types';
import { RIVALS, rival } from './rivals';
import { autoBerms, withPieces } from './shape';

const CENTER: [number, number, number][] = [[5, 0.011, 2]];
/** Straight across the crevasse field, a winding open-air luge, a whiteout, the seracs, the cave, the drop. */
const PATH: [number, number][] = [
  [0, 0], [300, 0], [500, 6], [700, -6], [950, 0],
  [1060, 20], [1170, -20], [1280, 22], [1390, -18], [1500, 14], [1600, 0],
  [1800, 6], [2000, -6], [2200, 0],
  [2350, 22], [2500, -20], [2650, 16], [2800, 0],
  [2900, -10], [3000, 12], [3100, -12], [3200, 8], [3300, 0],
  [3500, 0], [3700, 10], [4000, 0],
];
const L = 4000;

/**
 * Cup 1, race 4. A glacier split by crevasses: clear them with speed or thread a snow bridge, then an
 * open-air ice luge, a whiteout with more crevasses hidden in it, a cave through the glacier and a cliff.
 */
export const RIFT: CourseDef = withPieces({
  id: 'rift',
  name: 'Glacier Rift',
  tagline: 'Jump the crevasses. Ride the luge. Drop the cliff.',
  unlock: 0,
  seed: 649,
  alt: 3410,
  theme: THEMES.glacier,
  length: L,
  center: CENTER,
  path: PATH,
  slopes: [[-110, 0.04], [10, 0.32], [300, 0.34], [950, 0.3], [1600, 0.32], [2200, 0.3], [2820, 0.33], [3340, 0.3], [3470, 0.3], [3520, 0.5], [3620, 0.24], [3900, 0.08], [4060, 0.02]],
  marker: 0x1b2440,
  pisteW: 20,
  wall: { w: 50, amp: 7, freq: 0.009, h: 0.8 },
  bumps: 0.6,
  zones: [
    { z: 0, name: 'Ice Shelf', trees: 0.2 },
    { z: 330, name: 'Crevasse Field', trees: 0 },
    { z: 980, name: 'Blue Luge', trees: 0.3 },
    { z: 1640, name: 'Whiteout', whiteout: true, snow: 0.7, trees: 0.2 },
    { z: 2220, name: 'The Seracs', trees: 0.3 },
    { z: 2830, name: 'Rift Cave' },
    { z: 3340, name: 'The Drop', trees: 0.4 },
    { z: 3700, name: 'Base Camp', trees: 0.6 },
  ],
  features: [
    { kind: 'rollers', z0: 120, z1: 220, spacing: 16, amp: 1.2, halfW: 20 },
    { kind: 'crevasse', z: 420, w: 6, d: 7, lx0: -24, lx1: 24, bridges: [[-10, 2.5], [12, 2.5]] },
    { kind: 'crevasse', z: 560, w: 8, d: 8, lx0: -24, lx1: 24, bridges: [[0, 2.5]] },
    { kind: 'crevasse', z: 720, w: 9, d: 8, lx0: -24, lx1: 24, bridges: [[-14, 2.2], [14, 2.2]] },
    { kind: 'crevasse', z: 880, w: 11, d: 9, lx0: -24, lx1: 24, bridges: [[4, 2]] },
    { kind: 'luge', z0: 1010, z1: 1590, w: 8, d: 3.4 },
    { kind: 'crevasse', z: 1830, w: 8, d: 8, lx0: -24, lx1: 24, bridges: [[-8, 2.5], [10, 2.5]] },
    { kind: 'crevasse', z: 2060, w: 9, d: 8, lx0: -24, lx1: 24, bridges: [[0, 2.5]] },
    ...autoBerms(CENTER, 2240, 2800, 0.0035, 3.4, [], PATH),
    { kind: 'mound', lx: -8, z: 2420, r: 5, h: 3.5 },
    { kind: 'mound', lx: 9, z: 2580, r: 5, h: 3.5 },
    { kind: 'mound', lx: -4, z: 2700, r: 4, h: 3 },
    { kind: 'tunnel', z0: 2860, z1: 3320, w: 10, h: 9, ice: true },
    { kind: 'luge', z0: 2870, z1: 3310, w: 7, d: 3 },
    { kind: 'cliff', z: 3522, lx0: -22, lx1: 22, drop: 7, run: 60 },
    { kind: 'rollers', z0: 3720, z1: 3820, spacing: 16, amp: 1.2, halfW: 20 },
    { kind: 'pad', lx: 0, z: L + 75, r: 22, edge: 16 },
  ],
  kickers: [
    { lx: 0, z: 250, h: 2 },
    { lx: 0, z: 960, h: 2.2, hw: 4.2 },
    { lx: 0, z: 1620, h: 2.4, hw: 4.2 },
    { lx: 0, z: 2240, h: 2.2 },
    { lx: 0, z: 3360, h: 2.6, hw: 4.5 },
  ],
  rails: [{ lx: 8, z: 3780, len: 14, h: 0.5, kind: 'box' }],
  boosts: [
    { lx: 0, z: 160 }, { lx: 0, z: 350 }, { lx: 0, z: 640 }, { lx: 0, z: 800 },
    { lx: 0, z: 1120 }, { lx: 0, z: 1340 }, { lx: 0, z: 1720 }, { lx: 0, z: 1960 },
    { lx: 0, z: 2500 }, { lx: 0, z: 2950 }, { lx: 0, z: 3150 }, { lx: 0, z: 3650 },
  ],
  coins: [
    { kind: 'line', lx0: 0, z0: 130, lx1: 0, z1: 220, n: 6, h: 1.8 },
    { kind: 'line', lx0: 0, z0: 1060, lx1: 0, z1: 1560, n: 16, h: 0.8 },
    { kind: 'arc', lx: 0, z0: 1626, z1: 1680, n: 5, peak: 5, base: 'lip' },
    { kind: 'line', lx0: 0, z0: 2900, lx1: 0, z1: 3290, n: 12, h: 0.8 },
    { kind: 'arc', lx: 0, z0: 3366, z1: 3420, n: 5, peak: 5, base: 'lip' },
  ],
  trees: { density: 0.7, islands: [], startZ: 40 },
  rocks: [[-26, 400, 2.4], [26, 700, 2.2], [-24, 2440, 2.6], [24, 2620, 2.4], [-20, 3480, 2.2], [22, 3490, 2]],
  props: [
    { kind: 'hut', lx: 20, z: -32, s: 1.25, ry: Math.PI, roof: 0x1b2440, sign: 'RIFT STATION' },
    { kind: 'arch', z: 4, text: 'GLACIER RIFT', color: '#1b2440', span: 36 },
    { kind: 'bunting', z: 40, span: 46, h: 8 },
    { kind: 'sign', lx: 18, z: 360, text: 'CREVASSES ⚠', bg: '#e8473c', w: 5, h: 1.1, ry: 0.3 },
    { kind: 'sign', lx: -18, z: 990, text: 'ICE LUGE', bg: '#2f6fe4', w: 3.6, h: 1, ry: -0.3 },
    { kind: 'sign', lx: 18, z: 1790, text: 'CREVASSE ⚠', bg: '#e8473c', w: 4.5, h: 1.1, ry: 0.3 },
    { kind: 'sign', lx: -18, z: 3470, text: 'DROP ⚠', bg: '#e8473c', w: 3.5, h: 1, ry: -0.3 },
    { kind: 'penguins', lx: -28, z: 1700, r: 6, n: 4 },
    { kind: 'lanterns', z0: 3800, z1: L + 60, every: 14, lx: 20 },
    { kind: 'arch', z: L, text: 'FINISH', color: '#e8473c' },
    { kind: 'crowd', z0: L + 5, n: 16 },
    { kind: 'hut', lx: 0, z: L + 90, s: 2.1, ry: Math.PI, roof: 0x1b2440, sign: 'BASE CAMP' },
  ],
  gaps: [
    { id: 'rift-drop', name: 'THE DROP', pts: 1000, kind: 'air', minAir: 1, from: { z0: 3470, z1: 3526, lx0: -22, lx1: 22 }, to: { z0: 3540, z1: 3680, lx0: -40, lx1: 40 } },
  ],
  flakes: [
    { kind: 'point', lx: -10, z: 420, h: 0.8 },
    { kind: 'point', lx: 0, z: 560, h: 0.8 },
    { kind: 'point', lx: 4, z: 880, h: 0.8 },
    { kind: 'line', lx0: 0, z0: 2960, lx1: 0, z1: 3200, n: 5, h: 0.8 },
  ],
  secret: { lx: 36, z: 2500 },
  events: [
    {
      id: 'rift-power', kind: 'power', name: 'Rift Cup',
      blurb: 'Crevasses, a luge, a whiteout and a cave. The cup final.',
      stars: [3, 2, 1],
      rivals: [
        { ...rival(RIVALS.pip, 0.66, 'rental'), risk: 0.3 },
        { ...rival(RIVALS.juno, 0.72, 'rental'), risk: 0.9 },
        { ...rival(RIVALS.mika, 0.76, 'rental'), risk: 0.1 },
        { ...rival(RIVALS.bram, 0.8, 'rental'), risk: 0.7 },
        { ...rival(RIVALS.sasha, 0.84, 'rental'), risk: 0.5 },
      ],
    },
    {
      id: 'rift-race', kind: 'race', name: 'Rift Time Trial',
      blurb: 'Jump every crevasse, beat your ghost.',
      stars: [175, 155, 145], ghost: true,
    },
  ],
});
