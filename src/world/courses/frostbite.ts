import { THEMES } from '../themes';
import type { CourseDef } from '../types';
import { RIVALS, rival } from './rivals';
import { autoBerms, withPieces } from './shape';

const CENTER: [number, number, number][] = [[6, 0.011, 0.4]];
/** Fast sweepers, a luge S-bend under the glacier, a forest, a frozen drop and a second, tighter cave. */
const PATH: [number, number][] = [
  [0, 0], [200, 0], [330, 30], [460, -12], [590, 26], [720, 0],
  [800, -10], [880, 14], [960, -14], [1040, 10], [1130, 0],
  [1260, -24], [1410, 20], [1560, -18], [1680, 0],
  [1900, 8], [2040, -26], [2150, -28], [2250, 18], [2350, 20], [2450, -18], [2560, -4],
  [2700, 0], [2850, 26], [3000, -16], [3150, 22], [3300, 0],
  [3480, -16], [3640, 10], [3800, 0],
];
const L = 3800;

/**
 * Cup 1, race 1. Two ice caves: a luge S-bend that glows blue under the glacier, then the Deep Freeze, a
 * longer cave whose chute whips left-right-left. Between them a dark forest and a frozen waterfall drop.
 */
export const FROSTBITE: CourseDef = withPieces({
  id: 'frostbite',
  name: 'Frostbite Caves',
  tagline: 'Two glowing ice caves, one frozen waterfall.',
  unlock: 0,
  seed: 311,
  alt: 3020,
  theme: THEMES.glacier,
  length: L,
  center: CENTER,
  path: PATH,
  slopes: [[-110, 0.04], [10, 0.3], [300, 0.33], [740, 0.3], [1150, 0.34], [1600, 0.3], [1730, 0.46], [1790, 0.22], [1900, 0.32], [2100, 0.31], [2600, 0.3], [2700, 0.36], [3300, 0.31], [3700, 0.08], [3860, 0.02]],
  marker: 0x2f6fe4,
  pisteW: 19,
  wall: { w: 48, amp: 6, freq: 0.01, h: 0.85 },
  bumps: 0.7,
  zones: [
    { z: 0, name: 'Start Gate' },
    { z: 250, name: 'Crystal Sweepers' },
    { z: 740, name: 'Frostbite Cave' },
    { z: 1150, name: 'Icicle Forest', trees: 1.5, snow: 0.3 },
    { z: 1660, name: 'Frozen Falls' },
    { z: 2060, name: 'The Deep Freeze' },
    { z: 2640, name: 'Glacier Mouth', trees: 0.4, open: 0.4 },
    { z: 3340, name: 'The Big Chill' },
  ],
  features: [
    { kind: 'rollers', z0: 110, z1: 200, spacing: 16, amp: 1.2, halfW: 18 },
    ...autoBerms(CENTER, 240, 720, 0.0035, 3.4, [], PATH),
    { kind: 'tunnel', z0: 770, z1: 1110, w: 10, h: 9, ice: true },
    { kind: 'luge', z0: 780, z1: 1100, w: 7.5, d: 3 },
    ...autoBerms(CENTER, 1160, 1650, 0.0035, 3.2, [], PATH),
    { kind: 'fork', z0: 1290, z1: 1520, split: 20, chute: -1, ridge: 5, prize: 'gate' },
    { kind: 'cliff', z: 1752, lx0: -20, lx1: 20, drop: 6, run: 60 },
    { kind: 'ice', lx: 0, z: 1820, r: 14, rz: 40 },
    { kind: 'tunnel', z0: 2090, z1: 2600, w: 9, h: 8.5, ice: true },
    { kind: 'luge', z0: 2100, z1: 2590, w: 6.5, d: 3.2 },
    { kind: 'rollers', z0: 2740, z1: 2860, spacing: 17, amp: 1.4, halfW: 20 },
    ...autoBerms(CENTER, 2880, 3320, 0.0035, 3.4, [], PATH),
    { kind: 'rollers', z0: 3440, z1: 3540, spacing: 16, amp: 1.3, halfW: 20 },
    ...autoBerms(CENTER, 3550, 3760, 0.0035, 3, [], PATH),
    { kind: 'pad', lx: 0, z: L + 75, r: 22, edge: 16 },
  ],
  kickers: [
    { lx: 0, z: 236, h: 2 },
    { lx: 0, z: 1180, h: 2.2, hw: 4.2 },
    { lx: 4, z: 1990, h: 2.4 },
    { lx: 0, z: 2660, h: 2.6, hw: 4.5 },
    { lx: -3, z: 3380, h: 2.2 },
  ],
  rails: [{ lx: -9, z: 3100, len: 14, h: 0.5, kind: 'box' }],
  boosts: [
    { lx: 0, z: 150 }, { lx: -10, z: 330 }, { lx: 8, z: 460 }, { lx: -8, z: 590 },
    { lx: 0, z: 830 }, { lx: 0, z: 1000 }, { lx: 6, z: 1600 }, { lx: 0, z: 1850, w: 5 },
    { lx: 0, z: 2200 }, { lx: 0, z: 2420 }, { lx: -8, z: 2850 }, { lx: 0, z: 3220 }, { lx: 0, z: 3600 },
  ],
  coins: [
    { kind: 'line', lx0: 0, z0: 120, lx1: 0, z1: 200, n: 6, h: 1.8 },
    { kind: 'line', lx0: 0, z0: 860, lx1: 0, z1: 1080, n: 10, h: 0.8 },
    { kind: 'arc', lx: 0, z0: 1185, z1: 1230, n: 5, peak: 4, base: 'lip' },
    { kind: 'line', lx0: 0, z0: 2140, lx1: 0, z1: 2560, n: 14, h: 0.8 },
    { kind: 'arc', lx: 0, z0: 2666, z1: 2720, n: 5, peak: 5, base: 'lip' },
  ],
  trees: { density: 1.0, islands: [[-4, 1220, 4], [10, 2000, 3]], startZ: 40 },
  rocks: [[-26, 280, 2], [27, 640, 2.2], [-22, 1700, 2.4], [24, 1710, 2], [-28, 3000, 2]],
  props: [
    { kind: 'hut', lx: 20, z: -32, s: 1.25, ry: Math.PI, roof: 0x2f6fe4, sign: 'FROST HUT' },
    { kind: 'arch', z: 4, text: 'FROSTBITE CAVES', color: '#2f6fe4', span: 36 },
    { kind: 'bunting', z: 40, span: 44, h: 8 },
    { kind: 'sign', lx: 16, z: 1270, text: '◀ ICE CHUTE', bg: '#1b2440', w: 4, h: 1, ry: 0.3 },
    { kind: 'sign', lx: -18, z: 1700, text: 'DROP ⚠', bg: '#e8473c', w: 3.5, h: 1, ry: -0.3 },
    { kind: 'penguins', lx: 26, z: 2780, r: 6, n: 5 },
    { kind: 'snowman', lx: -20, z: 3250 },
    { kind: 'lanterns', z0: 3600, z1: L + 60, every: 14, lx: 19 },
    { kind: 'arch', z: L, text: 'FINISH', color: '#e8473c' },
    { kind: 'crowd', z0: L + 5, n: 16 },
    { kind: 'hut', lx: 0, z: L + 90, s: 2.1, ry: Math.PI, roof: 0x2f6fe4, sign: 'GLACIER LODGE' },
  ],
  gaps: [
    { id: 'frost-falls', name: 'FROZEN FALLS', pts: 900, kind: 'air', minAir: 0.9, from: { z0: 1700, z1: 1756, lx0: -20, lx1: 20 }, to: { z0: 1770, z1: 1880, lx0: -40, lx1: 40 } },
  ],
  flakes: [
    { kind: 'line', lx0: 0, z0: 900, lx1: 0, z1: 1060, n: 6, h: 0.8 },
    { kind: 'line', lx0: -14, z0: 1330, lx1: -14, z1: 1480, n: 6 },
    { kind: 'arc', lx: 0, z0: 2662, z1: 2700, n: 4, peak: 4, base: 'lip' },
  ],
  secret: { lx: 34, z: 3060 },
  events: [
    {
      id: 'frost-power', kind: 'power', name: 'Frostbite Cup',
      blurb: 'Six racers, two glowing ice caves, a frozen waterfall. Item boxes in the caves.',
      stars: [3, 2, 1],
      rivals: [
        { ...rival(RIVALS.pip, 0.42, 'rental'), risk: 0.3 },
        { ...rival(RIVALS.juno, 0.48, 'rental'), risk: 0.9 },
        { ...rival(RIVALS.mika, 0.54, 'rental'), risk: 0.1 },
        { ...rival(RIVALS.bram, 0.6, 'rental'), risk: 0.7 },
        { ...rival(RIVALS.sasha, 0.66, 'rental'), risk: 0.5 },
      ],
    },
    {
      id: 'frost-race', kind: 'race', name: 'Frostbite Time Trial',
      blurb: 'Charge turbos through the luge bends, beat your ghost.',
      stars: [145, 120, 108], ghost: true,
    },
  ],
});
