import { clamp, makeRng } from '../core/math';
import { F_GAP, type Track } from '../track/track';
import { Bot } from './bot';
import { Skier, type Controls } from './skier';

export type ItemId = 'rocket' | 'snowball' | 'homing' | 'ice';
export const ITEM_NAMES: Record<ItemId, string> = { rocket: 'Rocket', snowball: 'Snowball', homing: 'Homing Snowball', ice: 'Ice Patch' };

/** Difficulty classes, named like ski runs. */
export type ClassId = 'green' | 'blue' | 'black';
export const CLASSES: Record<ClassId, { name: string; skill: [number, number]; assist: [number, number] }> = {
  green: { name: 'Green Circle', skill: [0.35, 0.6], assist: [-1.3, -0.6] },
  blue: { name: 'Blue Square', skill: [0.55, 0.85], assist: [-0.6, 0.1] },
  black: { name: 'Black Diamond', skill: [0.8, 1.0], assist: [0.0, 0.6] },
};

export interface RacerInfo { id: string; name: string; human: boolean }

export class Racer {
  readonly sk: Skier;
  bot: Bot | null = null;
  item: ItemId | null = null;
  roulette = 0;
  place = 1;
  finishT: number | null = null;
  /** Base class assist before rubber-banding. */
  baseAssist = 0;
  itemWait = 0;
  constructor(readonly info: RacerInfo, track: Track) { this.sk = new Skier(track); }
}

export interface Shot { kind: 'snowball' | 'homing'; s: number; d: number; v: number; dd: number; life: number; owner: Racer; target: Racer | null; age: number }
export interface Patch { s: number; d: number; life: number; owner: Racer }
export interface BoxState { s: number; d: number; respawn: number }

export type RaceEvent =
  | { k: 'count'; n: number } | { k: 'go' } | { k: 'rocketStart'; who: Racer; ok: boolean }
  | { k: 'pickup'; who: Racer } | { k: 'got'; who: Racer; item: ItemId } | { k: 'use'; who: Racer; item: ItemId }
  | { k: 'hit'; who: Racer; by: Racer | null; what: 'snowball' | 'homing' | 'ice' } | { k: 'finish'; who: Racer; place: number }
  | { k: 'bump'; a: Racer; b: Racer; v: number } | { k: 'zone'; name: string } | { k: 'done' };

const WEIGHTS: Record<number, Partial<Record<ItemId, number>>> = {
  1: { ice: 0.5, snowball: 0.42, rocket: 0.08 },
  2: { snowball: 0.45, ice: 0.22, rocket: 0.28, homing: 0.05 },
  3: { snowball: 0.4, ice: 0.12, rocket: 0.36, homing: 0.12 },
  4: { rocket: 0.45, snowball: 0.27, homing: 0.23, ice: 0.05 },
  5: { rocket: 0.5, homing: 0.32, snowball: 0.18 },
  6: { rocket: 0.55, homing: 0.4, snowball: 0.05 },
};

export const COUNTDOWN = 3.6;

/**
 * One race: six skiers on a track, item boxes, thrown snowballs and dropped ice, positions, the
 * countdown with its rocket start, and the finish. Pure simulation: the renderer only reads it.
 */
export class Race {
  readonly racers: Racer[] = [];
  readonly boxes: BoxState[];
  readonly shots: Shot[] = [];
  readonly patches: Patch[] = [];
  readonly events: RaceEvent[] = [];
  time = -COUNTDOWN;
  phase: 'count' | 'run' | 'done' = 'count';
  private rnd: () => number;
  private lastCount = 4;
  private hopAt = -99;
  private zoneIdx = 0;
  readonly player: Racer;
  private doneT = 0;

  /** `grid` lists racers front to back; the human is whichever has human: true. */
  constructor(readonly track: Track, grid: RacerInfo[], cls: ClassId, seed = 1) {
    this.rnd = makeRng(seed);
    const C = CLASSES[cls];
    grid.forEach((info, k) => {
      const r = new Racer(info, track);
      const row = Math.floor(k / 3), col = k % 3;
      r.sk.place(17 - row * 6, (col - 1) * 3.6 + (row % 2 ? 1.2 : -1.2), 0);
      if (!info.human) {
        const u = this.rnd();
        r.bot = new Bot(C.skill[0] + (C.skill[1] - C.skill[0]) * u, makeRng(seed * 31 + k));
        r.baseAssist = C.assist[0] + (C.assist[1] - C.assist[0]) * u;
      }
      this.racers.push(r);
    });
    this.player = this.racers.find(r => r.info.human) ?? this.racers[0];
    this.boxes = track.boxes.filter(b => track.dividerPush(b.s, b.d, 0.6) === 0).map(b => ({ s: b.s, d: b.d, respawn: 0 }));
    this.rankRacers();
  }

