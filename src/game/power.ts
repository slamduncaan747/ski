import { clamp, lerp, makeRng, wrapAngle } from '../core/math';
import type { Skier } from '../sim/skier';
import type { EventDef } from '../world/types';
import type { World } from '../world/world';

/**
 * Power races: rows of ? boxes down the run hand out power-ups, and every racer (you and the rivals)
 * can fire them. The further back you are, the better the roll, so races stay close to the line.
 * Pure game logic like Run: no rendering, deterministic for a given seed.
 */
export type ItemKind = 'rocket' | 'rockets' | 'snowball' | 'slick' | 'shield' | 'bomb';

export const ITEMS: Record<ItemKind, { icon: string; name: string; uses: number; tip: string }> = {
  rocket: { icon: '🚀', name: 'Rocket', uses: 1, tip: 'A burst of speed past your top end' },
  rockets: { icon: '🚀', name: 'Triple rocket', uses: 3, tip: 'Three bursts' },
  snowball: { icon: '☃️', name: 'Snowball', uses: 1, tip: 'Homes in on the racer ahead' },
  slick: { icon: '🧊', name: 'Ice slick', uses: 1, tip: 'Dropped behind you: anyone who skis over it spins out' },
  shield: { icon: '🛡️', name: 'Shield', uses: 1, tip: 'Blocks one hit and bounces you off trees' },
  bomb: { icon: '💣', name: 'Avalanche bomb', uses: 1, tip: 'Buries whoever is leading' },
};
export const ITEM_KINDS = Object.keys(ITEMS) as ItemKind[];

/** Seconds of the item roulette before a power-up can be used. */
export const ROLL_TIME = 0.9;
const BOX_COOL = 2.5;
const SLICK_LIFE = 30;

/** Weighted item roll: the further back you are (f: 0 leader .. 1 last), the stronger the item. */
export function rollItem(f: number, rnd: () => number): ItemKind {
  const w: [ItemKind, number][] = [
    ['rocket', 2 + 2.5 * f], ['rockets', 0.15 + 2.6 * f * f], ['snowball', 3 - 0.8 * f], ['slick', 3.2 - 2.8 * f],
    ['shield', 2.2 - 1.2 * f], ['bomb', f > 0.55 ? (f - 0.55) * 5 : 0],
  ];
  const tot = w.reduce((a, [, v]) => a + Math.max(0, v), 0);
  let r = rnd() * tot;
  for (const [k, v] of w) { r -= Math.max(0, v); if (r <= 0) return k; }
  return 'rocket';
}

export interface ItemBox { x: number; y: number; z: number; cool: number }
export interface Shot {
  kind: 'snowball' | 'bomb';
  x: number; y: number; z: number; vx: number; vz: number;
  owner: number; target: number; t: number; life: number;
  /** Bombs: launch point, and where it will come down if it has no target. */
  x0: number; y0: number; z0: number; ex: number; ez: number;
  dead: boolean;
}
export interface Slick { x: number; y: number; z: number; r: number; t: number; owner: number; dead: boolean }
/** One racer's held power-up. */
export interface Pocket { item: ItemKind | null; uses: number; roll: number; held: number; delay: number; cool: number }

/** What happened this tick, for the run to turn into callouts, sounds and particles. */
export type PowerNote =
  | { k: 'box'; who: number; x: number; y: number; z: number }
  | { k: 'got'; who: number; item: ItemKind }
  | { k: 'use'; who: number; item: ItemKind; x: number; y: number; z: number; target: number }
  | { k: 'hit'; who: number; by: number; item: ItemKind; x: number; y: number; z: number }
  | { k: 'block'; who: number; by: number; x: number; y: number; z: number }
  | { k: 'boom'; who: number; x: number; y: number; z: number }
  | { k: 'poof'; x: number; y: number; z: number };

export interface PowerRacer { skier: Skier; finish: number | null }

export class Power {
  readonly world: World;
  readonly boxes: ItemBox[] = [];
  readonly shots: Shot[] = [];
  readonly slicks: Slick[] = [];
  readonly pockets: Pocket[] = [];
  readonly notes: PowerNote[] = [];
  /** Let the AI fire the player's items too (autopilot, calibration). */
  autoPlayer = false;
  /** Item frequency multiplier (admin): >1 refills boxes faster. */
  boxRate = 1;
  /** Per racer: power-ups fired, hits landed on others, hits taken. */
  readonly fired: number[] = [];
  readonly landed: number[] = [];
  readonly taken: number[] = [];
  private rnd: () => number;

  constructor(world: World, ev: EventDef, racers: number, seed: number) {
    this.world = world;
    this.rnd = makeRng(seed * 131 + 17);
    for (const z of world.boxRows(ev)) for (const b of world.boxSpots(z)) this.boxes.push({ x: b.x, y: world.rideY(b.x, b.z) + 1.3, z: b.z, cool: 0 });
    for (let i = 0; i < racers; i++) {
      this.pockets.push({ item: null, uses: 0, roll: 0, held: 0, delay: 0, cool: 0 });
      this.fired.push(0); this.landed.push(0); this.taken.push(0);
    }
  }

