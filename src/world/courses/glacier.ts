import { THEMES } from '../themes';
import type { CourseDef } from '../types';
import { RIVALS, rival } from './rivals';
import { autoBerms } from './shape';

const CENTER: [number, number, number][] = [[26, 0.0048, 1], [9, 0.016, 0], [7, 0.027, 1.4]];

/** Course 4: a steep icy gorge with a frozen lake, penguins, a cliff and the yeti. */
export const GLACIER: CourseDef = {
  id: 'glacier',
  name: 'Glacier Gorge',
  tagline: 'Steep, icy and fast. Something big lives up here.',
  unlock: 15,
  seed: 41,
  alt: 2950,
  theme: THEMES.glacier,
  length: 1350,
  center: CENTER,
  slopes: [[-110, 0.05], [10, 0.3], [180, 0.41], [330, 0.28], [480, 0.45], [596, 0.1], [690, 0.08], [740, 0.34], [880, 0.46], [1000, 0.3], [1200, 0.38], [1320, 0.06], [1400, 0.02]],
  marker: 0xe8473c,
  pisteW: 18,
  wall: { w: 66, amp: 12, freq: 0.01 },
  bumps: 1.6,
  zones: [
    { z: 0, name: 'Glacier Head' },
    { z: 590, name: 'Frozen Lake' },
    { z: 960, name: 'The Icefall', whiteout: true, snow: 0.5 },
    { z: 1250, name: 'Ice Lodge' },
  ],
  features: [
    ...autoBerms(CENTER, 40, 1250, 0.004, 3.2, [[340, 570], [590, 720], [880, 930]]),
    { kind: 'ice', lx: -4, z: 200, r: 11, rz: 40 },
    { kind: 'fork', z0: 340, z1: 570, split: 20, chute: 1, ridge: 5, prize: 'gate' },
    { kind: 'ice', lx: 6, z: 830, r: 10, rz: 30 },
    { kind: 'lake', lx: -6, z: 650, r: 30 },
    { kind: 'cliff', z: 905, lx0: -40, lx1: 8, drop: 7 },
    { kind: 'rollers', z0: 1050, z1: 1120, spacing: 17, amp: 1.5, halfW: 20 },
    { kind: 'mound', lx: 14, z: 220, r: 5, h: 2.5, rz: 8 },
    { kind: 'pad', lx: 0, z: 1425, r: 24, edge: 16 },
  ],
  kickers: [
    { lx: -4, z: 255, h: 2.2 },
    { lx: -6, z: 600, h: 2.4 },
    { lx: 8, z: 1180, h: 2.6 },
  ],
  rails: [{ lx: -10, z: 780, len: 18, h: 1.1, kind: 'rail' }],
  boosts: [{ lx: -8, z: 700 }, { lx: 0, z: 1290 }],
  movers: [{ kind: 'boulder', lx0: 44, z0: 985, lx1: -44, z1: 1030, period: 8 }],
  trees: { density: 1.05, islands: [[0, 430, 4], [-10, 1240, 4], [12, 1000, 3]], startZ: 80 },
  rocks: [[-22, 140, 2.4], [22, 520, 2.2], [-23, 1000, 2], [21, 1290, 2.4]],
  props: [
    { kind: 'hut', lx: 22, z: -32, s: 1.25, ry: Math.PI, roof: 0x3fb6a8, sign: 'GLACIER HUT' },
    { kind: 'bunting', z: 30, span: 46, h: 9 },
    { kind: 'penguins', lx: -6, z: 650, r: 16, n: 4 },
    { kind: 'sign', lx: 4, z: 575, text: 'LAKE LEAP', bg: '#2f6fe4', w: 4, h: 1 },
    { kind: 'sign', lx: 14, z: 875, text: 'CLIFF ⚠ SEND IT', bg: '#e8473c', w: 5, h: 1, ry: 0.3 },
    { kind: 'snowman', lx: 20, z: 700 },
    { kind: 'bunting', z: 1060, span: 60, h: 10 },
    { kind: 'lanterns', z0: 1300, z1: 1410, every: 14, lx: 17 },
    { kind: 'arch', z: 1350, text: 'FINISH', color: '#e8473c' },
    { kind: 'crowd', z0: 1355, n: 12 },
    { kind: 'hut', lx: 0, z: 1440, s: 2.2, ry: Math.PI, roof: 0x3fb6a8, sign: 'ICE LODGE' },
  ],
  gaps: [
    { id: 'glacier-lake', name: 'LAKE LEAP', pts: 1200, kind: 'air', from: { z0: 594, z1: 606, lx0: -12, lx1: 0 }, to: { z0: 672, z1: 760, lx0: -60, lx1: 60 } },
    { id: 'glacier-cliff', name: 'CLIFF HANGER', pts: 1000, kind: 'air', from: { z0: 880, z1: 907, lx0: -40, lx1: 8 }, to: { z0: 914, z1: 1000, lx0: -60, lx1: 60 } },
  ],
  flakes: [
    { kind: 'arc', lx: -4, z0: 259, z1: 291, n: 5, peak: 4, base: 'lip' },
    { kind: 'arc', lx: -6, z0: 604, z1: 668, n: 7, peak: 6, base: 'lip' },
    { kind: 'line', lx0: -10, z0: 774, lx1: -10, z1: 786, n: 3, h: 2 },
    { kind: 'arc', lx: -16, z0: 900, z1: 930, n: 4, peak: 1, base: 'ground' },
    { kind: 'line', lx0: 0, z0: 1055, lx1: 0, z1: 1115, n: 4, h: 2.6 },
  ],
  secret: { lx: 52, z: 820 },
  events: [
    {
      id: 'glacier-avalanche', kind: 'avalanche', name: 'Whiteout',
      blurb: 'The mountain is letting go. Outrun the avalanche to the lodge!',
      stars: [0, 70, 110],
      avalanche: { pace: 0.96, head: 60 },
    },
    {
      id: 'glacier-rivals', kind: 'rivals', name: 'Yeti Cup',
      blurb: 'The yeti has entered the race. He is very fast and very fluffy.',
      stars: [3, 2, 1],
      rivals: [rival(RIVALS.bram, 0.92, 'racer'), rival(RIVALS.sasha, 0.95, 'racer'), rival(RIVALS.yeti, 1, 'racer')],
    },
    {
      id: 'glacier-race', kind: 'race', name: 'Ice Box',
      blurb: 'Time trial over the ice and off the cliff. Your ghost is waiting.',
      stars: [54.5, 45.5, 42.5], ghost: true,
    },
    {
      id: 'glacier-power', kind: 'power', name: 'Ice Wars',
      blurb: 'Power race over the frozen lake and down the icefall. Slicks on ice are pure evil.',
      stars: [3, 2, 1],
      rivals: [
        { ...rival(RIVALS.juno, 0.86, 'carver'), risk: 1 }, { ...rival(RIVALS.mika, 0.88, 'twin'), risk: 0 },
        { ...rival(RIVALS.sasha, 0.92, 'racer'), risk: 0.5 }, { ...rival(RIVALS.yeti, 0.96, 'racer'), risk: 0.8 },
      ],
    },
  ],
};
