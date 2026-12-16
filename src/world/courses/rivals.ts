import type { RivalDef } from '../types';

export const RIVALS = {
  pip: { name: 'Pip', jacket: 0x3fb6a8, hat: 'beanie', skill: 0.55, pace: 0.9, line: -0.5 },
  juno: { name: 'Juno', jacket: 0xffc23d, hat: 'cat', skill: 0.7, pace: 0.95, line: 0.45 },
  mika: { name: 'Mika', jacket: 0x7b6cff, hat: 'party', skill: 0.8, pace: 0.98, line: 0.1 },
  bram: { name: 'Bram', jacket: 0x2f6fe4, hat: 'viking', skill: 0.9, pace: 1.0, line: -0.25 },
  sasha: { name: 'Sasha', jacket: 0xff8fc7, hat: 'crown', skill: 0.95, pace: 1.02, line: 0.3 },
  yeti: { name: 'The Yeti', jacket: 0xf6f8ff, hat: 'none', skill: 1, pace: 1.03, line: 0, yeti: true },
} satisfies Record<string, RivalDef>;

/** Rival copy with a tuned pace for a specific event. */
export const rival = (r: RivalDef, pace: number, skill = r.skill): RivalDef => ({ ...r, pace, skill });
