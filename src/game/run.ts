import { SURFACE_NAMES } from '../world/themes';
import { fmtInt, fmtTime } from '../core/math';
import { Bot } from '../sim/bot';
import { kickerFlight } from '../sim/flight';
import { makeRng } from '../core/math';
import { NO_INPUT, Skier, type SimEvent, type SkiStats, type SkierInput } from '../sim/skier';
import type { CourseDef, EventDef, EventKind, RivalDef, ZoneDef } from '../world/types';
import type { Gate, Kicker, MoverPose, Pickup, World } from '../world/world';
import { Combo } from './combo';
import { skiById } from './gear';
import { referenceRun, refSpeedAt, refTimeAt, refZ } from './reference';
import { GHOST_FIELDS, GHOST_HZ } from './save';
import { ITEMS, Power } from './power';
import { Coach } from './tutorial';

export type FeedbackStyle = 'good' | 'great' | 'bad' | 'info' | 'gap' | 'combo';
export type SfxName =
  | 'pop' | 'grab' | 'land' | 'thud' | 'crash' | 'bonk' | 'gate' | 'miss' | 'cash' | 'flake' | 'token'
  | 'near' | 'carve' | 'count' | 'flow' | 'finish' | 'fail' | 'secret' | 'ice' | 'powder' | 'coin' | 'chest' | 'zone' | 'slide'
  | 'boost' | 'item' | 'fire' | 'rocket' | 'boom' | 'shield' | 'hit' | 'hurdle' | 'turbo';
export type FxType = 'land' | 'bail' | 'pickup' | 'token' | 'pop' | 'flow' | 'secret' | 'penguin' | 'respawn' | 'coin' | 'chest' | 'multi'
  | 'boom' | 'hit' | 'block' | 'box' | 'poof' | 'boost' | 'turbo1' | 'turbo2';
export type RunEvent =
  | { k: 'callout'; text: string; style: FeedbackStyle; big?: boolean }
  | { k: 'banner'; title: string; sub?: string }
  | { k: 'zone'; name: string; sub?: string }
  | { k: 'sfx'; name: SfxName; arg?: number | string | boolean }
  | { k: 'shake'; a: number }
  /** Presentation only: slow time to `scale` for `dur` seconds (near misses). */
  | { k: 'slowmo'; scale: number; dur: number }
  /** Presentation only: a white screen flash of strength `a`. */
  | { k: 'flash'; a: number }
  | { k: 'fx'; type: FxType; x: number; y: number; z: number; who: number; a?: number };

export type RunState = 'countdown' | 'running' | 'finished' | 'failed';

export interface Racer {
  id: number;
  name: string;
  skier: Skier;
  bot: Bot | null;
  def: RivalDef | null;
  finish: number | null;
  /** Previous-tick pose for render interpolation. */
  prev: { x: number; y: number; z: number; heading: number; airSpin: number; airPitch: number; lean: number };
}

/** A fork's prize, sitting in the chute: a combo-doubling gate, or (rarely) a chest of coins. */
export interface Prize { kind: 'gate' | 'chest'; x: number; y: number; z: number; w: number; got: boolean }

/** A stretch of the run where an avalanche chases you (avalanche zones). */
export interface Slide { z0: number; z1: number; t0: number; refT0: number; pace: number; head: number; done: boolean }

export interface Penguin { id: number; cx: number; cz: number; r: number; a: number; sp: number; flop: number; fa: number; x: number; z: number; met: boolean }

export interface RunResult {
  kind: EventKind | 'freeride';
  failed: boolean;
  /** Value in the event's own metric (see EventDef.stars). */
  metric: number;
  higherIsBetter: boolean;
  headline: string;
  detail: string;
  stars: number;
  time: number;
  score: number;
  place: number | null;
  goals: { label: string; done: boolean }[] | null;
  tricks: number;
  bestCombo: number;
  nearMisses: number;
  crashes: number;
  gaps: string[];
  flakes: string[];
  secret: boolean;
  penguins: number;
  /** Coins picked up during the run (fork lanes, chests). */
  coins: number;
  beatYeti: boolean;
  ghost: number[] | null;
  /** Power races: your power-ups fired, hits landed and hits taken. */
  items: { fired: number; landed: number; taken: number } | null;
}

export interface RunOpts {
  stats: SkiStats;
  ghost?: Float32Array | null;
  flakesTaken?: Set<string>;
  secretFound?: boolean;
  /** Seeds per-run variety (which forks hide a chest, item rolls). */
  seed?: number;
  /** Admin tuning. */
  tune?: RunTune;
}

/** Admin knobs that bend the rules of a run. */
export interface RunTune {
  /** The player never wipes out. */
  god?: boolean;
  /** Multiplies the speed stat of the rivals' skis (admin only: by default everyone races on the same rules). */
  rivalPace?: number;
  /** ? box refill-rate multiplier. */
  itemRate?: number;
  /** Let the AI fire the player's power-ups (autopilot, calibration). */
  autoItems?: boolean;
}

/** Something a bot should steer around this instant: a moving hazard or an ice slick. */
export interface DynObstacle { x: number; z: number; vx: number; vz: number; r: number }

const COUNTDOWN = 3.4;
/** Slipstream reach: full effect up to `full` m behind a racer, fading out by `far`, within `side` m of their line. */
export const DRAFT = { full: 6, far: 16, side: 1.8 } as const;
const pose = (s: Skier) => ({ x: s.x, y: s.y, z: s.z, heading: s.heading, airSpin: s.airSpin, airPitch: s.airPitch, lean: s.lean });

/**
 * One play of an event (or a free ride). Pure game logic: no rendering, no DOM. The App renders
 * its state and turns its RunEvents into sound, particles and callouts; tests drive it with bots.
 */
