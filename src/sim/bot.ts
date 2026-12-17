import { clamp, makeRng, wrapAngle } from '../core/math';
import type { Gate, Pickup, World } from '../world/world';
import { G_AIR, STEER, type Skier, type SkierInput } from './skier';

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
  readonly input: SkierInput = { steer: 0, up: false, down: false, jump: false, grab: false };

  constructor(world: World, opts: BotOpts) {
    this.world = world; this.opts = opts;
    this.rnd = makeRng(opts.seed * 31 + 7);
  }

  think(s: Skier, dt: number): SkierInput {
    const I = this.input, W = this.world;
    I.steer = 0; I.up = false; I.down = false; I.grab = false;
    if (s.grinding) { I.steer = clamp(s.bal * 2.4, -1, 1); I.jump = false; return I; }
    if (s.airborne) { this.air(s); return I; }
    this.trick = null;
    I.grab = false;

    // Re-plan the line a few times a second.
    this.planT -= dt;
    const v = s.speed, L = clamp(8 + v * 0.55, 10, 30);
    if (this.planT <= 0) { this.planT = 0.1; this.planX = this.plan(s, L); }
    if (this.rnd() < dt * 0.6) this.wobble = (this.rnd() - 0.5) * (1 - this.opts.skill) * 6;
    const tx = this.planX + this.wobble;
    const want = Math.atan2(tx - s.x, L), e = wrapAngle(want - s.heading);
    // Steering asks for a carve angle off the fall line; lead it a little while the skis are still swinging.
    I.steer = clamp((wrapAngle(want - W.terrain.fallYaw(s.z)) + e * 0.35) / STEER.carve, -1, 1);
    I.up = Math.abs(e) < 0.28 && this.rnd() < 0.55 + this.opts.skill * 0.45;
    if (v < 4 && Math.abs(e) < 0.6) I.up = true;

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
    I.jump = jump;
    return I;
  }

  /** Choose the lateral target at lookahead L: follow the line, gates or features, avoid obstacles. */
  private plan(s: Skier, L: number): number {
    const W = this.world, T = W.terrain, zA = s.z + L, half = W.def.pisteW;
    let desired = T.cx(zA) + this.opts.line * half * 0.55;
    const gate = this.opts.gates?.find(g => !g.passed && !g.missed && g.z > s.z + 1);
    if (gate && gate.z - s.z < 45) {
      // Aim for the gate centre, shading towards the inside of the next turn.
      const nxt = this.opts.gates!.find(g => g.i === gate.i + 1);
      desired = gate.x + (nxt ? Math.sign(nxt.x - gate.x) * gate.w * 0.12 : 0);
      if (gate.z - s.z > L) desired = s.x + (desired - s.x) * (L / (gate.z - s.z));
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
        if (p.y - T.heightAt(p.x, p.z) > 2.4) {
          const k = W.kickers.find(q => q.z < p.z && p.z - q.z < 45 && q.z - s.z > 2 && Math.abs(q.x - p.x) < q.hw + 4);
          const r = W.rails.find(q => Math.abs(q.z - p.z) < q.len / 2 && Math.abs(q.x - p.x) < 2);
          if (r) desired = r.x; else if (k) desired = k.x;
        }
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
