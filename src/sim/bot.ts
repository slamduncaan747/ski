import { clamp, lerp, makeRng, wrapAngle } from '../core/math';
import type { Gate, Pickup, World } from '../world/world';
import { Thumb } from './control';
import { G_AIR, PUMP, turnRateAt, type Skier, type SkierInput } from './skier';

/** Widest line across the slope (radians off the fall line) a rider is comfortable carving at this speed. */

export interface BotOpts {
  /** 0..1: line precision and how often it tucks. */
  skill: number;
  /** Preferred lateral line, -1..1 of the piste half-width. */
  line: number;
  /** Throw spins and grabs off kickers, aim for features. */
  tricks: boolean;
  seed: number;
  gates?: Gate[];
  pickups?: Pickup[];
  /** 0..1: at forks, 0.5 and up takes the narrow chute instead of the groomed lane. */
  risk?: number;
  /** Moving hazards and slicks to steer around (positions now, with velocities to predict them). */
  dyn?: () => { x: number; z: number; vx: number; vz: number; r: number }[];
  /** Things worth skiing through when convenient (power race ? boxes). */
  seek?: () => { x: number; z: number }[];
  /** The other racers, to tuck into their slipstream and slingshot past. */
  others?: () => readonly Skier[];
  /**
   * Steer with an analog stick instead of a thumb. Off by default: rivals, the autopilot and the
   * calibration bots all hold screen sides like a player does, with a reaction time set by skill.
   */
  analog?: boolean;
  /** Knows the racing lines: detours for boost pads and tucks into slipstreams (default true). */
  racecraft?: boolean;
}

/**
 * A skier AI that reads the same world the player sees: it picks a line, threads obstacles,
 * pops kickers, balances rails and (optionally) throws tricks. Used for rivals, the yeti,
 * the attract-mode camera and the calibration tests.
 */
export class Bot {
  readonly world: World;
  readonly opts: BotOpts;
  private rnd: () => number;
  private planX = 0;
  private planT = 0;
  private wobble = 0;
  private trick: { spin: number; grab: boolean; flip: number } | null = null;
  /** The kicker or rail the bot has committed to: the x of its line and where it starts. */
  private feature: { x: number; z0: number } | null = null;
  private buf: ReturnType<World['near']> = [];
  private thumb: Thumb;
  private readonly react: number;
  /** Where the line must pass next (a gate, a token, the kicker under one), for the speed check. */
  private aim: { x: number; z: number; w: number } | null = null;
  /** Seconds left on a nervous dab of the brakes. */
  private check = 0;
  readonly input: SkierInput = { steer: 0, up: false, down: false, jump: false, grab: false };
  /** When to let go of the gate crouch, in seconds relative to GO (the rocket window is about -0.2..+0.25). */
  private start: number;
  private goSeen = -1;
  private started = false;
  /** Crouched for a roller, and since when. */
  private pumpT = -1;
  private pumpCool = 0;
  /** Committed to a deep carve through a corner (-1, +1), or 0. */
  private commit = 0;

  constructor(world: World, opts: BotOpts) {
    this.world = world; this.opts = opts;
    this.rnd = makeRng(opts.seed * 31 + 7);
    this.react = lerp(0.3, 0.1, clamp(opts.skill, 0, 1));
    this.thumb = new Thumb(this.react, this.rnd);
    this.start = -0.025 + (this.rnd() - 0.5) * 2 * lerp(0.9, 0.26, clamp(opts.skill, 0, 1));
  }

  /** The start gate: crouch through the count and let go on the bot's own idea of GO. */
  private gate(s: Skier): boolean {
    if (this.started) return false;
    const I = this.input;
    if (!s.locked && this.goSeen < 0) this.goSeen = s.t;
    const rel = s.locked ? -s.goIn : s.t - this.goSeen;
    I.steer = 0; I.up = false; I.down = false; I.grab = false;
    I.jump = rel > -1.4 && rel < this.start;
    if (!s.locked && !I.jump) this.started = true;
    return !this.started;
  }

