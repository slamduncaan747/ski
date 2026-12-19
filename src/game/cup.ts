import { CHARS } from './chars';
import type { ClassId, RacerInfo } from '../sim/race';

/** Points for 1st..6th, Mario Kart style. */
export const POINTS = [15, 12, 10, 8, 6, 4];

export interface RaceResult { id: string; place: number; time: number; points: number }

/** One cup: four races, points per racer, the grid order for the next race. */
export class Cup {
  readonly ids: string[];
  readonly points = new Map<string, number>();
  readonly results: RaceResult[][] = [];
  race = 0;

  constructor(readonly tracks: string[], readonly cls: ClassId, readonly player: string) {
    this.ids = [player, ...CHARS.map(c => c.id).filter(id => id !== player)];
    for (const id of this.ids) this.points.set(id, 0);
  }

  get done(): boolean { return this.race >= this.tracks.length; }
  get trackId(): string { return this.tracks[Math.min(this.race, this.tracks.length - 1)]; }

  /** Front to back. Race 1: the player starts at the back. Later: fewest points at the front. */
  grid(): RacerInfo[] {
    let order: string[];
    if (this.race === 0) order = [...this.ids.slice(1), this.player];
    else order = [...this.ids].sort((a, b) => (this.points.get(a)! - this.points.get(b)!) || (a === this.player ? 1 : b === this.player ? -1 : 0));
    return order.map(id => ({ id, name: CHARS.find(c => c.id === id)?.name ?? id, human: id === this.player }));
  }

  /** Record a race: `finish` lists ids in finishing order with times. */
  record(finish: { id: string; time: number }[]): RaceResult[] {
    const res = finish.map((f, i) => ({ id: f.id, place: i + 1, time: f.time, points: POINTS[i] ?? 0 }));
    for (const r of res) this.points.set(r.id, (this.points.get(r.id) ?? 0) + r.points);
    this.results.push(res);
    this.race++;
    return res;
  }

  /** Overall order, best first. Ties go to the better last-race finish. */
  standings(): { id: string; points: number }[] {
    const last = this.results[this.results.length - 1] ?? [];
    const lastPlace = (id: string) => last.find(r => r.id === id)?.place ?? 9;
    return [...this.ids].map(id => ({ id, points: this.points.get(id)! }))
      .sort((a, b) => b.points - a.points || lastPlace(a.id) - lastPlace(b.id));
  }

  playerRank(): number { return this.standings().findIndex(s => s.id === this.player) + 1; }
}

/** Rating moves with each cup: beat the class's expectation and it climbs. */
export function rateCup(rating: number, cls: ClassId, rank: number): number {
  const par = cls === 'green' ? 2.5 : cls === 'blue' ? 3.0 : 3.5;
  const weight = cls === 'green' ? 0.6 : cls === 'blue' ? 1 : 1.4;
  return Math.max(500, Math.round(rating + (par - rank) * 40 * weight));
}

/** The class that matches a rating. */
export function recommendedClass(rating: number): ClassId {
  return rating < 1080 ? 'green' : rating < 1240 ? 'blue' : 'black';
}
