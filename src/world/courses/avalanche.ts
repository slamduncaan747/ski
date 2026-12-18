import { THEMES } from '../themes';
import type { CourseDef } from '../types';
import { RIVALS, rival } from './rivals';
import { autoBerms, withPieces } from './shape';

const CENTER: [number, number, number][] = [[5, 0.012, 1]];
/**
 * Switchbacks cut back and forth across the face (each corner a full-lock carve), two hairpins you have to
 * slide, then the gully straight down with the slide behind you, and a second set of switchbacks to finish.
 */
const PATH: [number, number][] = [
  [0, 0], [240, 0],
  [360, 38], [480, -34], [600, 38], [720, -34], [840, 36],
  [930, -36], [1020, 34], [1120, 0],
  [1300, 0], [1500, -6], [1760, 4],
  [1900, 0], [2040, 14], [2180, -8], [2320, 0],
  [2500, 18], [2700, -18], [2900, 14],
  [3020, -30], [3140, 30], [3260, -30], [3380, 26], [3500, 0],
  [3700, 0], [3850, -12], [4000, 0],
];
const L = 4000;

/**
 * Cup 1, race 2. Switchbacks through the pines, two hairpins, and then the mountain lets go: an avalanche
 * chases you down the gully into a rock tunnel and out across a boulder field.
 */