  /** A crest a few metres ahead along the line of travel (how far the snow bulges above a straight line, m). */
  private crest(s: Skier): number {
    const T = this.world.terrain, v = Math.max(s.speed, 1), ux = s.vx / v, uz = s.vz / v;
    const h = (d: number): number => T.heightAt(s.x + ux * d, s.z + uz * d);
    const d = clamp(v * 0.22, 3, 9);
    return h(d) - (h(0) + h(d * 2)) / 2;
  }

  think(s: Skier, dt: number): SkierInput {
    const I = this.input, W = this.world;
    if (this.gate(s)) return I;
    I.steer = 0; I.up = false; I.down = false; I.grab = false;
    if (s.grinding) { I.steer = clamp(s.bal * 2.4, -1, 1); I.jump = false; return I; }
    if (s.airborne) { this.air(s); return I; }
    this.trick = null;
    I.grab = false;

    // Re-plan the line a few times a second.
    this.planT -= dt;
    const v = s.speed, L = clamp(8 + v * 0.62, 10, 34);
    if (this.planT <= 0) { this.planT = 0.1; this.planX = this.plan(s, L); }
    if (this.rnd() < dt * 0.6) this.wobble = (this.rnd() - 0.5) * (1 - this.opts.skill) * 6;
    const tx = this.planX + this.wobble;
    const want = Math.atan2(tx - s.x, L), e = wrapAngle(want - s.heading);
    // Steering is a turn rate: turn toward the target heading hard enough to get there in about an eighth of a second.
    // Lead it: the skis keep turning while a thumb is still held, so let go early by the rider's reaction time.
    const rate = turnRateAt(v) * s.stats.turn, lead = this.opts.analog ? 0.06 : this.react + 0.08;
    let steer = clamp((e - s.steer * rate * lead) / (rate * 0.13), -1, 1);
    // A real corner ahead: a skilled rider commits to one deep carve through it (charging a turbo) and fires
    // it on the exit, instead of feathering a dozen small corrections. Riders past middling skill know it.
    const T = W.terrain, ahead = clamp(v * 1.1, 12, 45), bend = wrapAngle(T.fallYaw(s.z + ahead) - T.fallYaw(s.z));
    if (this.opts.skill > 0.6 && v > 14 && !this.check) {
      if (!this.commit && Math.abs(bend) > 0.35 && Math.sign(tx - s.x) !== -Math.sign(bend) && this.rnd() < dt * 6 * this.opts.skill) this.commit = Math.sign(bend);
      if (this.commit) {
        const into = wrapAngle(s.heading - T.fallYaw(s.z + ahead * 0.5)) * this.commit, edge = T.pisteDist(s.x + s.vx * 0.5, s.z + s.vz * 0.5);
        if (into > 0.3 || bend * this.commit < 0.1 || edge > -2) this.commit = 0;
        else steer = this.commit * Math.max(steer * this.commit, 0.6 + 0.3 * this.opts.skill);
      }
    } else this.commit = 0;
    // Tucking is automatic (run straight and you tuck), so the bot only decides where to point.

    // Kickers: load up the ramp and hold through the lip for a perfect pop.
    let jump = false;
    for (const k of W.kickers) {
      const d = k.z - k.len / 2 - s.z;
      if (Math.abs(s.x - k.x) < k.hw - 0.3 && d < v * 0.3 && d > -k.len) jump = true;
    }
    // Tall rails: ollie onto them.
    if (this.opts.tricks) for (const r of W.rails) {
      if (r.h <= 0.7 || Math.abs(s.x - r.x) > 0.9) continue;
      const d = r.z - r.len / 2 - s.z;
      if (d > 0 && d < v * 0.6) jump = d > v * 0.18;
    }
    // Rollers: crouch over the crest, extend down the back side (riders past middling skill know the trick).
    // Crouching takes both thumbs, so only when the line needs no steering.
    const busy = !this.opts.analog && Math.abs(steer) > 0.45;
    if (!jump && this.opts.skill > 0.45 && v > 10) {
      if (this.pumpT >= 0) {
        if (s.backside() > PUMP.edge + 0.02 || s.t - this.pumpT > 1.6 || busy) { this.pumpT = -1; this.pumpCool = s.t + 0.5; }
        else jump = true;
      } else if (s.t > this.pumpCool && !busy && Math.abs(steer) < 0.3 && this.crest(s) > 0.18) {
        // One look per crest: a less skilled rider often doesn't think of it.
        if (this.rnd() < this.opts.skill) { this.pumpT = s.t; jump = true; } else this.pumpCool = s.t + 0.8;
      }
    } else this.pumpT = -1;
    I.jump = jump;
    // Nerve: below expert level, a rider has a speed that feels too fast and dabs the brakes past it.
    // It is the same brake the player has; it is what makes a skill-0.6 rival slower than a skill-0.9 one.
    const comfort = this.opts.skill >= 0.97 ? Infinity : 16 + this.opts.skill * 28;
    if (this.check > 0) { this.check -= dt; I.down = true; }
    else if (v > comfort && !jump && this.rnd() < dt * 1.5) this.check = 0.25 + this.rnd() * 0.25;
    // Gates and tokens: check speed when the next one is further across than the skis can carve at this speed.
    const gate = this.aim && this.aim.z > s.z + 1 ? this.aim : null;
    if (gate && !jump) {
      const dz = gate.z - s.z, dx = Math.abs(gate.x - s.x) - gate.w * 0.3;
      if (dz < 40 && dx > 0) {
        // How far across the skis can get by then at this speed: drift on the current heading, plus a
        // constant-rate turn toward the gate (offset = w·dz²/2v). Short of it, scrub speed now.
        const side = Math.sign(gate.x - s.x), drift = Math.sin(wrapAngle(s.heading - W.terrain.fallYaw(s.z))) * side * dz;
        const can = drift + (turnRateAt(v) * s.stats.turn * dz * dz) / (2 * v);
        if (dx > can * (0.55 + 0.25 * this.opts.skill) && v > 12) I.down = true;
      }
    }
    // Corners: if the run ahead bends tighter than the skis can turn at this speed, scrub speed first
    // (brake + steer is a power-slide). Riders cut the corner, so allow a little more than the centreline.
    if (!jump && v > 15 && !I.down) {
      const T = W.terrain, avail = turnRateAt(v) * s.stats.turn * (0.95 + 0.2 * this.opts.skill);
      for (let d = 8; d < v * 1.3 + 12; d += 5) {
        const z = s.z + d, e = 6, x0 = T.cx(z - e), x1 = T.cx(z), x2 = T.cx(z + e);
        const d1 = (x2 - x0) / (2 * e), k = Math.abs(x2 - 2 * x1 + x0) / (e * e) / (1 + d1 * d1) ** 1.5;
        if (v * k > avail) { I.down = true; break; }
      }
    }
    // Edge guard: about to run off the side of the piste at speed, scrub it (a power-slide turns harder too).
    if (!jump && v > 15 && !I.down) {
      const t = 0.3 + v * 0.012, px = s.x + s.vx * t, pz = s.z + s.vz * t;
      if (W.terrain.pisteDist(px, pz) > -1.5 && Math.sign(W.terrain.cx(pz) - px) === Math.sign(steer || 1)) I.down = true;
    }
    // Loading a jump takes both thumbs, so a thumb-driven rider can't carve while crouched.
    if (this.opts.analog) I.steer = steer;
    else if (jump) { this.thumb.release(s.t); I.steer = 0; }
    else I.steer = this.thumb.update(steer, s.t);
    return I;
  }

