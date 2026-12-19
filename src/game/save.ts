import type { ClassId } from '../sim/race';

export interface CupRecord { place: number; points: number }
export interface SaveData {
  v: 1;
  char: string;
  cls: ClassId;
  rating: number;
  music: number;
  sfx: number;
  /** Best finish per class (1 = gold). */
  cups: Partial<Record<ClassId, CupRecord>>;
  /** Best time per track id, seconds. */
  best: Record<string, number>;
  tutorialSeen: boolean;
}

const KEY = 'alpine-apex-kart-v1';

export const defaults = (): SaveData => ({ v: 1, char: 'pip', cls: 'green', rating: 1000, music: 0.6, sfx: 0.9, cups: {}, best: {}, tutorialSeen: false });

export function load(): SaveData {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return defaults();
    const d = JSON.parse(raw) as Partial<SaveData>;
    return { ...defaults(), ...d, v: 1 };
  } catch { return defaults(); }
}

export function store(d: SaveData): void {
  try { localStorage.setItem(KEY, JSON.stringify(d)); } catch { /* private mode: fine */ }
}
