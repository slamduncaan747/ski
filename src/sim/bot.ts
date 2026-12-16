import { clamp, makeRng, wrapAngle } from '../core/math';
import type { Gate, Pickup, World } from '../world/world';
import { G_AIR, type Skier, type SkierInput } from './skier';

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
    I.steer = clamp(e * 3.6, -1, 1);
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
      if (r.h <= 0.7 || Math.abs(s.x - r.x) > 0.6) continue;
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
    if (this.opts.tricks && !gate && !chasing) {
      const k = W.kickers.find(q => q.z - s.z > 6 && q.z - s.z < 70);
      const r = W.rails.find(q => q.z - q.len / 2 - s.z > 4 && q.z - q.len / 2 - s.z < 55);
      if (r && (!k || r.z < k.z)) desired = r.x; else if (k) desired = k.x;
    }
    let best = desired, bestCost = Infinity;
    for (let off = -16; off <= 16; off += 2) {
      const cand = desired + off;
      let cost = Math.abs(off) * 0.12;
      const lx = cand - T.cx(zA);
      if (Math.abs(lx) > half + 3) cost += 4 + (Math.abs(lx) - half) * 0.4;
      for (let t = 0.2; t <= 1.01; t += 0.2) {
        const px = s.x + (cand - s.x) * t, pz = s.z + L * t;
        for (const o of W.near(px, pz, 3.5, this.buf)) {
          const d = Math.hypot(o.x - px, o.z - pz) - o.r;
          if (d < 2.2) cost += (2.2 - d) * 6 * (1.4 - t);
        }
        if (!this.opts.tricks) for (const k of W.kickers) if (Math.abs(pz - k.z) < k.len && Math.abs(px - k.x) < k.hw + 1) cost += 1.5;
      }
      if (cost < bestCost) { bestCost = cost; best = cand; }
    }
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
