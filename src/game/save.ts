import type { Quality } from '../render/gfx';

export interface Settings {
  master: number;
  music: number;
  sfx: number;
  cam: 'chase' | 'high';
  quality: Quality;
  shake: boolean;
  fps: boolean;
  /** Touch controls: hold the screen sides to carve (default) or the classic drag + buttons. */
  touch: 'hold' | 'buttons';
}

/** Admin console: cheats and tuning, applied to every run. */
export interface AdminSettings {
  /** Every course and event playable regardless of stars. */
  unlockAll: boolean;
  /** You never wipe out. */
  god: boolean;
  /** Your top speed multiplier. */
  speed: number;
  /** Rival top-speed multiplier. */
  rivalPace: number;
  /** Power-race ? box refill-rate multiplier. */
  itemRate: number;
  /** A bot skis for you (watch a level you are building). */
  autopilot: boolean;
}

export const defaultAdmin = (): AdminSettings => ({ unlockAll: false, god: false, speed: 1, rivalPace: 1, itemRate: 1, autopilot: false });

export interface SaveData {
  v: 2;
  coins: number;
  /** eventId -> stars earned (0..3). */
  stars: Record<string, number>;
  /** eventId -> best result in the event's own metric. */
  best: Record<string, number>;
  /** eventId -> encoded ghost of the best run (race events). */
  ghosts: Record<string, string>;
  flakes: string[];
  secrets: string[];
  gaps: string[];
  gear: { ski: string; hat: string; jacket: number };
  owned: { skis: string[]; hats: string[] };
  settings: Settings;
  stats: { runs: number; tricks: number; bestCombo: number; nearMisses: number; crashes: number; yetiBeaten: boolean };
  seenIntro: boolean;
  /** Course shown behind the menus and used by title-screen Free Ride. */
  lastCourse: string;
  /** Course-layout revision the bests and ghosts were set on; older ones are cleared on load. */
  content: number;
  admin: AdminSettings;
  /** Matchmaking rating: sets how sharp your cup rivals ride. */
  rating: number;
  /** cupId -> best final place (1 = gold trophy). */
  cups: Record<string, number>;
}

export const SAVE_KEY = 'alpine-apex-v2';
const LEGACY_KEY = 'alpine-apex-slice-v1';
/** Bump when course layouts change enough that old ghosts and best times no longer make sense. */
export const CONTENT = 2;

export function defaultSave(): SaveData {
  return {
    v: 2, coins: 0, stars: {}, best: {}, ghosts: {}, flakes: [], secrets: [], gaps: [],
    gear: { ski: 'rental', hat: 'bobble', jacket: 0 },
    owned: { skis: ['rental'], hats: ['bobble'] },
    settings: { master: 0.8, music: 0.55, sfx: 0.9, cam: 'chase', quality: 'high', shake: true, fps: false, touch: 'hold' },
    stats: { runs: 0, tricks: 0, bestCombo: 0, nearMisses: 0, crashes: 0, yetiBeaten: false },
    seenIntro: false,
    lastCourse: 'bunny',
    content: CONTENT,
    admin: defaultAdmin(),
    rating: 1000,
    cups: {},
  };
}

type Store = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

/** Load progress, migrating the single-file prototype's save (coins, hats, jacket) if that is all there is. */
export function loadSave(store: Store | null): SaveData {
  const base = defaultSave();
  if (!store) return base;
  try {
    const raw = store.getItem(SAVE_KEY);
    if (raw) {
      const d = JSON.parse(raw) as Partial<SaveData>;
      const s: SaveData = {
        ...base, ...d,
        gear: { ...base.gear, ...d.gear }, owned: { ...base.owned, ...d.owned },
        settings: { ...base.settings, ...d.settings }, stats: { ...base.stats, ...d.stats }, admin: { ...base.admin, ...d.admin },
      };
      // The old tap-to-skate scheme became hold-to-carve.
      if (s.settings.touch !== 'buttons') s.settings.touch = 'hold';
      if (typeof s.rating !== 'number' || !Number.isFinite(s.rating)) s.rating = base.rating;
      if (!s.cups || typeof s.cups !== 'object') s.cups = {};
      if ((d.content ?? 0) < CONTENT) { s.best = {}; s.ghosts = {}; s.content = CONTENT; }
      return s;
    }
    const legacy = store.getItem(LEGACY_KEY);
    if (legacy) {
      const o = JSON.parse(legacy) as { coins?: number; hats?: string[]; hat?: string; jacket?: number };
      if (typeof o.coins === 'number') base.coins = Math.max(0, Math.floor(o.coins));
      if (Array.isArray(o.hats)) base.owned.hats = [...new Set(['bobble', ...o.hats.filter(h => typeof h === 'string')])];
      if (o.hat && base.owned.hats.includes(o.hat)) base.gear.hat = o.hat;
      if (typeof o.jacket === 'number') base.gear.jacket = o.jacket;
    }
  } catch { /* corrupt save: start fresh */ }
  return base;
}

export function writeSave(store: Store | null, s: SaveData): void {
  try { store?.setItem(SAVE_KEY, JSON.stringify(s)); } catch { /* storage full or blocked */ }
}

/** Career stars. Custom levels (ids starting `x-`) keep their own stars but never count here. */
export const totalStars = (s: SaveData): number => Object.entries(s.stars).reduce((a, [id, n]) => (id.startsWith('x-') ? a : a + n), 0);

// ---------- Ghost encoding: 20 Hz samples of 8 floats, base64 Float32 ----------
export const GHOST_HZ = 20;
export const GHOST_FIELDS = 8; // x y z heading airSpin airPitch lean crouch

export function encodeGhost(samples: number[]): string {
  const f = new Float32Array(samples), b = new Uint8Array(f.buffer);
  let s = '';
  for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000));
  return btoa(s);
}

export function decodeGhost(str: string): Float32Array | null {
  try {
    const s = atob(str), b = new Uint8Array(s.length);
    for (let i = 0; i < s.length; i++) b[i] = s.charCodeAt(i);
    return new Float32Array(b.buffer);
  } catch { return null; }
}