export class Run {
  readonly world: World;
  readonly course: CourseDef;
  readonly event: EventDef | null;
  readonly kind: EventKind | 'freeride';
  readonly racers: Racer[] = [];
  readonly combo = new Combo();
  readonly gates: Gate[];
  readonly tokens: Pickup[];
  readonly flakes: Pickup[];
  readonly penguins: Penguin[] = [];
  readonly coach: Coach | null;
  readonly events: RunEvent[] = [];
  state: RunState;
  clock = COUNTDOWN;
  time = 0;
  /** Wall-clock since the run was created (also ticks during countdown). */
  age = 0;
  score = 0;
  penalties = 0;
  misses = 0;
  bestCombo = 0;
  tricks = 0;
  nearMisses = 0;
  /** Mini-turbos fired and rollers pumped by the player. */
  turbos = 0; pumps = 0;
  crashes = 0;
  gapsHit: string[] = [];
  flakesGot: string[] = [];
  secretGot = false;
  secretVisible: boolean;
  avalancheZ = -Infinity;
  /** Coins along the groomed fork lanes, and the prizes in the chutes. */
  readonly coins: Pickup[];
  readonly prizes: Prize[] = [];
  coinsGot = 0;
  /** Index into course.zones of the zone the player is in (-1 before the first). */
  zone = -1;
  /** 0..1 whiteout strength, eased towards the current zone's. */
  whiteout = 0;
  /** The avalanche section in progress, if any. */
  slide: Slide | null = null;
  /** Power races: item boxes, held power-ups and everything in flight. */
  readonly power: Power | null;
  private moverNear = new Map<number, number>();
  private mpose: MoverPose = { x: 0, z: 0, vx: 0, vz: 0, heading: 0, on: true, roll: 0 };
  private dyn: DynObstacle[] = [];
  private forkSeen = new Set<number>();
  result: RunResult | null = null;
  ghostData: Float32Array | null;
  private ghostRec: number[] = [];
  private ghostAcc = 0;
  private ref: Float32Array | null = null;
  private oobT = 0;
  private stuckT = 0;
  private lastCount = 4;
  private pickupChain = 0;
  private pickupT = -9;
  /** Near misses in quick succession chain for escalating rewards. */
  nearChain = 0;
  private nearT = -9;
  coachText: string | null = null;
  finishT = 0;

  constructor(world: World, event: EventDef | null, opts: RunOpts) {
    this.world = world;
    this.course = world.def;
    this.event = event;
    this.kind = event?.kind ?? 'freeride';
    this.ghostData = event?.ghost ? opts.ghost ?? null : null;
    this.state = this.kind === 'freeride' ? 'running' : 'countdown';
    if (this.kind === 'freeride') this.clock = 0;
    this.gates = event ? world.makeGates(event) : [];
    const flight = (k: Kicker) => kickerFlight(world, k, refSpeedAt(referenceRun(world), k.z - k.len / 2) * 0.95);
    this.tokens = event?.pickups ? world.resolvePickups(event.pickups, event.id, flight) : [];
    const taken = opts.flakesTaken ?? new Set<string>();
    this.flakes = this.kind === 'freeride' ? world.resolvePickups(this.course.flakes, this.course.id, flight).map(p => ({ ...p, got: taken.has(p.key) })) : [];
    this.secretVisible = this.kind === 'freeride' && !opts.secretFound;
    // Forks: steady coins down the groomed lane, a prize hidden in the chute.
    const rnd = makeRng((opts.seed ?? 0) * 977 + 13), T0 = world.terrain;
    this.coins = this.kind === 'tutorial' ? [] : [...world.forkCoins(this.course.id), ...world.resolvePickups(this.course.coins ?? [], this.course.id + ':trail', flight)];
    T0.forks.forEach((f, i) => {
      const kind = f.prize ?? (rnd() < 0.34 ? 'chest' : 'gate'), z = (f.z0 + f.z1) / 2 + 12, x = T0.cx(z) + (T0.forkAt(z)?.chute ?? 0);
      this.prizes.push({ kind, x, y: world.heightAt(x, z), z, w: (f.chuteW ?? 5) + 1, got: false });
      void i;
    });
    this.coach = this.kind === 'tutorial' ? new Coach() : null;

    const T = world.terrain, tune = opts.tune ?? {};
    const player = new Skier(world, opts.stats);
    player.god = !!tune.god;
    this.racers.push({ id: 0, name: 'You', skier: player, bot: null, def: null, finish: null, prev: pose(player) });
    const rivals = event?.rivals ?? [];
    const lanes = [-4.5, 4.5, -9, 9, -13.5];
    const others = () => this.skiers;
    rivals.forEach((def, i) => {
      // Rivals ride real skis from the shop and steer with thumbs, like you: no hidden speed multipliers.
      const ski = skiById(def.ski ?? 'rental');
      const sk = new Skier(world, { speed: ski.speed * (tune.rivalPace ?? 1), turn: ski.turn, pop: ski.pop, spin: ski.spin });
      const bot = new Bot(world, { skill: def.skill, line: def.line, tricks: false, seed: i + 5, risk: def.risk ?? (i % 2 ? 0.7 : 0.2), dyn: () => this.dynamic(), seek: () => this.power?.wants(i + 1) ?? [], others });
      const lx = lanes[i], z = -2.5;
      sk.reset(T.cx(z) + lx, z, T.fallYaw(z));
      this.racers.push({ id: i + 1, name: def.name, skier: sk, bot, def, finish: null, prev: pose(sk) });
    });
    const z0 = this.kind === 'freeride' ? -2 : -1;
    player.reset(T.cx(z0), z0, T.fallYaw(z0), this.kind === 'freeride' ? 4 : 0);
    player.predict = true;
    for (const r of this.racers) { r.skier.locked = this.state === 'countdown'; r.prev = pose(r.skier); }

    for (const p of this.course.props) if (p.kind === 'penguins') for (let i = 0; i < p.n; i++) {
      this.penguins.push({ id: i, cx: T.cx(p.z) + p.lx, cz: p.z, r: p.r * (0.45 + (i / p.n) * 0.55), a: i * 2.1, sp: 0.25 + i * 0.06, flop: 0, fa: 0, x: 0, z: 0, met: false });
    }
    this.power = this.kind === 'power' && event ? new Power(world, event, this.racers.length, opts.seed ?? 0) : null;
    if (this.power) { this.power.autoPlayer = !!tune.autoItems; this.power.boxRate = tune.itemRate ?? 1; }
    if (this.kind === 'avalanche') { this.ref = referenceRun(world); this.avalancheZ = -event!.avalanche!.head; }
    else if (this.course.zones?.some(z => z.avalanche)) this.ref = referenceRun(world);
  }

