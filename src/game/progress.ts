import { isCustomId, levels } from './levels';
import { CUPS, cupOf, type CupDef } from '../world/courses';
import type { CourseDef, EventDef } from '../world/types';
import type { RunResult } from './run';
import { encodeGhost, totalStars, type SaveData } from './save';

export interface Reward {
  coins: number;
  /** Stars added by this run (0 if it did not beat the previous best star count). */
  newStars: number;
  personalBest: boolean;
  lines: { label: string; value: string; kind?: 'tot' | 'unlock' }[];
  unlockedCourses: CourseDef[];
  unlockedHat: string | null;
}

export const COIN = { finish: 10, fail: 3, perStar: 25, perFlake: 2, secret: 50, perGap: 20, scoreDiv: 250, scoreCap: 120 } as const;

/** A cup that must be finished before this one (or this course) opens, or null if nothing stands in the way. */
export function cupLock(save: SaveData, cup: CupDef | null): CupDef | null {
  if (!cup?.requires || save.admin?.unlockAll || save.cups?.[cup.requires]) return null;
  return CUPS.find(c => c.id === cup.requires) ?? null;
}

export const isUnlocked = (save: SaveData, c: CourseDef): boolean =>
  !!save.admin?.unlockAll || isCustomId(c.id) || (totalStars(save) >= c.unlock && !cupLock(save, cupOf(c.id)));

export function better(a: number, b: number | undefined, higher: boolean): boolean {
  if (b === undefined) return true;
  return higher ? a > b : a < b;
}

/** Fold one finished run into the save: stars, bests, ghost, coins, unlocks. Mutates `save`. */
export function applyResult(save: SaveData, course: CourseDef, event: EventDef | null, r: RunResult): Reward {
  const lines: Reward['lines'] = [];
  const before = totalStars(save);
  let coins = 0;
  const S = save.stats;
  S.runs++; S.tricks += r.tricks; S.nearMisses += r.nearMisses; S.crashes += r.crashes;
  S.bestCombo = Math.max(S.bestCombo, r.bestCombo);

  const base = r.failed ? COIN.fail : COIN.finish;
  coins += base; lines.push({ label: r.failed ? 'Run attempted' : 'Run complete', value: `+${base}` });
  if (r.coins > 0) { coins += r.coins; lines.push({ label: `Coins collected ×${r.coins}`, value: `+${r.coins}` }); }
  const sc = Math.min(COIN.scoreCap, Math.floor(r.score / COIN.scoreDiv));
  if (sc > 0) { coins += sc; lines.push({ label: `Style (${r.score.toLocaleString('en-US')} pts)`, value: `+${sc}` }); }

  const newFlakes = r.flakes.filter(f => !save.flakes.includes(f));
  if (newFlakes.length) {
    save.flakes.push(...newFlakes);
    coins += newFlakes.length * COIN.perFlake;
    lines.push({ label: `Snowflakes ×${newFlakes.length}`, value: `+${newFlakes.length * COIN.perFlake}` });
  }
  if (r.secret && !save.secrets.includes(course.id)) {
    save.secrets.push(course.id); coins += COIN.secret;
    lines.push({ label: 'Golden goggles', value: `+${COIN.secret}` });
  }
  const newGaps = r.gaps.filter(g => !save.gaps.includes(`${course.id}:${g}`));
  if (newGaps.length) {
    save.gaps.push(...newGaps.map(g => `${course.id}:${g}`));
    coins += newGaps.length * COIN.perGap;
    lines.push({ label: `New gap${newGaps.length > 1 ? 's' : ''} ×${newGaps.length}`, value: `+${newGaps.length * COIN.perGap}` });
  }

  let newStars = 0, personalBest = false;
  if (event && !r.failed) {
    const prev = save.stars[event.id] ?? 0;
    if (r.stars > prev) {
      newStars = r.stars - prev; save.stars[event.id] = r.stars;
      coins += newStars * COIN.perStar;
      lines.push({ label: `New star${newStars > 1 ? 's' : ''} ×${newStars}`, value: `+${newStars * COIN.perStar}` });
    }
    if (better(r.metric, save.best[event.id], r.higherIsBetter)) {
      personalBest = save.best[event.id] !== undefined;
      save.best[event.id] = r.metric;
      if (event.ghost && r.ghost && r.ghost.length) save.ghosts[event.id] = encodeGhost(r.ghost);
    }
  }

  let unlockedHat: string | null = null;
  if (r.beatYeti && !save.owned.hats.includes('horns')) {
    save.owned.hats.push('horns'); unlockedHat = 'horns'; S.yetiBeaten = true;
    lines.push({ label: 'Beat the yeti: Yeti Horns unlocked!', value: '🏆', kind: 'unlock' });
  }

  save.coins += coins;
  const after = totalStars(save);
  const unlockedCourses = levels.list().filter(c => !isCustomId(c.id) && c.unlock > before && c.unlock <= after);
  for (const c of unlockedCourses) lines.push({ label: `${c.name} unlocked!`, value: '🔓', kind: 'unlock' });
  lines.push({ label: 'Coins', value: `+${coins}`, kind: 'tot' });
  return { coins, newStars, personalBest, lines, unlockedCourses, unlockedHat };
}

/** The next event to offer after `eventId`: the next one on the same course, else the first of the next unlocked course. */
export function nextEvent(save: SaveData, eventId: string): { course: CourseDef; event: EventDef } | null {
  const all = levels.list();
  for (let ci = 0; ci < all.length; ci++) {
    const c = all[ci], i = c.events.findIndex(e => e.id === eventId);
    if (i < 0) continue;
    if (i + 1 < c.events.length) return { course: c, event: c.events[i + 1] };
    const n = all[ci + 1];
    return n && isUnlocked(save, n) ? { course: n, event: n.events[0] } : null;
  }
  return null;
}
