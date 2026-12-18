import { COURSES } from '../world/courses';
import { THEMES } from '../world/themes';
import type {
  BoostDef, CourseDef, EventDef, EventKind, GapDef, KickerDef, MoverDef, PickupSpec, PropDef, RailDef, RivalDef, TerrainFeature, Theme, ZoneDef,
} from '../world/types';
import { RIVALS, rival } from '../world/courses/rivals';
import { SKIS } from './gear';

/**
 * The level registry: the built-in mountains (with any admin edits layered on top) plus custom levels
 * made in the editor. Everything the menus, progress and app need to look a course up goes through here.
 * Custom level ids start with `x-` so their stars never count towards the career.
 */
export const LEVELS_KEY = 'alpine-apex-levels-v1';
export const CUSTOM = 'x-';
export const isCustomId = (id: string): boolean => id.startsWith(CUSTOM);

type Store = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;
/** A course as JSON: the theme is stored by name. */
export type LevelJSON = Omit<CourseDef, 'theme'> & { theme: string };
interface Stored { v: 1; overrides: Record<string, LevelJSON>; custom: LevelJSON[] }

export const THEME_KEYS = Object.keys(THEMES);
export const themeKey = (t: Theme): string => Object.entries(THEMES).find(([, v]) => v === t)?.[0] ?? 'midday';
export const MARKERS: [number, string][] = [[0x3fbf6a, 'Green'], [0x2f6fe4, 'Blue'], [0xe8473c, 'Red'], [0x1b2440, 'Black'], [0xff7a3d, 'Park']];

export const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;
export const toJSON = (c: CourseDef): LevelJSON => ({ ...clone({ ...c, theme: undefined }), theme: themeKey(c.theme) }) as LevelJSON;

export class Levels {
  private data: Stored = { v: 1, overrides: {}, custom: [] };
  private cache: CourseDef[] | null = null;

  constructor(private store: Store | null) {
    try {
      const raw = store?.getItem(LEVELS_KEY);
      if (raw) {
        const d = JSON.parse(raw) as Partial<Stored>;
        if (d.overrides && typeof d.overrides === 'object') this.data.overrides = d.overrides;
        if (Array.isArray(d.custom)) this.data.custom = d.custom;
      }
    } catch { /* corrupt: start clean */ }
  }

  private persist(): void {
    this.cache = null;
    try { this.store?.setItem(LEVELS_KEY, JSON.stringify(this.data)); } catch { /* full or blocked */ }
  }

  /** Every playable course: the built-ins in career order, then custom levels. */
  list(): CourseDef[] {
    if (this.cache) return this.cache;
    const out: CourseDef[] = [];
    for (const c of COURSES) {
      const o = this.data.overrides[c.id];
      out.push(o ? normalize(o, c) : c);
    }
    for (const j of this.data.custom) out.push(normalize(j));
    return (this.cache = out);
  }

  get(id: string): CourseDef | undefined { return this.list().find(c => c.id === id); }
  builtIn(id: string): CourseDef | undefined { return COURSES.find(c => c.id === id); }
  isEdited(id: string): boolean { return !!this.data.overrides[id]; }
  get customCount(): number { return this.data.custom.length; }

  findEvent(id: string): { course: CourseDef; event: EventDef } | null {
    for (const course of this.list()) for (const event of course.events) if (event.id === id) return { course, event };
    return null;
  }

  /** Store an edited level: an override for a built-in mountain, or a custom level. Returns the stored version. */
  put(def: CourseDef): CourseDef {
    const j = toJSON(def);
    if (this.builtIn(def.id)) this.data.overrides[def.id] = j;
    else {
      const i = this.data.custom.findIndex(c => c.id === def.id);
      if (i >= 0) this.data.custom[i] = j; else this.data.custom.push(j);
    }
    this.persist();
    return this.get(def.id)!;
  }

