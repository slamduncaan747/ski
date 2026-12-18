import { THEMES } from '../themes';
import type { CourseDef, MoverDef } from '../types';
import { RIVALS, rival } from './rivals';
import { autoBerms, withPieces } from './shape';

const CENTER: [number, number, number][] = [[3, 0.013, 0.4]];
/** Tight and twisting: a narrow trail through a haunted wood, a graveyard, a crypt and hairpin switchbacks. */
const PATH: [number, number][] = [
  [0, 0], [200, 0],
  [300, 20], [420, -18], [540, 22], [660, -20], [780, 18], [900, -16], [1050, 0],
  [1600, 0],
  [1800, 0], [2120, 0],
  [2210, 26], [2360, -26], [2510, 26], [2660, -24], [2790, 18], [2900, 0],
  [3200, 0], [3550, 0],
];
const L = 3500;
const ghost = (z: number, phase: number, w = 11, period = 6): MoverDef => ({ kind: 'ghost', lx0: -w, lx1: w, z0: z, period, phase });

/** Gravestones scattered across the run: a slalom through the graveyard. */
const graves: [number, number, number][] = [];
for (let z = 1150, k = 0; z < 1560; z += 48, k++) graves.push([(k % 2 ? 1 : -1) * (5 + (k * 7) % 5), z, 1.0 + (k % 3) * 0.12]);

/**
 * Cup 2, race 2. A haunted wood at dusk: a narrow, twisting trail lined with dead trees, ghosts drifting
 * across the line, a graveyard slalom, a bone bridge over a chasm, a lantern-lit crypt and witch's
 * switchbacks to the manor.
 */