  step(dt: number, ctl: Controls, useItem: boolean): void {
    this.time += dt;
    const t = this.track;
    if (this.phase === 'count') {
      const n = Math.ceil(-this.time);
      if (n < this.lastCount && n >= 1) { this.lastCount = n; this.events.push({ k: 'count', n }); }
      if (ctl.hop && !this.player.sk.hopPrev) this.hopAt = this.time;
      this.player.sk.hopPrev = ctl.hop;
      if (this.time >= 0) {
        this.phase = 'run';
        this.events.push({ k: 'go' });
        for (const r of this.racers) {
          let ok: boolean | null = null;
          if (r.info.human) {
            if (this.hopAt > -0.75 && this.hopAt < -0.1) ok = true;
            else if (this.hopAt > -COUNTDOWN + 0.4 && this.hopAt <= -0.75) ok = false;
          } else if (this.rnd() < r.bot!.skill * 0.7) ok = true;
          if (ok === true) { r.sk.boost(1.3); this.events.push({ k: 'rocketStart', who: r, ok: true }); }
          if (ok === false) { r.sk.stun(0.9); this.events.push({ k: 'rocketStart', who: r, ok: false }); }
        }
      }
      return;
    }

    // Skiers.
    const lead = this.player.sk.s;
    for (const r of this.racers) {
      if (r.bot) {
        // A light rubber band on top of the class: never more than a skating push's worth.
        const gap = lead - r.sk.s;
        const band = r.finishT !== null ? 0 : gap > 0 ? Math.min(0.9, gap / 160) : -Math.min(0.8, -gap / 220);
        r.sk.assist = r.baseAssist + band;
        const c = r.bot.think(r.sk, dt);
        r.sk.step(dt, c);
        this.botItems(r, dt);
      } else {
        r.sk.step(dt, ctl);
        if (useItem) this.useItem(r);
      }
      if (r.roulette > 0) {
        r.roulette -= dt;
        if (r.roulette <= 0) { r.item = this.rollItem(r.place); this.events.push({ k: 'got', who: r, item: r.item }); }
      }
      if (r.finishT === null && r.sk.s >= t.finishS) {
        r.finishT = this.time;
        this.rankRacers();
        this.events.push({ k: 'finish', who: r, place: r.place });
      }
    }
    this.bumps();
    this.pickups(dt);
    this.moveShots(dt);
    this.rankRacers();

    const zs = t.zones;
    while (this.zoneIdx < zs.length && this.player.sk.s >= zs[this.zoneIdx].s) this.events.push({ k: 'zone', name: zs[this.zoneIdx++].name });

    if (this.phase === 'run' && this.player.finishT !== null) {
      this.doneT += dt;
      const all = this.racers.every(r => r.finishT !== null);
      if (all || this.doneT > 6) { this.finishRest(); this.phase = 'done'; this.events.push({ k: 'done' }); }
    }
  }

  /** Estimated finish for anyone still skiing when the race is called. */
  private finishRest(): void {
    for (const r of this.racers) {
      if (r.finishT !== null) continue;
      const left = this.track.finishS - r.sk.s;
      r.finishT = this.time + left / Math.max(12, r.sk.speed * 0.95);
    }
    this.rankRacers();
  }

  rankRacers(): void {
    const order = [...this.racers].sort((a, b) => {
      if (a.finishT !== null && b.finishT !== null) return a.finishT - b.finishT;
      if (a.finishT !== null) return -1;
      if (b.finishT !== null) return 1;
      return b.sk.s - a.sk.s;
    });
    order.forEach((r, i) => { r.place = i + 1; });
  }

  ordered(): Racer[] { return [...this.racers].sort((a, b) => a.place - b.place); }

  private rollItem(place: number): ItemId {
    const w = WEIGHTS[clamp(place, 1, 6)];
    const keys = Object.keys(w) as ItemId[];
    let x = this.rnd() * keys.reduce((a, k) => a + (w[k] ?? 0), 0);
    for (const k of keys) { x -= w[k] ?? 0; if (x <= 0) return k; }
    return keys[0];
  }

  private pickups(dt: number): void {
    const t = this.track;
    for (const b of this.boxes) {
      if (b.respawn > 0) { b.respawn -= dt; continue; }
      for (const r of this.racers) {
        const sk = r.sk;
        if (Math.abs(sk.s - b.s) > 1.4 || Math.abs(sk.d - b.d) > 1.5 || sk.respawnT > 0) continue;
        const p = t.point(b.s, b.d, 1);
        if (Math.abs(sk.y + 0.9 - p.y) > 2.2) continue;
        b.respawn = 2.2;
        this.events.push({ k: 'pickup', who: r });
        if (!r.item && r.roulette <= 0) { r.roulette = 1.1; r.itemWait = 0.6 + this.rnd() * 3; }
        break;
      }
    }
  }

  useItem(r: Racer): void {
    const it = r.item;
    if (!it || r.roulette > 0) return;
    r.item = null;
    const sk = r.sk;
    this.events.push({ k: 'use', who: r, item: it });
    if (it === 'rocket') sk.boost(1.5);
    else if (it === 'ice') this.patches.push({ s: sk.s - 2.5, d: sk.d, life: 30, owner: r });
    else {
      const target = it === 'homing' ? this.racers.find(o => o.place === r.place - 1) ?? null : null;
      const i = this.track.idx(sk.s);
      const lat = sk.vx * this.track.rx[i] + sk.vy * this.track.ry[i] + sk.vz * this.track.rz[i];
      this.shots.push({ kind: it, s: sk.s + 1.6, d: sk.d, v: Math.max(sk.speed + 15, 30), dd: lat * 0.6, life: it === 'homing' ? 7 : 4, owner: r, target, age: 0 });
    }
  }

