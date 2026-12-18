import { THEMES } from '../themes';
import type { CourseDef, KickerDef, MoverDef, TerrainFeature } from '../types';
import { RIVALS, rival } from './rivals';
import { autoBerms, withPieces } from './shape';

const CENTER: [number, number, number][] = [[4, 0.01, 2.1]];
const PATH: [number, number][] = [
  [0, 0], [480, 0], [1480, 0],
  [1600, 14], [1760, -14], [1920, 0],
  [2000, 22], [2160, -22], [2320, 20], [2480, 0],
  [2560, 0], [2820, 0],
  [2900, 0], [3200, 0],
  [3300, 12], [3450, -8], [3850, 0],
];
const L = 3800;

/**
 * A river of lava right across the run with a launch ramp in the middle; the bridge to one side is
 * safe but off the line.
 */
function lavaRiver(z: number, bridge: number, h = 2.4): { f: TerrainFeature; k: KickerDef } {
  return {
    f: { kind: 'crevasse', z, w: 7, d: 7, lx0: -34, lx1: 34, bridges: [[bridge, 2.6]], lava: true },
    k: { lx: 0, z: z - 20, h, hw: 6, len: 12 },
  };
}
const rivers = [lavaRiver(660, 13), lavaRiver(880, -13), lavaRiver(1100, 12, 2.6), lavaRiver(1320, -12, 2.6)];
const bomb = (z: number, from: number, phase: number): MoverDef => ({ kind: 'boulder', lx0: from * 34, lx1: -from * 34, z0: z - 10, z1: z + 14, period: 6, phase });

/**
 * Cup 2, race 3. A volcano: black ash, rivers of lava you jump from launch ramps (or cross on a
 * bridge), slick obsidian glass, lava bombs bowling across the run, a caldera tunnel, a fork and
 * one last lava jump at the eruption.
 */
