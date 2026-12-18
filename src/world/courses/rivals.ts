import type { RivalDef } from '../types';

/**
 * The regulars. They race on the same physics and controls as the player: skill sets how sharp their
 * line and reactions are, and `ski` is the pair they bought from the same shop.
 */
export const RIVALS = {
  pip: { name: 'Pip', jacket: 0x3fb6a8, hat: 'beanie', skill: 0.55, ski: 'rental', line: -0.5 },
  juno: { name: 'Juno', jacket: 0xffc23d, hat: 'cat', skill: 0.7, ski: 'carver', line: 0.45 },
  mika: { name: 'Mika', jacket: 0x7b6cff, hat: 'party', skill: 0.78, ski: 'twin', line: 0.1 },
  bram: { name: 'Bram', jacket: 0x2f6fe4, hat: 'viking', skill: 0.86, ski: 'racer', line: -0.25 },
  sasha: { name: 'Sasha', jacket: 0xff8fc7, hat: 'crown', skill: 0.93, ski: 'racer', line: 0.3 },
  yeti: { name: 'The Yeti', jacket: 0xf6f8ff, hat: 'none', skill: 1, ski: 'gold', line: 0, yeti: true },
} satisfies Record<string, RivalDef>;

/** A rival tuned for one event: how sharp they ride today and, optionally, different skis. */
export const rival = (r: RivalDef, skill = r.skill, ski = r.ski): RivalDef => ({ ...r, skill, ski });
