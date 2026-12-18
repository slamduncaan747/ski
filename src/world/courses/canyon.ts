import { THEMES } from '../themes';
import type { CourseDef } from '../types';
import { RIVALS, rival } from './rivals';
import { autoBerms, withPieces } from './shape';

const CENTER: [number, number, number][] = [[4, 0.01, 2.1]];
/** Red-rock sweepers, the Staircase (three drops), the Dry Wash half-pipe, the Keyhole, the mesa, the slot. */
const PATH: [number, number][] = [
  [0, 0], [200, 0], [360, -20], [520, 18], [680, -14], [800, 0],
  [900, 0], [1300, 0],
  [1450, 16], [1650, -14], [1850, 12], [1950, 0],
  [2050, 0], [2280, 0],
  [2380, 0], [2660, 0],
  [2780, 22], [2900, -22], [3020, 22], [3140, -20], [3260, 0],
  [3400, 0], [3600, 12], [3800, -8], [4000, 0],
];
const L = 4000;

/**
 * Cup 2, race 3. A red-rock canyon with sheer walls: the Staircase drops you off three ledges in a row, the
 * Dry Wash is a natural half-pipe, the Keyhole tunnels through a fin of rock, a mesa splits the run, and
 * the slot canyon's tight bends spit you out into the open mouth.
 */
