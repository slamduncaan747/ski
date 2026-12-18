import { THEMES } from '../themes';
import type { CourseDef } from '../types';
import { RIVALS, rival } from './rivals';
import { autoBerms } from './shape';

const CENTER: [number, number, number][] = [[30, 0.0045, 0.3], [12, 0.013, 2], [5, 0.03, 1]];

/** Course 5: the summit at dusk. Long, steep, two cliffs, a side pipe and a final big air. */
export const APEX: CourseDef = {
  id: 'apex',
  name: 'The Apex',
  tagline: 'The summit at dusk. Everything you have learned, all at once.',
  unlock: 24,
  seed: 53,
  alt: 3480,
  theme: THEMES.dusk,
  length: 1600,
  center: CENTER,
  slopes: [[-110, 0.05], [10, 0.34], [200, 0.48], [360, 0.3], [520, 0.5], [660, 0.24], [800, 0.46], [980, 0.3], [1140, 0.48], [1300, 0.28], [1450, 0.38], [1580, 0.06], [1650, 0.02]],
  marker: 0x1b2440,
  pisteW: 19,
  wall: { w: 72, amp: 16, freq: 0.009 },
  bumps: 1.7,
  zones: [
    { z: 0, name: 'Summit Couloir' },
    { z: 600, name: 'Apex Drop' },
    { z: 1180, name: 'Sky Step Slide', avalanche: { pace: 0.97, head: 70 } },
    { z: 1440, name: 'Final Big Air' },
  ],
  features: [
    ...autoBerms(CENTER, 40, 1420, 0.0038, 3.2, [[350, 570], [620, 660], [1130, 1170]]),
    { kind: 'fork', z0: 350, z1: 570, split: 16, chuteSplit: 12, chute: -1, ridge: 6, prize: 'chest' },
    { kind: 'ice', lx: 4, z: 720, r: 10, rz: 34 },
    { kind: 'cliff', z: 640, lx0: -30, lx1: 18, drop: 8 },
    { kind: 'cliff', z: 1150, lx0: -6, lx1: 40, drop: 6, run: 50 },
    { kind: 'gully', lx: -40, z0: 820, z1: 1010, w: 10, d: 6 },
    { kind: 'rollers', z0: 1310, z1: 1400, spacing: 18, amp: 1.6, halfW: 22 },
    { kind: 'mound', lx: 14, z: 420, r: 5, h: 2.6, rz: 9 },
    { kind: 'mound', lx: -14, z: 1020, r: 5, h: 2.2, rz: 8 },
    { kind: 'pad', lx: 0, z: 1675, r: 26, edge: 18 },
  ],
  kickers: [
    { lx: 0, z: 260, h: 2.6 },
    { lx: -10, z: 770, h: 3.0, hw: 4 },
    { lx: 12, z: 1080, h: 2.4 },
    { lx: 0, z: 1480, h: 3.4, hw: 4.4 },
  ],
  rails: [
    { lx: -8, z: 1220, len: 20, h: 1.1, kind: 'rail' },
    { lx: 10, z: 1250, len: 16, h: 0.55, kind: 'box' },
  ],
  boosts: [{ lx: 0, z: 940 }, { lx: -4, z: 1380 }],
  movers: [{ kind: 'boulder', lx0: -44, z0: 1250, lx1: 44, z1: 1295, period: 7.5 }],
  trees: { density: 1.2, glade: 0.18, islands: [[0, 400, 4], [10, 560, 4], [-6, 900, 4], [8, 1400, 3]], startZ: 120 },
  rocks: [[-24, 180, 2.4], [44, 480, 2.6], [-26, 1100, 2.2], [24, 1540, 2]],
  props: [
    { kind: 'hut', lx: 24, z: -32, s: 1.3, ry: Math.PI, roof: 0xc2453b, sign: 'SUMMIT HUT' },
    { kind: 'bunting', z: 30, span: 50, h: 9 },
    { kind: 'lanterns', z0: 40, z1: 1660, every: 36, lx: 24 },
    { kind: 'lanterns', z0: 58, z1: 1660, every: 36, lx: -24 },
    { kind: 'sign', lx: 22, z: 610, text: 'APEX DROP ⚠', bg: '#e8473c', w: 4.5, h: 1, ry: 0.3 },
    { kind: 'bunting', z: 700, span: 80, h: 12 },
    { kind: 'sign', lx: -22, z: 800, text: '← PIPE', bg: '#7b6cff', w: 3.5, h: 1, ry: -0.3 },
    { kind: 'sign', lx: 44, z: 1120, text: 'SKY STEP', bg: '#ffc23d', fg: '#1b2440', w: 4, h: 1 },
    { kind: 'snowman', lx: -20, z: 1290 },
    { kind: 'arch', z: 1440, text: 'FINAL BIG AIR', color: '#7b6cff', span: 56 },
    { kind: 'arch', z: 1600, text: 'FINISH', color: '#e8473c' },
    { kind: 'crowd', z0: 1605, n: 16 },
    { kind: 'hut', lx: 0, z: 1690, s: 2.3, ry: Math.PI, roof: 0xc2453b, sign: 'APEX LODGE' },
    { kind: 'hut', lx: 36, z: 1650, s: 1.1, ry: -0.3, roof: 0xffc23d },
    { kind: 'hut', lx: -36, z: 1660, s: 1, ry: 0.3, roof: 0x3fb6a8 },
  ],
  gaps: [
    { id: 'apex-drop', name: 'APEX DROP', pts: 1200, kind: 'air', from: { z0: 610, z1: 642, lx0: -30, lx1: 18 }, to: { z0: 650, z1: 760, lx0: -60, lx1: 60 } },
    { id: 'apex-sky', name: 'SKY STEP', pts: 1000, kind: 'air', from: { z0: 1120, z1: 1152, lx0: -6, lx1: 40 }, to: { z0: 1160, z1: 1240, lx0: -60, lx1: 60 } },
    { id: 'apex-final', name: 'FINAL BIG AIR', pts: 800, kind: 'air', minAir: 1.6, from: { z0: 1470, z1: 1490, lx0: -6, lx1: 6 }, to: { z0: 1490, z1: 1600, lx0: -60, lx1: 60 } },
  ],
  flakes: [
    { kind: 'arc', lx: 0, z0: 264, z1: 300, n: 5, peak: 5, base: 'lip' },
    { kind: 'arc', lx: -10, z0: 620, z1: 660, n: 4, peak: 1, base: 'ground' },
    { kind: 'arc', lx: -10, z0: 774, z1: 820, n: 6, peak: 7, base: 'lip' },
    { kind: 'line', lx0: -40, z0: 840, lx1: -40, z1: 1000, n: 8, h: 0.6 },
    { kind: 'rails' },
    { kind: 'arc', lx: 0, z0: 1484, z1: 1530, n: 6, peak: 8, base: 'lip' },
  ],
  secret: { lx: -58, z: 1300 },
  events: [
    {
      id: 'apex-champ', kind: 'rivals', name: 'Apex Championship',
      blurb: 'The best on the mountain, the yeti included. Win it all.',
      stars: [3, 2, 1],
      rivals: [rival(RIVALS.mika, 0.9, 'twin'), rival(RIVALS.bram, 0.94, 'racer'), rival(RIVALS.sasha, 0.96, 'racer'), rival(RIVALS.yeti, 1, 'gold')],
    },
    {
      id: 'apex-avalanche', kind: 'avalanche', name: 'The Big One',
      blurb: 'The whole summit is coming down behind you. Do not look back.',
      stars: [0, 60, 95],
      avalanche: { pace: 0.975, head: 60 },
    },
    {
      id: 'apex-freestyle', kind: 'trick', name: 'Apex Freestyle',
      blurb: 'Two cliffs, a pipe, rails and the final big air. Make it a highlight reel.',
      stars: [8000, 20000, 40000],
    },
  ],
};