export const SPOOKY: CourseDef = withPieces({
  id: 'spooky',
  name: 'Spooky Hollow',
  tagline: 'Ghosts, gravestones and a crypt in the dark wood.',
  unlock: 0,
  seed: 1313,
  alt: 1990,
  theme: THEMES.spooky,
  length: L,
  center: CENTER,
  path: PATH,
  slopes: [[-110, 0.04], [10, 0.3], [1050, 0.27], [1600, 0.3], [1700, 0.27], [2120, 0.32], [2900, 0.3], [3240, 0.34], [3400, 0.1], [3560, 0.02]],
  marker: 0x9b6cff,
  pisteW: 13.5,
  wall: { w: 32, amp: 4, freq: 0.013, h: 1.2 },
  bumps: 0.6,
  zones: [
    { z: 0, name: 'Crooked Gate' },
    { z: 260, name: 'Whispering Woods', trees: 1.8 },
    { z: 1080, name: 'Graveyard', trees: 0.3 },
    { z: 1600, name: 'Bone Bridge', trees: 0.8 },
    { z: 1780, name: 'The Crypt' },
    { z: 2150, name: "Witch's Switchbacks", trees: 1.2 },
    { z: 2920, name: 'Pumpkin Fork', trees: 1.2 },
    { z: 3220, name: 'Manor Drop', trees: 0.6 },
  ],
  features: [
    ...autoBerms(CENTER, 260, 1050, 0.0035, 2.8, [], PATH),
    // The bone bridge: a chasm across the run, two narrow bridges, or jump it from the middle.
    { kind: 'crevasse', z: 1680, w: 9, d: 8, lx0: -16, lx1: 16, bridges: [[-7, 2.4], [7, 2.4]] },
    { kind: 'tunnel', z0: 1800, z1: 2100, w: 9, h: 7 },
    ...autoBerms(CENTER, 2160, 2880, 0.003, 4.4, [], PATH),
    { kind: 'fork', z0: 2940, z1: 3200, split: 15, chute: 1, ridge: 4, prize: 'chest', laneW: 10, chuteW: 6.5 },
    { kind: 'cliff', z: 3300, lx0: -16, lx1: 16, drop: 4.5, run: 50 },
    { kind: 'pad', lx: 0, z: L + 75, r: 20, edge: 16 },
  ],
  kickers: [{ lx: 0, z: 1652, h: 2.2, hw: 3.5 }, { lx: 0, z: 2132, h: 2, hw: 4 }],
  rails: [{ lx: 6, z: 1500, len: 14, h: 0.5, kind: 'log' }],
  boosts: [{ lx: 0, z: 120 }, { lx: 0, z: 1070 }, { lx: 0, z: 2140 }, { lx: 0, z: 2900 }, { lx: 0, z: 3240 }],
  movers: [
    ghost(560, 0, 11, 7), ghost(940, 0.5, 11, 7),
    ghost(1330, 0.2, 10, 6),
    ghost(1960, 0.3, 7, 5.5),
    ghost(2560, 0.5, 12, 7), ghost(3050, 0.1, 6, 5),
  ],
  coins: [
    { kind: 'line', lx0: 0, z0: 60, lx1: 0, z1: 180, n: 6, h: 1.6 },
    { kind: 'arc', lx: 0, z0: 1656, z1: 1700, n: 5, peak: 4, base: 'lip' },
    { kind: 'line', lx0: 0, z0: 1830, lx1: 0, z1: 2080, n: 10, h: 0.8 },
    { kind: 'line', lx0: 0, z0: 3250, lx1: 0, z1: 3330, n: 5, h: 1.4 },
  ],
  trees: { density: 1.15, islands: [], startZ: 40 },
  rocks: [...graves, [-14, 600, 1.4], [14, 880, 1.4]],
  props: [
    { kind: 'hut', lx: 16, z: -32, s: 1.2, ry: Math.PI, roof: 0x4a2a6a, sign: 'CROOKED INN' },
    { kind: 'arch', z: 4, text: 'SPOOKY HOLLOW', color: '#7b3fe4', span: 30 },
    { kind: 'lanterns', z0: 20, z1: 1780, every: 22, lx: 15 },
    { kind: 'lanterns', z0: 20, z1: 1780, every: 22, lx: -15 },
    { kind: 'sign', lx: 12, z: 1090, text: 'GRAVEYARD', bg: '#3a2a5a', w: 4.5, h: 1.1, ry: 0.3 },
    { kind: 'sign', lx: 12, z: 1610, text: 'BONE BRIDGE', bg: '#e8e0f0', fg: '#2a1a3a', w: 4.5, h: 1.1, ry: 0.3 },
    { kind: 'lanterns', z0: 2120, z1: L + 40, every: 24, lx: 15 },
    { kind: 'lanterns', z0: 2120, z1: L + 40, every: 24, lx: -15 },
    { kind: 'snowman', lx: -18, z: 3000 },
    { kind: 'arch', z: L, text: 'FINISH', color: '#7b3fe4', span: 30 },
    { kind: 'crowd', z0: L + 5, n: 12 },
    { kind: 'hut', lx: 0, z: L + 90, s: 2.4, ry: Math.PI, roof: 0x2a1a3a, sign: 'THE MANOR' },
  ],
  gaps: [
    { id: 'spooky-bones', name: 'BONE JUMP', pts: 700, kind: 'air', minAir: 0.7, from: { z0: 1640, z1: 1654, lx0: -4, lx1: 4 }, to: { z0: 1690, z1: 1760, lx0: -16, lx1: 16 } },
    { id: 'spooky-manor', name: 'MANOR DROP', pts: 800, kind: 'air', minAir: 1.1, from: { z0: 3285, z1: 3302, lx0: -16, lx1: 16 }, to: { z0: 3320, z1: 3420, lx0: -30, lx1: 30 } },
  ],
  flakes: [
    { kind: 'line', lx0: 0, z0: 1150, lx1: 0, z1: 1550, n: 6, h: 0.8 },
    { kind: 'line', lx0: 14, z0: 2990, lx1: 14, z1: 3160, n: 6 },
  ],
  secret: { lx: -24, z: 1300 },
  events: [
    {
      id: 'spooky-power', kind: 'power', name: 'Spooky Hollow',
      blurb: 'Six racers on a narrow haunted trail. Dodge the ghosts, thread the graves, pick a bridge.',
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
      id: 'spooky-race', kind: 'race', name: 'Spooky Time Trial',
      blurb: 'The tightest line in the wood. Beat your ghost (the friendly kind) to the manor.',
      stars: [150, 122, 108], ghost: true,
    },
  ],
});
