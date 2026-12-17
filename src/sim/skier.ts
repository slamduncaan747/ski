import { clamp, damp, lerp, makeRng, wrapAngle } from '../core/math';
import type { GapDef, Surface } from '../world/types';
import type { Kicker, ObstacleKind, Rail, World } from '../world/world';
import { airTrick, grindTrick, type GrabRecord, type GrabType, type Trick } from './tricks';

export interface SkiStats { speed: number; turn: number; pop: number; spin: number }

/** One tick of player (or bot) intent. `steer` is -1..1 with +1 meaning "turn left". */
export interface SkierInput {
  steer: number; up: boolean; down: boolean; jump: boolean; grab: boolean;
  /** Let go of a loaded jump without popping (touch: one finger lifted first). */
  drop?: boolean;
}
export const NO_INPUT: SkierInput = { steer: 0, up: false, down: false, jump: false, grab: false };

export type LandQuality = 'perfect' | 'clean' | 'sketchy';
export type SimEvent =
  | { t: 'takeoff'; ramp: boolean; perfect: boolean; ollie: boolean }
  | { t: 'land'; quality: LandQuality; trick: Trick | null; impact: number; airTime: number; revert: boolean }
  | { t: 'bail'; reason: string; over: boolean }
  | { t: 'grindStart'; kind: Rail['kind'] }
  | { t: 'grindEnd'; trick: Trick }
  | { t: 'grab'; type: GrabType }
  /** Threaded past an obstacle: `gap` metres of daylight; under RAZOR it is a razor-close pass. */
  | { t: 'nearMiss'; gap: number; razor: boolean; kind: ObstacleKind }
  /** Linked an edge change. `q` 0..1 is the rhythm quality; `streak` counts good linked turns in a row. */
  | { t: 'carve'; q: number; streak: number }
  | { t: 'surface'; s: Surface }
  | { t: 'bonk'; v: number }
  | { t: 'gap'; gap: GapDef }
  | { t: 'flow' }
  /** Rode over a boost pad. */
  | { t: 'boost' };

export const G_AIR = 24;
const G_SLOPE = 15.5;
const TRANSFER: GapDef = { id: 'transfer', name: 'RAIL TRANSFER', pts: 700, kind: 'air', to: { z0: 0, z1: 0, lx0: 0, lx1: 0 } };
export const FLOW_TIME = 6;
/** Near misses closer than this (m) are razor passes. */
export const RAZOR = 0.45;
/**
 * Carving rhythm. Each linked edge change pumps a little speed, most for turns held near `ideal` seconds,
 * nothing outside `ideal +- spread`. Good turns in a row build a streak that pumps harder. Holding one edge
 * past `chatter` seconds scrubs speed instead.
 */
/**
 * Steering picks a carve angle across the run, not a turn rate: full lock carves `carve` radians off the
 * fall line (`slide` in a power-slide), and letting go springs the skis back to straight. `spring` is how
 * hard the skis chase that angle (1/s); the skier's turn rate still caps how fast they get there.
 */
export const STEER = { carve: 1.05, slide: 1.45, spring: 7 } as const;
export const CARVE = { ideal: 0.7, spread: 0.55, min: 0.28, pump: 0.9, base: 0.45, streak: 0.08, cap: 30, chatter: 1.5 } as const;
/** Surface grip, rolling friction and turning: piste is the reference. */
const SURF = {
  piste: { grip: 15, mu: 0.45, turn: 1, skid: 0.9, drag: 1 },
  ice: { grip: 2.4, mu: 0.05, turn: 0.72, skid: 0.35, drag: 1 },
  powder: { grip: 8, mu: 1.25, turn: 1.08, skid: 0.9, drag: 1.5 },
} as const;

/**
 * Skier physics at a fixed 60 Hz step. Carving on the ground, ballistic air with spin / flip / grab,
 * rail grinds, kicker pops and forgiving collisions. Emits SimEvents for the game layer to score.
 */