export const CANYON: CourseDef = withPieces({
  id: 'canyon',
  name: 'Canyon Drop',
  tagline: 'Three ledges, a half-pipe and a slot canyon.',
  unlock: 0,
  seed: 829,
  alt: 2140,
  theme: THEMES.redrock,
  length: L,
  center: CENTER,
  path: PATH,
  slopes: [
    [-110, 0.04], [10, 0.3], [800, 0.31],
    // The landing below each ledge falls away steeply, then eases off before the next shelf.
    [930, 0.3], [972, 0.46], [1010, 0.3], [1092, 0.46], [1130, 0.3], [1212, 0.48], [1260, 0.3],
    [1950, 0.31], [2300, 0.33], [2700, 0.3], [3300, 0.32], [3900, 0.08], [4060, 0.02],
  ],
  marker: 0xe8473c,
  pisteW: 18,
  wall: { w: 30, amp: 4, freq: 0.014, h: 1.6 },
  bumps: 0.6,
  zones: [
    { z: 0, name: 'Canyon Rim' },
    { z: 200, name: 'Red Rock Sweepers', trees: 0.5 },
    { z: 880, name: 'The Staircase', trees: 0.2 },
    { z: 1380, name: 'Dry Wash' },
    { z: 2000, name: 'The Keyhole' },
    { z: 2360, name: 'Mesa Split' },
    { z: 2720, name: 'Slot Canyon', trees: 0 },
    { z: 3300, name: 'Canyon Mouth', open: 0.3, trees: 0.6 },
  ],
  features: [
    { kind: 'rollers', z0: 100, z1: 180, spacing: 16, amp: 1.2, halfW: 18 },
    ...autoBerms(CENTER, 200, 800, 0.0035, 3.4, [], PATH),
    { kind: 'cliff', z: 960, lx0: -22, lx1: 22, drop: 4, run: 50 },
    { kind: 'cliff', z: 1080, lx0: -22, lx1: 22, drop: 5, run: 50 },
    { kind: 'cliff', z: 1200, lx0: -22, lx1: 22, drop: 6, run: 50 },
    { kind: 'gully', lx: 0, z0: 1400, z1: 1920, w: 12, d: 4 },
    { kind: 'tunnel', z0: 2060, z1: 2270, w: 10, h: 9, ice: false },
    { kind: 'fork', z0: 2380, z1: 2660, split: 20, chute: 1, ridge: 7, prize: 'chest' },
    ...autoBerms(CENTER, 2750, 3280, 0.003, 4, [], PATH),
    { kind: 'mound', lx: 9, z: 3480, r: 6, h: 2.2, rz: 12 },
    { kind: 'mound', lx: -9, z: 3700, r: 6, h: 2.2, rz: 12 },
    { kind: 'pad', lx: 0, z: L + 75, r: 22, edge: 16 },
  ],
  kickers: [
    { lx: 0, z: 240, h: 2 },
    { lx: 0, z: 2320, h: 2.4, hw: 4.5 },
    { lx: 0, z: 3340, h: 2.6, hw: 5 },
  ],
  rails: [{ lx: -8, z: 3600, len: 14, h: 0.5, kind: 'box' }],
  boosts: [
    { lx: 0, z: 150 }, { lx: 10, z: 360 }, { lx: -8, z: 520 }, { lx: 8, z: 680 },
    { lx: 0, z: 1300 }, { lx: 0, z: 1550 }, { lx: 0, z: 1800 }, { lx: 0, z: 2120 },
    { lx: 0, z: 2720 }, { lx: 0, z: 3290 }, { lx: 0, z: 3800 },
  ],
  coins: [
    { kind: 'line', lx0: 0, z0: 110, lx1: 0, z1: 180, n: 6, h: 1.8 },
    { kind: 'line', lx0: 0, z0: 1440, lx1: 0, z1: 1880, n: 14, h: 0.8 },
    { kind: 'line', lx0: 0, z0: 2090, lx1: 0, z1: 2250, n: 8, h: 0.8 },
    { kind: 'arc', lx: 0, z0: 2326, z1: 2370, n: 5, peak: 4, base: 'lip' },
    { kind: 'arc', lx: 0, z0: 3346, z1: 3400, n: 5, peak: 5, base: 'lip' },
  ],
  trees: { density: 0.7, islands: [], startZ: 40 },
  rocks: [
    [-24, 300, 3], [25, 560, 3.4], [-26, 1000, 3], [26, 1140, 3.2], [-25, 1960, 3.6], [26, 2000, 3.4],
    [-24, 2900, 2.8], [24, 3060, 2.8], [-27, 3500, 4], [28, 3760, 4.2],
  ],
  props: [
    { kind: 'hut', lx: 20, z: -32, s: 1.25, ry: Math.PI, roof: 0xe8473c, sign: 'RIM CABIN' },
    { kind: 'arch', z: 4, text: 'CANYON DROP', color: '#e8473c', span: 36 },
    { kind: 'bunting', z: 40, span: 44, h: 8 },
    { kind: 'sign', lx: 16, z: 900, text: 'STAIRCASE ⚠', bg: '#e8473c', w: 4.5, h: 1.1, ry: 0.3 },
    { kind: 'sign', lx: -15, z: 1385, text: 'DRY WASH', bg: '#ffc23d', fg: '#1b2440', w: 3.5, h: 1, ry: -0.3 },
    { kind: 'sign', lx: 14, z: 2030, text: 'THE KEYHOLE', bg: '#1b2440', w: 4.5, h: 1.1, ry: 0.3 },
    { kind: 'sign', lx: -18, z: 2350, text: 'CHUTE ▶', bg: '#1b2440', w: 3.5, h: 1, ry: -0.3 },
    { kind: 'bridge', lx: 0, z: 2700, len: 44, h: 8, text: 'SLOT CANYON' },
    { kind: 'penguins', lx: 26, z: 3420, r: 6, n: 5 },
    { kind: 'lanterns', z0: 3800, z1: L + 60, every: 14, lx: 19 },
    { kind: 'arch', z: L, text: 'FINISH', color: '#ffc23d' },
    { kind: 'crowd', z0: L + 5, n: 16 },
    { kind: 'hut', lx: 0, z: L + 90, s: 2.1, ry: Math.PI, roof: 0xe8473c, sign: 'TRADING POST' },
  ],
  gaps: [
    { id: 'canyon-stairs', name: 'STAIRCASE', pts: 1200, kind: 'air', minAir: 0.7, from: { z0: 1170, z1: 1204, lx0: -22, lx1: 22 }, to: { z0: 1215, z1: 1320, lx0: -40, lx1: 40 } },
  ],
  flakes: [
    { kind: 'line', lx0: 0, z0: 1480, lx1: 0, z1: 1860, n: 6, h: 3 },
    { kind: 'line', lx0: 16, z0: 2420, lx1: 16, z1: 2620, n: 6 },
    { kind: 'arc', lx: 0, z0: 3346, z1: 3390, n: 4, peak: 4, base: 'lip' },
  ],
  secret: { lx: -26, z: 3200 },
  events: [
    {
      id: 'canyon-power', kind: 'power', name: 'Canyon Cup',
      blurb: 'Off three ledges in a row, through the half-pipe and the Keyhole, then the slot canyon.',
      stars: [3, 2, 1],
      rivals: [
        { ...rival(RIVALS.pip, 0.6, 'rental'), risk: 0.3 },
        { ...rival(RIVALS.juno, 0.66, 'rental'), risk: 0.9 },
        { ...rival(RIVALS.mika, 0.72, 'rental'), risk: 0.1 },
        { ...rival(RIVALS.bram, 0.78, 'rental'), risk: 0.7 },
        { ...rival(RIVALS.sasha, 0.84, 'rental'), risk: 0.5 },
      ],
    },
    {
      id: 'canyon-race', kind: 'race', name: 'Canyon Time Trial',
      blurb: 'Stick all three ledges, ride the wash walls. Beat your ghost.',
      stars: [152, 126, 115], ghost: true,
    },
  ],
});
