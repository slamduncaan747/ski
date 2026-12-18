import { THEMES } from '../themes';
import type { CourseDef } from '../types';
import { RIVALS, rival } from './rivals';
import { autoBerms } from './shape';

const CENTER: [number, number, number][] = [[24, 0.0052, 0], [10, 0.015, 1.2], [8, 0.026, 2.2]];

/** Course 2: steeper, tree islands and scattered glade pines; a side half-pipe under a bridge. */
export const PINECREST: CourseDef = {
  id: 'pinecrest',
  name: 'Pinecrest Glades',
  tagline: 'Thread the pines. Speed lives between the trees.',
  unlock: 3,
  seed: 23,
  alt: 2240,
  theme: THEMES.midday,
  length: 1250,
  center: CENTER,
  slopes: [[-110, 0.04], [10, 0.28], [200, 0.36], [380, 0.24], [520, 0.42], [700, 0.27], [900, 0.4], [1100, 0.24], [1230, 0.05], [1300, 0.02]],
  marker: 0xe8473c,
  pisteW: 18,
  wall: { w: 78, amp: 14, freq: 0.009 },
  bumps: 1.4,
  zones: [
    { z: 0, name: 'Pine Ridge' },
    { z: 400, name: 'The Glades' },
    { z: 940, name: 'Lodge Run' },
  ],
  features: [
    ...autoBerms(CENTER, 40, 1180, 0.004, 3.2),
    { kind: 'ice', lx: -6, z: 580, r: 9, rz: 30 },
    { kind: 'ice', lx: 8, z: 1060, r: 8, rz: 26 },
    { kind: 'gully', lx: 42, z0: 420, z1: 650, w: 10, d: 6 },
    { kind: 'rollers', z0: 960, z1: 1040, spacing: 18, amp: 1.4, halfW: 22 },
    { kind: 'mound', lx: -14, z: 610, r: 6, h: 2.2, rz: 9 },
    { kind: 'pad', lx: 0, z: 1325, r: 24, edge: 16 },
  ],
  kickers: [
    { lx: 0, z: 180, h: 2.0 },
    { lx: -12, z: 840, h: 2.5 },
  ],
  rails: [{ lx: 8, z: 720, len: 16, h: 0.9, kind: 'log' }],
  boosts: [{ lx: 0, z: 300 }, { lx: 4, z: 760 }],
  movers: [{ kind: 'snowcat', lx0: 18, lx1: -18, z0: 1100, period: 17 }],
  trees: { density: 1.35, glade: 0.32, islands: [[-6, 300, 4], [12, 470, 4], [-10, 760, 5], [6, 1000, 3], [-4, 1120, 3]], startZ: 20 },
  rocks: [[-24, 120, 2], [23, 390, 2.2], [-25, 930, 2], [24, 1180, 1.8]],
  props: [
    { kind: 'hut', lx: 22, z: -32, s: 1.25, ry: Math.PI, roof: 0x3d5a9e, sign: 'PINECREST' },
    { kind: 'bunting', z: 30, span: 46, h: 9 },
    { kind: 'bridge', lx: 42, z: 545, len: 30, h: 2.4, text: 'MIND YOUR HEAD' },
    { kind: 'sign', lx: 22, z: 405, text: 'HALF-PIPE →', bg: '#7b6cff', w: 5, h: 1, ry: 0.3 },
    { kind: 'bunting', z: 650, span: 70, h: 10 },
    { kind: 'lanterns', z0: 1200, z1: 1310, every: 14, lx: 18 },
    { kind: 'arch', z: 1250, text: 'FINISH', color: '#e8473c' },
    { kind: 'crowd', z0: 1255, n: 12 },
    { kind: 'hut', lx: 0, z: 1340, s: 2.2, ry: Math.PI, roof: 0x3d5a9e, sign: 'PINE LODGE' },
    { kind: 'hut', lx: 34, z: 1300, s: 1.1, ry: -0.3, roof: 0x3fb6a8 },
    { kind: 'chairlift', lx: -48, z0: -10, z1: 1300 },
  ],
  gaps: [
    { id: 'pine-bridge', name: 'UNDER THE BRIDGE', pts: 600, kind: 'pass', to: { z0: 543, z1: 547, lx0: 32, lx1: 52 } },
  ],
  flakes: [
    { kind: 'line', lx0: 0, z0: 60, lx1: 0, z1: 150, n: 6 },
    { kind: 'arc', lx: 0, z0: 184, z1: 214, n: 5, peak: 4, base: 'lip' },
    { kind: 'line', lx0: 42, z0: 450, lx1: 42, z1: 640, n: 9, h: 0.5 },
    { kind: 'line', lx0: 8, z0: 714, lx1: 8, z1: 726, n: 3, h: 2 },
    { kind: 'arc', lx: -12, z0: 844, z1: 880, n: 5, peak: 5, base: 'lip' },
    { kind: 'line', lx0: 0, z0: 965, lx1: 0, z1: 1035, n: 5, h: 2.4 },
  ],
  secret: { lx: -64, z: 700 },
  events: [
    {
      id: 'pine-race', kind: 'race', name: 'Glade Runner',
      blurb: 'Time trial top to bottom. Race your own ghost.',
      stars: [54, 46.5, 43], ghost: true,
    },
    {
      id: 'pine-rivals', kind: 'rivals', name: 'Pine Cup',
      blurb: 'Three local racers, one podium. Beat them to the lodge.',
      stars: [3, 2, 1],
      rivals: [rival(RIVALS.pip, 0.66, 'rental'), rival(RIVALS.juno, 0.76, 'carver'), rival(RIVALS.mika, 0.84, 'rental')],
    },
    {
      id: 'pine-gs', kind: 'slalom', name: 'Giant Slalom',
      blurb: 'Big fast gates through the glades. Miss one and lose 3 seconds.',
      stars: [60, 51, 46.5],
      slalom: { z0: 120, z1: 1190, spacing: 46, amp: 7, width: 10, penalty: 3 },
    },
  ],
};
