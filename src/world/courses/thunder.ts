import { THEMES } from '../themes';
import type { CourseDef, TerrainFeature } from '../types';
import { RIVALS, rival } from './rivals';

const CENTER: [number, number, number][] = [[30, 0.011, 0], [12, 0.024, 1.4]];

/** Banked turns wherever the run bends hard, on the outside of each bend. */
function berms(z0: number, z1: number, thr: number, h: number): TerrainFeature[] {
  const out: TerrainFeature[] = [];
  let start = z0, side = 0;
  for (let z = z0; z <= z1 + 5; z += 5) {
    const c = -CENTER.reduce((s, [a, f, p]) => s + a * f * f * Math.sin(z * f + p), 0);
    const sd = z > z1 ? 0 : Math.abs(c) > thr ? (c > 0 ? -1 : 1) : 0;
    if (sd === side) continue;
    if (side && z - start > 30) out.push({ kind: 'berm', z0: start, z1: z, side: side as 1 | -1, h, w: 9 });
    start = z; side = sd;
  }
  return out;
}

/** Ski-cross: a narrow, twisting track of berms and whoops built for racing, with moving hazards. */
export const THUNDER: CourseDef = {
  id: 'thunder',
  name: 'Thunder Cross',
  tagline: 'Berms, whoops, boulders. Built for racing.',
  unlock: 5,
  seed: 53,
  alt: 2510,
  theme: THEMES.bluebird,
  length: 1300,
  center: CENTER,
  slopes: [[-110, 0.04], [10, 0.3], [150, 0.22], [400, 0.27], [650, 0.21], [900, 0.28], [1150, 0.22], [1280, 0.06], [1340, 0.02]],
  marker: 0xff7a3d,
  pisteW: 20,
  wall: { w: 46, amp: 6, freq: 0.01, h: 0.7 },
  bumps: 0.6,
  zones: [
    { z: 0, name: 'Start Gate' },
    { z: 440, name: 'The Whoops' },
    { z: 690, name: 'Thunder Split' },
    { z: 910, name: 'Boulder Alley' },
    { z: 1070, name: 'Final Berms' },
  ],
  features: [
    { kind: 'rollers', z0: 60, z1: 120, spacing: 15, amp: 1.2, halfW: 16 },
    ...berms(180, 440, 0.0045, 4.2),
    { kind: 'rollers', z0: 470, z1: 530, spacing: 14, amp: 1.5, halfW: 18 },
    { kind: 'fork', z0: 720, z1: 900, split: 15, chuteSplit: 9, chute: 1, ridge: 5, prize: 'gate' },
    ...berms(1040, 1250, 0.0045, 4.2),
    { kind: 'rollers', z0: 1080, z1: 1125, spacing: 15, amp: 1.3, halfW: 18 },
    { kind: 'ice', lx: -4, z: 960, r: 7, rz: 22 },
    { kind: 'pad', lx: 0, z: 1375, r: 22, edge: 16 },
  ],
  kickers: [
    { lx: 0, z: 165, h: 2.2 },
    { lx: 0, z: 600, h: 2.4, hw: 4.2 },
    { lx: -5, z: 1005, h: 1.8 },
    { lx: 3, z: 1215, h: 2.4 },
  ],
  rails: [{ lx: 8, z: 1040, len: 14, h: 0.5, kind: 'box' }],
  boosts: [
    { lx: 0, z: 140 }, { lx: -3, z: 300 }, { lx: 4, z: 405 }, { lx: 0, z: 578 },
    { lx: 9, z: 810 }, { lx: 0, z: 935, w: 5 }, { lx: -2, z: 1140 },
  ],
  movers: [
    { kind: 'snowcat', lx0: -17, lx1: 17, z0: 552, period: 16 },
    { kind: 'boulder', lx0: 44, z0: 925, lx1: -44, z1: 985, period: 6.5 },
    { kind: 'snowcat', lx0: 16, lx1: -16, z0: 1178, period: 19, phase: 0.4 },
  ],
  coins: [
    { kind: 'line', lx0: 0, z0: 190, lx1: 0, z1: 280, n: 8 },
    { kind: 'arc', lx: 0, z0: 168, z1: 196, n: 4, peak: 3, base: 'lip' },
    { kind: 'line', lx0: -6, z0: 470, lx1: 6, z1: 528, n: 6, h: 2.2 },
    { kind: 'arc', lx: 0, z0: 604, z1: 644, n: 5, peak: 5, base: 'lip' },
    { kind: 'line', lx0: 0, z0: 1080, lx1: 0, z1: 1125, n: 5, h: 2 },
  ],
  trees: { density: 1.0, islands: [], startZ: 40 },
  rocks: [[-26, 240, 2], [27, 480, 2.2], [-27, 1060, 2]],
  props: [
    { kind: 'hut', lx: 20, z: -32, s: 1.25, ry: Math.PI, roof: 0xff7a3d, sign: 'CROSS HQ' },
    { kind: 'arch', z: 4, text: 'THUNDER CROSS', color: '#2f6fe4', span: 34 },
    { kind: 'bunting', z: 40, span: 44, h: 8 },
    { kind: 'sign', lx: 15, z: 535, text: 'SNOWCAT XING', bg: '#ffc23d', fg: '#1b2440', w: 5, h: 1, ry: 0.3 },
    { kind: 'sign', lx: -16, z: 700, text: 'CHUTE ▶', bg: '#1b2440', w: 3.5, h: 1, ry: -0.3 },
    { kind: 'sign', lx: 17, z: 905, text: 'BOULDERS ⚠', bg: '#e8473c', w: 4.5, h: 1, ry: 0.3 },
    { kind: 'bunting', z: 625, span: 50, h: 10 },
    { kind: 'lanterns', z0: 1220, z1: 1360, every: 14, lx: 18 },
    { kind: 'arch', z: 1300, text: 'FINISH', color: '#e8473c' },
    { kind: 'crowd', z0: 1305, n: 14 },
    { kind: 'hut', lx: 0, z: 1390, s: 2.1, ry: Math.PI, roof: 0x2f6fe4, sign: 'THUNDER LODGE' },
    { kind: 'snowman', lx: -18, z: 1250 },
  ],
  gaps: [
    { id: 'thunder-gap', name: 'THUNDER GAP', pts: 800, kind: 'air', minAir: 1.1, from: { z0: 580, z1: 612, lx0: -6, lx1: 6 }, to: { z0: 630, z1: 720, lx0: -40, lx1: 40 } },
  ],
  flakes: [
    { kind: 'line', lx0: 0, z0: 300, lx1: 0, z1: 420, n: 6 },
    { kind: 'line', lx0: 9, z0: 760, lx1: 9, z1: 860, n: 6, h: 0.8 },
    { kind: 'arc', lx: 3, z0: 1219, z1: 1250, n: 4, peak: 3.5, base: 'lip' },
  ],
  secret: { lx: 33, z: 1020 },
  events: [
    {
      id: 'cross-power', kind: 'power', name: 'Thunder Cup',
      blurb: 'Ski-cross with power-ups: berms, whoops, boulders and five rivals with a grudge.',
      stars: [3, 2, 1],
      rivals: [
        { ...rival(RIVALS.pip, 0.87), risk: 0.2 },
        { ...rival(RIVALS.juno, 0.9), risk: 1 },
        { ...rival(RIVALS.mika, 0.91), risk: 0 },
        { ...rival(RIVALS.bram, 0.93), risk: 0.9 },
        { ...rival(RIVALS.sasha, 0.95), risk: 0.6 },
      ],
      boxes: [110, 300, 520, 690, 960, 1150],
    },
    {
      id: 'cross-rivals', kind: 'rivals', name: 'Cross Heat',
      blurb: 'Four racers, elbow to elbow through the berms. First to the bottom wins.',
      stars: [3, 2, 1],
      rivals: [rival(RIVALS.juno, 0.94), rival(RIVALS.mika, 0.96), rival(RIVALS.bram, 0.98), rival(RIVALS.sasha, 0.99)],
    },
    {
      id: 'cross-race', kind: 'race', name: 'Thunder Time Trial',
      blurb: 'Rail every berm, hit every boost pad, beat your ghost.',
      stars: [52, 46, 42.5], ghost: true,
    },
  ],
};