  get player(): Skier { return this.racers[0].skier; }
  /** Altitude of the player in metres, for the HUD. */
  get altitude(): number { return (this.course.alt ?? 2000) + this.player.y; }
  get zoneDef(): ZoneDef | null { return this.course.zones?.[this.zone] ?? null; }
  /** An avalanche is on screen: the event's own, or a zone's. */
  get avalancheLive(): boolean { return this.kind === 'avalanche' || (!!this.slide && !this.slide.done); }
  get done(): boolean { return this.state === 'finished' || this.state === 'failed'; }
  get raceTime(): number { return this.time + this.penalties; }
  /** The player is riding in someone's slipstream (for the callouts). */
  private drafting = false;
  /** Every racer's skier, player first. */
  get skiers(): Skier[] { return this.racers.map(r => r.skier); }
  /** Placed racers count: races with rivals rank you. */
  get ranked(): boolean { return this.kind === 'rivals' || this.kind === 'power'; }

  /** Moving hazards and slicks right now, for bots to steer around. */
  dynamic(): DynObstacle[] {
    const W = this.world, out = this.dyn;
    out.length = 0;
    for (const m of W.movers) {
      const p = W.moverAt(m, this.age, this.mpose);
      if (p.on) out.push({ x: p.x, z: p.z, vx: p.vx, vz: p.vz, r: m.r });
    }
    if (this.power) for (const h of this.power.hazards()) out.push({ x: h.x, z: h.z, vx: 0, vz: 0, r: h.r });
    return out;
  }

  /** Race order as racer ids, leader first. */
  order(): number[] { return this.standings().map(r => r.id); }

  /** The player fires their power-up (swipe up, the item button, E). */
  useItem(): boolean {
    if (!this.power || this.state !== 'running') return false;
    const ok = this.power.fire(0, this.racers, this.order());
    if (ok) this.powerNotes();
    return ok;
  }

  private emit(e: RunEvent): void { this.events.push(e); }
  private say(text: string, style: FeedbackStyle, big = false): void { this.emit({ k: 'callout', text, style, big }); }
  private sfx(name: SfxName, arg?: number | string | boolean): void { this.emit({ k: 'sfx', name, arg }); }

  /** Live ranking: finished racers by time, then by distance. */
  standings(): Racer[] {
    return [...this.racers].sort((a, b) => (a.finish ?? 1e9) - (b.finish ?? 1e9) || b.skier.z - a.skier.z);
  }
  place(): number { return this.standings().indexOf(this.racers[0]) + 1; }

  /** Ghost sample at the current race time, or null. */
  ghostAt(t: number): number[] | null {
    const g = this.ghostData;
    if (!g || !g.length) return null;
    const n = g.length / GHOST_FIELDS, f = Math.min(t * GHOST_HZ, n - 1.001), i = Math.max(0, Math.floor(f)), u = f - i;
    const out: number[] = [];
    for (let k = 0; k < GHOST_FIELDS; k++) {
      const a = g[i * GHOST_FIELDS + k], b = g[Math.min(n - 1, i + 1) * GHOST_FIELDS + k];
      out.push(k === 3 ? a + Math.atan2(Math.sin(b - a), Math.cos(b - a)) * u : a + (b - a) * u);
    }
    return out;
  }

  /** Put the player back on the last safe spot (manual reset or out of bounds). */
  respawn(): void {
    const p = this.player, s = p.safe;
    if (this.done) return;
    p.reset(s.x, s.z, this.world.terrain.fallYaw(s.z), 6);
    p.invuln = 1;
    this.combo.drop();
    this.oobT = 0; this.stuckT = 0;
    this.emit({ k: 'fx', type: 'respawn', x: p.x, y: p.y, z: p.z, who: 0 });
  }

  tick(dt: number, input: SkierInput): void {
    this.age += dt;
    if (this.state === 'countdown') {
      this.clock -= dt;
      const n = Math.ceil(this.clock);
      if (n !== this.lastCount && n <= 3 && n >= 1) { this.lastCount = n; this.emit({ k: 'banner', title: String(n), sub: n === 3 && this.racers.length > 1 ? 'Crouch now · let go on GO for a rocket start' : undefined }); this.sfx('count', false); }
      if (this.clock <= 0) {
        this.state = 'running'; this.clock = 0;
        this.emit({ k: 'banner', title: 'GO!' }); this.sfx('count', true);
        // Everyone pushes out of the gate; a crouch let go right on GO rockets out.
        for (const r of this.racers) r.skier.launch();
      }
      for (const r of this.racers) r.skier.goIn = this.clock;
    } else if (this.state === 'running') this.time += dt;

    const L = this.course.length;
    this.slipstream();
    for (const r of this.racers) {
      r.prev = pose(r.skier);
      let inp: SkierInput;
      if (r.bot) inp = r.finish !== null ? { ...NO_INPUT, down: true } : r.bot.think(r.skier, dt);
      else inp = this.done ? { ...NO_INPUT, down: true, steer: 0 } : input;
      r.skier.tick(dt, inp);
    }
    this.handlePlayerEvents();
    for (const r of this.racers.slice(1)) r.skier.events.length = 0;
    this.collideRacers();
    if (this.world.movers.length) this.moverTick();
    if (this.power && this.state === 'running') { this.power.tick(dt, this.racers, this.order()); this.powerNotes(); }

    if (this.state === 'running') {
      for (const r of this.racers) if (r.def) {
        if (r.finish === null && r.skier.z >= L) {
          r.finish = this.time;
          if (this.racers[0].finish === null) this.say(`${r.name} finished`, 'info');
        }
      }
      this.modeTick(dt);
      const banked = this.combo.tick(dt, !this.player.grounded || this.player.tumble > 0);
      if (banked) this.bank(banked);
      this.guardrails(dt);
      this.recordGhost(dt);
      if (this.player.z >= L && !this.done) this.finish();
    } else if (this.done) this.finishT += dt;
    this.penguinTick(dt);
  }

