import { THEMES } from '../themes';
import type { CourseDef, PropDef } from '../types';
import { RIVALS, rival } from './rivals';
import { autoBerms, type Piece, withPieces } from './shape';

const CENTER: [number, number, number][] = [[4, 0.012, 1.1]];
/** A twisting fir trail, the sawmill, the log flume, a woodcutter's fork, switchback firs, the mill weir. */
const PATH: [number, number][] = [
  [0, 0], [150, 0], [260, 18], [380, -14], [500, 16], [620, -10], [720, 0],
  [820, 0], [1000, 8],
  [1100, 0], [1300, -14], [1500, 10], [1580, 0],
  [1700, 0], [1900, 0],
  [2050, 28], [2180, -26], [2310, 28], [2440, -24], [2560, 18], [2680, 0],
  [2800, 0], [2900, 0],
  [3050, -10], [3200, 10], [3350, -12], [3500, 10], [3650, 0], [3900, 0],
];
const L = 3900;

/** The sawmill: brown-roofed sheds either side, log slides down the yard, stacked timber and a weathervane sign. */
function sawmill(z0: number, z1: number): Piece {
  const props: PropDef[] = [];
  const names = ['SAWMILL', 'TIMBER CO', 'WORKSHOP', 'LOG STORE'];
  let k = 0;
  for (let z = z0 + 10; z < z1; z += 48, k++) {
    for (const side of [-1, 1]) props.push({ kind: 'hut', lx: side * (18 + (k % 2) * 3), z: z + side * 8, s: 1.15, ry: side > 0 ? -Math.PI / 2 : Math.PI / 2, roof: k % 2 ? 0x7a4430 : 0x5b3a26, sign: side > 0 ? names[k % names.length] : undefined });
  }
  props.push({ kind: 'lanterns', z0, z1, every: 20, lx: 15 });
  props.push({ kind: 'arch', z: z0 - 6, text: 'SAWMILL', color: '#7a4430', span: 34 });
  return {
    props,
    rails: [
      { lx: -6, z: z0 + 70, len: 16, h: 0.5, kind: 'log' },
      { lx: 7, z: z0 + 150, len: 14, h: 0.6, kind: 'log' },
      { lx: -3, z: z0 + 215, len: 12, h: 0.5, kind: 'log' },
    ],
    rocks: [[-13, z0 + 40, 1.4], [13, z0 + 110, 1.5], [-13, z0 + 180, 1.3]],
  };
}

/**
 * Cup 2, race 2. A narrow trail through the firs: the sawmill yard with its log slides, the Log Flume (a
 * natural half-pipe), a woodcutter's fork, switchbacks under the trees, a covered bridge and the mill weir.
 */
