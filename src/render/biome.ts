import * as THREE from 'three';
import type { Biome } from '../world/types';

/**
 * How each world looks: its trees, rocks, spray, falling particles and ski tracks.
 * Geometry is unit-sized (about 1 tall, 1 wide, standing on y = 0) and vertex-coloured, so the forest
 * code can instance any kit the same way it instances spruce.
 */
export interface BiomeStyle {
  /** Tree variants, each with a cheap far version; null = the classic spruce. */
  flora: (() => { near: THREE.BufferGeometry; far: THREE.BufferGeometry }[]) | null;
  /** Per-tree tints, multiplied over the vertex colours. */
  tints: number[];
  /** Rock geometry (about radius 1) and its colours; null colours = the theme's rock colour. */
  rock: () => THREE.BufferGeometry;
  rockTints: number[] | null;
  /** Colour of the cap baked on top of each rock (snow), or null for none. */
  rockCap: number | null;
  /** Rocks stand upright facing the run (tombstones) instead of tumbling at random. */
  rockUpright?: boolean;
  /** Spray off the skis; null = the theme's snow colour. */
  spray: number | null;
  /** Falling particles (snow, sprinkles, embers, ash). */
  weather: number;
  /** Ski tracks. */
  track: number;
  /** Crevasse slot colours (rim, depth); lava glows. */
  crev: [number, number];
}

type Paint = (x: number, y: number, z: number) => number;
const _c = new THREE.Color(), _v = new THREE.Vector3();

/** Merge primitive parts into one flat-shaded, vertex-coloured geometry. */
function bake(parts: [THREE.BufferGeometry, THREE.Matrix4 | null, Paint][]): THREE.BufferGeometry {
  const P: number[] = [], C: number[] = [];
  for (const [g0, m, paint] of parts) {
    const g = g0.index ? g0.toNonIndexed() : g0;
    if (m) g.applyMatrix4(m);
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      _v.fromBufferAttribute(p, i); P.push(_v.x, _v.y, _v.z);
      _c.setHex(paint(_v.x, _v.y, _v.z)); C.push(_c.r, _c.g, _c.b);
    }
    if (g !== g0) g.dispose();
    g0.dispose();
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  out.setAttribute('color', new THREE.Float32BufferAttribute(C, 3));
  out.computeVertexNormals();
  return out;
}
const M = (x: number, y: number, z: number, rx = 0, ry = 0, rz = 0, s = 1) =>
  new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new THREE.Vector3(s, s, s));
const mix = (a: number, b: number, t: number) => _c.setHex(a).lerp(new THREE.Color(b), Math.max(0, Math.min(1, t))).getHex();
const flat = (c: number): Paint => () => c;

// ---------- Glacier: clusters of ice crystals ----------
function crystal(): { near: THREE.BufferGeometry; far: THREE.BufferGeometry }[] {
  const paint: Paint = (x, y, z) => mix(0x2f7fd0, 0xe6fbff, y * 1.1 + Math.sin(x * 40 + z * 30) * 0.12);
  const spire = (x: number, z: number, r: number, h: number, lean: number, ry: number): [THREE.BufferGeometry, THREE.Matrix4, Paint][] => {
    const body = new THREE.CylinderGeometry(r, r * 1.08, h, 6).translate(0, h / 2, 0);
    const tip = new THREE.ConeGeometry(r, h * 0.38, 6).translate(0, h + h * 0.19, 0);
    const m = M(x, 0, z, lean, ry, lean * 0.6);
    return [[body, m, paint], [tip, m.clone(), paint]];
  };
  const near = bake([...spire(0, 0, 0.17, 0.72, 0, 0.3), ...spire(0.17, 0.05, 0.11, 0.45, 0.35, 1), ...spire(-0.15, -0.06, 0.1, 0.38, -0.4, 2), ...spire(0.02, 0.18, 0.08, 0.3, 0.3, 0.6)]);
  const far = bake([[new THREE.ConeGeometry(0.28, 1, 6).translate(0, 0.5, 0), null, paint]]);
  return [{ near, far }];
}