  private bank(total: number): void {
    this.score += total;
    this.bestCombo = Math.max(this.bestCombo, total);
    if (this.coach) this.coach.bestCombo = this.bestCombo;
    if (total >= 400) { this.say('+' + fmtInt(total), 'combo', total >= 3000); this.sfx('cash'); }
  }

  private handlePlayerEvents(): void {
    const p = this.player, C = this.combo;
    for (const e of p.events) {
      this.coach?.onEvent(e, p.tuck > 0.5);
      this.onSim(e, p, C);
    }
    p.events.length = 0;
  }

  private onSim(e: SimEvent, p: Skier, C: Combo): void {
    switch (e.t) {
      case 'takeoff':
        if (e.perfect) this.say('Perfect pop!', 'good');
        this.sfx('pop', e.perfect);
        this.emit({ k: 'fx', type: 'pop', x: p.x, y: p.y, z: p.z, who: 0 });
        break;
      case 'grab': this.sfx('grab'); break;
      case 'land': {
        this.emit({ k: 'fx', type: 'land', x: p.x, y: p.y, z: p.z, who: 0, a: e.impact });
        if (e.impact > 13) this.emit({ k: 'shake', a: Math.min(0.7, (e.impact - 13) * 0.05) });
        if (e.trick) {
          const mul = e.quality === 'perfect' ? 1.25 : e.quality === 'sketchy' ? 0.5 : 1, rot = e.trick.rot;
          // Greed pays: every full rotation lifts the combo multiplier on top of the trick itself.
          C.add(e.trick.name, e.trick.pts * mul, 1 + rot);
          this.tricks++;
          const bonus = rot ? `  +${rot + 1}×` : '';
          if (e.quality === 'perfect') this.say('PERFECT · ' + e.trick.name + bonus, 'great', rot >= 2);
          else if (e.quality === 'clean') this.say(e.trick.name + bonus, 'good', rot >= 2);
          else this.say('Sketchy ' + e.trick.name + bonus, 'bad');
          this.sfx('land', e.quality);
        } else {
          C.extend(1.2);
          if (e.impact > 8) this.sfx('thud');
        }
        if (e.revert) C.add('Revert', 100, false);
        break;
      }
      case 'bail':
        if (C.active) this.say(e.over ? `Combo lost · ${fmtInt(C.total)}` : 'Combo lost', 'bad');
        C.drop();
        this.nearChain = 0;
        this.say(e.over ? 'OVER-ROTATED!' : e.reason, 'bad', true);
        this.sfx('crash'); this.emit({ k: 'shake', a: 1 }); this.crashes++;
        this.emit({ k: 'fx', type: 'bail', x: p.x, y: p.y, z: p.z, who: 0 });
        break;
      case 'hit':
        // Items stumble you: the combo goes, the callout and the hit fx come from the power note.
        if (C.active) this.say('Combo lost', 'bad');
        C.drop(); this.nearChain = 0;
        this.sfx('crash'); this.emit({ k: 'shake', a: 0.6 });
        break;
      case 'grindStart':
        this.say(e.kind === 'box' ? 'Box slide' : e.kind === 'log' ? 'Log slide' : 'Rail grind', 'info');
        this.sfx('grab');
        break;
      case 'grindEnd':
        C.add(e.trick.name, e.trick.pts); this.tricks++;
        this.say(e.trick.name, 'good');
        break;
      case 'nearMiss': {
        // Threading the needle: a slow-mo beat, a chime and a burst of speed. Chains escalate.
        this.nearChain = p.t - this.nearT < 2.5 ? this.nearChain + 1 : 1; this.nearT = p.t;
        const n = this.nearChain, razor = e.razor;
        C.add(razor ? 'Razor' : 'Close Call', (razor ? 200 : 75) * Math.min(n, 5), razor || n % 3 === 0 ? 1 : 0);
        C.extend(2);
        this.nearMisses++;
        this.say((razor ? 'RAZOR!' : 'Close call') + (n > 1 ? ` ×${n}` : ''), razor ? 'great' : 'info', razor && n > 1);
        this.sfx('near', n + (razor ? 100 : 0));
        this.emit({ k: 'slowmo', scale: razor ? 0.25 : 0.45, dur: razor ? 0.16 : 0.1 });
        this.emit({ k: 'flash', a: razor ? 0.5 : 0.22 });
        break;
      }
      case 'carve': {
        if (C.active && C.carves < 10) { C.carves++; C.add('Carve', 20 + 40 * e.q, e.tier === 2 ? 1 : 0); }
        else if (C.active) C.extend(1.6);
        break;
      }
      case 'turbo':
        this.turbos++;
        this.say(e.tier === 2 ? 'TURBO!' : 'Turbo', e.tier === 2 ? 'good' : 'info');
        this.sfx('turbo', e.tier);
        this.emit({ k: 'fx', type: e.tier === 2 ? 'turbo2' : 'turbo1', x: p.x, y: p.y, z: p.z, who: 0 });
        break;
      case 'pump':
        this.pumps++;
        if (C.active) C.extend(1.2);
        this.say(`PUMP +${Math.round(e.dv * 3.6)}`, 'info');
        this.sfx('carve', 0.4);
        break;
      case 'rocket':
        this.say('ROCKET START!', 'great', true);
        this.sfx('flow'); this.emit({ k: 'shake', a: 0.35 });
        this.emit({ k: 'fx', type: 'turbo2', x: p.x, y: p.y, z: p.z, who: 0 });
        break;
      case 'surface':
        this.say(SURFACE_NAMES[this.course.theme.biome ?? 'snow'][e.s === 'ice' ? 'ice' : 'powder'], 'info');
        this.sfx(e.s === 'ice' ? 'ice' : 'powder');
        break;
      case 'bonk': this.sfx('bonk'); this.emit({ k: 'shake', a: 0.3 }); break;
      case 'gap':
        C.add(e.gap.name, e.gap.pts);
        this.say('GAP · ' + e.gap.name, 'gap', true); this.sfx('gate');
        if (!this.gapsHit.includes(e.gap.id)) this.gapsHit.push(e.gap.id);
        break;
      case 'flow':
        this.say('FLOW!', 'great', true); this.sfx('flow');
        this.emit({ k: 'fx', type: 'flow', x: p.x, y: p.y, z: p.z, who: 0 });
        break;
      case 'boost':
        this.say('BOOST!', 'good'); this.sfx('boost'); C.extend(1);
        this.emit({ k: 'fx', type: 'boost', x: p.x, y: p.y, z: p.z, who: 0 });
        break;
    }
  }