export const TIMBER: CourseDef = withPieces({
  id: 'timber',
  name: 'Timber Mill',
  tagline: 'A fir-lined trail, a sawmill and the log flume.',
  unlock: 0,
  seed: 733,
  alt: 1780,
  theme: THEMES.morning,
  length: L,
  center: CENTER,
  path: PATH,
  slopes: [[-110, 0.04], [10, 0.3], [700, 0.32], [780, 0.26], [1050, 0.32], [1600, 0.3], [2000, 0.33], [2700, 0.3], [2850, 0.4], [2880, 0.22], [2980, 0.31], [3800, 0.08], [3960, 0.02]],
  marker: 0x3fb6a8,
  pisteW: 15,
  wall: { w: 36, amp: 5, freq: 0.012, h: 0.7 },
  bumps: 0.8,
  zones: [
    { z: 0, name: 'Trailhead' },
    { z: 200, name: 'Fir Trail', trees: 1.6 },
    { z: 760, name: 'The Sawmill', trees: 0.6 },
    { z: 1080, name: 'Log Flume' },
    { z: 1620, name: "Woodcutter's Fork" },
    { z: 2000, name: 'Switchback Firs', trees: 1.8, snow: 0.3 },
    { z: 2720, name: 'Mill Weir' },
    { z: 3000, name: 'Timber Run', trees: 1.4 },
  ],
  features: [
    { kind: 'rollers', z0: 100, z1: 190, spacing: 15, amp: 1.1, halfW: 15 },
    ...autoBerms(CENTER, 200, 720, 0.0035, 3, [], PATH),
    { kind: 'gully', lx: 0, z0: 1100, z1: 1520, w: 10, d: 3.2 },
    { kind: 'fork', z0: 1640, z1: 1900, split: 16, chute: -1, ridge: 5, prize: 'gate' },
    ...autoBerms(CENTER, 2000, 2680, 0.003, 3.8, [], PATH),
    { kind: 'cliff', z: 2862, lx0: -18, lx1: 18, drop: 4.5, run: 50 },
    { kind: 'ice', lx: 0, z: 2920, r: 13, rz: 30 },
    { kind: 'rollers', z0: 3000, z1: 3140, spacing: 14, amp: 1.3, halfW: 15 },
    ...autoBerms(CENTER, 3150, 3650, 0.0035, 3, [], PATH),
    { kind: 'pad', lx: 0, z: L + 75, r: 22, edge: 16 },
  ],
  kickers: [
    { lx: 0, z: 240, h: 2 },
    { lx: 0, z: 1560, h: 2.2, hw: 4.2 },
    { lx: 0, z: 3260, h: 2.4 },
  ],
  rails: [{ lx: 6, z: 3420, len: 14, h: 0.5, kind: 'log' }],
  boosts: [
    { lx: 0, z: 150 }, { lx: -8, z: 380 }, { lx: 8, z: 500 }, { lx: 0, z: 1000 },
    { lx: 0, z: 1200 }, { lx: 0, z: 1420 }, { lx: 0, z: 1960 }, { lx: 0, z: 2700 },
    { lx: 0, z: 2960, w: 5 }, { lx: 0, z: 3040 }, { lx: 0, z: 3560 },
  ],
  coins: [
    { kind: 'line', lx0: 0, z0: 110, lx1: 0, z1: 190, n: 6, h: 1.8 },
    { kind: 'line', lx0: 0, z0: 1150, lx1: 0, z1: 1480, n: 12, h: 0.8 },
    { kind: 'arc', lx: 0, z0: 1566, z1: 1610, n: 5, peak: 4, base: 'lip' },
    { kind: 'line', lx0: 0, z0: 3010, lx1: 0, z1: 3130, n: 8, h: 1.8 },
  ],
  trees: { density: 1.5, islands: [], startZ: 30 },
  rocks: [[-20, 300, 1.8], [19, 640, 2], [-21, 2860, 2.2], [21, 2866, 2]],
  props: [
    { kind: 'hut', lx: 18, z: -32, s: 1.25, ry: Math.PI, roof: 0x7a4430, sign: 'TRAILHEAD' },
    { kind: 'arch', z: 4, text: 'TIMBER MILL', color: '#3fb6a8', span: 32 },
    { kind: 'bunting', z: 40, span: 40, h: 8 },
    { kind: 'sign', lx: 13, z: 1080, text: 'LOG FLUME', bg: '#7a4430', w: 4, h: 1, ry: 0.3 },
    { kind: 'sign', lx: 15, z: 1620, text: '◀ LOG CHUTE', bg: '#1b2440', w: 4, h: 1, ry: 0.3 },
    { kind: 'bridge', lx: 0, z: 2790, len: 42, h: 6.5, text: 'COVERED BRIDGE' },
    { kind: 'sign', lx: -16, z: 2820, text: 'WEIR ⚠', bg: '#e8473c', w: 3.5, h: 1, ry: -0.3 },
    { kind: 'penguins', lx: 22, z: 2960, r: 5, n: 4 },
    { kind: 'snowman', lx: -18, z: 3300 },
    { kind: 'lanterns', z0: 3700, z1: L + 60, every: 14, lx: 16 },
    { kind: 'arch', z: L, text: 'FINISH', color: '#e8473c' },
    { kind: 'crowd', z0: L + 5, n: 16 },
    { kind: 'hut', lx: 0, z: L + 90, s: 2.1, ry: Math.PI, roof: 0x7a4430, sign: 'MILL INN' },
  ],
  gaps: [
    { id: 'timber-weir', name: 'MILL WEIR', pts: 800, kind: 'air', minAir: 0.8, from: { z0: 2820, z1: 2866, lx0: -18, lx1: 18 }, to: { z0: 2880, z1: 2980, lx0: -40, lx1: 40 } },
  ],
  flakes: [
    { kind: 'line', lx0: 0, z0: 1180, lx1: 0, z1: 1460, n: 6, h: 2.8 },
    { kind: 'line', lx0: -13, z0: 1680, lx1: -13, z1: 1860, n: 6 },
    { kind: 'arc', lx: 0, z0: 3266, z1: 3300, n: 4, peak: 4, base: 'lip' },
  ],
  secret: { lx: 30, z: 2420 },
  events: [
    {
      id: 'timber-power', kind: 'power', name: 'Timber Cup',
      blurb: 'Elbow to elbow on a narrow trail. The log flume and the switchbacks decide it.',
      stars: [3, 2, 1],
      rivals: [
        { ...rival(RIVALS.pip, 0.58, 'rental'), risk: 0.3 },
        { ...rival(RIVALS.juno, 0.64, 'rental'), risk: 0.9 },
        { ...rival(RIVALS.mika, 0.7, 'rental'), risk: 0.1 },
        { ...rival(RIVALS.bram, 0.76, 'rental'), risk: 0.7 },
        { ...rival(RIVALS.sasha, 0.82, 'rental'), risk: 0.5 },
      ],
    },
    {
      id: 'timber-race', kind: 'race', name: 'Timber Time Trial',
      blurb: 'Ride the flume walls and slide the logs. Beat your ghost.',
      stars: [152, 124, 112], ghost: true,
    },
  ],
}, sawmill(780, 1040));
