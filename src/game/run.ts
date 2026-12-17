import { clamp, fmtInt, fmtTime } from '../core/math';
import { Bot } from '../sim/bot';
import { kickerFlight } from '../sim/flight';
import { NO_INPUT, Skier, type SimEvent, type SkiStats, type SkierInput } from '../sim/skier';
import type { CourseDef, EventDef, EventKind, RivalDef } from '../world/types';
import type { Gate, Kicker, Pickup, World } from '../world/world';
import { Combo } from './combo';
import { referenceRun, refSpeedAt, refZ } from './reference';
import { GHOST_FIELDS, GHOST_HZ } from './save';
import { Coach } from './tutorial';

export type FeedbackStyle = 'good' | 'great' | 'bad' | 'info' | 'gap' | 'combo';
export type SfxName =
  | 'pop' | 'grab' | 'land' | 'thud' | 'crash' | 'bonk' | 'gate' | 'miss' | 'cash' | 'flake' | 'token'
  | 'near' | 'carve' | 'count' | 'flow' | 'finish' | 'fail' | 'secret' | 'stride';
export type FxType = 'land' | 'bail' | 'pickup' | 'token' | 'pop' | 'flow' | 'secret' | 'penguin' | 'respawn';
export type RunEvent =
  | { k: 'callout'; text: string; style: FeedbackStyle; big?: boolean }
  | { k: 'banner'; title: string; sub?: string }
  | { k: 'sfx'; name: SfxName; arg?: number | string | boolean }
  | { k: 'shake'; a: number }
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
  beatYeti: boolean;
  ghost: number[] | null;
}

export interface RunOpts {
  stats: SkiStats;
  ghost?: Float32Array | null;
  flakesTaken?: Set<string>;
  secretFound?: boolean;
}

