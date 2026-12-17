import type { Theme } from './types';

const MAJOR_PENTA = [0, 2, 4, 7, 9, 12, 14];
const MINOR_PENTA = [0, 3, 5, 7, 10, 12, 15];

export const THEMES = {
  morning: {
    label: 'Morning',
    skyTop: 0x4f8fd6, skyMid: 0x9fd0f0, skyHorizon: 0xf7e6dc, sunColor: 0xfff1d0,
    sunDir: [-0.5, 0.42, 0.62], fog: 0xe9e6ef, fogNear: 200, fogFar: 1900,
    hemiSky: 0xdbe4f4, hemiGround: 0x8a8fa8, hemiIntensity: 1.25, sunIntensity: 2.2,
    snowLit: 0xfffbf6, snowShade: 0xbccbe8, snowWarm: 0xfff0de,
    rock: [0x7a7f8c, 0x585e6b], pine: [0x2f5238, 0x1b3324], snowfall: 0.25, glow: 0,
    peaks: [0x6b7385, 0x4b5262, 0xf3f6fb],
    music: { root: 110, scale: MAJOR_PENTA, bpm: 112 },
  },
  midday: {
    label: 'Midday',
    skyTop: 0x2f6fc0, skyMid: 0x86bfe8, skyHorizon: 0xe3eef7, sunColor: 0xfff6e0,
    sunDir: [-0.35, 0.78, 0.45], fog: 0xd6e2ee, fogNear: 220, fogFar: 2200,
    hemiSky: 0xd2def0, hemiGround: 0x7c8598, hemiIntensity: 1.2, sunIntensity: 2.4,
    snowLit: 0xffffff, snowShade: 0xb6c6e2, snowWarm: 0xfff8ec,
    rock: [0x737985, 0x4f5560], pine: [0x24452e, 0x142a1c], snowfall: 0.12, glow: 0,
    peaks: [0x5d6572, 0x434a56, 0xf3f6fb],
    music: { root: 98, scale: MINOR_PENTA, bpm: 128 },
  },
  sunset: {
    label: 'Golden hour',
    skyTop: 0x5562b5, skyMid: 0xee9f7c, skyHorizon: 0xffd59c, sunColor: 0xffd9a8,
    sunDir: [-0.62, 0.26, 0.74], fog: 0xf1c6a4, fogNear: 180, fogFar: 1750,
    hemiSky: 0xeadcf0, hemiGround: 0x5f5684, hemiIntensity: 1.25, sunIntensity: 2.15,
    snowLit: 0xfff6f0, snowShade: 0xa29fdc, snowWarm: 0xffe2cc,
    rock: [0x86717c, 0x5e4c5c], pine: [0x33503d, 0x223526], snowfall: 0, glow: 0.45,
    peaks: [0x8a6a80, 0x5d4a63, 0xffe4d6],
    music: { root: 87.31, scale: [0, 2, 4, 7, 9, 10, 12], bpm: 120 },
  },
  glacier: {
    label: 'Glacier',
    skyTop: 0x2d5fa8, skyMid: 0x9ccbe6, skyHorizon: 0xe2f4fb, sunColor: 0xf4fbff,
    sunDir: [0.42, 0.55, 0.52], fog: 0xd2e7f3, fogNear: 160, fogFar: 1500,
    hemiSky: 0xd6ecf8, hemiGround: 0x6f86a0, hemiIntensity: 1.3, sunIntensity: 2.1,
    snowLit: 0xf6fbff, snowShade: 0xa6c3e8, snowWarm: 0xf2f8ff,
    rock: [0x6b7c93, 0x4a5a70], pine: [0x2d4f4a, 0x1c3330], snowfall: 0.6, glow: 0,
    peaks: [0x5e7088, 0x3f4f66, 0xeef8ff],
    music: { root: 92.5, scale: [0, 2, 3, 7, 8, 12, 14], bpm: 136 },
  },
  alpine: {
    label: 'High alpine',
    skyTop: 0x1b4c9c, skyMid: 0x6ea6de, skyHorizon: 0xdcebf8, sunColor: 0xfff7e6,
    sunDir: [-0.45, 0.58, 0.58], fog: 0xd9e6f2, fogNear: 280, fogFar: 2700,
    hemiSky: 0xd8e6f6, hemiGround: 0x7b88a0, hemiIntensity: 1.2, sunIntensity: 2.5,
    snowLit: 0xffffff, snowShade: 0xb0c3e6, snowWarm: 0xfff5e6,
    rock: [0x6e7480, 0x4a4f5b], pine: [0x27482f, 0x15291b], snowfall: 0.04, glow: 0.25,
    peaks: [0x5a6474, 0x3e4553, 0xf6f9fd],
    music: { root: 116.54, scale: MAJOR_PENTA, bpm: 134 },
  },
  dusk: {
    label: 'Dusk',
    skyTop: 0x241d4f, skyMid: 0x7a4a8c, skyHorizon: 0xf08a6a, sunColor: 0xff9a6a,
    sunDir: [0.5, 0.17, 0.82], fog: 0x8f6c9c, fogNear: 150, fogFar: 1600,
    hemiSky: 0xc0a6e0, hemiGround: 0x40385a, hemiIntensity: 1.15, sunIntensity: 1.9,
    snowLit: 0xffe7e2, snowShade: 0x8f86c4, snowWarm: 0xffc2a2,
    rock: [0x6a5a78, 0x4a3e5a], pine: [0x2a3d3c, 0x18262a], snowfall: 0.45, glow: 1,
    peaks: [0x5a4a70, 0x3b3050, 0xffd8d0],
    music: { root: 82.41, scale: MINOR_PENTA, bpm: 140 },
  },
} satisfies Record<string, Theme>;