export const MAGMA: CourseDef = withPieces({
  id: 'magma',
  name: 'Magma Run',
  tagline: 'Jump the lava rivers, dodge the lava bombs.',
  unlock: 0,
  seed: 666,
  alt: 2840,
  theme: THEMES.volcano,
  length: L,
  center: CENTER,
  path: PATH,
  slopes: [[-110, 0.04], [10, 0.3], [600, 0.32], [1400, 0.3], [1500, 0.27], [1920, 0.31], [2560, 0.3], [3250, 0.33], [3500, 0.34], [3680, 0.08], [3860, 0.02]],
  marker: 0xff6a1a,
  pisteW: 17,
  wall: { w: 44, amp: 6, freq: 0.012, h: 1.1 },
  bumps: 0.8,
  zones: [
    { z: 0, name: 'Ash Fields', trees: 0.6 },
    { z: 560, name: 'Lava Rivers', trees: 0.4 },
    { z: 1480, name: 'Obsidian Flats', trees: 0.3 },
    { z: 1940, name: 'Bomb Alley', trees: 0.8 },
    { z: 2520, name: 'Caldera Tunnel' },
    { z: 2860, name: 'Magma Fork', trees: 0.6 },
    { z: 3260, name: 'Eruption', trees: 0.4 },
  ],
  features: [
    { kind: 'rollers', z0: 140, z1: 480, spacing: 24, amp: 1.3, halfW: 17 },
    ...rivers.map(r => r.f),
    // Obsidian glass: slick as ice.
    { kind: 'lake', lx: 0, z: 1580, r: 30 },
    { kind: 'ice', lx: 0, z: 1760, r: 16, rz: 60 },
    ...autoBerms(CENTER, 1960, 2480, 0.003, 3.6, [], PATH),
    { kind: 'tunnel', z0: 2560, z1: 2820, w: 11, h: 8 },
    { kind: 'fork', z0: 2900, z1: 3200, split: 18, chute: 1, ridge: 5, prize: 'chest' },
    // The eruption: one last lava river under a big launch.
    { kind: 'crevasse', z: 3560, w: 9, d: 8, lx0: -30, lx1: 30, bridges: [[-15, 2.6]], lava: true },
    { kind: 'pad', lx: 0, z: L + 75, r: 22, edge: 16 },
  ],
  kickers: [...rivers.map(r => r.k), { lx: 0, z: 3536, h: 3, hw: 7, len: 14 }],
  rails: [{ lx: -9, z: 1880, len: 16, h: 0.5, kind: 'rail' }],
  boosts: [{ lx: 0, z: 100 }, { lx: 0, z: 560 }, { lx: 0, z: 1440 }, { lx: 0, z: 1960 }, { lx: 0, z: 2540 }, { lx: 0, z: 2700 }, { lx: 0, z: 3250 }, { lx: 0, z: 3480 }],
  movers: [bomb(2080, 1, 0), bomb(2240, -1, 0.35), bomb(2400, 1, 0.7)],
  coins: [
    { kind: 'line', lx0: 0, z0: 150, lx1: 0, z1: 470, n: 10, h: 1.6 },
    ...rivers.map(r => ({ kind: 'arc' as const, lx: 0, z0: r.k.z + 6, z1: r.k.z + 50, n: 5, peak: 5, base: 'lip' as const })),
    { kind: 'line', lx0: 0, z0: 2600, lx1: 0, z1: 2790, n: 9, h: 0.8 },
    { kind: 'arc', lx: 0, z0: 3542, z1: 3610, n: 6, peak: 7, base: 'lip' },
  ],
  trees: { density: 0.9, islands: [], startZ: 40 },
  rocks: [[-24, 300, 2.4], [24, 420, 2.2], [-23, 1700, 2.2], [24, 1820, 2.4], [-24, 3000, 2], [25, 3350, 2.4]],
  props: [
    { kind: 'hut', lx: 20, z: -32, s: 1.25, ry: Math.PI, roof: 0x2a1a1a, sign: 'BASE CAMP' },
    { kind: 'arch', z: 4, text: 'MAGMA RUN', color: '#ff6a1a', span: 38 },
    { kind: 'sign', lx: 16, z: 580, text: 'LAVA! JUMP IT', bg: '#ff6a1a', fg: '#1b1620', w: 5, h: 1.1, ry: 0.3 },
    { kind: 'sign', lx: 16, z: 1960, text: 'BOMB ALLEY', bg: '#1b1620', fg: '#ff8a3d', w: 4.5, h: 1.1, ry: 0.3 },
    { kind: 'sign', lx: -18, z: 2880, text: 'CHUTE ▶', bg: '#1b2440', w: 3.5, h: 1, ry: -0.3 },
    { kind: 'arch', z: 3500, text: 'ERUPTION', color: '#ff3a1a', span: 40 },
    { kind: 'crowd', z0: 3470, n: 10 },
    { kind: 'arch', z: L, text: 'FINISH', color: '#ff6a1a', span: 38 },
    { kind: 'crowd', z0: L + 5, n: 16 },
    { kind: 'hut', lx: 0, z: L + 90, s: 2.1, ry: Math.PI, roof: 0x2a1a1a, sign: 'CALDERA LODGE' },
  ],
  gaps: [
    { id: 'magma-eruption', name: 'ERUPTION JUMP', pts: 1000, kind: 'air', minAir: 1.2, from: { z0: 3520, z1: 3538, lx0: -8, lx1: 8 }, to: { z0: 3570, z1: 3680, lx0: -40, lx1: 40 } },
  ],
  flakes: [
    { kind: 'line', lx0: 0, z0: 1540, lx1: 0, z1: 1800, n: 6, h: 0.8 },
    { kind: 'line', lx0: 14, z0: 2950, lx1: 14, z1: 3160, n: 6 },
  ],
  secret: { lx: -30, z: 2300 },
  events: [
    {
      id: 'magma-power', kind: 'power', name: 'Magma Run',
      blurb: 'Six racers down a volcano. Hit the ramps square or take the bridge; mind the lava bombs.',
      stars: [3, 2, 1],
      rivals: [
        { ...rival(RIVALS.pip, 0.6, 'rental'), risk: 0.3 },
        { ...rival(RIVALS.juno, 0.66, 'rental'), risk: 0.9 },
        { ...rival(RIVALS.mika, 0.72, 'rental'), risk: 0.1 },
        { ...rival(RIVALS.bram, 0.78, 'rental'), risk: 0.7 },
        { ...rival(RIVALS.sasha, 0.84, 'rental'), risk: 0.5 },
      ],
    },
    {
      id: 'magma-race', kind: 'race', name: 'Magma Time Trial',
      blurb: 'Every lava river jumped, never the bridge. Beat your ghost through the eruption.',
      stars: [158, 126, 112], ghost: true,
    },
  ],
});