// ---------- Candy mountain: lollipops, candy canes, cotton-candy trees ----------
function candy(): { near: THREE.BufferGeometry; far: THREE.BufferGeometry }[] {
  const stick = 0xfff6f0;
  // Lollipop: a swirl disc on a white stick.
  const swirl: Paint = (x, y) => {
    const a = Math.atan2(y - 0.76, x), r = Math.hypot(x, y - 0.76);
    return Math.sin(a * 2 + r * 34) > 0 ? 0xff3f8e : 0xfff4fa;
  };
  const lolli = bake([
    [new THREE.CylinderGeometry(0.03, 0.03, 0.66, 6).translate(0, 0.33, 0), null, flat(stick)],
    [new THREE.CylinderGeometry(0.3, 0.3, 0.09, 22).rotateX(Math.PI / 2).translate(0, 0.76, 0), null, swirl],
  ]);
  const lolliFar = bake([
    [new THREE.CylinderGeometry(0.03, 0.03, 0.66, 4).translate(0, 0.33, 0), null, flat(stick)],
    [new THREE.CylinderGeometry(0.3, 0.3, 0.09, 8).rotateX(Math.PI / 2).translate(0, 0.76, 0), null, flat(0xff7ab4)],
  ]);
  // Candy cane: a striped shaft and hook.
  const stripes: Paint = (x, y) => Math.sin(y * 34 + x * 20) > 0.1 ? 0xe8273c : 0xfffafa;
  const cane = bake([
    [new THREE.CylinderGeometry(0.055, 0.055, 0.82, 10, 8).translate(0, 0.41, 0), null, stripes],
    [new THREE.TorusGeometry(0.15, 0.055, 8, 12, Math.PI), M(0.15, 0.82, 0), stripes],
  ]);
  const caneFar = bake([[new THREE.CylinderGeometry(0.06, 0.06, 0.95, 5).translate(0, 0.47, 0), null, flat(0xf08a96)]]);
  // Cotton-candy tree: fluffy puffs stacked on a stick.
  const fluff: Paint = (_x, y) => mix(0xff8fc8, 0xffe6f4, (y - 0.4) * 1.4);
  const puffs = bake([
    [new THREE.CylinderGeometry(0.035, 0.05, 0.5, 6).translate(0, 0.25, 0), null, flat(0xc98a5a)],
    [new THREE.IcosahedronGeometry(0.33, 1), M(0, 0.55, 0), fluff],
    [new THREE.IcosahedronGeometry(0.26, 1), M(0.1, 0.78, 0.05), fluff],
    [new THREE.IcosahedronGeometry(0.2, 1), M(-0.08, 0.93, -0.03), fluff],
  ]);
  const puffsFar = bake([
    [new THREE.CylinderGeometry(0.04, 0.05, 0.5, 4).translate(0, 0.25, 0), null, flat(0xc98a5a)],
    [new THREE.IcosahedronGeometry(0.36, 0), M(0, 0.7, 0), flat(0xffaad6)],
  ]);
  return [{ near: lolli, far: lolliFar }, { near: cane, far: caneFar }, { near: puffs, far: puffsFar }];
}

// ---------- Volcano: charred trees and obsidian spikes with glowing veins ----------
function lava(): { near: THREE.BufferGeometry; far: THREE.BufferGeometry }[] {
  const char: Paint = (_x, y) => y < 0.06 ? 0xff6a1f : mix(0x18141a, 0x3a3036, y);
  const branch = (y: number, a: number, tilt: number, len: number): [THREE.BufferGeometry, THREE.Matrix4, Paint] =>
    [new THREE.CylinderGeometry(0.012, 0.024, len, 4).translate(0, len / 2, 0), M(0, y, 0, 0, a, tilt), char];
  const dead = bake([
    [new THREE.CylinderGeometry(0.03, 0.075, 1, 6).translate(0, 0.5, 0), null, char],
    branch(0.45, 0.3, 0.9, 0.32), branch(0.58, 2.4, -0.8, 0.28), branch(0.7, 4.2, 0.7, 0.24), branch(0.82, 1.2, -0.6, 0.18),
  ]);
  const deadFar = bake([[new THREE.CylinderGeometry(0.03, 0.08, 1, 4).translate(0, 0.5, 0), null, flat(0x2a2228)]]);
  const vein: Paint = (x, y, z) => Math.abs(Math.sin(y * 22 + x * 31 + z * 17)) < 0.16 ? 0xff7a22 : mix(0x120e16, 0x3a2f44, y * 0.8);
  const spike = bake([
    [new THREE.ConeGeometry(0.3, 1, 5, 3).translate(0, 0.5, 0), null, vein],
    [new THREE.ConeGeometry(0.16, 0.55, 5, 2).translate(0, 0.27, 0), M(0.2, 0, 0.08, 0, 0, -0.35), vein],
    [new THREE.ConeGeometry(0.12, 0.4, 5, 2).translate(0, 0.2, 0), M(-0.18, 0, -0.06, 0, 0, 0.4), vein],
  ]);
  const spikeFar = bake([[new THREE.ConeGeometry(0.3, 1, 4).translate(0, 0.5, 0), null, flat(0x1e1822)]]);
  return [{ near: dead, far: deadFar }, { near: spike, far: spikeFar }];
}