  /** Racer ids in race order, leader first, for item odds and bomb targets. */
  tick(dt: number, racers: PowerRacer[], order: number[]): void {
    const n = racers.length;
    for (const b of this.boxes) if (b.cool > 0) b.cool -= dt * this.boxRate;
    racers.forEach((r, i) => {
      const P = this.pockets[i], s = r.skier;
      if (P.roll > 0) { P.roll -= dt; if (P.roll <= 0) { P.roll = 0; this.notes.push({ k: 'got', who: i, item: P.item! }); } }
      if (P.cool > 0) P.cool -= dt;
      if (P.item && P.roll <= 0) P.held += dt;
      if (r.finish !== null) return;
      // ? boxes: ski through one with empty pockets for a roll; better items the further back you are.
      if (!P.item && s.tumble <= 0) for (const b of this.boxes) {
        if (b.cool > 0 || Math.abs(b.z - s.z) > 1.8 || Math.abs(b.x - s.x) > 2 || Math.abs(b.y - 1.3 - s.y) > 2.6) continue;
        b.cool = BOX_COOL;
        const f = n > 1 ? order.indexOf(i) / (n - 1) : 0.5;
        P.item = rollItem(f, this.rnd); P.uses = ITEMS[P.item].uses; P.roll = ROLL_TIME; P.held = 0;
        P.delay = 0.3 + this.rnd() * 1.6;
        this.notes.push({ k: 'box', who: i, x: b.x, y: b.y, z: b.z });
        break;
      }
      if (i > 0 || this.autoPlayer) this.think(i, racers, order);
    });
    this.moveShots(dt, racers);
    for (const sl of this.slicks) {
      if (sl.dead) continue;
      sl.t += dt;
      if (sl.t > SLICK_LIFE) { sl.dead = true; continue; }
      racers.forEach((r, i) => {
        const s = r.skier;
        if (sl.dead || r.finish !== null || (i === sl.owner && sl.t < 1.5) || !s.grounded) return;
        if (Math.hypot(s.x - sl.x, s.z - sl.z) > sl.r) return;
        sl.dead = true;
        this.strike(i, sl.owner, 'slick', s);
      });
    }
    // Drop spent hazards so the lists stay short.
    if (this.shots.length > 24) this.shots.splice(0, this.shots.findIndex(q => !q.dead) + 1 || this.shots.length);
  }

  /** Fire racer i's power-up. Returns false if there was nothing ready. */
  fire(i: number, racers: PowerRacer[], order: number[]): boolean {
    const P = this.pockets[i], r = racers[i], s = r?.skier;
    if (!P || !s || !P.item || P.roll > 0 || P.cool > 0 || s.tumble > 0 || r.finish !== null) return false;
    const item = P.item, fx = Math.sin(s.heading), fz = Math.cos(s.heading);
    let target = -1;
    switch (item) {
      case 'rocket': case 'rockets':
        s.rocketT = Math.max(s.rocketT, 1.8); s.boost(5);
        break;
      case 'shield':
        s.shieldT = 10;
        break;
      case 'slick': {
        const x = s.x - fx * 2.4, z = s.z - fz * 2.4;
        this.slicks.push({ x, y: this.world.heightAt(x, z), z, r: 2.3, t: 0, owner: i, dead: false });
        break;
      }
      case 'snowball': {
        target = this.ahead(i, racers, 75);
        const v = Math.max(s.speed + 18, 30);
        this.shots.push({ kind: 'snowball', x: s.x + fx * 1.6, y: s.y + 0.7, z: s.z + fz * 1.6, vx: fx * v, vz: fz * v, owner: i, target, t: 0, life: 3.6, x0: s.x, y0: s.y, z0: s.z, ex: 0, ez: 0, dead: false });
        break;
      }
      case 'bomb': {
        // Straight for the leader; if that's you, it lands on the slope ahead.
        target = order.find(k => k !== i && racers[k].finish === null) ?? -1;
        if (target >= 0 && order.indexOf(i) < order.indexOf(target)) target = -1;
        const ez = s.z + 45;
        this.shots.push({ kind: 'bomb', x: s.x, y: s.y + 1, z: s.z, vx: 0, vz: 0, owner: i, target, t: 0, life: 1.8, x0: s.x, y0: s.y + 1, z0: s.z, ex: this.world.cx(ez), ez, dead: false });
        break;
      }
    }
    P.uses--; this.fired[i]++;
    P.cool = item === 'rockets' ? 0.5 : 0.2;
    P.held = 0;
    if (P.uses <= 0) { P.item = null; P.uses = 0; }
    this.notes.push({ k: 'use', who: i, item, x: s.x, y: s.y, z: s.z, target });
    return true;
  }

  /** Nearest racer ahead of i within `range` metres and roughly in front. */
  private ahead(i: number, racers: PowerRacer[], range: number): number {
    const s = racers[i].skier;
    let best = -1, bd = range;
    racers.forEach((r, k) => {
      if (k === i || r.finish !== null) return;
      const dz = r.skier.z - s.z, dx = Math.abs(r.skier.x - s.x);
      if (dz > 1 && dz < bd && dx < 6 + dz * 0.5) { bd = dz; best = k; }
    });
    return best;
  }