export const AVALANCHE: CourseDef = withPieces({
  id: 'avalanche',
  name: 'Avalanche Pass',
  tagline: 'Switchbacks, hairpins, and a slide on your tail.',
  unlock: 0,
  seed: 421,
  alt: 2880,
  theme: THEMES.alpine,
  length: L,
  center: CENTER,
  path: PATH,
  slopes: [[-110, 0.04], [10, 0.3], [300, 0.36], [900, 0.4], [1130, 0.32], [1300, 0.4], [1780, 0.3], [2300, 0.32], [2950, 0.4], [3500, 0.32], [3900, 0.08], [4060, 0.02]],
  marker: 0xe8473c,
  pisteW: 17,
  wall: { w: 44, amp: 5, freq: 0.012, h: 0.9 },
  bumps: 0.6,
  zones: [
    { z: 0, name: 'Start Gate' },
    { z: 280, name: 'The Switchbacks', trees: 1.4 },
    { z: 880, name: 'Hairpins', trees: 1.3 },
    { z: 1260, name: 'Avalanche Gully', avalanche: { pace: 0.965, head: 70 }, snow: 0.4 },
    { z: 1880, name: 'The Narrows', trees: 1.2 },
    { z: 2380, name: 'Debris Field', trees: 0.5 },
    { z: 2960, name: 'Last Switchbacks', trees: 1.3 },
    { z: 3540, name: 'Pass Village' },
  ],
  features: [
    { kind: 'rollers', z0: 70, z1: 140, spacing: 16, amp: 1.2, halfW: 18 },
    ...autoBerms(CENTER, 260, 1130, 0.004, 4.2, [], PATH),
    { kind: 'gully', lx: 0, z0: 1320, z1: 1740, w: 13, d: 3.5 },
    { kind: 'tunnel', z0: 1950, z1: 2110, w: 10, h: 9 },
    { kind: 'fork', z0: 2150, z1: 2360, split: 19, chute: 1, ridge: 5, prize: 'chest' },
    { kind: 'rollers', z0: 2440, z1: 2580, spacing: 18, amp: 1.5, halfW: 20 },
    ...autoBerms(CENTER, 2600, 2940, 0.004, 3.4, [], PATH),
    ...autoBerms(CENTER, 2960, 3520, 0.004, 4.2, [], PATH),
    { kind: 'rollers', z0: 3600, z1: 3700, spacing: 16, amp: 1.2, halfW: 18 },
    { kind: 'pad', lx: 0, z: L + 75, r: 22, edge: 16 },
  ],
  kickers: [
    { lx: 0, z: 175, h: 2 },
    { lx: 0, z: 1240, h: 2.4, hw: 4.2 },
    { lx: 0, z: 1800, h: 2.2 },
    { lx: -4, z: 2620, h: 2.4 },
    { lx: 0, z: 3560, h: 2.2 },
  ],
  rails: [{ lx: 8, z: 1860, len: 12, h: 0.5, kind: 'log' }],
  boosts: [
    { lx: 0, z: 160 }, { lx: 10, z: 420 }, { lx: -10, z: 660 }, { lx: 0, z: 1070 },
    { lx: 0, z: 1400 }, { lx: 0, z: 1640 }, { lx: 0, z: 2030 }, { lx: -6, z: 2480 },
    { lx: 6, z: 2800 }, { lx: -8, z: 3200 }, { lx: 0, z: 3800 },
  ],
  movers: [
    { kind: 'boulder', lx0: 46, z0: 2600, lx1: -46, z1: 2660, period: 7 },
    { kind: 'boulder', lx0: -46, z0: 2760, lx1: 46, z1: 2820, period: 8, phase: 0.5 },
  ],
  coins: [
    { kind: 'line', lx0: 0, z0: 75, lx1: 0, z1: 140, n: 5, h: 1.8 },
    { kind: 'arc', lx: 0, z0: 1244, z1: 1290, n: 5, peak: 4, base: 'lip' },
    { kind: 'line', lx0: 0, z0: 1350, lx1: 0, z1: 1700, n: 12, h: 0.6 },
    { kind: 'line', lx0: 0, z0: 1960, lx1: 0, z1: 2100, n: 7, h: 0.8 },
    { kind: 'line', lx0: -8, z0: 2450, lx1: 8, z1: 2570, n: 7, h: 2 },
  ],
  trees: { density: 1.15, islands: [[0, 2420, 4], [-12, 2700, 3], [12, 2880, 3]], startZ: 40 },
  rocks: [[-22, 300, 2], [22, 1460, 2.4], [-24, 1600, 2.2], [20, 2520, 2.6], [-18, 2640, 2.2], [16, 2760, 2.4]],
  props: [
    { kind: 'hut', lx: 20, z: -32, s: 1.25, ry: Math.PI, roof: 0xe8473c, sign: 'PATROL' },
    { kind: 'arch', z: 4, text: 'AVALANCHE PASS', color: '#e8473c', span: 34 },
    { kind: 'bunting', z: 40, span: 44, h: 8 },
    { kind: 'sign', lx: 17, z: 900, text: 'HAIRPINS ⚠', bg: '#ffc23d', fg: '#1b2440', w: 4.5, h: 1, ry: 0.3 },
    { kind: 'sign', lx: -16, z: 1230, text: 'AVALANCHE ZONE', bg: '#e8473c', w: 5.5, h: 1.1, ry: -0.3 },
    { kind: 'sign', lx: 16, z: 2140, text: 'CHUTE ▶', bg: '#1b2440', w: 3.5, h: 1, ry: 0.3 },
    { kind: 'sign', lx: -17, z: 2390, text: 'BOULDERS ⚠', bg: '#e8473c', w: 4.5, h: 1, ry: -0.3 },
    { kind: 'snowman', lx: 19, z: 3640 },
    { kind: 'lanterns', z0: 3700, z1: L + 60, every: 14, lx: -18 },
    { kind: 'arch', z: L, text: 'FINISH', color: '#e8473c' },
    { kind: 'crowd', z0: L + 5, n: 16 },
    { kind: 'hut', lx: 0, z: L + 90, s: 2.1, ry: Math.PI, roof: 0xe8473c, sign: 'PASS LODGE' },
  ],
  gaps: [
    { id: 'pass-gully', name: 'GULLY SEND', pts: 700, kind: 'air', minAir: 1.2, from: { z0: 1222, z1: 1246, lx0: -6, lx1: 6 }, to: { z0: 1270, z1: 1400, lx0: -40, lx1: 40 } },
    { id: 'pass-tunnel', name: 'THROUGH THE ROCK', pts: 300, kind: 'pass', to: { z0: 2100, z1: 2112, lx0: -10, lx1: 10 } },
  ],
  flakes: [
    { kind: 'line', lx0: 0, z0: 1400, lx1: 0, z1: 1560, n: 6, h: 0.6 },
    { kind: 'line', lx0: 12, z0: 2200, lx1: 12, z1: 2320, n: 6 },
    { kind: 'arc', lx: 0, z0: 3564, z1: 3600, n: 4, peak: 3.5, base: 'lip' },
  ],
  secret: { lx: -34, z: 2280 },
  events: [
    {
      id: 'pass-power', kind: 'power', name: 'Avalanche Cup',
      blurb: 'Switchbacks, hairpins, an avalanche at your heels. Item boxes on every straight.',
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
      id: 'pass-race', kind: 'race', name: 'Avalanche Time Trial',
      blurb: 'Slide the hairpins, outrun the slide, beat your ghost.',
      stars: [180, 160, 150], ghost: true,
    },
  ],
});