export class Skier {
  world: World;
  stats: SkiStats;
  x = 0; y = 0; z = 0; vx = 0; vy = 0; vz = 0; heading = 0;
  airborne = false; grinding: Rail | null = null; gvy: number | null = null;
  steer = 0; lean = 0; crouch = 0; tuck = 0; brake = false; slide = false; sprayK = 0;
  airTime = 0; airSpin = 0; airPitch = 0; spinV = 0; waitSpin = false; waitFlip = false;
  /** Horizontal speed at takeoff: landings may not convert the drop into much more than this. */
  airV0 = 0;
  grabType: GrabType | null = null; grabs: GrabRecord[] = [];
  tumble = 0; invuln = 0; revert = 0; edgeSide = 0; carveT = 0;
  bal = 0; grindT = 0; lastRail: Rail | null = null; railAir = false;
  takeoff: { x: number; z: number; ramp: Kicker | null } | null = null;
  lastRamp: Kicker | null = null;
  popQueued = false; private prevJump = false; private prevUp = false;
  /** Linked good turns in a row, and when the last edge change happened. */
  rhythm = 0; lastCarveT = -9;
  /** 0..1 how deep the skis ride in powder (smoothed, for the renderer). */
  sink = 0;
  /** Seconds until touchdown while airborne (only computed when `predict` is on), else -1. */
  landIn = -1;
  predict = false;
  /** Rotating (spin or flip input) at this sim time: landing while still rotating is an over-rotation. */
  rotT = -9;
  private surfT = -9;
  flow = 0; flowT = 0;
  /** Rival handicap: scales top speed and drag. */
  speedScale = 1;
  /** Seconds of rocket thrust left (power-ups and boost pads): pushes past the usual top speed. */
  rocketT = 0;
  /** Seconds of shield left: blocks one power-up hit and bounces you off trees instead of wiping out. */
  shieldT = 0;
  /** Admin god mode: never wipe out. */
  god = false;
  private padT = -9;
  surface: Surface = 'piste';
  events: SimEvent[] = [];
  /** Freeze controls (finished / countdown). */
  locked = false;
  t = 0;
  safe = { x: 0, z: 0, heading: 0, t: 0 };
  private nearSet = new Set<number>();
  private passCool = new Map<string, number>();
  private rnd = makeRng(1234);
  private nearBuf: ReturnType<World['near']> = [];

  constructor(world: World, stats: SkiStats) {
    this.world = world; this.stats = stats;
  }

  get speed(): number { return Math.hypot(this.vx, this.vz); }
  get grounded(): boolean { return !this.airborne && !this.grinding; }

  reset(x: number, z: number, heading = 0, speed = 0): void {
    Object.assign(this, {
      x, z, y: this.world.rideY(x, z), vx: Math.sin(heading) * speed, vy: 0, vz: Math.cos(heading) * speed, heading,
      airborne: false, grinding: null, gvy: null, tumble: 0, invuln: 0, airSpin: 0, airPitch: 0, spinV: 0,
      crouch: 0, steer: 0, lean: 0, revert: 0, tuck: 0, grabType: null, grabs: [], popQueued: false, takeoff: null,
      lastRail: null, railAir: false, flow: 0, flowT: 0, airTime: 0, airV0: 0, bal: 0,
      rhythm: 0, lastCarveT: -9, sink: 0, landIn: -1, rotT: -9, edgeSide: 0, carveT: 0, rocketT: 0, shieldT: 0,
    });
    this.prevJump = false; this.prevUp = false;
    this.nearSet.clear(); this.events.length = 0;
    this.safe = { x, z, heading, t: this.t };
  }

  get maxSpeed(): number { return 46 * this.stats.speed * this.speedScale * (this.flowT > 0 ? 1.1 : 1) * (this.rocketT > 0 ? 1.22 : 1); }

  /** Add to (or scale) horizontal speed, never past the cap. */
  boost(dv: number): void {
    const v = this.speed;
    if (v < 0.5) return;
    const k = Math.min(v + dv, Math.max(v, this.maxSpeed)) / v;
    this.vx *= k; this.vz *= k;
  }

  addFlow(a: number): void {
    if (this.flowT > 0) { this.flowT = Math.min(FLOW_TIME + 2, this.flowT + a * 4); return; }
    this.flow = Math.min(1, this.flow + a);
    if (this.flow >= 1) { this.flowT = FLOW_TIME; this.boost(3); this.events.push({ t: 'flow' }); }
  }