  /** Drop the edits to a built-in mountain. */
  reset(id: string): void { delete this.data.overrides[id]; this.persist(); }

  /** Delete a custom level. */
  remove(id: string): void { this.data.custom = this.data.custom.filter(c => c.id !== id); this.persist(); }

  /** A fresh custom id. */
  newId(name: string): string {
    const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 18) || 'level';
    let id = CUSTOM + slug, n = 2;
    while (this.get(id)) id = `${CUSTOM}${slug}-${n++}`;
    return id;
  }

  /** A new custom level: either a copy of `from` or a starter run. Not stored until `put`. */
  create(name: string, from?: CourseDef): CourseDef {
    const id = this.newId(name);
    const base = from ? clone({ ...from, theme: undefined }) as unknown as CourseDef : starter(id);
    const def: CourseDef = { ...base, theme: from?.theme ?? THEMES.midday, id, name, unlock: 0 };
    def.events = def.events.map((e, i) => ({ ...e, id: `${id}-${i + 1}` }));
    def.gaps = def.gaps.map((g, i) => ({ ...g, id: `${id}-gap${i + 1}` }));
    return def;
  }

  /** Parse a pasted level. Always becomes a custom level (a fresh id if it would collide with a built-in). */
  importJSON(text: string): CourseDef {
    const raw = JSON.parse(text) as Partial<LevelJSON>;
    if (!raw || typeof raw !== 'object' || typeof raw.length !== 'number') throw new Error('That is not an Alpine Apex level.');
    let def = normalize(raw);
    if (!isCustomId(def.id) || this.builtIn(def.id)) def = { ...this.create(def.name, def) };
    return def;
  }
}

/** A short, friendly starter run for a new custom level. */
export function starter(id: string): CourseDef {
  const L = 1000;
  return {
    id, name: 'New Level', tagline: 'A custom run.', unlock: 0, seed: 1 + Math.floor(Math.random() * 9000), alt: 2200,
    theme: THEMES.midday, length: L,
    center: [[18, 0.009, 0], [6, 0.021, 1]],
    slopes: [[-110, 0.04], [10, 0.25], [400, 0.24], [800, 0.27], [L - 20, 0.08], [L + 40, 0.02]],
    marker: 0x2f6fe4, pisteW: 26, wall: { w: 50, amp: 6, freq: 0.01, h: 0.8 }, bumps: 0.6,
    features: [{ kind: 'pad', lx: 0, z: L + 75, r: 24, edge: 16 }],
    kickers: [{ lx: 0, z: 220, h: 2 }], rails: [], boosts: [{ lx: 0, z: 400 }], movers: [], coins: [],
    trees: { density: 1, islands: [], startZ: 40 }, rocks: [],
    props: [
      { kind: 'arch', z: 4, text: 'START', color: '#2f6fe4' },
      { kind: 'arch', z: L, text: 'FINISH', color: '#e8473c' },
      { kind: 'crowd', z0: L + 5, n: 10 },
    ],
    gaps: [], flakes: [], secret: { lx: 30, z: L / 2 }, zones: [{ z: 0, name: 'Top' }],
    events: [{ id: `${id}-1`, kind: 'race', name: 'Time Trial', blurb: 'Beat the clock, then beat your ghost.', stars: [80, 65, 58], ghost: true }],
  };
}

/** Default rival line-ups for new events. */
export function defaultRivals(kind: 'rivals' | 'power'): RivalDef[] {
  return kind === 'power'
    ? [{ ...RIVALS.pip, risk: 0.2 }, { ...RIVALS.juno, risk: 1 }, { ...RIVALS.mika, risk: 0 }, { ...RIVALS.bram, risk: 0.8 }, { ...RIVALS.sasha, risk: 0.5 }]
    : [rival(RIVALS.juno), rival(RIVALS.mika), rival(RIVALS.bram)];
}

