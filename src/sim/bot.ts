import { clamp, wrapAngle } from '../core/math';
import type { Controls, Skier } from './skier';

/**
 * A rival's thumbs. It aims at a point down its racing line and steers for it with the same Controls the
 * player has: no extra grip, no extra speed. Skill sets how tidy its line is, how often it commits to a
 * carve for a turbo, and whether it tricks off jumps.
 */
export class Bot {
  readonly ctl: Controls = { steer: 0, hop: false };
  /** Wanders slowly so the pack spreads across the track. */
  private lane = 0;
  private laneT = 0;
  private wobble = 0;
  private hopHeld = 0;
  /** A short "mistake" now and then (worse for low skill). */
  private slack = 0;
  /** 0..1 engine efficiency applied by the race (rubber band and class). */
  pace = 1;

  constructor(readonly skill: number, private readonly rnd: () => number) {
    this.lane = (rnd() - 0.5) * 4;
  }

  think(sk: Skier, dt: number): Controls {
    const t = sk.track, c = this.ctl;
    this.laneT -= dt;
    if (this.laneT <= 0) { this.lane = (this.rnd() - 0.5) * (7 - this.skill * 4); this.laneT = 2 + this.rnd() * 3; }
    if (this.slack > 0) this.slack -= dt;
    else if (this.rnd() < dt * (1 - this.skill) * 0.12) this.slack = 0.3 + this.rnd() * 0.5;

    const look = clamp(sk.speed * 0.55, 7, 19);
    const sa = sk.s + look, i = t.idx(sa);
    const hw = t.hw[i];
    const d = clamp(t.line[i] * (0.55 + 0.45 * this.skill) + this.lane, -hw + 2, hw - 2);
    const p = t.point(sa, d);
    const want = Math.atan2(p.x - sk.x, p.z - sk.z);
    // Aim with the skis, but correct for a skid by looking at where the body is actually going.
    const motion = sk.speed > 6 ? Math.atan2(sk.vx, sk.vz) : sk.yaw;
    const err = wrapAngle(want - (sk.yaw * 0.7 + (sk.yaw + wrapAngle(motion - sk.yaw)) * 0.3));
    this.wobble += (this.rnd() - 0.5) * dt * 2;
    this.wobble *= 1 - dt;
    let steer = clamp(-err * 2.6 + this.wobble * (1 - this.skill) * 0.6, -1, 1);
    // Good racers commit to the carve (and its turbo) once a turn is clearly on.
    if (Math.abs(steer) > 0.32 && this.rnd() < this.skill) steer = Math.sign(steer) * Math.max(Math.abs(steer), 0.6);
    if (this.slack > 0) steer *= 0.3;
    c.steer = steer;

    // Hop at lips and trick in the air.
    if (this.hopHeld > 0) { this.hopHeld -= dt; c.hop = true; return c; }
    c.hop = false;
    if (sk.grounded && sk.nearLip(sk.s, Math.max(1.5, sk.speed * 0.06)) && this.rnd() < this.skill * 0.9) this.hopHeld = 0.05;
    else if (!sk.grounded && sk.canTrick && !sk.tricked && sk.airT > 0.12 && this.rnd() < this.skill) this.hopHeld = 0.05;
    return c;
  }
}