  bail(reason: string, over = false): void {
    if (this.tumble > 0 || this.god) return;
    this.tumble = 1.05; this.invuln = 1.7;
    this.vx *= 0.3; this.vz *= 0.3;
    this.grinding = null; this.grabType = null; this.crouch = 0.8;
    this.flowT = 0; this.flow *= 0.5; this.rhythm = 0;
    this.events.push({ t: 'bail', reason, over });
  }

  /** Struck by a power-up: the shield soaks it up, otherwise you go down. Returns true if it landed. */
  hit(reason: string): boolean {
    if (this.tumble > 0 || this.invuln > 0) return false;
    if (this.shieldT > 0) { this.shieldT = 0; this.invuln = 0.6; return false; }
    if (this.god) return false;
    // A spin-out, not a full wipeout: shorter tumble, keep half your speed.
    this.bail(reason);
    this.tumble = 0.75; this.vx *= 1.7; this.vz *= 1.7;
    this.rocketT = 0;
    return true;
  }

  tick(dt: number, inp: SkierInput): void {
    this.t += dt;
    if (this.rocketT > 0) this.rocketT = Math.max(0, this.rocketT - dt);
    if (this.shieldT > 0) this.shieldT = Math.max(0, this.shieldT - dt);
    if (this.tumble > 0) this.tumble = Math.max(0, this.tumble - dt);
    if (this.invuln > 0) this.invuln -= dt;
    if (this.flowT > 0) { this.flowT -= dt; if (this.flowT <= 0) { this.flowT = 0; this.flow = 0; } }
    else if (this.flow > 0) this.flow = Math.max(0, this.flow - 0.02 * dt); // the meter slowly drains: keep feeding it
    this.revert *= Math.exp(-14 * dt); if (Math.abs(this.revert) < 0.01) this.revert = 0;
    const control = this.tumble <= 0 && !this.locked;
    let want = control ? clamp(inp.steer, -1, 1) : 0;
    if (this.tumble > 0 && !this.airborne) {
      // Tumble round to face back down the hill so recovery is instant.
      this.heading = wrapAngle(this.heading + wrapAngle(this.world.terrain.fallYaw(this.z) - this.heading) * damp(4, dt));
      want = 0;
    }
    this.steer += (want - this.steer) * damp(want * this.steer < 0 ? 30 : 18, dt);
    this.brake = control && inp.down && this.grounded;
    this.slide = this.brake && Math.abs(this.steer) > 0.3;
    const tucking = control && inp.up && this.grounded;
    this.tuck += (+tucking - this.tuck) * damp(9, dt);
    if (inp.drop) this.prevJump = false;
    if (control && inp.jump && this.grounded) this.crouch = Math.min(1, this.crouch + dt * 3.2);
    else if (!inp.jump) this.crouch = Math.max(this.tumble > 0 ? 0.8 : 0, this.crouch - dt * 5);
    if (control && this.prevJump && !inp.jump) this.popQueued = true;
    this.prevJump = control && inp.jump;
    const upTap = inp.up && !this.prevUp; this.prevUp = inp.up;

    if (this.locked && this.grounded) {
      // Waiting in the start gate.
      this.vx = 0; this.vz = 0; this.y = this.world.rideY(this.x, this.z); this.gvy = 0;
      return;
    }
    if (this.grinding) this.tickGrind(dt, inp);
    else if (this.airborne) this.tickAir(dt, inp);
    else this.tickGround(dt, inp, control, upTap);

    if (this.popQueued) {
      this.popQueued = false;
      if (this.grounded && control) this.ollie();
    }
  }

  private startAir(vy: number): void {
    this.airborne = true; this.vy = vy; this.airTime = 0; this.airSpin = 0; this.airPitch = 0; this.spinV = 0;
    this.airV0 = Math.hypot(this.vx, this.vz);
    this.grabs = []; this.grabType = null; this.gvy = null;
    this.waitSpin = Math.abs(this.steer) > 0.1; this.waitFlip = true;
  }

  private ollie(): void {
    const ramp = this.lastRamp;
    this.startAir((this.gvy ?? 0) + (6 + this.crouch * 5) * this.stats.pop);
    this.takeoff = { x: this.x, z: this.z, ramp };
    this.events.push({ t: 'takeoff', ramp: false, perfect: false, ollie: true });
    this.crouch = 0;
  }