  /** Snowcats and rolling boulders: get flattened, slip past for a close call, or jump clean over. */
  private moverTick(): void {
    const W = this.world, t = this.age;
    for (const m of W.movers) {
      const q = W.moverAt(m, t, this.mpose);
      if (!q.on) continue;
      this.racers.forEach((r, i) => {
        const s = r.skier, dx = s.x - q.x, dz = s.z - q.z, d = Math.hypot(dx, dz), min = m.r + 0.5;
        if (d > min + 4) return;
        const above = s.y - W.heightAt(q.x, q.z);
        if (m.kind === 'ghost') {
          // Ghosts drift through you: no shove, just a fright that knocks you off balance.
          if (d < min && above < 4.5 && s.hit('Boo!') && i === 0) { this.say('BOO!', 'bad', true); this.emit({ k: 'shake', a: 0.4 }); }
          return;
        }
        if (above > (m.kind === 'boulder' ? 4 : 3.2)) {
          // Cleared it in the air.
          if (i === 0 && d < min + 1 && (this.moverNear.get(m.id) ?? -9) < t - 2) {
            this.moverNear.set(m.id, t);
            this.combo.add('Hurdle', 450, 1); s.addFlow(0.15);
            this.say(m.kind === 'boulder' ? 'HURDLED THE SNOWBALL!' : 'HURDLED THE SNOWCAT!', 'gap', true); this.sfx('hurdle');
          }
          return;
        }
        if (s.tumble > 0 || s.invuln > 0) return;
        if (d < min) {
          const nx = dx / (d || 1), nz = dz / (d || 1), rel = (s.vx - q.vx) * nx + (s.vz - q.vz) * nz;
          s.x = q.x + nx * min; s.z = q.z + nz * min;
          if (m.kind === 'boulder' || rel < -7) {
            s.bail(m.kind === 'boulder' ? 'Flattened!' : 'Snowcat!');
            if (i === 0) this.emit({ k: 'shake', a: 0.9 });
          } else if (rel < 0) {
            s.vx -= rel * nx * 1.4; s.vz -= rel * nz * 1.4;
            if (i === 0) this.sfx('bonk');
          }
        } else if (i === 0 && d - min < 1.3 && s.speed > 10 && (this.moverNear.get(m.id) ?? -9) < t - 2.5) {
          this.moverNear.set(m.id, t);
          s.boost(1.5);
          this.onSim({ t: 'nearMiss', gap: d - min, razor: d - min < 0.6, kind: 'rock' }, s, this.combo);
        }
      });
    }
  }

  /** Turn what the power-ups did this tick into callouts, sounds and particles. */
  private powerNotes(): void {
    const P = this.power!, p = this.player, R = this.racers, near = (z: number) => Math.abs(z - p.z) < 70;
    const who = (i: number) => R[i]?.name ?? '?';
    for (const n of P.notes) switch (n.k) {
      case 'box':
        if (n.who === 0) { this.sfx('item'); this.emit({ k: 'fx', type: 'box', x: n.x, y: n.y, z: n.z, who: 0 }); }
        else if (near(n.z)) this.emit({ k: 'fx', type: 'box', x: n.x, y: n.y, z: n.z, who: n.who });
        break;
      case 'got':
        if (n.who === 0) this.say(`${ITEMS[n.item].icon} ${ITEMS[n.item].name.toUpperCase()}`, 'info');
        break;
      case 'use': {
        const rocket = n.item === 'rocket' || n.item === 'rockets';
        if (n.who === 0) {
          this.sfx(rocket ? 'rocket' : n.item === 'shield' ? 'shield' : 'fire');
          if (rocket) this.emit({ k: 'fx', type: 'boost', x: n.x, y: n.y, z: n.z, who: 0 });
          if (n.item === 'bomb') this.say(n.target >= 0 ? `BOMB AWAY → ${who(n.target)}` : 'BOMB AWAY!', 'great');
        } else {
          if (near(n.z)) this.sfx(rocket ? 'rocket' : 'fire');
          if (n.target === 0 && n.item === 'bomb') this.say(`${who(n.who)} dropped a bomb on you!`, 'bad', true);
          else if (n.target === 0 && n.item === 'snowball') this.say(`Snowball from ${who(n.who)}!`, 'bad');
        }
        break;
      }
      case 'hit':
        this.emit({ k: 'fx', type: 'hit', x: n.x, y: n.y, z: n.z, who: n.who });
        if (n.who === 0) this.say(n.by === 0 ? 'Own goal!' : `${who(n.by)} got you`, 'bad');
        else if (n.by === 0) {
          this.combo.add('Snipe', 300, 1); p.addFlow(0.1);
          this.say(`GOT ${who(n.who).toUpperCase()}!`, 'great', true); this.sfx('hit');
        } else if (near(n.z)) this.sfx('hit');
        break;
      case 'block':
        this.emit({ k: 'fx', type: 'block', x: n.x, y: n.y, z: n.z, who: n.who });
        if (n.who === 0) this.say('SHIELD BLOCKED IT!', 'good');
        else if (n.by === 0) this.say(`${who(n.who)} blocked it`, 'info');
        if (n.who === 0 || near(n.z)) this.sfx('shield');
        break;
      case 'boom':
        this.emit({ k: 'fx', type: 'boom', x: n.x, y: n.y, z: n.z, who: n.who });
        if (near(n.z)) { this.sfx('boom'); this.emit({ k: 'shake', a: Math.max(0.2, 0.9 - Math.abs(n.z - p.z) / 60) }); }
        break;
      case 'poof':
        if (near(n.z)) this.emit({ k: 'fx', type: 'poof', x: n.x, y: n.y, z: n.z, who: -1 });
        break;
    }
    P.notes.length = 0;
  }

