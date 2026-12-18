import { THEMES } from '../themes';
import type { CourseDef } from '../types';
import { RIVALS, rival } from './rivals';
import { autoBerms } from './shape';

const CENTER: [number, number, number][] = [[18, 0.006, 0], [7, 0.017, 1], [6, 0.026, 0.3]];

/** Course 1: wide, gentle, friendly. Teaches every mechanic. */
export const BUNNY: CourseDef = {
  id: 'bunny',
  name: 'Bunny Hollow',
  tagline: 'Wide, gentle and sunny. Learn the ropes.',
  unlock: 0,
  seed: 11,
  theme: THEMES.morning,
  length: 900,
  center: CENTER,
  slopes: [[-110, 0.04], [10, 0.22], [150, 0.27], [320, 0.17], [450, 0.28], [620, 0.2], [760, 0.27], [880, 0.06], [950, 0.02]],
  marker: 0x2f6fe4,
  pisteW: 22,
  wall: { w: 86, amp: 12, freq: 0.008 },
  bumps: 1.1,
  features: [
    ...autoBerms(CENTER, 60, 860, 0.0034, 2.6),
    { kind: 'rollers', z0: 110, z1: 165, spacing: 16, amp: 0.8, halfW: 18 },
    { kind: 'rollers', z0: 520, z1: 590, spacing: 18, amp: 1.1, halfW: 20 },
    { kind: 'mound', lx: -17, z: 380, r: 6, h: 1.8 },
    { kind: 'mound', lx: 18, z: 760, r: 7, h: 1.6 },
    { kind: 'pad', lx: 0, z: 975, r: 22, edge: 16 },
  ],
  kickers: [
    { lx: 6, z: 230, h: 1.4 },
    { lx: -10, z: 420, h: 1.9 },
    { lx: 8, z: 700, h: 2.3 },
  ],
  rails: [
    { lx: -8, z: 300, len: 12, h: 0.5, kind: 'box' },
    { lx: 10, z: 640, len: 14, h: 0.5, kind: 'box' },
  ],
  boosts: [{ lx: 0, z: 330 }, { lx: -4, z: 640 }],
  trees: { density: 0.9, islands: [[-6, 480, 3]], startZ: 30 },
  rocks: [[-27, 150, 2], [28, 260, 1.8], [-28, 610, 2.2]],
  props: [
    { kind: 'hut', lx: 22, z: -32, s: 1.25, ry: Math.PI, roof: 0xc2453b, sign: 'BUNNY HUT' },
    { kind: 'bunting', z: 32, span: 50, h: 9 },
    { kind: 'snowman', lx: -19, z: 110 },
    { kind: 'sign', lx: 13, z: 205, text: 'KICKER! HOLD SPACE', bg: '#ffc23d', fg: '#1b2440', w: 6, h: 1 },
    { kind: 'sign', lx: -16, z: 285, text: 'BOX: RIDE STRAIGHT ON', bg: '#3fb6a8', w: 6, h: 1 },
    { kind: 'bunting', z: 455, span: 66 },
    { kind: 'snowman', lx: 22, z: 600 },
    { kind: 'lanterns', z0: 860, z1: 960, every: 14, lx: 19 },
    { kind: 'arch', z: 900, text: 'FINISH', color: '#e8473c' },
    { kind: 'crowd', z0: 905, n: 10 },
    { kind: 'hut', lx: 0, z: 990, s: 2.1, ry: Math.PI, roof: 0xc2453b, sign: 'HOLLOW LODGE' },
    { kind: 'hut', lx: -32, z: 950, s: 1, ry: 0.4 },
    { kind: 'chairlift', lx: 46, z0: -10, z1: 960 },
  ],
  gaps: [],
  flakes: [
    { kind: 'line', lx0: 0, z0: 60, lx1: 12, z1: 180, n: 7 },
    { kind: 'arc', lx: 6, z0: 234, z1: 258, n: 4, peak: 3, base: 'lip' },
    { kind: 'line', lx0: -8, z0: 296, lx1: -8, z1: 304, n: 2, h: 1.8 },
    { kind: 'line', lx0: 14, z0: 500, lx1: -14, z1: 600, n: 8 },
    { kind: 'arc', lx: 8, z0: 704, z1: 736, n: 5, peak: 4.5, base: 'lip' },
  ],
  secret: { lx: -66, z: 530 },
  events: [
    {
      id: 'bunny-tutorial', kind: 'tutorial', name: 'First Tracks',
      blurb: 'Learn to carve, tuck, jump, spin and grind. Follow the coach.',
      stars: [1, 3, 4],
    },
    {
      id: 'bunny-slalom', kind: 'slalom', name: 'Flag Dance',
      blurb: 'Weave between the flags. Every missed gate costs 3 seconds.',
      stars: [62, 55, 50],
      slalom: { z0: 110, z1: 840, spacing: 36, amp: 4.5, width: 9, penalty: 3 },
    },
    {
      id: 'bunny-collect', kind: 'collect', name: 'Snowflake Sweep',
      blurb: 'Grab the glowing tokens scattered across the hollow, over jumps and off the trail.',
      stars: [0.45, 0.75, 0.95],
      pickups: [
        { kind: 'line', lx0: -18, z0: 50, lx1: -4, z1: 130, n: 5 },
        { kind: 'arc', lx: 6, z0: 234, z1: 258, n: 3, peak: 3, base: 'lip' },
        { kind: 'line', lx0: -8, z0: 296, lx1: -8, z1: 304, n: 2, h: 1.8 },
        { kind: 'point', lx: -22, z: 380, h: 3.4 },
        { kind: 'arc', lx: -10, z0: 424, z1: 452, n: 4, peak: 3.6, base: 'lip' },
        { kind: 'line', lx0: 22, z0: 470, lx1: 22, z1: 520, n: 4 },
        { kind: 'line', lx0: 0, z0: 525, lx1: 0, z1: 585, n: 4, h: 2.2 },
        { kind: 'line', lx0: 10, z0: 634, lx1: 10, z1: 646, n: 3, h: 1.8 },
        { kind: 'arc', lx: 8, z0: 704, z1: 736, n: 4, peak: 4.5, base: 'lip' },
        { kind: 'line', lx0: -22, z0: 760, lx1: 18, z1: 860, n: 6 },
      ],
    },
    {
      id: 'bunny-power', kind: 'power', name: 'Bunny Brawl',
      blurb: 'Your first power race. Ski through ? boxes, then swipe up (or press E) to fire what you get.',
      stars: [3, 2, 1],
      rivals: [{ ...rival(RIVALS.pip, 0.5, 'rental'), risk: 0 }, { ...rival(RIVALS.mika, 0.62, 'rental'), risk: 0.3 }, { ...rival(RIVALS.juno, 0.7, 'rental'), risk: 0.6 }],
      boxes: [120, 290, 470, 620, 790],
    },
  ],
};