  private tickAir(dt: number, inp: SkierInput): void {
    const W = this.world;
    this.airTime += dt; this.vy -= G_AIR * dt;
    this.x += this.vx * dt; this.y += this.vy * dt; this.z += this.vz * dt;
    if (this.tumble > 0) { this.airSpin += dt * 4; }
    else {
      if (Math.abs(this.steer) < 0.1) this.waitSpin = false;
      const spinIn = this.waitSpin ? 0 : this.steer;
      this.spinV += (spinIn * 7.4 * this.stats.spin - this.spinV) * damp(9, dt);
      this.airSpin += this.spinV * dt;
      if (Math.abs(spinIn) > 0.3) this.rotT = this.t;
      if (!spinIn) this.airSpin += (Math.round(this.airSpin / Math.PI) * Math.PI - this.airSpin) * damp(5, dt);
      if (!inp.up && !inp.down) this.waitFlip = false;
      if (!this.waitFlip && inp.up && !this.locked) { this.airPitch += 6.6 * dt; this.rotT = this.t; }
      else if (!this.waitFlip && inp.down && !this.locked) { this.airPitch -= 6.6 * dt; this.rotT = this.t; }
      else { const np = wrapAngle(this.airPitch); if (Math.abs(np) < 1.1) this.airPitch -= np * damp(5, dt); }
      if (inp.grab && !this.locked) {
        if (!this.grabType) {
          this.grabType = inp.up ? 'nose' : inp.down ? 'tail' : Math.abs(inp.steer) > 0.3 ? 'indy' : 'mute';
          this.grabs.push({ type: this.grabType, t: 0 });
          this.events.push({ t: 'grab', type: this.grabType });
        }
        this.grabs[this.grabs.length - 1].t += dt;
      } else this.grabType = null;
      if (this.vy < 2) {
        const r = W.railUnder(this.x, this.y, this.z, 1.5);
        if (r) { this.startGrind(r); return; }
      }
    }
    const gy = W.rideY(this.x, this.z);
    if (this.y <= gy) { this.y = gy; this.land(); return; }
    if (this.predict && (Math.round(this.airTime * 60) % 3 === 0 || this.landIn < 0)) this.landIn = this.predictLanding();
    else if (this.landIn > 0) this.landIn = Math.max(0.01, this.landIn - dt);
  }

  /** Seconds until the ballistic arc meets the snow. */
  private predictLanding(): number {
    const W = this.world, h = 1 / 30;
    let t = 0, y = this.y, vy = this.vy;
    while (t < 4) {
      t += h; vy -= G_AIR * h; y += vy * h;
      if (y <= W.rideY(this.x + this.vx * t, this.z + this.vz * t)) return t;
    }
    return 4;
  }

  private land(): void {
    const [gx, gz] = this.world.terrain.grad(this.x, this.z);
    const nl = Math.hypot(gx, 1, gz);
    const vn = (-gx * this.vx + this.vy - gz * this.vz) / nl, impact = -vn;
    // Keep only the velocity along the slope: landing on a downslope keeps your speed.
    this.vx -= vn * -gx / nl; this.vz -= vn * -gz / nl; this.vy = 0;
    // ...but no free speed: there is no drag in the air, so big drops would otherwise pump you ever faster.
    const vh = Math.hypot(this.vx, this.vz), cap = this.airV0 + 1;
    if (vh > cap) { this.vx *= cap / vh; this.vz *= cap / vh; }
    this.airborne = false; this.gvy = null; this.landIn = -1;
    const tumbling = this.tumble > 0;
    const spinK = Math.round(this.airSpin / Math.PI), pitchErr = Math.abs(wrapAngle(this.airPitch)), spinErr = Math.abs(this.airSpin - spinK * Math.PI);
    const err = Math.max(pitchErr, spinErr * 1.1);
    const spin = this.airSpin, pitch = this.airPitch, grabs = this.grabs, air = this.airTime;
    this.airSpin = 0; this.airPitch = 0; this.grabType = null;
    if (tumbling) return;
    if (err > 0.95 || impact > 32) {
      // Still turning as you touch down: you got greedy.
      const over = impact <= 32 && this.t - this.rotT < 0.2;
      this.bail(impact > 32 ? 'Too hard!' : over ? 'Over-rotated!' : 'Bail!', over);
      this.takeoff = null; return;
    }
    const quality: LandQuality = err < 0.24 ? 'perfect' : err < 0.52 ? 'clean' : 'sketchy';
    const trick = airTrick(spin, pitch, grabs, air);
    const v = this.speed;
    if (quality === 'sketchy') { this.vx *= 0.85; this.vz *= 0.85; }
    else if (quality === 'perfect' && trick && v > 1) { const k = (v + 1.6) / v; this.vx *= k; this.vz *= k; }
    const revert = (spinK & 1) === 1;
    if (revert) this.revert = wrapAngle(spin) > 0 ? Math.PI : -Math.PI;
    this.events.push({ t: 'land', quality, trick, impact, airTime: air, revert });
    // Gaps: took off in zone A, landed in zone B.
    const to = this.takeoff;
    if (to) for (const g of this.world.gaps) if (g.kind === 'air' && g.from && air >= (g.minAir ?? 0) && this.world.inZone(g.from, to.x, to.z) && this.world.inZone(g.to, this.x, this.z)) this.events.push({ t: 'gap', gap: g });
    this.takeoff = null; this.lastRail = null; this.railAir = false;
  }

