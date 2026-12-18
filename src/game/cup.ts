import { CUPS, findEvent, type CupDef } from '../world/courses';
import { RIVALS } from '../world/courses/rivals';
import type { RivalDef } from '../world/types';
import { clamp, makeRng } from '../core/math';

/** Points for 1st..6th in a cup race. */
export const POINTS = [15, 12, 10, 8, 6, 4];
export const RATING0 = 1000;
const K = 48;

/** How sharp a field of rivals rides for a player of this rating (bot skill, 0..1). */
export const ratingSkill = (rating: number): number => clamp(0.35 + (rating - RATING0) / 1000, 0.3, 0.97);

/** Win and your rating climbs, finish last and it drops: K/2 either way, scaled by place. */
export const nextRating = (rating: number, place: number, n: number): number =>
  Math.max(0, Math.round(rating + K * ((n - place) / Math.max(1, n - 1) - 0.5)));

/**
 * Five regulars matched to your rating. Everyone rides your skis, so the only difference between you
 * and them is how well each of you skis and how you use your items.
 */
export function matchRivals(rating: number, ski: string, seed: number, level = 0): RivalDef[] {
  const c = ratingSkill(rating) + level, rnd = makeRng(seed * 131 + 7);
  const roster = [RIVALS.pip, RIVALS.juno, RIVALS.mika, RIVALS.bram, RIVALS.sasha];
  const spread = [-0.08, -0.04, 0, 0.04, 0.08], risk = [0.2, 0.7, 0.4, 0.8, 0.5];
  return roster.map((r, i) => ({ ...r, ski, risk: risk[i], skill: clamp(c + spread[i] + (rnd() - 0.5) * 0.03, 0.25, 0.99) }));
}

/** A cup in progress: which race is next, the field, and the points table (index 0 is you). */
export interface CupRun {
  def: CupDef;
  i: number;
  rivals: RivalDef[];
  names: string[];
  points: number[];
  /** Points each racer scored in the race just finished. */
  last: number[];
  ratingStart: number;
}

export function startCup(id: string, rating: number, ski: string, seed: number): CupRun | null {
  const def = CUPS.find(c => c.id === id);
  if (!def || !def.races.every(r => findEvent(r))) return null;
  const rivals = matchRivals(rating, ski, seed, def.level ?? 0);
  const names = ['You', ...rivals.map(r => r.name)];
  return { def, i: 0, rivals, names, points: names.map(() => 0), last: names.map(() => 0), ratingStart: rating };
}

export const cupRace = (c: CupRun) => findEvent(c.def.races[c.i])!;
export const cupDone = (c: CupRun): boolean => c.i >= c.def.races.length - 1;

/** Score a finished race from the finishing order (racer ids, winner first). */
export function scoreRace(c: CupRun, order: number[]): void {
  c.last = c.names.map(() => 0);
  order.forEach((id, k) => { const p = POINTS[k] ?? 0; c.points[id] += p; c.last[id] = p; });
}

/** The table, leader first. Ties go to whoever scored more in the latest race. */
export function cupTable(c: CupRun): { id: number; name: string; pts: number; last: number }[] {
  return c.names.map((name, id) => ({ id, name, pts: c.points[id], last: c.last[id] }))
    .sort((a, b) => b.pts - a.pts || b.last - a.last || a.id - b.id);
}

export const cupPlace = (c: CupRun): number => cupTable(c).findIndex(r => r.id === 0) + 1;
export const TROPHY = ['', '🏆', '🥈', '🥉'];
