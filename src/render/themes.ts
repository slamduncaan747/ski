import type { ThemeId } from '../track/def';

/** Everything that makes a world look like itself. Colours are hex numbers. */
export interface Look {
  sky: { top: number; mid: number; low: number; sun: number; stars: number; aurora: number };
  fog: { color: number; near: number; far: number };
  hemi: { sky: number; ground: number; i: number };
  sun: { color: number; i: number; dir: [number, number, number] };
  /** Groomed track tint, its edge dye lines, and the walls' style. */
  track: { snow: number; line: number; ice: number; fence: 'net' | 'ice' | 'wood' | 'rope' };
  /** Terrain: snow, steep rock, and rock banding (canyon). */
  land: { snow: number; rock: number; rock2: number; band: boolean };
  /** Scenery mix: model name → weight, and how dense. */
  flora: Record<string, number>;
  floraDensity: number;
  rocks: Record<string, number>;
  /** Backdrop set: far peaks, mesas, or none. */
  backdrop: 'peaks' | 'mesas' | 'none';
  snowfall: number;
  /** Spray and spark colour for the snow. */
  spray: number;
}

export const LOOKS: Record<ThemeId, Look> = {
  pines: {
    sky: { top: 0x2f7fe0, mid: 0x8cc4f5, low: 0xdcecff, sun: 0xfff2d0, stars: 0, aurora: 0 },
    fog: { color: 0xcfe3f7, near: 120, far: 900 },
    hemi: { sky: 0xd6ecff, ground: 0x8aa0b8, i: 1.25 },
    sun: { color: 0xfff1da, i: 2.6, dir: [-0.45, 0.8, 0.35] },
    track: { snow: 0xf4f8ff, line: 0x2a7bff, ice: 0xbfe6ff, fence: 'net' },
    land: { snow: 0xf2f6fd, rock: 0x8b93a4, rock2: 0x6c7486, band: false },
    flora: { pine_a: 4, pine_b: 3, pine_c: 2, pine_snow: 1 },
    floraDensity: 1,
    rocks: { rock_a: 2, rock_b: 1, rock_c: 2 },
    backdrop: 'peaks',
    snowfall: 0,
    spray: 0xffffff,
  },
  cavern: {
    sky: { top: 0x0d2a5a, mid: 0x3b86d1, low: 0xa8e4ff, sun: 0xd8f6ff, stars: 0, aurora: 0 },
    fog: { color: 0x7fc4ee, near: 60, far: 520 },
    hemi: { sky: 0xbfe9ff, ground: 0x2a5a8a, i: 1.35 },
    sun: { color: 0xe8f8ff, i: 2.1, dir: [0.4, 0.75, -0.3] },
    track: { snow: 0xeaf6ff, line: 0x18c6ff, ice: 0x9edcff, fence: 'ice' },
    land: { snow: 0xe6f4ff, rock: 0x5d8fc4, rock2: 0x3c6aa0, band: false },
    flora: { crystal_a: 3, crystal_b: 2, stalagmite: 3, pine_snow: 1 },
    floraDensity: 0.55,
    rocks: { rock_b: 1, rock_c: 2 },
    backdrop: 'peaks',
    snowfall: 0.25,
    spray: 0xdff6ff,
  },
  canyon: {
    sky: { top: 0x3a2c7a, mid: 0xf07a4a, low: 0xffc27a, sun: 0xffb36b, stars: 0.15, aurora: 0 },
    fog: { color: 0xf0a070, near: 140, far: 950 },
    hemi: { sky: 0xffd2a8, ground: 0x8a4a3a, i: 1.2 },
    sun: { color: 0xffb070, i: 2.9, dir: [0.7, 0.42, 0.45] },
    track: { snow: 0xfff3ea, line: 0xff4a3a, ice: 0xffd6c8, fence: 'wood' },
    land: { snow: 0xfbe9dc, rock: 0xcf6a3f, rock2: 0xe9b07a, band: true },
    flora: { hoodoo_a: 2, hoodoo_b: 1, dead_tree: 2, bush: 3, boulder_red: 2 },
    floraDensity: 0.5,
    rocks: { boulder_red: 2, rock_c: 1 },
    backdrop: 'mesas',
    snowfall: 0,
    spray: 0xfff4ec,
  },
  summit: {
    sky: { top: 0x050818, mid: 0x14204a, low: 0x2c3d73, sun: 0xbfd2ff, stars: 1, aurora: 1 },
    fog: { color: 0x1b2a55, near: 90, far: 760 },
    hemi: { sky: 0x6f8fd8, ground: 0x1c2442, i: 1.0 },
    sun: { color: 0xa9c0ff, i: 1.5, dir: [-0.3, 0.7, -0.6] },
    track: { snow: 0xdfe8ff, line: 0xb46bff, ice: 0xa8c8ff, fence: 'rope' },
    land: { snow: 0xc9d6f5, rock: 0x3b4566, rock2: 0x2a3150, band: false },
    flora: { pine_snow: 4, pine_c: 1 },
    floraDensity: 0.55,
    rocks: { rock_a: 2, rock_b: 2 },
    backdrop: 'peaks',
    snowfall: 0.6,
    spray: 0xe6eeff,
  },
};