  private botItems(r: Racer, dt: number): void {
    if (!r.item || r.roulette > 0) return;
    r.itemWait -= dt;
    if (r.itemWait > 0) return;
    const sk = r.sk, t = this.track, i = t.idx(sk.s);
    let go = false;
    if (r.item === 'rocket') go = Math.abs(t.kap[i]) < 0.01 && sk.boostT <= 0 && sk.grounded;
    else if (r.item === 'homing') go = r.place > 1;
    else if (r.item === 'snowball') go = this.racers.some(o => o !== r && o.sk.s - sk.s > 3 && o.sk.s - sk.s < 30 && Math.abs(o.sk.d - sk.d) < 2.5) || r.itemWait < -8;
    else if (r.item === 'ice') go = this.racers.some(o => o !== r && sk.s - o.sk.s > 2 && sk.s - o.sk.s < 18) || r.itemWait < -6;
    if (go) this.useItem(r);
  }

  private moveShots(dt: number): void {
    const t = this.track;
    for (let k = this.shots.length - 1; k >= 0; k--) {
      const b = this.shots[k];
      b.age += dt; b.life -= dt;
      if (b.target) {
        b.v = Math.max(b.v, b.target.sk.speed + 12);
        b.dd = clamp((b.target.sk.d - b.d) * 3, -10, 10);
        if (b.target.finishT !== null) b.target = null;
      }
      b.s += b.v * dt; b.d += b.dd * dt;
      const i = t.idx(b.s), hw = t.hw[i];
      if (Math.abs(b.d) > hw - 0.4 && (b.d < 0 ? t.wallL[i] : t.wallR[i])) { b.d = Math.sign(b.d) * (hw - 0.4); b.dd = -b.dd * 0.8; }
      if (t.dividerPush(b.s, b.d, 0.3) !== 0) b.life = 0;
      if (t.flags[i] & F_GAP) b.life = Math.min(b.life, 0.3);
      if (b.s > t.length - 5) b.life = 0;
      for (const r of this.racers) {
        if ((r === b.owner && b.age < 0.6) || r.sk.respawnT > 0) continue;
        if (Math.abs(r.sk.s - b.s) < 1.3 && Math.abs(r.sk.d - b.d) < 1.3 && r.sk.airT < 0.5) {
          if (r.sk.stun(1.1)) this.events.push({ k: 'hit', who: r, by: b.owner, what: b.kind });
          b.life = 0;
          break;
        }
      }
      if (b.life <= 0) this.shots.splice(k, 1);
    }
    for (let k = this.patches.length - 1; k >= 0; k--) {
      const p = this.patches[k];
      p.life -= dt;
      for (const r of this.racers) {
        if (!r.sk.grounded || (r === p.owner && p.life > 29)) continue;
        if (Math.abs(r.sk.s - p.s) < 1.2 && Math.abs(r.sk.d - p.d) < 1.4) {
          if (r.sk.stun(0.9)) this.events.push({ k: 'hit', who: r, by: p.owner, what: 'ice' });
          p.life = 0;
          break;
        }
      }
      if (p.life <= 0) this.patches.splice(k, 1);
    }
  }

  /** Skiers shoulder each other aside. */
  private bumps(): void {
    const rs = this.racers;
    for (let a = 0; a < rs.length; a++) for (let b = a + 1; b < rs.length; b++) {
      const A = rs[a].sk, B = rs[b].sk;
      if (A.respawnT > 0 || B.respawnT > 0) continue;
      const dx = B.x - A.x, dy = B.y - A.y, dz = B.z - A.z;
      const d2 = dx * dx + dy * dy + dz * dz, R = 1.15;
      if (d2 > R * R || d2 < 1e-6) continue;
      const d = Math.sqrt(d2), nx = dx / d, ny = dy / d, nz = dz / d, push = (R - d) / 2;
      A.x -= nx * push; A.y -= ny * push; A.z -= nz * push;
      B.x += nx * push; B.y += ny * push; B.z += nz * push;
      const rv = (B.vx - A.vx) * nx + (B.vy - A.vy) * ny + (B.vz - A.vz) * nz;
      if (rv < 0) {
        const j = -rv * 0.75;
        A.vx -= nx * j; A.vy -= ny * j; A.vz -= nz * j;
        B.vx += nx * j; B.vy += ny * j; B.vz += nz * j;
        if (-rv > 1.5) this.events.push({ k: 'bump', a: rs[a], b: rs[b], v: -rv });
      }
    }
  }

  /** Progress 0..1 of a racer. */
  progress(r: Racer): number { return clamp(r.sk.s / this.track.finishS, 0, 1); }
}

