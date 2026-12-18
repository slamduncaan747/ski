import { THEMES } from '../themes';
import type { CourseDef } from '../types';
import { RIVALS, rival } from './rivals';
import { autoBerms, skiJump, village, withPieces } from './shape';

const CENTER: [number, number, number][] = [[5, 0.01, 0.2]];
/** Forest sweepers into Old Town, the chairlift park, Market Street, forest switchbacks, the big jump. */
const PATH: [number, number][] = [
  [0, 0], [140, 0], [260, 26], [380, -10], [460, 0],
  [600, 10], [760, -8], [920, 6], [1000, 0],
  [1150, -16], [1320, 14], [1480, 0],
  [1620, 8], [1800, -10], [1980, 6], [2080, 0],
  [2200, 32], [2330, -30], [2460, 32], [2590, -28], [2720, 20], [2860, 0],
  [3200, 0], [3400, 10], [3600, 0], [3900, 0],
];
const L = 3900;

/**
 * Cup 1, race 3. Racing straight down the high street: chalets shoulder to shoulder, lanterns, bunting,
 * footbridges overhead. A chairlift park, Market Street, a forest of switchbacks, then the town's ski jump.
 */
export const VILLAGE: CourseDef = withPieces({
  id: 'village',
  name: 'Alpine Village',
  tagline: 'Down the high street, off the town ski jump.',
  unlock: 0,
  seed: 537,
  alt: 2240,
  theme: THEMES.sunset,
  length: L,
  center: CENTER,
  path: PATH,
  slopes: [[-110, 0.04], [10, 0.3], [400, 0.28], [1000, 0.32], [1500, 0.27], [2100, 0.36], [2860, 0.3], [3040, 0.26], [3090, 0.58], [3260, 0.5], [3330, 0.18], [3450, 0.26], [3800, 0.08], [3960, 0.02]],
  marker: 0x2f6fe4,
  pisteW: 18,
  wall: { w: 46, amp: 5, freq: 0.01, h: 0.8 },
  bumps: 0.6,
  zones: [
    { z: 0, name: 'Start Gate' },
    { z: 160, name: 'Pine Sweepers', trees: 1.2 },
    { z: 470, name: 'Old Town', trees: 0.05 },
    { z: 1010, name: 'Chairlift Park', trees: 0.6 },
    { z: 1500, name: 'Market Street', trees: 0.05 },
    { z: 2100, name: 'Forest Switchbacks', trees: 1.4 },
    { z: 2880, name: 'The Big Jump', trees: 0.4 },
    { z: 3420, name: 'Village Square', trees: 0.2 },
  ],
  features: [
    { kind: 'rollers', z0: 90, z1: 150, spacing: 15, amp: 1.1, halfW: 18 },
    ...autoBerms(CENTER, 160, 460, 0.0035, 3.2, [], PATH),
    { kind: 'fork', z0: 1160, z1: 1420, split: 20, chute: 1, ridge: 5, prize: 'chest' },
    { kind: 'rollers', z0: 1880, z1: 1980, spacing: 16, amp: 1.2, halfW: 18 },
    ...autoBerms(CENTER, 2110, 2860, 0.004, 4.4, [], PATH),
    { kind: 'rollers', z0: 3480, z1: 3580, spacing: 16, amp: 1.2, halfW: 18 },
    { kind: 'pad', lx: 0, z: L + 75, r: 24, edge: 16 },
  ],
  kickers: [
    { lx: 0, z: 140, h: 2 },
    { lx: 6, z: 1060, h: 2.2 },
    { lx: -6, z: 1460, h: 2.4 },
    { lx: 0, z: 2060, h: 2 },
  ],
  rails: [
    { lx: -7, z: 1100, len: 14, h: 0.5, kind: 'box' },
    { lx: 9, z: 1500, len: 16, h: 0.9, kind: 'rail' },
    { lx: 0, z: 3650, len: 14, h: 0.5, kind: 'box' },
  ],
  boosts: [
    { lx: 0, z: 110 }, { lx: -8, z: 280 }, { lx: 0, z: 560 }, { lx: 0, z: 860 },
    { lx: 0, z: 1240 }, { lx: 0, z: 1660 }, { lx: 0, z: 1900 }, { lx: 10, z: 2200 },
    { lx: -10, z: 2460 }, { lx: 0, z: 2960 }, { lx: 0, z: 3500 },
  ],
  movers: [{ kind: 'snowcat', lx0: -16, lx1: 16, z0: 1830, period: 15 }],
  coins: [
    { kind: 'line', lx0: 0, z0: 520, lx1: 0, z1: 960, n: 16, h: 0.8 },
    { kind: 'line', lx0: 0, z0: 1560, lx1: 0, z1: 2040, n: 16, h: 0.8 },
    { kind: 'line', lx0: 0, z0: 3460, lx1: 0, z1: 3600, n: 6, h: 1.8 },
  ],
  trees: { density: 1.0, islands: [[0, 2780, 4]], startZ: 40 },
  rocks: [[-24, 230, 2], [22, 2300, 2.2], [-22, 2600, 2]],
  props: [
    { kind: 'hut', lx: 20, z: -32, s: 1.25, ry: Math.PI, roof: 0xc0392b, sign: 'SKI SCHOOL' },
    { kind: 'arch', z: 4, text: 'ALPINE VILLAGE', color: '#c0392b', span: 34 },
    { kind: 'bunting', z: 40, span: 44, h: 8 },
    { kind: 'arch', z: 476, text: 'OLD TOWN', color: '#7a4430', span: 40 },
    { kind: 'chairlift', lx: 28, z0: 1000, z1: 1500 },
    { kind: 'sign', lx: -16, z: 1150, text: 'BACK ALLEY ▶', bg: '#1b2440', w: 4.5, h: 1, ry: -0.3 },
    { kind: 'arch', z: 1506, text: 'MARKET STREET', color: '#2f6fe4', span: 40 },
    { kind: 'lanterns', z0: 3700, z1: L + 60, every: 12, lx: 19 },
    { kind: 'arch', z: L, text: 'FINISH', color: '#e8473c' },
    { kind: 'crowd', z0: L + 5, n: 20 },
    { kind: 'crowd', z0: 3340, n: 12 },
    { kind: 'hut', lx: 0, z: L + 92, s: 2.2, ry: Math.PI, roof: 0xc0392b, sign: 'TOWN HALL' },
  ],
  gaps: [],
  flakes: [
    { kind: 'line', lx0: 14, z0: 1200, lx1: 14, z1: 1380, n: 6 },
    { kind: 'line', lx0: 0, z0: 2900, lx1: 0, z1: 3000, n: 5 },
    { kind: 'point', lx: 0, z: 3150, h: 9 },
  ],
  secret: { lx: -34, z: 1300 },
  events: [
    {
      id: 'village-power', kind: 'power', name: 'Village Cup',
      blurb: 'Elbows out down the high street, under the footbridges and off the big jump.',
      stars: [3, 2, 1],
      rivals: [
        { ...rival(RIVALS.pip, 0.5, 'rental'), risk: 0.3 },
        { ...rival(RIVALS.juno, 0.56, 'rental'), risk: 0.9 },
        { ...rival(RIVALS.mika, 0.62, 'rental'), risk: 0.1 },
        { ...rival(RIVALS.bram, 0.68, 'rental'), risk: 0.7 },
        { ...rival(RIVALS.sasha, 0.74, 'rental'), risk: 0.5 },
      ],
    },
    {
      id: 'village-race', kind: 'race', name: 'Village Time Trial',
      blurb: 'Every boost pad down the street, send the jump, beat your ghost.',
      stars: [150, 122, 109], ghost: true,
    },
  ],
},
village(480, 1000, 19, 5, [640, 860]),
village(1510, 2080, 19, 11, [1720, 1960]),
skiJump('village-jump', 3050, 3.4),
);
