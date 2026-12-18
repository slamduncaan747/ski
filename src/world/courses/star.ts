import { THEMES } from '../themes';
import type { CourseDef, KickerDef, TerrainFeature } from '../types';
import { RIVALS, rival } from './rivals';
import { autoBerms, withPieces } from './shape';

const CENTER: [number, number, number][] = [[2, 0.012, 0.3]];
/** A ribbon through space: launch straight, comet curves, star steps, gap jumps, a split, a spiral. */
const PATH: [number, number][] = [
  [0, 0], [260, 0],
  [360, 26], [500, -26], [640, 26], [780, -22], [900, 0],
  [1300, 0], [1820, 0],
  [1900, 0], [2200, 0],
  [2300, 36], [2440, -34], [2580, 34], [2720, -30], [2860, 0],
  [3300, 0], [3650, 0],
];
const L = 3600;

/** A gap in the road: launch off the ramp and fly it, or fall into the void. */
function gap(z: number, w: number, h: number): { f: TerrainFeature; k: KickerDef } {
  return { f: { kind: 'crevasse', z, w, d: 14, lx0: -20, lx1: 20 }, k: { lx: 0, z: z - w / 2 - 16, h, hw: 10, len: 12 } };
}
const gaps = [gap(1360, 7, 2.4), gap(1540, 8, 2.6), gap(1740, 9, 2.8)];

/**
 * Cup 2, race 4: the finale. A rainbow road floating in space. No walls, no trees, nothing past the
 * edge but stars: ride off it and you are fished back on. Banked comet curves, star-step drops, three
 * gap jumps, a split into two ribbons, a spiral and a comet drop to the finish.
 */
export const STAR: CourseDef = withPieces({
  id: 'starroad',
  name: 'Star Road',
  tagline: 'A rainbow road in space. Mind the edges.',
  unlock: 0,
  seed: 7777,
  alt: 8848,
  theme: THEMES.space,
  length: L,
  center: CENTER,
  path: PATH,
  slopes: [[-110, 0.04], [10, 0.3], [900, 0.31], [960, 0.35], [1280, 0.3], [1860, 0.32], [2860, 0.32], [3280, 0.38], [3450, 0.1], [3660, 0.02]],
  marker: 0xffffff,
  pisteW: 15,
  wall: { w: 60, amp: 0, freq: 0.01, h: 0.2 },
  bumps: 0.15,
  floating: true,
  zones: [
    { z: 0, name: 'Launch Pad' },
    { z: 300, name: 'Comet Curves' },
    { z: 940, name: 'Star Steps' },
    { z: 1290, name: 'Gap Jumps' },
    { z: 1880, name: 'Nebula Split' },
    { z: 2240, name: 'Spiral Galaxy' },
    { z: 2900, name: 'Comet Drop' },
  ],
  features: [
    ...autoBerms(CENTER, 300, 900, 0.003, 4.2, [], PATH),
    { kind: 'rollers', z0: 960, z1: 1240, spacing: 26, amp: 1.5, halfW: 14 },
    ...gaps.map(g => g.f),
    { kind: 'fork', z0: 1900, z1: 2200, split: 18, chute: -1, ridge: 0, laneW: 9, chuteW: 6 },
    ...autoBerms(CENTER, 2240, 2860, 0.003, 5, [], PATH),
    { kind: 'cliff', z: 3320, lx0: -16, lx1: 16, drop: 5, run: 60 },
    { kind: 'pad', lx: 0, z: L + 75, r: 22, edge: 16 },
  ],
  kickers: gaps.map(g => g.k),
  rails: [{ lx: 0, z: 3050, len: 24, h: 0.5, kind: 'rail' }],
  boosts: [
    { lx: 0, z: 60 }, { lx: 0, z: 140 }, { lx: 0, z: 220 },
    { lx: 0, z: 920 }, { lx: 0, z: 1290 }, { lx: 0, z: 1460 }, { lx: 0, z: 1650 },
    { lx: 0, z: 2230 }, { lx: 0, z: 2880 }, { lx: -7, z: 2980 }, { lx: 7, z: 3140 }, { lx: 0, z: 3260 },
  ],
  coins: [
    { kind: 'line', lx0: 0, z0: 40, lx1: 0, z1: 250, n: 10, h: 1.4 },
    ...gaps.map(g => ({ kind: 'arc' as const, lx: 0, z0: g.k.z + 6, z1: g.f.kind === 'crevasse' ? g.f.z + 30 : g.k.z + 50, n: 6, peak: 6, base: 'lip' as const })),
    { kind: 'line', lx0: 0, z0: 3000, lx1: 0, z1: 3260, n: 10, h: 0.8 },
  ],
  trees: { density: 0, islands: [] },
  rocks: [],
  props: [
    { kind: 'arch', z: 4, text: 'STAR ROAD', color: '#ff4fd8', span: 32 },
    { kind: 'arch', z: 1300, text: 'GAP JUMPS', color: '#4fd8ff', span: 32 },
    { kind: 'arch', z: 2900, text: 'COMET DROP', color: '#ffe45a', span: 32 },
    { kind: 'arch', z: L, text: 'FINISH', color: '#ff4fd8', span: 32 },
  ],
  gaps: [
    { id: 'star-gaps', name: 'STARGAZER', pts: 900, kind: 'air', minAir: 1.2, from: { z0: 1704, z1: 1722, lx0: -8, lx1: 8 }, to: { z0: 1752, z1: 1840, lx0: -16, lx1: 16 } },
    { id: 'star-comet', name: 'COMET DROP', pts: 800, kind: 'air', minAir: 1.1, from: { z0: 3304, z1: 3322, lx0: -16, lx1: 16 }, to: { z0: 3340, z1: 3440, lx0: -20, lx1: 20 } },
  ],
  flakes: [
    { kind: 'line', lx0: 0, z0: 980, lx1: 0, z1: 1230, n: 6, h: 1.2 },
    { kind: 'line', lx0: -16, z0: 1950, lx1: -16, z1: 2150, n: 6 },
  ],
  secret: { lx: 16, z: 2050 },
  events: [
    {
      id: 'star-power', kind: 'power', name: 'Star Road',
      blurb: 'The finale: six racers on a rainbow road in space. No walls. Bank the curves, fly the gaps.',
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
      id: 'star-race', kind: 'race', name: 'Star Time Trial',
      blurb: 'Never touch the void. Beat your ghost along the rainbow.',
      stars: [158, 120, 104], ghost: true,
    },
  ],
});