  /**
   * Slipstream, for every racer alike: tuck in a few metres behind someone and the air they push aside
   * cuts your drag, so you close in and can slingshot past. It is how a race stays close without any
   * rubber-banding.
   */
  private slipstream(): void {
    const R = this.racers;
    for (const a of R) {
      const s = a.skier;
      let k = 0;
      if (s.grounded && s.tumble <= 0 && s.speed > 12) for (const b of R) {
        const o = b.skier;
        if (o === s || !o.grounded || o.tumble > 0 || o.speed < 10 || b.finish !== null) continue;
        // Distance behind the leader along their direction of travel, and sideways off their line.
        const v = o.speed, ux = o.vx / v, uz = o.vz / v, dx = o.x - s.x, dz = o.z - s.z;
        const behind = dx * ux + dz * uz, side = Math.abs(dx * uz - dz * ux);
        if (behind < 1.5 || behind > DRAFT.far || side > DRAFT.side) continue;
        const near = behind < DRAFT.full ? 1 : 1 - (behind - DRAFT.full) / (DRAFT.far - DRAFT.full);
        k = Math.max(k, near * (1 - side / DRAFT.side) ** 0.5);
      }
      s.draft += (k - s.draft) * Math.min(1, (k > s.draft ? 6 : 3) / 60);
    }
    // Tell the player when they are in someone's tow, and when they break out of it with the extra speed.
    const p = this.player, on = p.draft > 0.45;
    if (on && !this.drafting && this.state === 'running') { this.drafting = true; this.say('SLIPSTREAM', 'info'); }
    else if (!on && this.drafting && p.draft < 0.15) {
      this.drafting = false;
      if (this.state === 'running' && p.speed > 18) { this.say('SLINGSHOT!', 'good'); this.combo.add('Slingshot', 150, 0); }
    }
  }

  private collideRacers(): void {
    const R = this.racers;
    for (let i = 0; i < R.length; i++) for (let j = i + 1; j < R.length; j++) {
      const a = R[i].skier, b = R[j].skier, dx = b.x - a.x, dz = b.z - a.z, d = Math.hypot(dx, dz), min = R[i].def?.yeti || R[j].def?.yeti ? 1.8 : 1.1;
      if (d >= min || d < 1e-4 || Math.abs(a.y - b.y) > 1.5) continue;
      const nx = dx / d, nz = dz / d, push = (min - d) / 2;
      a.x -= nx * push; a.z -= nz * push; b.x += nx * push; b.z += nz * push;
      const rel = (b.vx - a.vx) * nx + (b.vz - a.vz) * nz;
      if (rel < 0) { a.vx += rel * nx * 0.5; a.vz += rel * nz * 0.5; b.vx -= rel * nx * 0.5; b.vz -= rel * nz * 0.5; }
      if (i === 0) this.sfx('bonk');
    }
  }

  private pickup(list: Pickup[], kind: 'flake' | 'token' | 'coin'): void {
    const p = this.player;
    for (const f of list) {
      if (f.got || Math.abs(f.z - p.z) > 2.3 || Math.abs(f.x - p.x) > 2.3 || Math.abs(f.y - p.y - 0.9) > 2.5) continue;
      f.got = true;
      this.pickupChain = this.age - this.pickupT < 1.4 ? this.pickupChain + 1 : 0; this.pickupT = this.age;
      this.sfx(kind, this.pickupChain);
      this.emit({ k: 'fx', type: kind === 'flake' ? 'pickup' : kind === 'coin' ? 'coin' : 'token', x: f.x, y: f.y, z: f.z, who: 0 });
      this.combo.extend(1);
      if (kind === 'coin') this.coinsGot++;
      else if (kind === 'flake') this.flakesGot.push(f.key);
      else {
        const got = this.tokens.filter(t => t.got).length;
        if (got === this.tokens.length) this.say('ALL TOKENS!', 'great', true);
        else if (got % 5 === 0) this.say(`${got} / ${this.tokens.length} tokens`, 'info');
      }
    }
  }