export const EVENT_NAMES: Partial<Record<EventKind, [string, string]>> = {
  race: ['Time Trial', 'Beat the clock, then beat your ghost.'],
  rivals: ['Head to Head', 'Race the pack to the bottom.'],
  power: ['Power Race', 'Ski through ? boxes, then swipe up (or press E) to fire.'],
  trick: ['Style Run', 'Score big with tricks, grinds and combos.'],
  slalom: ['Slalom', 'Weave through the flags. Misses cost 3 seconds.'],
  avalanche: ['Run For It', 'The mountain lets go. Outrun the avalanche.'],
};

/** A new event of `kind` for course `c`, with placeholder star targets (see calibrate). */
export function newEvent(c: CourseDef, kind: EventKind): EventDef {
  let n = c.events.length + 1;
  while (c.events.some(e => e.id === `${c.id}-${n}`)) n++;
  const [name, blurb] = EVENT_NAMES[kind] ?? ['Event', ''];
  const e: EventDef = { id: `${c.id}-${n}`, kind, name, blurb, stars: [3, 2, 1] };
  const t = c.length / 22;
  if (kind === 'race') { e.stars = [t * 1.4, t * 1.15, t * 1.05]; e.ghost = true; }
  if (kind === 'slalom') { e.stars = [t * 1.5, t * 1.25, t * 1.12]; e.slalom = { z0: 100, z1: Math.max(200, c.length - 60), spacing: 30, amp: 7, width: 8, penalty: 3 }; }
  if (kind === 'trick') e.stars = [3000, 9000, 18000];
  if (kind === 'avalanche') { e.stars = [0, 50, 90]; e.avalanche = { pace: 0.96, head: 60 }; }
  if (kind === 'rivals' || kind === 'power') e.rivals = defaultRivals(kind);
  return e;
}

// ---------- Normalizing untrusted level JSON ----------
type R = Record<string, unknown>;
const isObj = (v: unknown): v is R => !!v && typeof v === 'object' && !Array.isArray(v);
const num = (v: unknown, d: number, lo = -1e6, hi = 1e6): number => (typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : d);
const optNum = (v: unknown, lo: number, hi: number): number | undefined => (typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : undefined);
const str = (v: unknown, d: string, max = 80): string => (typeof v === 'string' ? v.slice(0, max) : d);
const arr = <T>(v: unknown, f: (x: unknown) => T | null, max = 400): T[] => (Array.isArray(v) ? v.slice(0, max).map(f).filter((x): x is T => x !== null) : []);
const pick = <T extends string>(v: unknown, opts: readonly T[], d: T): T => (opts.includes(v as T) ? (v as T) : d);
const side = (v: unknown): 1 | -1 => (v === -1 ? -1 : 1);
const tuple3 = (x: unknown, lo: number[], hi: number[]): [number, number, number] | null =>
  Array.isArray(x) && x.length >= 3 ? [num(x[0], 0, lo[0], hi[0]), num(x[1], 0, lo[1], hi[1]), num(x[2], 0, lo[2], hi[2])] : null;

/**
 * Turn anything that looks like a level into a CourseDef the world can safely build: every number
 * finite and clamped to a sane range, unknown entries dropped. `base` fills whatever is missing.
 */
