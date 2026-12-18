import { THEMES } from '../themes';
import type { CourseDef } from '../types';
import { RIVALS, rival } from './rivals';
import { autoBerms } from './shape';

const CENTER: [number, number, number][] = [[34, 0.0042, 0.5], [12, 0.012, 1.8], [4, 0.031, 0.7]];

/**
 * The flagship: 2.4 km and 900 m of vertical from a wind-scoured summit ridge to the village.
 * Five zones, each with its own pressure: an exposed icy ridge and a cornice drop, a dense timberline
 * split by forks, a whiteout couloir lit by trail beacons, an avalanche gully you have to outrun,
 * and a lantern-lit village finish.
 */
export const SUMMIT: CourseDef = {
  id: 'summit',
  name: 'The Long Way Down',
  tagline: 'Summit to village. Ridge, forest, whiteout, avalanche. 2.4 km.',
  unlock: 1,
  seed: 71,
  theme: THEMES.alpine,
  alt: 3240,
  length: 2400,
  center: CENTER,
  slopes: [
    [-110, 0.05], [10, 0.3], [90, 0.42], [190, 0.24], [290, 0.52], [420, 0.36], [480, 0.24], [560, 0.3],
    [640, 0.52], [720, 0.38], [860, 0.44], [975, 0.26], [1060, 0.46], [1220, 0.36], [1340, 0.32],
    [1400, 0.42], [1520, 0.5], [1640, 0.34], [1710, 0.54], [1820, 0.5], [1910, 0.44], [1990, 0.28],
    [2060, 0.42], [2120, 0.22], [2250, 0.17], [2330, 0.12], [2390, 0.05], [2460, 0.02],
  ],
  marker: 0x1b2440,
  pisteW: 19,
  wall: { w: 74, amp: 14, freq: 0.008, h: 0.45 },
  bumps: 1.6,
  zones: [
    { z: 0, name: 'Summit Ridge', open: 1, trees: 0 },
    { z: 700, name: 'Timberline', trees: 1.5 },
    { z: 1360, name: 'Whiteout Couloir', whiteout: true, snow: 0.7, trees: 0.8 },
    { z: 1700, name: 'Avalanche Gully', avalanche: { pace: 0.97, head: 75 }, trees: 1.1 },
    { z: 2100, name: 'Village Run', trees: 0.5 },
  ],
  features: [
    // Wind-scoured ice on the exposed ridge.
    ...autoBerms(CENTER, 40, 2300, 0.0032, 3, [[690, 965], [1085, 1335], [1765, 1985], [560, 640]]),
    { kind: 'ice', lx: -10, z: 150, r: 10, rz: 34 },
    { kind: 'ice', lx: 12, z: 370, r: 9, rz: 30 },
    { kind: 'ice', lx: -2, z: 505, r: 15, rz: 26 },
    // The cornice: a shelf that ends in a drop into the trees.
    { kind: 'cliff', z: 610, lx0: -24, lx1: 22, drop: 8, run: 60 },
    // Timberline forks: a groomed lane with coins, or an icy rock-lined chute with a prize.
    { kind: 'fork', z0: 690, z1: 965, split: 22, chute: 1, ridge: 6, prize: 'chest' },
    { kind: 'fork', z0: 1085, z1: 1335, split: 21, chute: -1, ridge: 5, prize: 'gate' },
    { kind: 'rollers', z0: 1420, z1: 1500, spacing: 19, amp: 1.5, halfW: 22 },
    { kind: 'ice', lx: 8, z: 1580, r: 9, rz: 26 },
    // The avalanche gully: take the chute and you gain on it, if you can hold the line.
    { kind: 'fork', z0: 1765, z1: 1985, split: 20, chute: 1, ridge: 5 },
    { kind: 'mound', lx: -14, z: 2160, r: 5, h: 1.8, rz: 8 },
    { kind: 'pad', lx: 0, z: 2465, r: 28, edge: 18 },
  ],
  kickers: [
    { lx: 0, z: 232, h: 2.6, hw: 4 },
    { lx: 0, z: 985, h: 2.4 },
    { lx: -8, z: 2032, h: 3.2, hw: 4.4 },
    { lx: 8, z: 2200, h: 1.8 },
  ],
  rails: [
    { lx: -14, z: 2175, len: 16, h: 0.5, kind: 'box' },
    { lx: 15, z: 2270, len: 18, h: 1, kind: 'rail' },
  ],
  boosts: [{ lx: -6, z: 420 }, { lx: 4, z: 1550 }, { lx: 0, z: 2330 }],
  movers: [
    // Snowballs breaking loose above the gully, and a groomer working the village run.
    { kind: 'boulder', lx0: 46, z0: 1700, lx1: -46, z1: 1745, period: 7 },
    { kind: 'boulder', lx0: -46, z0: 2050, lx1: 40, z1: 2090, period: 8.5, phase: 0.5 },
    { kind: 'snowcat', lx0: -20, lx1: 16, z0: 2280, period: 18 },
  ],
  trees: { density: 1.3, glade: 0.12, islands: [[-6, 1450, 3], [8, 1620, 3], [-8, 2290, 3]], startZ: 560 },
  rocks: [[-20, 120, 2.2], [22, 300, 2.6], [-24, 440, 2], [24, 560, 2.4], [-24, 1400, 2], [23, 1680, 2.2]],
  props: [
    { kind: 'hut', lx: 24, z: -32, s: 1.3, ry: Math.PI, roof: 0xc2453b, sign: 'SUMMIT 3240 m' },
    { kind: 'bunting', z: 30, span: 50, h: 9 },
    { kind: 'sign', lx: 22, z: 205, text: 'SKY KICKER', bg: '#2f6fe4', w: 4, h: 1, ry: 0.3 },
    { kind: 'sign', lx: 24, z: 560, text: 'CORNICE ⚠ SEND IT', bg: '#e8473c', w: 5, h: 1, ry: 0.3 },
    { kind: 'sign', lx: -24, z: 1330, text: 'LOW VISIBILITY', bg: '#ffc23d', fg: '#1b2440', w: 4.5, h: 1, ry: -0.3 },
    { kind: 'sign', lx: 24, z: 1680, text: 'AVALANCHE TERRAIN', bg: '#e8473c', w: 5, h: 1, ry: 0.3 },
    { kind: 'arch', z: 2008, text: 'ESCAPE HATCH', color: '#ffc23d', span: 58 },
    { kind: 'chairlift', lx: -60, z0: 1720, z1: 2440 },
    { kind: 'bunting', z: 2120, span: 72, h: 11 },
    { kind: 'lanterns', z0: 2100, z1: 2460, every: 16, lx: 23 },
    { kind: 'lanterns', z0: 2108, z1: 2460, every: 16, lx: -23 },
    { kind: 'hut', lx: 38, z: 2150, s: 1.2, ry: -0.4, roof: 0x3fb6a8 },
    { kind: 'hut', lx: -40, z: 2215, s: 1.1, ry: 0.4, roof: 0xffc23d },
    { kind: 'hut', lx: 40, z: 2290, s: 1.3, ry: -0.3, roof: 0xc2453b },
    { kind: 'hut', lx: -40, z: 2345, s: 1.2, ry: 0.3, roof: 0x3d5a9e },
    { kind: 'snowman', lx: 22, z: 2240 },
    { kind: 'bunting', z: 2300, span: 72, h: 10 },
    { kind: 'arch', z: 2400, text: 'FINISH', color: '#e8473c' },
    { kind: 'crowd', z0: 2405, n: 16 },
    { kind: 'hut', lx: 0, z: 2490, s: 2.4, ry: Math.PI, roof: 0xc2453b, sign: 'VILLAGE LODGE' },
  ],
  gaps: [
    { id: 'summit-sky', name: 'SKY KICKER', pts: 600, kind: 'air', minAir: 1.2, from: { z0: 222, z1: 238, lx0: -6, lx1: 6 }, to: { z0: 240, z1: 340, lx0: -60, lx1: 60 } },
    { id: 'summit-cornice', name: 'CORNICE DROP', pts: 1200, kind: 'air', from: { z0: 585, z1: 612, lx0: -24, lx1: 22 }, to: { z0: 618, z1: 720, lx0: -70, lx1: 70 } },
    { id: 'summit-escape', name: 'ESCAPE HATCH', pts: 900, kind: 'air', minAir: 1.6, from: { z0: 2022, z1: 2040, lx0: -14, lx1: -2 }, to: { z0: 2040, z1: 2140, lx0: -60, lx1: 60 } },
  ],
  flakes: [
    { kind: 'line', lx0: -10, z0: 125, lx1: -10, z1: 175, n: 5 },
    { kind: 'arc', lx: 0, z0: 236, z1: 280, n: 6, peak: 6, base: 'lip' },
    { kind: 'line', lx0: 38, z0: 400, lx1: 42, z1: 470, n: 5 },
    { kind: 'arc', lx: -4, z0: 600, z1: 650, n: 5, peak: 2, base: 'ground' },
    { kind: 'arc', lx: 0, z0: 989, z1: 1027, n: 5, peak: 5, base: 'lip' },
    { kind: 'line', lx0: 0, z0: 1420, lx1: 0, z1: 1500, n: 5, h: 2.4 },
    { kind: 'arc', lx: -8, z0: 2036, z1: 2086, n: 6, peak: 7, base: 'lip' },
    { kind: 'rails' },
  ],
  secret: { lx: -58, z: 1240 },
  events: [
    {
      id: 'summit-race', kind: 'race', name: 'Summit to Village',
      blurb: 'Top to bottom against the clock and your ghost. The chutes are faster, if you can hold them.',
      stars: [100, 75, 68], ghost: true,
    },
    {
      id: 'summit-rivals', kind: 'rivals', name: 'The Long Way Down',
      blurb: 'Four racers, three forks, one avalanche. Some of them take the chutes.',
      stars: [3, 2, 1],
      rivals: [
        { ...rival(RIVALS.pip, 0.62, 'rental'), risk: 0 },
        { ...rival(RIVALS.juno, 0.72, 'rental'), risk: 1 },
        { ...rival(RIVALS.mika, 0.8, 'rental'), risk: 0.2 },
        { ...rival(RIVALS.bram, 0.86, 'carver'), risk: 0.8 },
      ],
    },
    {
      id: 'summit-power', kind: 'power', name: 'Summit Showdown',
      blurb: 'Five rivals, a mountain of ? boxes and no rules. Snowball the leader, slick the chasers, rocket home.',
      stars: [3, 2, 1],
      rivals: [
        { ...rival(RIVALS.pip, 0.6, 'rental'), risk: 0.3 },
        { ...rival(RIVALS.juno, 0.7, 'rental'), risk: 1 },
        { ...rival(RIVALS.mika, 0.76, 'rental'), risk: 0 },
        { ...rival(RIVALS.bram, 0.84, 'carver'), risk: 0.8 },
        { ...rival(RIVALS.sasha, 0.88, 'carver'), risk: 0.5 },
      ],
    },
    {
      id: 'summit-trick', kind: 'trick', name: 'Big Mountain',
      blurb: 'Kickers, a cornice and every rotation you dare. Over-rotate and the combo is gone.',
      stars: [5000, 12000, 24000],
    },
    {
      id: 'summit-slalom', kind: 'slalom', name: 'Village Slalom',
      blurb: 'Survive the mountain, then thread the village gates. Each miss costs 3 seconds.',
      stars: [104, 80, 73],
      slalom: { z0: 2125, z1: 2385, spacing: 32, amp: 5.5, width: 9, penalty: 3 },
    },
  ],
};