  private tickGround(dt: number, inp: SkierInput, control: boolean, upTap: boolean): void {
    const W = this.world, T = W.terrain, st = this.stats;
    let speed = this.speed;
    const [gx, gz] = T.grad(this.x, this.z), gl = 1 / Math.sqrt(1 + gx * gx + gz * gz);
    const ax = -gx * gl * G_SLOPE, az = -gz * gl * G_SLOPE;
    const surf = W.surfaceAt(this.x, this.z);
    if (surf !== this.surface) {
      if (surf !== 'piste' && speed > 8 && this.t - this.surfT > 2) { this.surfT = this.t; this.events.push({ t: 'surface', s: surf }); }
      this.surface = surf;
    }
    const S = SURF[surf], powder = surf === 'powder';
    this.sink += ((powder ? 1 : 0) - this.sink) * damp(5, dt);
    let va = speed > 0.3 ? Math.atan2(this.vx, this.vz) : this.heading;
    // Turning: quick at low speed, still strong at speed; tuck trades turn for glide; slides pivot hard.
    const turnRate = (this.slide ? 4.4 : lerp(3.4, 1.8, clamp(speed / 34, 0, 1))) * st.turn * (this.tuck > 0.5 ? 0.66 : 1) * S.turn;
    // The skis chase the carve angle the input asks for, measured from straight down the run.
    const aim = T.fallYaw(this.z) + this.steer * (this.slide ? STEER.slide : STEER.carve);
    const turn = clamp(wrapAngle(aim - this.heading) * STEER.spring, -turnRate, turnRate);
    this.heading = wrapAngle(this.heading + turn * dt);
    // Velocity follows the skis (carving). Hard turns at speed overpower the edge and skid; ice barely holds.
    const load = (Math.abs(this.steer) * speed) / 28;
    const grip = (this.slide ? 2.2 : S.grip) * clamp(1.25 - 0.35 * load * load, 0.4, 1), diff = wrapAngle(this.heading - va);
    va += diff * damp(grip, dt);
    speed *= Math.exp(-diff * diff * dt * (this.slide ? 3.2 : S.skid));
    speed += (ax * Math.sin(va) + az * Math.cos(va)) * dt;
    const flowing = this.flowT > 0, sp = st.speed * this.speedScale;
    const drag = ((this.tuck > 0.5 ? 0.0034 : 0.0052) / (sp * sp)) * (flowing ? 0.78 : 1) * S.drag;
    speed -= (drag * speed * speed + S.mu + (this.brake && !this.slide ? 7.5 : 0)) * dt;
    if (control && inp.up && speed < 7) speed += 6 * dt; // skate on the flats
    if (this.rocketT > 0 && this.tumble <= 0) speed += 16 * dt;
    // Boost pads: a shove and a short burn.
    const pad = W.boostAt(this.x, this.z);
    if (pad && this.t - this.padT > 0.8 && this.tumble <= 0) { this.padT = this.t; this.rocketT = Math.max(this.rocketT, 0.9); speed += 4; this.events.push({ t: 'boost' }); }
    if (control && upTap && speed < 9) speed += 2.4;
    // Carve rhythm: linking clean edge changes at a steady beat pumps speed and builds a streak.
    const side = Math.sign(this.steer), C = CARVE;
    if (Math.abs(this.steer) > 0.5 && speed > 9 && !this.slide) {
      if (side === this.edgeSide) {
        this.carveT += dt;
        if (this.carveT > C.chatter && speed > 12) speed -= 1.6 * dt; // held too long: the edge chatters and scrubs
      } else {
        const d = this.carveT;
        if (this.edgeSide !== 0 && d > C.min) {
          const q = clamp(1 - Math.abs(d - C.ideal) / C.spread, 0, 1);
          this.rhythm = q > 0.5 ? (this.t - this.lastCarveT < 2.4 ? this.rhythm + 1 : 1) : 0;
          this.lastCarveT = this.t;
          if (speed < C.cap * sp) speed += C.base + q * C.pump + Math.min(this.rhythm, 6) * C.streak;
          this.events.push({ t: 'carve', q, streak: this.rhythm });
        }
        this.edgeSide = side; this.carveT = 0;
      }
    }
    speed = clamp(speed, 0, this.maxSpeed);
    this.vx = Math.sin(va) * speed; this.vz = Math.cos(va) * speed;
    // Lean into the turn while the skis are swinging, and hold some angulation while an edge is held.
    const leanT = clamp((turn / Math.max(turnRate, 0.1)) * 0.75 + this.steer * 0.45, -1, 1) * clamp(speed / 12, 0, 1);
    this.lean += (leanT * (this.slide ? 0.6 : 1) - this.lean) * damp(12, dt);
    this.sprayK = clamp(Math.abs(diff) * 3 + Math.abs(this.lean) * 0.6 + (this.brake ? 0.8 : 0) + (this.carveT > C.chatter ? 0.4 : 0), 0, 1.5);
    this.x += this.vx * dt; this.z += this.vz * dt;
    // Keep inside the valley.
    const lx = this.x - T.cx(this.z), lim = T.wallW(this.z) + 45;
    if (Math.abs(lx) > lim) { this.x = T.cx(this.z) + Math.sign(lx) * lim; this.vx *= -0.3; }

    // Ground contact: follow the snow, leave it only at real lips.
    const gy = W.rideY(this.x, this.z), ramp = W.ramp, wantV = (gy - this.y) / dt, prevV = this.gvy ?? wantV;
    let liftOff = false;
    if (this.tumble <= 0 && speed > 6 && (wantV - prevV) / dt < -30) {
      const t = 0.12, ball = this.y + prevV * t - 0.5 * G_AIR * t * t;
      if (ball - W.rideY(this.x + this.vx * t, this.z + this.vz * t) > 0.14) liftOff = true;
    }
    if (!liftOff && gy < this.y - 0.6) liftOff = true; // rode off the side of something
    if (liftOff) {
      const k = this.lastRamp;
      this.startAir(prevV);
      this.waitFlip = inp.up || inp.down;
      let perfect = false;
      if (k) {
        // Cap the ramp's kick relative to the slope so fast run-ins give big, landable air instead of a moon shot.
        const tv = (T.heightAt(this.x + this.vx * dt, this.z + this.vz * dt) - T.heightAt(this.x, this.z)) / dt;
        perfect = this.crouch > 0.55;
        this.vy = tv + Math.min(prevV - tv, 9 + k.h) + ((k.big ? 3 : 2) + this.crouch * 4 + (perfect ? 2 : 0)) * st.pop;
        this.crouch = 0;
      }
      this.takeoff = { x: this.x, z: this.z, ramp: k };
      this.events.push({ t: 'takeoff', ramp: !!k, perfect, ollie: false });
      return;
    }
    this.gvy = wantV; this.y = gy; this.lastRamp = ramp;

    // Boxes and low rails can be ridden straight onto.
    if (control) for (const r of W.rails) {
      if (r.h > 0.7 || Math.abs(this.x - r.x) > 0.9) continue;
      const s = r.z - r.len / 2;
      if (this.z > s && this.z < s + 1.6 && this.vz > 4) { this.startGrind(r); return; }
    }

    // Obstacles: head-on hits bail, glancing blows deflect.
    if (this.invuln <= 0) for (const o of W.near(this.x, this.z, 3, this.nearBuf)) {
      const dx = this.x - o.x, dz = this.z - o.z, d = Math.hypot(dx, dz), min = o.r + 0.5;
      if (d >= min) continue;
      const nx = dx / (d || 1), nz = dz / (d || 1), approach = -(this.vx * nx + this.vz * nz);
      this.x = o.x + nx * min; this.z = o.z + nz * min;
      if (approach > 8.5 && this.shieldT <= 0) { this.bail(o.kind === 'tree' ? 'Tree!' : 'Bonk!'); break; }
      if (approach > 8.5) { this.vx += approach * 1.6 * nx; this.vz += approach * 1.6 * nz; this.vx *= 0.7; this.vz *= 0.7; this.events.push({ t: 'bonk', v: approach }); break; }
      if (approach > 0) { this.vx += approach * nx; this.vz += approach * nz; this.vx *= 0.92; this.vz *= 0.92; this.events.push({ t: 'bonk', v: approach }); }
      break;
    }
    // Near misses: threading trees and rocks at speed pays out a burst of speed.
    if (control && speed > 12 && this.tumble <= 0) for (const o of W.near(this.x, this.z, 4, this.nearBuf)) {
      if (o.kind === 'hut' || this.nearSet.has(o.id)) continue;
      const dx = o.x - this.x, dz = o.z - this.z, gap = Math.hypot(dx, dz) - o.r - 0.5;
      if (gap > 0 && gap < 1.15 && dx * this.vx + dz * this.vz < 0) {
        this.nearSet.add(o.id);
        const razor = gap < RAZOR;
        this.boost(razor ? 2.2 : 1.1);
        this.events.push({ t: 'nearMiss', gap, razor, kind: o.kind });
        if (this.nearSet.size > 300) this.nearSet.clear();
      }
    }
    // Pass-through gaps (under bridges and the like).
    for (const g of W.gaps) if (g.kind === 'pass' && W.inZone(g.to, this.x, this.z) && (this.passCool.get(g.id) ?? -9) < this.t - 3) {
      this.passCool.set(g.id, this.t); this.events.push({ t: 'gap', gap: g });
    }
    if (this.tumble <= 0 && T.pisteDist(this.x, this.z) < -1 && this.t - this.safe.t > 0.5) this.safe = { x: this.x, z: this.z, heading: this.heading, t: this.t };
  }