export function normalize(raw: unknown, base?: CourseDef): CourseDef {
  const d = isObj(raw) ? raw : {};
  const b = base ?? starter(str(d.id, 'x-level'));
  const L = num(d.length, b.length, 300, 5000);
  const X = 120, Z0 = -150, Z1 = L + 200;
  const lx = (v: unknown, dflt = 0) => num(v, dflt, -X, X);
  const z = (v: unknown, dflt = 0) => num(v, dflt, Z0, Z1);
  const themeName = typeof d.theme === 'string' && d.theme in THEMES ? d.theme : themeKey(b.theme);
  const id = str(d.id, b.id, 40).replace(/[^a-z0-9-]/gi, '') || b.id;

  const pickup = (x: unknown): PickupSpec | null => {
    if (!isObj(x)) return null;
    if (x.kind === 'line') return { kind: 'line', lx0: lx(x.lx0), z0: z(x.z0), lx1: lx(x.lx1), z1: z(x.z1), n: Math.round(num(x.n, 4, 1, 40)), h: optNum(x.h, 0, 8) };
    if (x.kind === 'arc') return { kind: 'arc', lx: lx(x.lx), z0: z(x.z0), z1: z(x.z1), n: Math.round(num(x.n, 4, 1, 20)), peak: num(x.peak, 3, 0, 15), base: x.base === 'ground' ? 'ground' : 'lip' };
    if (x.kind === 'point') return { kind: 'point', lx: lx(x.lx), z: z(x.z), h: optNum(x.h, 0, 8) };
    if (x.kind === 'rails') return { kind: 'rails' };
    return null;
  };
  const feature = (x: unknown): TerrainFeature | null => {
    if (!isObj(x)) return null;
    switch (x.kind) {
      case 'gully': return { kind: 'gully', lx: lx(x.lx), z0: z(x.z0), z1: z(x.z1), w: num(x.w, 8, 2, 30), d: num(x.d, 2, 0.2, 8) };
      case 'cliff': return { kind: 'cliff', z: z(x.z), lx0: lx(x.lx0), lx1: lx(x.lx1), drop: num(x.drop, 4, 0.5, 12), run: optNum(x.run, 5, 200) };
      case 'rollers': return { kind: 'rollers', z0: z(x.z0), z1: z(x.z1), spacing: num(x.spacing, 16, 6, 40), amp: num(x.amp, 1.2, 0.2, 3), halfW: num(x.halfW, 18, 4, 40) };
      case 'mound': return { kind: 'mound', lx: lx(x.lx), z: z(x.z), r: num(x.r, 8, 2, 40), h: num(x.h, 2, -6, 10), rz: optNum(x.rz, 2, 60) };
      case 'lake': return { kind: 'lake', lx: lx(x.lx), z: z(x.z), r: num(x.r, 20, 5, 60) };
      case 'pad': return { kind: 'pad', lx: lx(x.lx), z: z(x.z), r: num(x.r, 24, 5, 60), edge: num(x.edge, 16, 2, 40) };
      case 'ice': return { kind: 'ice', lx: lx(x.lx), z: z(x.z), r: num(x.r, 8, 2, 30), rz: optNum(x.rz, 2, 90) };
      case 'fork': {
        const z0 = z(x.z0, 300);
        return {
          kind: 'fork', z0, z1: num(x.z1, z0 + 200, z0 + 120, z0 + 500), split: num(x.split, 18, 10, 30), chute: side(x.chute),
          chuteSplit: optNum(x.chuteSplit, 5, 30), ridge: optNum(x.ridge, 2, 10), laneW: optNum(x.laneW, 6, 20), chuteW: optNum(x.chuteW, 4, 14),
          prize: x.prize === 'chest' ? 'chest' : x.prize === 'gate' ? 'gate' : undefined,
        };
      }
      case 'berm': return { kind: 'berm', z0: z(x.z0), z1: z(x.z1), side: side(x.side), h: num(x.h, 3.5, 0.5, 7), w: optNum(x.w, 4, 16) };
      case 'luge': return { kind: 'luge', z0: z(x.z0), z1: z(x.z1), w: num(x.w, 7.5, 3, 20), d: num(x.d, 3, 0.5, 8) };
      case 'crevasse': {
        const bridges = arr(x.bridges, v => (Array.isArray(v) && v.length >= 2 ? [lx(v[0]), num(v[1], 2, 0.5, 12)] as [number, number] : null), 6);
        return { kind: 'crevasse', z: z(x.z), w: num(x.w, 8, 2, 16), d: num(x.d, 6, 1, 20), lx0: lx(x.lx0, -40), lx1: lx(x.lx1, 40), bridges: bridges.length ? bridges : undefined, ...(x.lava === true ? { lava: true } : {}) };
      }
      case 'tunnel': return { kind: 'tunnel', z0: z(x.z0), z1: z(x.z1), w: num(x.w, 10, 5, 24), h: num(x.h, 9, 4, 20), ice: typeof x.ice === 'boolean' ? x.ice : undefined };
      default: return null;
    }
  };
  const kicker = (x: unknown): KickerDef | null => isObj(x) ? { lx: lx(x.lx), z: z(x.z), h: num(x.h, 2, 0.5, 5), hw: optNum(x.hw, 1.5, 7), len: optNum(x.len, 4, 20) } : null;
  const rail = (x: unknown): RailDef | null => isObj(x) ? { lx: lx(x.lx), z: z(x.z), len: num(x.len, 12, 3, 60), h: num(x.h, 0.6, 0.2, 2), kind: pick(x.kind, ['rail', 'box', 'log'] as const, 'rail') } : null;
  const boost = (x: unknown): BoostDef | null => isObj(x) ? { lx: lx(x.lx), z: z(x.z), w: optNum(x.w, 2, 10) } : null;
  const mover = (x: unknown): MoverDef | null => isObj(x) ? {
    kind: pick(x.kind, ['snowcat', 'boulder', 'ghost'] as const, 'snowcat'), lx0: lx(x.lx0, -15), lx1: lx(x.lx1, 15), z0: z(x.z0, 300),
    z1: optNum(x.z1, Z0, Z1), period: optNum(x.period, 3, 60), phase: optNum(x.phase, 0, 1),
  } : null;
  const prop = (x: unknown): PropDef | null => {
    if (!isObj(x)) return null;
    const col = (v: unknown, dflt: string) => (typeof v === 'string' && /^#[0-9a-f]{3,8}$/i.test(v) ? v : dflt);
    switch (x.kind) {
      case 'hut': return { kind: 'hut', lx: lx(x.lx), z: z(x.z), s: optNum(x.s, 0.3, 4), ry: optNum(x.ry, -7, 7), roof: optNum(x.roof, 0, 0xffffff), sign: typeof x.sign === 'string' ? x.sign.slice(0, 24) : undefined };
      case 'bunting': return { kind: 'bunting', z: z(x.z), span: optNum(x.span, 5, 120), h: optNum(x.h, 2, 20) };
      case 'lanterns': return { kind: 'lanterns', z0: z(x.z0), z1: z(x.z1), every: num(x.every, 14, 4, 80), lx: lx(x.lx) };
      case 'sign': return { kind: 'sign', lx: lx(x.lx), z: z(x.z), text: str(x.text, 'SIGN', 24), bg: col(x.bg, '#1b2440'), fg: typeof x.fg === 'string' ? col(x.fg, '#ffffff') : undefined, w: optNum(x.w, 1, 10), h: optNum(x.h, 0.5, 4), ry: optNum(x.ry, -7, 7) };
      case 'arch': return { kind: 'arch', z: z(x.z), text: str(x.text, '', 24), color: col(x.color, '#2f6fe4'), span: optNum(x.span, 10, 80) };
      case 'penguins': return { kind: 'penguins', lx: lx(x.lx), z: z(x.z), r: num(x.r, 6, 2, 20), n: Math.round(num(x.n, 4, 1, 12)) };
      case 'crowd': return { kind: 'crowd', z0: z(x.z0), n: Math.round(num(x.n, 10, 1, 40)) };
      case 'bridge': return { kind: 'bridge', lx: lx(x.lx), z: z(x.z), len: num(x.len, 20, 4, 80), h: num(x.h, 6, 2, 20), text: typeof x.text === 'string' ? x.text.slice(0, 24) : undefined };
      case 'snowman': return { kind: 'snowman', lx: lx(x.lx), z: z(x.z) };
      case 'chairlift': return { kind: 'chairlift', lx: lx(x.lx), z0: z(x.z0), z1: z(x.z1) };
      default: return null;
    }
  };
  const box4 = (x: unknown) => isObj(x) ? { z0: z(x.z0), z1: z(x.z1), lx0: lx(x.lx0), lx1: lx(x.lx1) } : null;
  const gap = (x: unknown, i: number): GapDef | null => {
    if (!isObj(x)) return null;
    const to = box4(x.to);
    if (!to) return null;
    return { id: str(x.id, `${id}-gap${i}`, 40), name: str(x.name, 'GAP', 24), pts: Math.round(num(x.pts, 500, 0, 5000)), kind: x.kind === 'pass' ? 'pass' : 'air', minAir: optNum(x.minAir, 0, 5), from: box4(x.from) ?? undefined, to };
  };
  const rivalDef = (x: unknown): RivalDef | null => isObj(x) ? {
    name: str(x.name, 'Rival', 16), jacket: num(x.jacket, 0xe8473c, 0, 0xffffff), hat: str(x.hat, 'bobble', 16), skill: num(x.skill, 0.9, 0, 1),
    ski: typeof x.ski === 'string' && SKIS.some(k => k.id === x.ski) ? x.ski : 'rental', line: num(x.line, 0, -1, 1), yeti: x.yeti === true ? true : undefined, risk: optNum(x.risk, 0, 1),
  } : null;
  const kinds: EventKind[] = ['tutorial', 'race', 'rivals', 'slalom', 'trick', 'collect', 'avalanche', 'power'];
  const event = (x: unknown, i: number): EventDef | null => {
    if (!isObj(x) || !kinds.includes(x.kind as EventKind)) return null;
    const kind = x.kind as EventKind, st = Array.isArray(x.stars) ? x.stars : [];
    const e: EventDef = {
      id: str(x.id, `${id}-${i + 1}`, 48), kind, name: str(x.name, 'Event', 32), blurb: str(x.blurb, '', 200),
      stars: [num(st[0], 1, -1e5, 1e6), num(st[1], 2, -1e5, 1e6), num(st[2], 3, -1e5, 1e6)],
    };
    if (x.ghost === true) e.ghost = true;
    if (Array.isArray(x.rivals)) e.rivals = arr(x.rivals, rivalDef, 7);
    if ((kind === 'rivals' || kind === 'power') && (e.rivals?.length ?? 0) < 1) e.rivals = defaultRivals(kind);
    if (isObj(x.slalom)) {
      const s = x.slalom;
      e.slalom = { z0: z(s.z0, 100), z1: z(s.z1, L - 60), spacing: num(s.spacing, 30, 12, 80), amp: num(s.amp, 7, 0, 20), width: optNum(s.width, 4, 16), penalty: optNum(s.penalty, 0, 10) };
    } else if (kind === 'slalom') e.slalom = { z0: 100, z1: Math.max(200, L - 60), spacing: 30, amp: 7, width: 8, penalty: 3 };
    if (Array.isArray(x.pickups)) e.pickups = arr(x.pickups, pickup, 60);
    if (kind === 'collect' && !e.pickups?.length) return null;
    if (isObj(x.avalanche)) e.avalanche = { pace: num(x.avalanche.pace, 0.96, 0.8, 1.1), head: num(x.avalanche.head, 60, 20, 200) };
    else if (kind === 'avalanche') e.avalanche = { pace: 0.96, head: 60 };
    if (Array.isArray(x.boxes)) e.boxes = arr(x.boxes, v => (typeof v === 'number' && Number.isFinite(v) ? Math.min(L - 40, Math.max(40, v)) : null), 20);
    return e;
  };
  const zone = (x: unknown): ZoneDef | null => isObj(x) ? {
    z: z(x.z), name: str(x.name, 'Zone', 28), whiteout: x.whiteout === true ? true : undefined, trees: optNum(x.trees, 0, 3), snow: optNum(x.snow, 0, 1), open: optNum(x.open, 0, 1),
    avalanche: isObj(x.avalanche) ? { pace: num(x.avalanche.pace, 0.97, 0.8, 1.1), head: num(x.avalanche.head, 70, 20, 200) } : undefined,
  } : null;

  const path = arr(d.path, x => (Array.isArray(x) && x.length >= 2 ? [num(x[0], 0, Z0, Z1), num(x[1], 0, -400, 400)] as [number, number] : null), 80);
  const center = arr(d.center, x => tuple3(x, [-80, 0.0005, -10], [80, 0.08, 10]), 4);
  const slopes = arr(d.slopes, x => (Array.isArray(x) && x.length >= 2 ? [num(x[0], 0, -300, L + 400), num(x[1], 0.2, -0.2, 0.9)] as [number, number] : null), 40)
    .sort((a, c) => a[0] - c[0]);
  const tr = isObj(d.trees) ? d.trees : {};
  const wall = isObj(d.wall) ? d.wall : {};
  const sec = isObj(d.secret) ? d.secret : {};
  const events = arr(d.events, (x) => x, 12).map((x, i) => event(x, i)).filter((x): x is EventDef => !!x);
  const seenIds = new Set<string>();
  events.forEach((e, i) => {
    // A custom level's stars must never count towards the career, so its event ids carry its prefix.
    if (isCustomId(id) && !e.id.startsWith(id + '-')) e.id = `${id}-${i + 1}`;
    while (seenIds.has(e.id)) e.id += 'x';
    seenIds.add(e.id);
  });

  return {
    id, name: str(d.name, b.name, 40) || 'Untitled', tagline: str(d.tagline, b.tagline, 90),
    unlock: Math.round(num(d.unlock, b.unlock, 0, 999)), seed: Math.round(num(d.seed, b.seed, 0, 1e6)),
    theme: THEMES[themeName as keyof typeof THEMES], length: L,
    center: center.length ? center : clone(b.center),
    ...(path.length >= 2 ? { path } : {}),
    slopes: slopes.length >= 2 ? slopes : clone(b.slopes),
    marker: num(d.marker, b.marker, 0, 0xffffff), pisteW: num(d.pisteW, b.pisteW, 10, 45),
    wall: { w: num(wall.w, b.wall.w, 20, 120), amp: num(wall.amp, b.wall.amp, 0, 30), freq: num(wall.freq, b.wall.freq, 0, 0.1), h: optNum(wall.h, 0, 3) },
    bumps: num(d.bumps, b.bumps, 0, 3),
    features: arr(d.features, feature), kickers: arr(d.kickers, kicker), rails: arr(d.rails, rail),
    trees: {
      density: num(tr.density, b.trees.density, 0, 3), startZ: optNum(tr.startZ, -100, L), glade: optNum(tr.glade, 0, 1),
      islands: arr(tr.islands, x => tuple3(x, [-X, Z0, 1], [X, Z1, 20])),
    },
    rocks: arr(d.rocks, x => tuple3(x, [-X, Z0, 0.4], [X, Z1, 6])),
    props: arr(d.props, prop, 200), gaps: arr(d.gaps, x => x, 30).map(gap).filter((x): x is GapDef => !!x),
    flakes: arr(d.flakes, pickup, 60),
    secret: { lx: lx(sec.lx, b.secret.lx), z: z(sec.z, b.secret.z) },
    events, alt: optNum(d.alt, 0, 9000),
    zones: arr(d.zones, zone, 20).sort((a, c) => a.z - c.z),
    boosts: arr(d.boosts, boost, 60), movers: arr(d.movers, mover, 20), coins: arr(d.coins, pickup, 60),
    ...(d.floating === true ? { floating: true } : {}),
  };
}

const storage = (() => { try { return typeof window !== 'undefined' ? window.localStorage : null; } catch { return null; } })();
/** The registry the game uses. */
export const levels = new Levels(storage);