const COUNTDOWN = 3.4;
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
  crashes = 0;
  gapsHit: string[] = [];
  flakesGot: string[] = [];
  secretGot = false;
  secretVisible: boolean;
  avalancheZ = -Infinity;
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
    this.coach = this.kind === 'tutorial' ? new Coach() : null;

    const T = world.terrain;
    const player = new Skier(world, opts.stats);
    this.racers.push({ id: 0, name: 'You', skier: player, bot: null, def: null, finish: null, prev: pose(player) });
    const rivals = event?.rivals ?? [];
    const lanes = [-4.5, 4.5, -9, 9, -13.5];
    rivals.forEach((def, i) => {
      const sk = new Skier(world, { speed: 1, turn: 1, pop: 1, spin: 1 });
      sk.speedScale = def.pace;
      const bot = new Bot(world, { skill: def.skill, line: def.line, tricks: false, seed: i + 5 });
      const lx = lanes[i], z = -2.5;
      sk.reset(T.cx(z) + lx, z, T.fallYaw(z));
      this.racers.push({ id: i + 1, name: def.name, skier: sk, bot, def, finish: null, prev: pose(sk) });
    });
    const z0 = this.kind === 'freeride' ? -2 : -1;
    player.reset(T.cx(z0), z0, T.fallYaw(z0), this.kind === 'freeride' ? 4 : 0);
    for (const r of this.racers) { r.skier.locked = this.state === 'countdown'; r.prev = pose(r.skier); }

    for (const p of this.course.props) if (p.kind === 'penguins') for (let i = 0; i < p.n; i++) {
      this.penguins.push({ id: i, cx: T.cx(p.z) + p.lx, cz: p.z, r: p.r * (0.45 + (i / p.n) * 0.55), a: i * 2.1, sp: 0.25 + i * 0.06, flop: 0, fa: 0, x: 0, z: 0, met: false });
    }
    if (this.kind === 'avalanche') { this.ref = referenceRun(world); this.avalancheZ = -event!.avalanche!.head; }
  }

  get player(): Skier { return this.racers[0].skier; }
  get done(): boolean { return this.state === 'finished' || this.state === 'failed'; }
  get raceTime(): number { return this.time + this.penalties; }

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
      if (n !== this.lastCount && n <= 3 && n >= 1) { this.lastCount = n; this.emit({ k: 'banner', title: String(n) }); this.sfx('count', false); }
      if (this.clock <= 0) {
        this.state = 'running'; this.clock = 0;
        for (const r of this.racers) r.skier.locked = false;
        this.emit({ k: 'banner', title: 'GO!' }); this.sfx('count', true);
        const p = this.player; p.vx = Math.sin(p.heading) * 3; p.vz = Math.cos(p.heading) * 3;
      }
    } else if (this.state === 'running') this.time += dt;

    const L = this.course.length;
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

    if (this.state === 'running') {
      // Rubber band rivals a touch so races stay close.
      for (const r of this.racers) if (r.def) {
        const gap = this.player.z - r.skier.z;
        r.skier.speedScale = r.def.pace * clamp(1 + gap * 0.0005, 0.985, 1.05);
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
        if (e.perfect) { this.say('Perfect pop!', 'good'); p.addFlow(0.05); }
        this.sfx('pop', e.perfect);
        this.emit({ k: 'fx', type: 'pop', x: p.x, y: p.y, z: p.z, who: 0 });
        break;
      case 'grab': this.sfx('grab'); break;
      case 'land': {
        this.emit({ k: 'fx', type: 'land', x: p.x, y: p.y, z: p.z, who: 0, a: e.impact });
        if (e.impact > 13) this.emit({ k: 'shake', a: Math.min(0.7, (e.impact - 13) * 0.05) });
        if (e.trick) {
          const mul = e.quality === 'perfect' ? 1.25 : e.quality === 'sketchy' ? 0.5 : 1;
          C.add(e.trick.name, e.trick.pts * mul);
          this.tricks++;
          if (e.quality === 'perfect') this.say('PERFECT · ' + e.trick.name, 'great');
          else if (e.quality === 'clean') this.say(e.trick.name, 'good');
          else this.say('Sketchy ' + e.trick.name, 'bad');
          p.addFlow(Math.max(0.05, e.trick.pts / 2600) + (e.quality === 'perfect' ? 0.08 : 0));
          this.sfx('land', e.quality);
        } else {
          C.extend(1.2);
          if (e.impact > 8) this.sfx('thud');
        }
        if (e.revert) C.add('Revert', 100, false);
        break;
      }
      case 'bail':
        if (C.active) this.say('Combo lost', 'bad');
        C.drop();
        this.say(e.reason, 'bad', true);
        this.sfx('crash'); this.emit({ k: 'shake', a: 1 }); this.crashes++;
        this.emit({ k: 'fx', type: 'bail', x: p.x, y: p.y, z: p.z, who: 0 });
        break;
      case 'grindStart':
        this.say(e.kind === 'box' ? 'Box slide' : e.kind === 'log' ? 'Log slide' : 'Rail grind', 'info');
        this.sfx('grab');
        break;
      case 'grindEnd':
        C.add(e.trick.name, e.trick.pts); this.tricks++;
        this.say(e.trick.name, 'good'); p.addFlow(0.08);
        break;
      case 'nearMiss':
        C.add('Close Call', 75, false); this.nearMisses++;
        this.say('Close call!', 'info'); p.addFlow(0.06); this.sfx('near');
        break;
      case 'carve':
        if (C.active && C.carves < 8) { C.carves++; C.add('Carve', 40, false); }
        p.addFlow(0.012); this.sfx('carve');
        break;
      case 'bonk': this.sfx('bonk'); this.emit({ k: 'shake', a: 0.3 }); break;
      case 'stride': this.sfx('stride', e.side * (e.alt ? 1 : 0.4)); break;
      case 'gap':
        C.add(e.gap.name, e.gap.pts); p.addFlow(0.15);
        this.say('GAP · ' + e.gap.name, 'gap', true); this.sfx('gate');
        if (!this.gapsHit.includes(e.gap.id)) this.gapsHit.push(e.gap.id);
        break;
      case 'flow':
        this.say('FLOW!', 'great', true); this.sfx('flow');
        this.emit({ k: 'fx', type: 'flow', x: p.x, y: p.y, z: p.z, who: 0 });
        break;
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

  private pickup(list: Pickup[], kind: 'flake' | 'token'): void {
    const p = this.player;
    for (const f of list) {
      if (f.got || Math.abs(f.z - p.z) > 2.3 || Math.abs(f.x - p.x) > 2.3 || Math.abs(f.y - p.y - 0.9) > 2.5) continue;
      f.got = true;
      this.pickupChain = this.age - this.pickupT < 1.4 ? this.pickupChain + 1 : 0; this.pickupT = this.age;
      this.sfx(kind, this.pickupChain);
      this.emit({ k: 'fx', type: kind === 'flake' ? 'pickup' : 'token', x: f.x, y: f.y, z: f.z, who: 0 });
      this.combo.extend(1);
      if (kind === 'flake') this.flakesGot.push(f.key);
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
    if (this.coach) {
      this.coachText = this.coach.tick(dt, p.z, p.tuck > 0.5 && p.grounded, p.brake);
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
    const p = this.player, T = this.world.terrain, lx = Math.abs(p.x - T.cx(p.z));
    this.oobT = lx > T.wallW(p.z) + 4 ? this.oobT + dt : 0;
    this.stuckT = p.speed < 1.2 && p.grounded && p.tumble <= 0 ? this.stuckT + dt : 0;
    if (this.oobT > 2.5 || this.stuckT > 6) { this.say('Back on the piste', 'info'); this.respawn(); }
  }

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
      case 'rivals':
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
      gaps: this.gapsHit, flakes: this.flakesGot, secret: this.secretGot, penguins: this.penguins.filter(p => p.met).length,
      beatYeti: !failed && !!yeti && (yeti.finish === null || yeti.finish > this.time),
      ghost: this.event?.ghost && !failed ? this.ghostRec : null,
    };
  }
}