  private modeTick(dt: number): void {
    const p = this.player;
    if (this.gates.length) for (const g of this.gates) {
      if (g.passed || g.missed || p.z < g.z) continue;
      const pen = this.event?.slalom?.penalty ?? 3;
      if (Math.abs(p.x - g.x) <= g.w / 2 + 0.3) { g.passed = true; this.sfx('gate'); p.addFlow(0.05); }
      else { g.missed = true; this.misses++; this.penalties += pen; this.sfx('miss'); this.say(`Missed gate +${pen}s`, 'bad'); }
    }
    if (this.tokens.length) this.pickup(this.tokens, 'token');
    if (this.flakes.length) this.pickup(this.flakes, 'flake');
    if (this.secretVisible) {
      const d = this.course.secret, x = this.world.cx(d.z) + d.lx;
      if (Math.hypot(p.x - x, p.z - d.z) < 2.4) {
        this.secretVisible = false; this.secretGot = true;
        this.say('Golden goggles found! +50 coins', 'great', true); this.sfx('secret');
        this.emit({ k: 'fx', type: 'secret', x, y: p.y, z: d.z, who: 0 });
      }
    }
    if (this.ref && this.event?.avalanche) {
      const a = this.event.avalanche;
      this.avalancheZ = Math.max(refZ(this.ref, this.time * a.pace) - a.head, p.z - 230, this.avalancheZ);
      if (this.avalancheZ >= p.z - 1.5) this.fail('The avalanche got you!');
    }
    this.zoneTick(dt);
    if (this.coins.length) this.pickup(this.coins, 'coin');
    for (const pr of this.prizes) {
      if (pr.got || p.z < pr.z || p.z > pr.z + 3 || Math.abs(p.x - pr.x) > pr.w) continue;
      pr.got = true;
      if (pr.kind === 'gate') {
        // Doubles whatever multiplier you carried into the chute.
        this.combo.add('Chute ×2', 500, Math.max(1, this.combo.mult));
        this.say('MULTIPLIER ×2!', 'gap', true); this.sfx('flow'); p.addFlow(0.25);
        this.emit({ k: 'fx', type: 'multi', x: pr.x, y: p.y, z: pr.z, who: 0 });
      } else {
        this.coinsGot += 40;
        this.say('CHEST! +40 🪙', 'gap', true); this.sfx('chest');
        this.emit({ k: 'fx', type: 'chest', x: pr.x, y: p.y, z: pr.z, who: 0 });
      }
    }
    // Entering a fork lane: name the choice you made.
    const fk = this.world.terrain.forkAt(p.z);
    if (fk && fk.f > 0.7) {
      const i = this.world.terrain.forks.indexOf(fk.def);
      if (!this.forkSeen.has(i)) {
        const lx = p.x - this.world.cx(p.z);
        if (Math.abs(lx - fk.chute) < fk.chuteW + 2) { this.forkSeen.add(i); this.say('THE CHUTE', 'great'); }
        else if (Math.abs(lx - fk.groom) < fk.groomW + 2) { this.forkSeen.add(i); this.say('Groomed route', 'info'); }
      }
    }
    if (this.coach) {
      this.coachText = this.coach.tick(dt, p.z, p.tuck > 0.5 && p.grounded, p.brake);
    }
  }

  /** Zone changes (banners), whiteouts and avalanche sections. */
  private zoneTick(dt: number): void {
    const Z = this.course.zones, p = this.player;
    if (Z?.length) {
      let i = -1;
      for (let k = 0; k < Z.length; k++) if (p.z >= Z[k].z) i = k;
      if (i !== this.zone) {
        const fresh = i > this.zone;
        this.zone = i;
        const zn = Z[i];
        if (zn && fresh && p.z > 5) {
          this.emit({ k: 'zone', name: zn.name, sub: zn.whiteout ? 'WHITEOUT' : undefined });
          this.sfx('zone');
        }
        if (zn?.avalanche && fresh && this.ref && this.kind !== 'avalanche') {
          const z1 = Z[i + 1]?.z ?? this.course.length;
          this.slide = { z0: zn.z, z1, t0: this.time, refT0: refTimeAt(this.ref, p.z), pace: zn.avalanche.pace, head: zn.avalanche.head, done: false };
          this.avalancheZ = p.z - zn.avalanche.head;
          this.say('AVALANCHE! GO GO GO!', 'bad', true); this.sfx('slide'); this.emit({ k: 'shake', a: 0.8 });
        }
      }
    }
    const wz = this.zoneDef?.whiteout ? 1 : 0;
    this.whiteout += (wz - this.whiteout) * Math.min(1, dt * (wz ? 1.2 : 0.8));
    const S = this.slide;
    if (S && !S.done && this.ref) {
      // Chase along the reference line, then run out at the bottom of the zone.
      const front = refZ(this.ref, S.refT0 + (this.time - S.t0) * S.pace) - S.head;
      this.avalancheZ = Math.min(S.z1 + 10, Math.max(front, p.z - 160, this.avalancheZ));
      if (this.avalancheZ >= p.z - 1.5 && p.tumble <= 0) {
        // Buried: a costly tumble, but the run goes on. The front is knocked back to give you another chance.
        p.bail('Buried!');
        if (this.kind === 'race' || this.kind === 'slalom' || this.kind === 'rivals') { this.penalties += 4; this.say('+4s', 'bad'); }
        this.avalancheZ = p.z - 45; S.t0 += 3;
      }
      if (p.z > S.z1 + 60) { S.done = true; this.say('Outran it!', 'great'); p.addFlow(0.3); }
    }
  }

  private penguinTick(dt: number): void {
    const p = this.player;
    for (const g of this.penguins) {
      if (g.flop > 0) { g.flop -= dt; g.x += Math.sin(g.fa) * dt * 6 * g.flop; g.z += Math.cos(g.fa) * dt * 6 * g.flop; continue; }
      g.a += g.sp * dt;
      g.x = g.cx + Math.cos(g.a) * g.r; g.z = g.cz + Math.sin(g.a) * g.r;
      if (Math.hypot(p.x - g.x, p.z - g.z) < 1.7 && this.state === 'running') {
        g.flop = 1.2; g.fa = Math.atan2(g.x - p.x, g.z - p.z);
        this.combo.add('Penguin Pal', 250); this.say('Penguin pal!', 'info'); this.sfx('bonk');
        if (!g.met) g.met = true;
        this.emit({ k: 'fx', type: 'penguin', x: g.x, y: p.y, z: g.z, who: 0 });
      }
    }
  }