  private startGrind(r: Rail): void {
    if (this.lastRail && this.lastRail !== r && this.railAir) this.events.push({ t: 'gap', gap: TRANSFER });
    this.grinding = r; this.airborne = false; this.airSpin = 0; this.airPitch = 0; this.grindT = 0;
    this.bal = (this.rnd() - 0.5) * 0.3; this.vy = 0; this.grabType = null;
    this.vz = Math.max(Math.abs(this.vz), 7); this.vx = 0; this.heading = 0;
    this.events.push({ t: 'grindStart', kind: r.kind });
  }

  private tickGrind(dt: number, inp: SkierInput): void {
    const r = this.grinding!;
    this.grindT += dt;
    this.x += (r.x - this.x) * Math.min(1, dt * 18); this.z += this.vz * dt; this.vz = Math.max(6, this.vz - 0.6 * dt);
    this.y = this.world.railY(r, this.z);
    const wobble = r.kind === 'log' ? 2.6 : r.kind === 'box' ? 1.4 : 2;
    this.bal += (this.bal * 1.6 + (this.rnd() - 0.5) * wobble) * dt - this.steer * 2.8 * dt;
    this.lean = -this.bal * 0.6; this.crouch = 0.4;
    if (Math.abs(this.bal) > 1) {
      this.grinding = null; this.vx = -Math.sign(this.bal) * 3; this.y = this.world.rideY(this.x, this.z);
      this.bail('Fell off'); return;
    }
    if (this.z > r.z + r.len / 2 || this.popQueued || inp.down) {
      const trick = grindTrick(r.kind, this.grindT);
      this.events.push({ t: 'grindEnd', trick });
      const slope = (r.y1 - r.y0) / r.len;
      this.grinding = null;
      this.startAir(slope * this.vz + (this.popQueued ? 6.5 * this.stats.pop : 2));
      this.popQueued = false; this.crouch = 0;
      this.lastRail = r; this.railAir = true;
      this.takeoff = { x: this.x, z: this.z, ramp: null };
    }
  }
}
