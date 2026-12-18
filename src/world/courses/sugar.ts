import { THEMES } from '../themes';
import type { CourseDef } from '../types';
import { RIVALS, rival } from './rivals';
import { autoBerms, village, withPieces } from './shape';

const CENTER: [number, number, number][] = [[4, 0.009, 1.1]];
/** Big lazy sweepers: a wide, bouncy candy mountain built for air and pumping. */
const PATH: [number, number][] = [
  [0, 0], [500, 0],
  [640, 30], [800, -28], [960, 30], [1120, -26], [1250, 0],
  [1400, -6], [1560, 10], [1800, 0],
  [2350, 0],
  [2420, 0], [2700, 0],
  [2800, 20], [2950, -20], [3100, 16], [3200, 0],
  [3750, 0],
];
const L = 3700;
const kick = (z: number, h: number): CourseDef['kickers'][number] => ({ lx: 0, z, h, hw: 7, len: 12 });

/**
 * Cup 2, race 1. A candy mountain: gumdrop whoops to pump, lollipop sweepers, chocolate ponds as slick
 * as ice, three wafer ramps that send you sky high, a candy-cane fork and a gingerbread town finish.
 */
export const SUGAR: CourseDef = withPieces({
  id: 'sugar',
  name: 'Sugar Rush',
  tagline: 'Gumdrop whoops, chocolate ponds and wafer ramps.',
  unlock: 0,
  seed: 917,
  alt: 2210,
  theme: THEMES.candy,
  length: L,
  center: CENTER,
  path: PATH,
  slopes: [[-110, 0.04], [10, 0.28], [520, 0.31], [1250, 0.27], [1800, 0.33], [1900, 0.4], [1960, 0.3], [2050, 0.4], [2120, 0.3], [2210, 0.42], [2300, 0.3], [2750, 0.3], [3200, 0.24], [3600, 0.08], [3760, 0.02]],
  marker: 0xff4fa0,
  pisteW: 22,
  wall: { w: 54, amp: 8, freq: 0.009, h: 0.7 },
  bumps: 0.5,
  zones: [
    { z: 0, name: 'Gumdrop Gate' },
    { z: 520, name: 'Lollipop Lane', trees: 1.3 },
    { z: 1250, name: 'Chocolate River', trees: 0.6 },
    { z: 1820, name: 'Wafer Ramps', trees: 0.4 },
    { z: 2380, name: 'Candy Cane Fork' },
    { z: 2760, name: 'Marshmallow Mounds', trees: 0.8 },
    { z: 3220, name: 'Gingerbread Town', trees: 0.3 },
  ],
  features: [
    // Gumdrop whoops: pump the backsides and you fly out of the gate.
    { kind: 'rollers', z0: 110, z1: 480, spacing: 24, amp: 1.35, halfW: 22 },
    ...autoBerms(CENTER, 540, 1240, 0.0032, 3.6, [], PATH),
    // Chocolate ponds: slick as ice, take them straight.
    { kind: 'lake', lx: -6, z: 1330, r: 30 },
    { kind: 'lake', lx: 8, z: 1490, r: 32 },
    { kind: 'gully', lx: 0, z0: 1580, z1: 1790, w: 11, d: 3.2 },
    { kind: 'fork', z0: 2400, z1: 2700, split: 20, chute: -1, ridge: 5, prize: 'chest' },
    { kind: 'mound', lx: -10, z: 2830, r: 8, h: 2.4 },
    { kind: 'mound', lx: 11, z: 2900, r: 8, h: 2.4 },
    { kind: 'mound', lx: -9, z: 2975, r: 8, h: 2.6 },
    { kind: 'mound', lx: 10, z: 3050, r: 8, h: 2.6 },
    { kind: 'mound', lx: 0, z: 3125, r: 9, h: 2.2 },
    ...autoBerms(CENTER, 2760, 3200, 0.0032, 3, [], PATH),
    { kind: 'pad', lx: 0, z: L + 75, r: 22, edge: 16 },
  ],
  kickers: [kick(1880, 2.6), kick(2040, 3.0), kick(2200, 3.4)],
  rails: [{ lx: 10, z: 1700, len: 16, h: 0.4, kind: 'box' }, { lx: -12, z: 3400, len: 14, h: 0.4, kind: 'rail' }],
  boosts: [
    { lx: 0, z: 80 }, { lx: -12, z: 640 }, { lx: 12, z: 800 }, { lx: -12, z: 960 },
    { lx: 0, z: 1580 }, { lx: 0, z: 1840 }, { lx: 0, z: 2340 }, { lx: 0, z: 3200 }, { lx: 0, z: 3520 },
  ],
  coins: [
    { kind: 'line', lx0: 0, z0: 140, lx1: 0, z1: 460, n: 12, h: 1.6 },
    { kind: 'arc', lx: 0, z0: 1886, z1: 1950, n: 6, peak: 6, base: 'lip' },
    { kind: 'arc', lx: 0, z0: 2046, z1: 2116, n: 6, peak: 7, base: 'lip' },
    { kind: 'arc', lx: 0, z0: 2206, z1: 2290, n: 7, peak: 9, base: 'lip' },
    { kind: 'line', lx0: 0, z0: 1600, lx1: 0, z1: 1770, n: 8, h: 0.8 },
  ],
  trees: { density: 1.0, islands: [], startZ: 40 },
  rocks: [[-26, 300, 2.2], [27, 420, 2], [-30, 1150, 2.4], [29, 1700, 2.2], [-28, 2600, 2], [28, 3000, 2.2], [-27, 3150, 2.4]],
  props: [
    { kind: 'hut', lx: 22, z: -32, s: 1.25, ry: Math.PI, roof: 0xff4fa0, sign: 'SWEET SHOP' },
    { kind: 'arch', z: 4, text: 'SUGAR RUSH', color: '#ff4fa0', span: 46 },
    { kind: 'bunting', z: 40, span: 52, h: 8 },
    { kind: 'sign', lx: 18, z: 1260, text: 'CHOCOLATE RIVER', bg: '#7a3f22', w: 5.5, h: 1.1, ry: 0.3 },
    { kind: 'arch', z: 1840, text: 'WAFER RAMPS', color: '#ffb02e', span: 48 },
    { kind: 'crowd', z0: 1990, n: 10 },
    { kind: 'snowman', lx: -24, z: 2760 },
    { kind: 'arch', z: L, text: 'FINISH', color: '#ff4fa0', span: 46 },
    { kind: 'crowd', z0: L + 5, n: 16 },
    { kind: 'hut', lx: 0, z: L + 90, s: 2.1, ry: Math.PI, roof: 0xff4fa0, sign: 'GINGERBREAD HALL' },
  ],
  gaps: [
    { id: 'sugar-wafer', name: 'WAFER LAUNCH', pts: 900, kind: 'air', minAir: 1.4, from: { z0: 2186, z1: 2202, lx0: -8, lx1: 8 }, to: { z0: 2260, z1: 2380, lx0: -40, lx1: 40 } },
  ],
  flakes: [
    { kind: 'line', lx0: 0, z0: 160, lx1: 0, z1: 440, n: 6, h: 1.4 },
    { kind: 'line', lx0: -14, z0: 2450, lx1: -14, z1: 2660, n: 6 },
    { kind: 'arc', lx: 0, z0: 2206, z1: 2280, n: 4, peak: 9, base: 'lip' },
  ],
  secret: { lx: -38, z: 2980 },
  events: [
    {
      id: 'sugar-power', kind: 'power', name: 'Sugar Rush',
      blurb: 'Six racers on a candy mountain. Pump the gumdrops, fly the wafers, keep it straight on the chocolate.',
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
      id: 'sugar-race', kind: 'race', name: 'Sugar Time Trial',
      blurb: 'Every whoop pumped, every ramp flown. Beat your ghost to the gingerbread hall.',
      stars: [140, 116, 106], ghost: true,
    },
  ],
}, village(3260, 3560, 20, 917));