  /** Out of bounds or stuck: put the player back on the piste. */
  private guardrails(dt: number): void {
    const p = this.player, T = this.world.terrain, lx = Math.abs(p.x - T.cx(p.z)), floating = !!this.course.floating;
    // Out of bounds: past the valley walls, over the edge of an open ridge, or off a floating road into the void.
    const fell = floating && T.pisteDist(p.x, p.z) > 2.5 && p.y < T.heightAt(T.cx(p.z), p.z) - 3;
    const off = fell || lx > T.wallW(p.z) + 4 || (T.openAt(p.z) > 0.5 && T.pisteDist(p.x, p.z) > 30);
    this.oobT = off ? this.oobT + dt : 0;
    this.stuckT = p.speed < 1.2 && p.grounded && p.tumble <= 0 ? this.stuckT + dt : 0;
    if (this.oobT > (fell ? 0.6 : 2.5) || this.stuckT > 6) {
      this.say(fell ? 'Fell off!' : 'Back on the piste', fell ? 'bad' : 'info');
      if (fell) this.emit({ k: 'shake', a: 0.5 });
      this.respawn();
    }
    // Rivals who leave a floating road are fished out the same way, from their own last safe spot.
    if (floating) for (let i = 1; i < this.racers.length; i++) {
      const s = this.racers[i].skier;
      if (this.racers[i].finish !== null) continue;
      const out = T.pisteDist(s.x, s.z) > 2.5 && s.y < T.heightAt(T.cx(s.z), s.z) - 3;
      this.rescueT[i] = out ? (this.rescueT[i] ?? 0) + dt : 0;
      if (this.rescueT[i] > 0.6) { this.rescueT[i] = 0; s.reset(s.safe.x, s.safe.z, T.fallYaw(s.safe.z), 6); s.invuln = 1; }
    }
  }
  private rescueT: number[] = [];

  private recordGhost(dt: number): void {
    if (!this.event?.ghost) return;
    this.ghostAcc += dt;
    const step = 1 / GHOST_HZ;
    while (this.ghostAcc >= step) {
      this.ghostAcc -= step;
      const p = this.player;
      this.ghostRec.push(p.x, p.y, p.z, p.heading, p.airSpin, p.airPitch, p.lean, p.crouch);
    }
  }

  private fail(msg: string): void {
    if (this.done) return;
    this.state = 'failed';
    this.combo.drop();
    this.player.bail('Caught!');
    this.emit({ k: 'banner', title: 'CAUGHT!', sub: msg });
    this.sfx('fail');
    this.result = this.makeResult(true);
  }

  private finish(): void {
    const C = this.combo;
    if (C.active) this.bank(C.bank());
    this.racers[0].finish = this.time;
    this.state = 'finished';
    if (this.coach) { this.coach.finished = true; this.coach.bestCombo = this.bestCombo; }
    this.sfx('finish');
    this.result = this.makeResult(false);
    this.emit({ k: 'banner', title: this.result.headline, sub: this.result.detail });
  }

  private makeResult(failed: boolean): RunResult {
    const ev = this.event, th = ev?.stars ?? [0, 0, 0];
    let metric = 0, higher = false, headline = '', detail = '', stars = 0, place: number | null = null;
    switch (this.kind) {
      case 'race': case 'slalom':
        metric = this.raceTime;
        stars = th.filter(t => metric <= t).length;
        headline = fmtTime(metric);
        detail = this.kind === 'slalom' ? `${this.gates.filter(g => g.passed).length}/${this.gates.length} gates` + (this.penalties ? ` · +${this.penalties}s penalties` : ' · clean!') : `Gold ${fmtTime(th[2])}`;
        break;
      case 'rivals': case 'power':
        place = this.place(); metric = place;
        stars = th.filter(t => place! <= t).length;
        headline = ['1ST PLACE!', '2ND PLACE', '3RD PLACE'][place - 1] ?? `${place}TH PLACE`;
        detail = fmtTime(this.time);
        break;
      case 'trick':
        metric = this.score; higher = true;
        stars = th.filter(t => metric >= t).length;
        headline = fmtInt(metric) + ' PTS';
        detail = `Best combo ${fmtInt(this.bestCombo)}`;
        break;
      case 'collect': {
        const got = this.tokens.filter(t => t.got).length;
        metric = got; higher = true;
        stars = th.filter(t => got / this.tokens.length >= t - 1e-9).length;
        headline = `${got} / ${this.tokens.length} TOKENS`;
        detail = fmtTime(this.time);
        break;
      }
      case 'avalanche': {
        const lead = Math.max(0, this.player.z - this.avalancheZ);
        metric = failed ? -1 : Math.round(lead); higher = true;
        stars = failed ? 0 : th.filter(t => lead >= t).length;
        headline = failed ? 'CAUGHT!' : 'ESCAPED!';
        detail = failed ? 'Keep your speed up and stay on the piste' : `${Math.round(lead)} m ahead of the avalanche`;
        break;
      }
      case 'tutorial': {
        const done = this.coach!.goals.filter(g => g.done).length;
        metric = done; higher = true;
        stars = th.filter(t => done >= t).length;
        headline = 'COURSE COMPLETE';
        detail = `${done} / 4 goals`;
        break;
      }
      case 'freeride':
        metric = this.score; higher = true; headline = 'RUN COMPLETE';
        detail = `${fmtInt(this.score)} pts · ${this.flakesGot.length} snowflakes`;
        break;
    }
    if (failed) stars = 0;
    const yeti = this.racers.find(r => r.def?.yeti);
    return {
      kind: this.kind, failed, metric, higherIsBetter: higher, headline, detail, stars,
      time: this.time, score: this.score, place, goals: this.coach?.goals ?? null,
      tricks: this.tricks, bestCombo: this.bestCombo, nearMisses: this.nearMisses, crashes: this.crashes,
      gaps: this.gapsHit, flakes: this.flakesGot, secret: this.secretGot, penguins: this.penguins.filter(p => p.met).length, coins: this.coinsGot,
      beatYeti: !failed && !!yeti && (yeti.finish === null || yeti.finish > this.time),
      ghost: this.event?.ghost && !failed ? this.ghostRec : null,
      items: this.power ? { fired: this.power.fired[0], landed: this.power.landed[0], taken: this.power.taken[0] } : null,
    };
  }
}