  /** Choose the lateral target at lookahead L: follow the line, gates or features, avoid obstacles. */
  private plan(s: Skier, L: number): number {
    const W = this.world, T = W.terrain, zA = s.z + L, half = W.def.pisteW;
    let desired = T.cx(zA) + this.opts.line * half * 0.55;
    const gate = this.opts.gates?.find(g => !g.passed && !g.missed && g.z > s.z + 1);
    this.aim = gate ? { x: gate.x, z: gate.z, w: gate.w } : null;
    if (gate && gate.z - s.z < 45) {
      // Aim for the gate centre, shading towards the inside of the next turn.
      const nxt = this.opts.gates!.find(g => g.i === gate.i + 1);
      desired = gate.x + (nxt ? Math.sign(nxt.x - gate.x) * gate.w * 0.12 : 0);
      // Steering aims at a point L ahead: scale the offset so the line through it crosses the gate itself.
      desired = s.x + (desired - s.x) * Math.min(2.5, L / Math.max(6, gate.z - s.z));
    }
    let chasing = false;
    if (!gate && this.opts.pickups) {
      // Nearest reachable pickup ahead; for ones hanging in the air, line up the kicker that launches you through them.
      let p: Pickup | null = null;
      for (const q of this.opts.pickups) {
        const dz = q.z - s.z;
        if (q.got || dz < 3 || dz > 60 || Math.abs(q.x - s.x) > dz * 0.8 + 4) continue;
        if (!p || q.z < p.z) p = q;
      }
      if (p) {
        chasing = true; desired = p.x;
        let az = p.z, aw = 2.4;
        if (p.y - T.heightAt(p.x, p.z) > 2.4) {
          const k = W.kickers.find(q => q.z < p.z && p.z - q.z < 45 && q.z - s.z > 2 && Math.abs(q.x - p.x) < q.hw + 4);
          const r = W.rails.find(q => Math.abs(q.z - p.z) < q.len / 2 && Math.abs(q.x - p.x) < 2);
          if (r) { desired = r.x; az = r.z - r.len / 2; aw = 1.2; } else if (k) { desired = k.x; az = k.z - k.len / 2; aw = k.hw; }
        }
        this.aim = { x: desired, z: az, w: aw };
        desired = s.x + (desired - s.x) * Math.min(1.5, L / Math.max(6, az - s.z));
      }
    }
    if (this.opts.seek && !gate && !chasing) {
      let q: { x: number; z: number } | null = null;
      for (const b of this.opts.seek()) {
        const dz = b.z - s.z;
        if (dz < 6 || dz > 55 || Math.abs(b.x - s.x) > dz * 0.45 + 1) continue;
        if (!q || Math.abs(b.x - s.x) + (b.z - q.z) * 0.2 < Math.abs(q.x - s.x)) q = b;
      }
      if (q) { chasing = true; desired = s.x + (q.x - s.x) * Math.min(1, L / Math.max(q.z - s.z, 2)); }
    }
    if (!gate && !chasing && !this.opts.tricks && this.opts.racecraft !== false) {
      // Boost pads within easy reach are worth a small detour.
      for (const b of W.boosts) {
        const dz = b.z - s.z;
        if (dz < 8 || dz > 50 || Math.abs(b.x - s.x) > 2 + dz * 0.22 * this.opts.skill) continue;
        chasing = true; desired = s.x + (b.x - s.x) * Math.min(1, L / Math.max(dz, 2)); break;
      }
      // Slipstream: tuck in behind a racer ahead, and pull out to slingshot past once right on their tail.
      if (!chasing && this.opts.others) {
        let lead: Skier | null = null;
        for (const o of this.opts.others()) {
          if (o === s || !o.grounded || o.tumble > 0) continue;
          const dz = o.z - s.z;
          if (dz < 2 || dz > 32 || Math.abs(o.x - s.x) > 3 + dz * 0.2) continue;
          if (!lead || dz < lead.z - s.z) lead = o;
        }
        if (lead) {
          const dz = lead.z - s.z, close = dz < 6 && s.speed > lead.speed - 0.5;
          const side = s.x >= lead.x ? 1 : -1;
          desired = close ? lead.x + side * 2.6 : lead.x;
        }
      }
    }
    if (this.opts.tricks && !gate && !chasing) {
      if (this.feature && s.z > this.feature.z0 + 1) this.feature = null;
      this.feature ??= this.pickFeature(s);
      const f = this.feature;
      if (f) {
        // Aim along the straight line through the feature's start so we arrive lined up, not still turning.
        const d = f.z0 - s.z;
        desired = d > L ? f.x : s.x + (f.x - s.x) * (L / Math.max(d, 2));
      }
    }
    // Forks: commit to a lane well before the ridge rises between them.
    const fork = T.forkAt(zA) ?? T.forkAt(zA + 35);
    if (fork && !(gate && gate.z - s.z < 60)) {
      const chute = (this.opts.risk ?? 0) >= 0.5, f = Math.max(fork.f, 0.7) / fork.f;
      const lane = (chute ? fork.chute : fork.groom) * f;
      if (!chasing || Math.abs(desired - T.cx(zA) - lane) > (chute ? fork.chuteW : fork.groomW)) desired = T.cx(zA) + lane;
    }
    let best = desired, bestCost = Infinity;
    const span = fork ? 8 : 16, dyn = this.opts.dyn?.() ?? [], v = Math.max(s.speed, 5);
    for (let off = -span; off <= span; off += 2) {
      const cand = desired + off;
      // Hysteresis: sticking with the current line stops it dithering left-right-left in front of a tree.
      let cost = Math.abs(off) * 0.12 + Math.abs(cand - this.planX) * 0.09;
      const pd = T.pisteDist(cand, zA);
      if (pd > 3) cost += 4 + pd * 0.4;
      for (let t = 0.1; t <= 1.01; t += 0.1) {
        const px = s.x + (cand - s.x) * t, pz = s.z + L * t;
        for (const o of W.near(px, pz, 3.5, this.buf)) {
          const d = Math.hypot(o.x - px, o.z - pz) - o.r;
          if (d < 2.2) cost += (2.2 - d) * 3 * (1.4 - t);
        }
        if (!this.opts.tricks) for (const k of W.kickers) if (Math.abs(pz - k.z) < k.len && Math.abs(px - k.x) < k.hw + 1) cost += 0.75;
        // Crevasses: too slow to clear the slot? Then only a snow bridge will do.
        if (T.crevasses.length) {
          const cv = T.crevasseAt(px, pz);
          if (cv && s.speed < cv.f.w * 2.6) cost += 8 * cv.open;
        }
        for (const o of dyn) {
          const tau = (L * t) / v, d = Math.hypot(o.x + o.vx * tau - px, o.z + o.vz * tau - pz) - o.r;
          if (d < 3) cost += (3 - d) * 4 * (1.4 - t);
        }
      }
      if (cost < bestCost) { bestCost = cost; best = cand; }
    }
    return best;
  }