  private moveShots(dt: number, racers: PowerRacer[]): void {
    const W = this.world;
    for (const q of this.shots) {
      if (q.dead) continue;
      q.t += dt;
      const tg = q.target >= 0 ? racers[q.target] : null, ts = tg && tg.finish === null ? tg.skier : null;
      if (q.kind === 'bomb') {
        // Lobbed high over the field; lands where the target is when it comes down.
        const u = Math.min(1, q.t / q.life);
        if (ts) { q.ex = ts.x; q.ez = ts.z; }
        q.x = lerp(q.x0, q.ex, u); q.z = lerp(q.z0, q.ez, u);
        q.y = lerp(q.y0, W.heightAt(q.ex, q.ez), u) + 26 * 4 * u * (1 - u);
        if (u >= 1) {
          q.dead = true;
          this.notes.push({ k: 'boom', who: q.owner, x: q.x, y: q.y, z: q.z });
          racers.forEach((r, i) => {
            if (r.finish !== null || i === q.owner) return;
            if (Math.hypot(r.skier.x - q.x, r.skier.z - q.z) < 5.5) this.strike(i, q.owner, 'bomb', r.skier);
          });
        }
        continue;
      }
      // Snowball: rolls along the snow, curving in on its target.
      const v = Math.hypot(q.vx, q.vz), a = Math.atan2(q.vx, q.vz);
      let want = a;
      if (ts && ts.z > q.z - 2) want = Math.atan2(ts.x - q.x, ts.z - q.z);
      const na = a + clamp(wrapAngle(want - a), -1.9 * dt, 1.9 * dt);
      q.vx = Math.sin(na) * v; q.vz = Math.cos(na) * v;
      q.x += q.vx * dt; q.z += q.vz * dt;
      q.y = W.rideY(q.x, q.z) + 0.6;
      if (q.t > q.life) { q.dead = true; this.notes.push({ k: 'poof', x: q.x, y: q.y, z: q.z }); continue; }
      for (const o of W.near(q.x, q.z, 2)) if (Math.hypot(o.x - q.x, o.z - q.z) < o.r + 0.5) { q.dead = true; break; }
      if (q.dead) { this.notes.push({ k: 'poof', x: q.x, y: q.y, z: q.z }); continue; }
      racers.forEach((r, i) => {
        const s = r.skier;
        if (q.dead || r.finish !== null || (i === q.owner && q.t < 0.6)) return;
        if (Math.hypot(s.x - q.x, s.z - q.z) > 1.5 || Math.abs(s.y + 0.8 - q.y) > 2.2) return;
        q.dead = true;
        this.strike(i, q.owner, 'snowball', s);
      });
    }
  }

  private strike(who: number, by: number, item: ItemKind, s: Skier): void {
    const reason = item === 'slick' ? 'Spun out!' : item === 'bomb' ? 'Avalanche bomb!' : 'Snowballed!';
    const blocked = s.shieldT > 0, landed = s.hit(reason);
    if (landed) { this.taken[who]++; if (by !== who) this.landed[by]++; this.notes.push({ k: 'hit', who, by, item, x: s.x, y: s.y, z: s.z }); }
    else if (blocked) this.notes.push({ k: 'block', who, by, x: s.x, y: s.y, z: s.z });
  }

  /** Rival (or autopilot) item use: fire when it will do the most good, with a human-ish delay. */
  private think(i: number, racers: PowerRacer[], order: number[]): void {
    const P = this.pockets[i], s = racers[i].skier;
    if (!P.item || P.roll > 0 || P.cool > 0 || s.tumble > 0 || P.held < P.delay) return;
    const rank = order.indexOf(i);
    let go = false;
    switch (P.item) {
      case 'rocket': case 'rockets':
        go = s.grounded && Math.abs(wrapAngle(s.heading - this.world.terrain.fallYaw(s.z))) < 0.4;
        break;
      case 'snowball': {
        const t = this.ahead(i, racers, 45);
        go = (t >= 0 && Math.abs(racers[t].skier.x - s.x) < 10) || P.held > 7;
        break;
      }
      case 'slick':
        go = racers.some((r, k) => k !== i && r.finish === null && s.z - r.skier.z > 2 && s.z - r.skier.z < 22 && Math.abs(r.skier.x - s.x) < 6) || P.held > 6;
        break;
      case 'shield': go = true; break;
      case 'bomb': go = rank > 0 || P.held > 6; break;
    }
    if (go) this.fire(i, racers, order);
  }

  /** Boxes racer i could ski through for a power-up (none while its pockets are full). */
  wants(i: number): { x: number; z: number }[] {
    const P = this.pockets[i];
    return P && !P.item ? this.boxes.filter(b => b.cool <= 0) : [];
  }

  /** What bots should steer around: live slicks. */
  hazards(): { x: number; z: number; r: number }[] {
    return this.slicks.filter(s => !s.dead);
  }
}
