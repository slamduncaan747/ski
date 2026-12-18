import { THEMES } from '../themes';
import type { CourseDef } from '../types';
import { RIVALS, rival } from './rivals';
import { autoBerms, withPieces } from './shape';

const CENTER: [number, number, number][] = [[5, 0.011, 0.6]];
/** Lantern sweepers, a dark forest, the stadium's banked S-bends, a lit tunnel, the aurora bowl, a fork. */
const PATH: [number, number][] = [
  [0, 0], [180, 0], [300, 24], [420, -16], [540, 22], [660, 0],
  [780, -12], [900, 16], [1020, -14], [1120, 0],
  [1220, 26], [1320, -24], [1420, 26], [1520, -24], [1620, 22], [1720, 0],
  [1900, 0], [2150, 6], [2250, 0],
  [2400, -30], [2600, 28], [2800, -24], [2950, 0],
  [3100, 0], [3250, 0],
  [3400, 14], [3550, -8], [3700, 0],
];
const L = 3700;
/** Floodlights both sides of the run, except where the tunnel walls are. */
const lights = (z0: number, z1: number) => ({ kind: 'lanterns' as const, z0, z1, every: 18, lx: 19.5 });

/**
 * Cup 2, race 1. A floodlit night race under the aurora: lanterns line the run, the stadium's banked
 * S-bends and whoops come under the lights, a lantern-lit rock tunnel, then a fork in the dark.
 */