  /** Nearest kicker or rail ahead that can still be lined up from here. */
  private pickFeature(s: Skier): { x: number; z0: number } | null {
    const W = this.world;
    let best: { x: number; z0: number } | null = null;
    const consider = (x: number, z0: number): void => {
      const d = z0 - s.z;
      if (d < 3 || d > 70 || Math.abs(x - s.x) > 2 + (d - 3) * 0.42) return;
      if (!best || z0 < best.z0) best = { x, z0 };
    };
    for (const k of W.kickers) consider(k.x, k.z - k.len / 2);
    for (const r of W.rails) consider(r.x, r.z - r.len / 2);
    return best;
  }

  private air(s: Skier): void {
    const I = this.input;
    I.jump = false;
    if (!this.opts.tricks) { I.steer = 0; return; }
    if (!this.trick) {
      // Predict hang time by stepping the arc against the ground.
      let t = 0, y = s.y, vy = s.vy;
      while (t < 4) { t += 0.05; vy -= G_AIR * 0.05; y += vy * 0.05; if (y < this.world.rideY(s.x + s.vx * t, s.z + s.vz * t)) break; }
      const usable = t - 0.45;
      const halfTurns = Math.max(0, Math.floor((usable * 7.4 * s.stats.spin) / Math.PI - 0.3));
      const spin = Math.min(halfTurns, Math.round(2 + this.opts.skill * 4)) * Math.PI * (this.rnd() < 0.5 ? 1 : -1);
      const flip = usable > 1.1 && this.opts.skill > 0.6 && this.rnd() < 0.4 ? -Math.PI * 2 : 0;
      this.trick = { spin: halfTurns >= 2 ? spin : 0, grab: usable > 0.5, flip };
    }
    const tr = this.trick;
    if (tr.spin && Math.abs(s.airSpin) < Math.abs(tr.spin) - 0.55) I.steer = Math.sign(tr.spin);
    if (tr.flip && s.airPitch > tr.flip + 0.5) I.down = true;
    I.grab = tr.grab && s.airTime > 0.15 && s.vy > -8;
  }
}
