import { bendAt, makeCx, type PathSpec } from '../path';
import type { BoostDef, CourseDef, GapDef, KickerDef, PickupSpec, PropDef, RailDef, TerrainFeature } from '../types';

/**
 * Banked turns wherever the run bends harder than `thr` (1/m), on the outside of each bend, so you can
 * rail the corner flat out instead of scrubbing speed. Skips the `skip` ranges (forks, set pieces).
 */
export function autoBerms(center: [number, number, number][], z0: number, z1: number, thr: number, h: number, skip: [number, number][] = [], path?: PathSpec): TerrainFeature[] {
  const out: TerrainFeature[] = [], cx = makeCx(center, path);
  let start = z0, side = 0;
  for (let z = z0; z <= z1 + 5; z += 5) {
    const c = bendAt(cx, z), blocked = skip.some(([a, b]) => z > a - 20 && z < b + 20);
    const sd = z > z1 || blocked ? 0 : Math.abs(c) > thr ? (c > 0 ? -1 : 1) : 0;
    if (sd === side) continue;
    if (side && z - start > 30) out.push({ kind: 'berm', z0: start, z1: z, side: side as 1 | -1, h, w: 9 });
    start = z; side = sd;
  }
  return out;
}

/** A chunk of course content: everything a set piece adds to a course. */
export interface Piece {
  features?: TerrainFeature[];
  kickers?: KickerDef[];
  rails?: RailDef[];
  props?: PropDef[];
  gaps?: GapDef[];
  boosts?: BoostDef[];
  coins?: PickupSpec[];
  rocks?: [number, number, number][];
  islands?: [number, number, number][];
}

/** Fold set pieces into a course: their features, props, kickers and the rest are appended. */
export function withPieces(def: CourseDef, ...pieces: Piece[]): CourseDef {
  const d: CourseDef = { ...def, features: [...def.features], kickers: [...def.kickers], rails: [...def.rails], props: [...def.props], gaps: [...def.gaps], boosts: [...(def.boosts ?? [])], coins: [...(def.coins ?? [])], rocks: [...def.rocks], trees: { ...def.trees, islands: [...def.trees.islands] } };
  for (const p of pieces) {
    d.features.push(...(p.features ?? [])); d.kickers.push(...(p.kickers ?? [])); d.rails.push(...(p.rails ?? []));
    d.props.push(...(p.props ?? [])); d.gaps.push(...(p.gaps ?? [])); d.boosts!.push(...(p.boosts ?? []));
    d.coins!.push(...(p.coins ?? [])); d.rocks.push(...(p.rocks ?? [])); d.trees.islands.push(...(p.islands ?? []));
  }
  return d;
}

const ROOFS = [0xc0392b, 0x2f6fe4, 0x3fb6a8, 0x7a4430, 0x1b2440, 0xe8a33d, 0x6c4f9e];
const SHOPS = ['CAFÉ', 'SKI SHOP', 'HOTEL', 'BAKERY', 'FONDUE', 'RENTALS', 'POST', 'CHOCOLATE', 'INN', 'GIFTS'];

/**
 * A village street between z0 and z1: chalets shoulder to shoulder on both sides `street` metres out from
 * the line, bunting strung across, lanterns, and footbridges you race under.
 */
export function village(z0: number, z1: number, street: number, seed: number, bridges: number[] = []): Piece {
  const props: PropDef[] = [];
  let r = seed * 9301 + 49297;
  const rnd = (): number => { r = (r * 9301 + 49297) % 233280; return r / 233280; };
  for (const side of [-1, 1]) {
    let k = 0;
    for (let z = z0 + rnd() * 8; z < z1; z += 15 + rnd() * 7, k++) {
      if (bridges.some(b => Math.abs(b - z) < 9)) continue;
      const s = 0.95 + rnd() * 0.35;
      props.push({ kind: 'hut', lx: side * (street + 4.2 * s + rnd() * 2), z, s, ry: side > 0 ? -Math.PI / 2 : Math.PI / 2, roof: ROOFS[Math.floor(rnd() * ROOFS.length)], sign: k % 2 === 0 ? SHOPS[Math.floor(rnd() * SHOPS.length)] : undefined });
    }
    props.push({ kind: 'lanterns', z0, z1, every: 16, lx: side * (street - 0.5) });
  }
  for (let z = z0 + 30; z < z1 - 10; z += 55) props.push({ kind: 'bunting', z, span: street * 2 + 8, h: 7 });
  for (const b of bridges) props.push({ kind: 'bridge', lx: 0, z: b, len: street * 2 + 10, h: 6.5 });
  return { props };
}

/**
 * A ski jump at z: a big table kicker (`h` high) and a scored gap for a long flight. The course's slope
 * profile should steepen right after it so the landing hill falls away under you.
 */
export function skiJump(id: string, z: number, h = 3.4, lx = 0, name = 'K-POINT'): Piece {
  return {
    kickers: [{ lx, z, h, hw: 5.5, len: 16 }],
    gaps: [{ id, name, pts: 1500, kind: 'air', minAir: 2, from: { z0: z - 12, z1: z + 4, lx0: lx - 7, lx1: lx + 7 }, to: { z0: z + 60, z1: z + 260, lx0: -60, lx1: 60 } }],
    props: [
      { kind: 'bunting', z: z - 24, span: 30, h: 9 },
      { kind: 'sign', lx: lx + 9, z: z - 30, text: 'SKI JUMP', bg: '#e8473c', w: 4.5, h: 1.1, ry: 0.3 },
      { kind: 'sign', lx: lx - 16, z: z + 90, text: 'K 90', bg: '#ffc23d', fg: '#1b2440', w: 3, h: 1.2, ry: -0.4 },
      { kind: 'sign', lx: lx - 16, z: z + 150, text: 'K 150', bg: '#e8473c', w: 3.4, h: 1.2, ry: -0.4 },
    ],
    coins: [{ kind: 'arc', lx, z0: z + 6, z1: z + 70, n: 7, peak: 8, base: 'lip' }],
  };
}