export const NEON: CourseDef = withPieces({
  id: 'neon',
  name: 'Neon Night',
  tagline: 'A floodlit night race under the aurora.',
  unlock: 0,
  seed: 641,
  alt: 2380,
  theme: THEMES.night,
  length: L,
  center: CENTER,
  path: PATH,
  slopes: [[-110, 0.04], [10, 0.3], [600, 0.33], [1150, 0.29], [1800, 0.3], [1880, 0.27], [2200, 0.34], [2900, 0.31], [3600, 0.08], [3760, 0.02]],
  marker: 0xb04cff,
  pisteW: 18,
  wall: { w: 46, amp: 6, freq: 0.011, h: 0.8 },
  bumps: 0.6,
  zones: [
    { z: 0, name: 'Start Gate' },
    { z: 200, name: 'Lantern Sweepers' },
    { z: 740, name: 'Night Forest', trees: 1.5 },
    { z: 1160, name: 'Thunder Stadium', trees: 0.4 },
    { z: 1860, name: 'Glow Tunnel' },
    { z: 2280, name: 'Aurora Bowl', open: 0.7, trees: 0.3 },
    { z: 3000, name: 'Floodlight Finish' },
  ],
  features: [
    { kind: 'rollers', z0: 90, z1: 170, spacing: 16, amp: 1.2, halfW: 18 },
    ...autoBerms(CENTER, 240, 1120, 0.0035, 3.2, [], PATH),
    ...autoBerms(CENTER, 1180, 1700, 0.003, 4.4, [], PATH),
    { kind: 'rollers', z0: 1730, z1: 1840, spacing: 10, amp: 1.0, halfW: 18 },
    { kind: 'tunnel', z0: 1880, z1: 2160, w: 10, h: 8, ice: true },
    ...autoBerms(CENTER, 2300, 2950, 0.0035, 3.4, [], PATH),
    { kind: 'fork', z0: 2990, z1: 3230, split: 18, chute: 1, ridge: 4, prize: 'chest' },
    ...autoBerms(CENTER, 3300, 3650, 0.0035, 3, [], PATH),
    { kind: 'pad', lx: 0, z: L + 75, r: 22, edge: 16 },
  ],
  kickers: [
    { lx: 0, z: 200, h: 2 },
    { lx: 0, z: 690, h: 2.2, hw: 4.5 },
    { lx: 0, z: 2262, h: 2.6, hw: 5 },
    { lx: 0, z: 3320, h: 2.4 },
  ],
  rails: [{ lx: 8, z: 2700, len: 14, h: 0.5, kind: 'rail' }],
  boosts: [
    { lx: 0, z: 140 }, { lx: -10, z: 300 }, { lx: 8, z: 420 }, { lx: -8, z: 540 },
    { lx: 0, z: 1080 }, { lx: 0, z: 1760 }, { lx: 0, z: 1950 }, { lx: 0, z: 2080 },
    { lx: 0, z: 2480 }, { lx: 0, z: 2880 }, { lx: 0, z: 3460 },
  ],
  coins: [
    { kind: 'line', lx0: 0, z0: 100, lx1: 0, z1: 170, n: 6, h: 1.8 },
    { kind: 'line', lx0: 0, z0: 1745, lx1: 0, z1: 1835, n: 8, h: 1.6 },
    { kind: 'line', lx0: 0, z0: 1920, lx1: 0, z1: 2130, n: 10, h: 0.8 },
    { kind: 'arc', lx: 0, z0: 2268, z1: 2320, n: 5, peak: 5, base: 'lip' },
    { kind: 'arc', lx: 0, z0: 3326, z1: 3370, n: 5, peak: 4, base: 'lip' },
  ],
  trees: { density: 1.0, islands: [[-13, 860, 2.5]], startZ: 40 },
  rocks: [[-26, 380, 2], [26, 700, 2.2], [-27, 2500, 2.4], [28, 2700, 2]],
  props: [
    { kind: 'hut', lx: 20, z: -32, s: 1.25, ry: Math.PI, roof: 0xb04cff, sign: 'NIGHT CLUB' },
    { kind: 'arch', z: 4, text: 'NEON NIGHT', color: '#b04cff', span: 36 },
    lights(20, 1860), lights(2190, L + 60),
    { kind: 'bunting', z: 40, span: 44, h: 8 },
    { kind: 'arch', z: 1190, text: 'THUNDER STADIUM', color: '#ff4fa8', span: 40 },
    { kind: 'crowd', z0: 1260, n: 12 },
    { kind: 'sign', lx: 14, z: 1855, text: 'GLOW TUNNEL', bg: '#ff4fa8', w: 4.5, h: 1.1, ry: 0.3 },
    { kind: 'sign', lx: -16, z: 2960, text: 'CHUTE ▶', bg: '#1b2440', w: 3.5, h: 1, ry: -0.3 },
    { kind: 'snowman', lx: -22, z: 2620 },
    { kind: 'arch', z: L, text: 'FINISH', color: '#ff4fa8' },
    { kind: 'crowd', z0: L + 5, n: 16 },
    { kind: 'hut', lx: 0, z: L + 90, s: 2.1, ry: Math.PI, roof: 0xb04cff, sign: 'AURORA LODGE' },
  ],
  gaps: [
    { id: 'neon-exit', name: 'TUNNEL VISION', pts: 800, kind: 'air', minAir: 0.8, from: { z0: 2250, z1: 2268, lx0: -6, lx1: 6 }, to: { z0: 2290, z1: 2380, lx0: -40, lx1: 40 } },
  ],
  flakes: [
    { kind: 'line', lx0: 0, z0: 1930, lx1: 0, z1: 2120, n: 6, h: 0.8 },
    { kind: 'line', lx0: 14, z0: 3040, lx1: 14, z1: 3200, n: 6 },
    { kind: 'arc', lx: 0, z0: 3326, z1: 3360, n: 4, peak: 4, base: 'lip' },
  ],
  secret: { lx: -34, z: 2560 },
  events: [
    {
      id: 'neon-power', kind: 'power', name: 'Neon Cup',
      blurb: 'Six racers under the floodlights. The stadium bends are where you charge your turbos.',
      stars: [3, 2, 1],
      rivals: [
        { ...rival(RIVALS.pip, 0.56, 'rental'), risk: 0.3 },
        { ...rival(RIVALS.juno, 0.62, 'rental'), risk: 0.9 },
        { ...rival(RIVALS.mika, 0.68, 'rental'), risk: 0.1 },
        { ...rival(RIVALS.bram, 0.74, 'rental'), risk: 0.7 },
        { ...rival(RIVALS.sasha, 0.8, 'rental'), risk: 0.5 },
      ],
    },
    {
      id: 'neon-race', kind: 'race', name: 'Neon Time Trial',
      blurb: 'Rail the stadium banks, beat your ghost under the lights.',
      stars: [140, 116, 106], ghost: true,
    },
  ],
});
