import { THEMES } from '../themes';
import type { CourseDef } from '../types';
import { RIVALS, rival } from './rivals';
import { autoBerms, skiJump, withPieces } from './shape';

const CENTER: [number, number, number][] = [[5, 0.009, 2.7]];
/** Summit sweepers, the knife ridge, the cornice, Mirror Lake, the face's switchbacks, the cloud walk, the jump. */
const PATH: [number, number][] = [
  [0, 0], [200, 0], [340, 20], [480, -16], [600, 0],
  [750, 10], [950, -12], [1150, 8], [1250, 0],
  [1400, 0], [1500, 0], [1700, 0],
  [1850, 30], [1980, -30], [2110, 30], [2240, -28], [2370, 24], [2500, 0],
  [2700, -14], [2900, 12], [3050, 0],
  [3150, 0], [3350, 0],
  [3500, 0], [3700, 0], [4100, 0],
];
const L = 4100;

/**
 * Cup 2, the final. Along the roof of the range: a knife-edge ridge with nothing either side, a cornice
 * drop onto Mirror Lake (a frozen lake you cross flat out on glare ice), switchbacks down the face, the
 * Cloud Walk's rollers on a second ridge, a fork under the chairlift, and a ski jump to finish.
 */
export const RIDGE: CourseDef = withPieces({
  id: 'ridge',
  name: 'Sky Ridge',
  tagline: 'Knife ridge, cornice, frozen lake, ski jump.',
  unlock: 0,
  seed: 917,
  alt: 3460,
  theme: THEMES.bluebird,
  length: L,
  center: CENTER,
  path: PATH,
  slopes: [
    [-110, 0.04], [10, 0.3], [600, 0.32], [1240, 0.3], [1290, 0.42], [1330, 0.24], [1440, 0.14], [1530, 0.06],
    [1690, 0.08], [1770, 0.3], [2500, 0.33], [3000, 0.3], [3560, 0.24], [3660, 0.58], [3780, 0.5], [3960, 0.12], [4160, 0.02],
  ],
  marker: 0x1d5fd0,
  pisteW: 18,
  wall: { w: 50, amp: 8, freq: 0.01, h: 0.8 },
  bumps: 0.6,
  zones: [
    { z: 0, name: 'Summit Gate', open: 0.3, trees: 0 },
    { z: 640, name: 'Knife Ridge', open: 1, trees: 0 },
    { z: 1260, name: 'The Cornice', open: 0.5, trees: 0 },
    { z: 1480, name: 'Mirror Lake', trees: 0.4 },
    { z: 1780, name: 'The Face', trees: 1.2, snow: 0.2 },
    { z: 2540, name: 'Cloud Walk', open: 0.9, trees: 0.2 },
    { z: 3080, name: 'Lift Line', trees: 1 },
    { z: 3500, name: 'Sky Jump' },
  ],
  features: [
    { kind: 'rollers', z0: 100, z1: 180, spacing: 16, amp: 1.2, halfW: 18 },
    ...autoBerms(CENTER, 200, 600, 0.0035, 3.2, [], PATH),
    { kind: 'cliff', z: 1310, lx0: -24, lx1: 24, drop: 6, run: 60 },
    { kind: 'lake', lx: 0, z: 1600, r: 46 },
    ...autoBerms(CENTER, 1800, 2500, 0.003, 4, [], PATH),
    { kind: 'rollers', z0: 2600, z1: 2900, spacing: 19, amp: 1.5, halfW: 18 },
    { kind: 'fork', z0: 3120, z1: 3360, split: 18, chute: -1, ridge: 5, prize: 'gate' },
    { kind: 'pad', lx: 0, z: L + 75, r: 22, edge: 16 },
  ],
  kickers: [
    { lx: 0, z: 220, h: 2 },
    { lx: 0, z: 1740, h: 2.2, hw: 4.5 },
    { lx: 0, z: 3000, h: 2.4 },
  ],
  rails: [{ lx: 8, z: 3440, len: 14, h: 0.5, kind: 'rail' }],
  boosts: [
    { lx: 0, z: 150 }, { lx: 10, z: 340 }, { lx: -8, z: 480 }, { lx: 0, z: 800 }, { lx: 0, z: 1100 },
    { lx: 0, z: 1420, w: 5 }, { lx: 0, z: 1780 }, { lx: 0, z: 2560 }, { lx: 0, z: 3060 }, { lx: 0, z: 3540 },
  ],
  coins: [
    { kind: 'line', lx0: 0, z0: 110, lx1: 0, z1: 180, n: 6, h: 1.8 },
    { kind: 'line', lx0: 0, z0: 700, lx1: 0, z1: 1200, n: 12, h: 0.8 },
    { kind: 'line', lx0: 0, z0: 1520, lx1: 0, z1: 1690, n: 8, h: 0.8 },
    { kind: 'line', lx0: 0, z0: 2610, lx1: 0, z1: 2890, n: 10, h: 2 },
  ],
  trees: { density: 1.0, islands: [], startZ: 40 },
  rocks: [[-26, 300, 2], [26, 520, 2.2], [-23, 1280, 2.4], [24, 1290, 2.2], [-28, 2400, 2.4]],
  props: [
    { kind: 'hut', lx: 20, z: -32, s: 1.25, ry: Math.PI, roof: 0x1d5fd0, sign: 'SUMMIT HUT' },
    { kind: 'arch', z: 4, text: 'SKY RIDGE', color: '#1d5fd0', span: 36 },
    { kind: 'bunting', z: 40, span: 44, h: 8 },
    { kind: 'sign', lx: 16, z: 1250, text: 'CORNICE ⚠', bg: '#e8473c', w: 4, h: 1, ry: 0.3 },
    { kind: 'sign', lx: -20, z: 1500, text: 'MIRROR LAKE', bg: '#5ec8ff', fg: '#1b2440', w: 4.5, h: 1.1, ry: -0.3 },
    { kind: 'penguins', lx: 30, z: 1620, r: 7, n: 6 },
    { kind: 'chairlift', lx: 34, z0: 3040, z1: 3520 },
    { kind: 'sign', lx: 15, z: 3100, text: '◀ CHUTE', bg: '#1b2440', w: 3.5, h: 1, ry: 0.3 },
    { kind: 'lanterns', z0: 3900, z1: L + 60, every: 14, lx: 19 },
    { kind: 'arch', z: L, text: 'FINISH', color: '#e8473c' },
    { kind: 'crowd', z0: L + 5, n: 18 },
    { kind: 'hut', lx: 0, z: L + 90, s: 2.2, ry: Math.PI, roof: 0x1d5fd0, sign: 'SKY LODGE' },
  ],
  gaps: [
    { id: 'ridge-cornice', name: 'CORNICE', pts: 900, kind: 'air', minAir: 0.9, from: { z0: 1260, z1: 1314, lx0: -24, lx1: 24 }, to: { z0: 1330, z1: 1440, lx0: -40, lx1: 40 } },
  ],
  flakes: [
    { kind: 'line', lx0: 0, z0: 760, lx1: 0, z1: 1160, n: 6, h: 2.6 },
    { kind: 'line', lx0: 14, z0: 3160, lx1: 14, z1: 3330, n: 6 },
    { kind: 'arc', lx: 0, z0: 3006, z1: 3040, n: 4, peak: 4, base: 'lip' },
  ],
  secret: { lx: 40, z: 1700 },
  events: [
    {
      id: 'ridge-power', kind: 'power', name: 'Sky Cup',
      blurb: 'The cup final, along the roof of the range. Mind the edges on the ridge.',
      stars: [3, 2, 1],
      rivals: [
        { ...rival(RIVALS.pip, 0.62, 'rental'), risk: 0.3 },
        { ...rival(RIVALS.juno, 0.68, 'rental'), risk: 0.9 },
        { ...rival(RIVALS.mika, 0.74, 'rental'), risk: 0.1 },
        { ...rival(RIVALS.bram, 0.8, 'rental'), risk: 0.7 },
        { ...rival(RIVALS.sasha, 0.86, 'rental'), risk: 0.5 },
      ],
    },
    {
      id: 'ridge-race', kind: 'race', name: 'Sky Ridge Time Trial',
      blurb: 'Glare ice, a cornice and a ski jump. Beat your ghost.',
      stars: [165, 136, 125], ghost: true,
    },
  ],
}, skiJump('ridge-jump', 3640, 3.6));