// ---------- Haunted wood: gnarled bare trees ----------
function spooky(): { near: THREE.BufferGeometry; far: THREE.BufferGeometry }[] {
  const bark: Paint = (_x, y) => mix(0x221a2c, 0x4a3c58, y * 0.9);
  const limb = (y: number, a: number, tilt: number, len: number, r = 0.022): [THREE.BufferGeometry, THREE.Matrix4, Paint] =>
    [new THREE.CylinderGeometry(r * 0.4, r, len, 5).translate(0, len / 2, 0), M(0, y, 0, 0, a, tilt), bark];
  const twist = bake([
    [new THREE.CylinderGeometry(0.045, 0.09, 0.55, 7).translate(0, 0.27, 0), null, bark],
    [new THREE.CylinderGeometry(0.03, 0.045, 0.5, 6).translate(0, 0.25, 0), M(0.02, 0.52, 0, 0, 0, -0.25), bark],
    limb(0.4, 0.4, 1.1, 0.36, 0.03), limb(0.55, 3.3, -1.0, 0.34, 0.028), limb(0.7, 1.9, 0.8, 0.28), limb(0.82, 5, -0.7, 0.22), limb(0.9, 0.8, 0.5, 0.16, 0.016),
  ]);
  const gnarl = bake([
    [new THREE.CylinderGeometry(0.06, 0.12, 0.45, 7).translate(0, 0.22, 0), null, bark],
    limb(0.38, 0.2, 0.7, 0.5, 0.05), limb(0.4, 2.4, -0.8, 0.45, 0.045), limb(0.42, 4.3, 0.9, 0.4, 0.04),
    limb(0.7, 1.2, 0.3, 0.28), limb(0.72, 3.6, -0.4, 0.26),
  ]);
  const far = bake([[new THREE.CylinderGeometry(0.04, 0.1, 1, 4).translate(0, 0.5, 0), null, flat(0x30263a)], [new THREE.ConeGeometry(0.3, 0.35, 5, 1, true).rotateX(Math.PI).translate(0, 0.75, 0), null, flat(0x30263a)]]);
  return [{ near: twist, far }, { near: gnarl, far }];
}

// ---------- Rocks ----------
const boulder = () => new THREE.DodecahedronGeometry(1, 1);
const facets = () => new THREE.DodecahedronGeometry(1, 0);
const gumdrop = () => new THREE.SphereGeometry(1, 14, 9, 0, Math.PI * 2, 0, Math.PI * 0.62).translate(0, -0.3, 0);
const gem = () => new THREE.OctahedronGeometry(1.1, 0).scale(0.8, 1.3, 0.8);
function tomb(): THREE.BufferGeometry {
  const slab = new THREE.BoxGeometry(1.1, 1.3, 0.3).translate(0, 0.25, 0);
  const top = new THREE.CylinderGeometry(0.55, 0.55, 0.3, 14, 1, false, 0, Math.PI).rotateZ(Math.PI / 2).rotateY(Math.PI / 2).translate(0, 0.9, 0);
  const g = bake([[slab, null, flat(0xffffff)], [top, null, flat(0xffffff)]]);
  g.deleteAttribute('color');
  return g;
}

export const BIOMES: Record<Biome, BiomeStyle> = {
  snow: {
    flora: null, tints: [0xffffff, 0xf0f4ee, 0xe2ebe4, 0xf6f2ea, 0xdfe6e8], rock: boulder, rockTints: null, rockCap: 0xf4f6fa,
    spray: null, weather: 0xffffff, track: 0x9db6e8, crev: [0x6fb8e6, 0x0d2a52],
  },
  ice: {
    flora: crystal, tints: [0xffffff, 0xd8f0ff, 0xc8e8ff, 0xe8e0ff], rock: facets, rockTints: [0x9fd8f5, 0x7fc4ee, 0xb8e6fb], rockCap: 0xeefaff,
    spray: 0xe4f6ff, weather: 0xffffff, track: 0x7fb2e8, crev: [0x5fb0ea, 0x0a2350],
  },
  candy: {
    flora: candy, tints: [0xffffff, 0xffe0f2, 0xd6fff0, 0xfff4c8, 0xe6dcff], rock: gumdrop, rockTints: [0xff4f8b, 0x3fd6a0, 0xffc23d, 0x9b6cff, 0x4fb4ff, 0xff8a3d], rockCap: null,
    spray: 0xffe0f0, weather: 0xff7ab8, track: 0xf28cc4, crev: [0x8a4a2a, 0x3a1a0c],
  },
  lava: {
    flora: lava, tints: [0xffffff, 0xf0e4e4, 0xe0d8e0], rock: facets, rockTints: [0x241e28, 0x2e2630, 0x1a161e], rockCap: 0x4a3f48,
    spray: 0x6a5e66, weather: 0xff8a3a, track: 0x241c22, crev: [0xff7a1a, 0xffd23a],
  },
  spooky: {
    flora: spooky, tints: [0xffffff, 0xe8e0f0, 0xd8d0e4], rock: tomb, rockTints: [0x8d88a0, 0x9c98ae, 0x7a7590], rockCap: null, rockUpright: true,
    spray: 0xe2dcf2, weather: 0xd8ffd0, track: 0x6c6494, crev: [0x4a3a6a, 0x0c0818],
  },
  space: {
    flora: crystal, tints: [0xff9af0, 0x9ae8ff, 0xfff09a, 0xb69aff], rock: gem, rockTints: [0xff5ad8, 0x5ad8ff, 0xffe45a, 0x9a6aff], rockCap: null,
    spray: 0xd6f0ff, weather: 0xffffff, track: 0xffffff, crev: [0x05030f, 0x000000],
  },
};

export function biomeOf(b: Biome | undefined): BiomeStyle { return BIOMES[b ?? 'snow']; }
