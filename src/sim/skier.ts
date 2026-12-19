import { clamp, sign, wrapAngle } from '../core/math';
import { DS, F_LIP, Hit, type Track } from '../track/track';

export interface Controls {
  /** -1..1, + steers right. */
  steer: number;
  /** Hop / trick button (held). */
  hop: boolean;
}

/** Every number that shapes the feel, in one place. */
export const PHYS = {
  g: 12,
  /** Air drag (per m) normally and tucked (hands off the steering). */
  cd: 0.0046, cdTuck: 0.0034,
  mu: 0.025,
  /** Skating keeps you moving on the flats. */
  skateV: 13, skateA: 1.4,
  /** Yaw: rate = turnA / speed, capped. */
  turnA: 31, turnMax: 2.5, airTurn: 2.4,
  /** Lateral grip (m/s^2) on snow and ice. */
  grip: 27, gripIce: 11,
  hopV: 4.4,
  /** Turbo push and the drag cut while it lasts. */
  boostA: 11, boostDrag: 0.5, boostTop: 36,
  /** Carve charge thresholds (s) for blue, orange, purple, and the turbo each gives (s). */
  tiers: [0.5, 1.15, 2.0], burst: [0.55, 1.0, 1.55],
  /** Release grace: a brief let-go keeps the carve. */
  grace: 0.12,
  radius: 0.55,
  wallRest: 0.25,
  hardLand: 14,
  vmax: 46,
} as const;

export type Tier = 0 | 1 | 2 | 3;

/** Something happened worth sound/FX: the race layer drains these each frame. */
export type SkierEvent =
  | { k: 'turbo'; tier: Tier } | { k: 'wall'; v: number } | { k: 'land'; v: number; hard: boolean }
  | { k: 'hop' } | { k: 'trick' } | { k: 'fall' } | { k: 'respawn' } | { k: 'pad' } | { k: 'stun' } | { k: 'tierUp'; tier: Tier };

/**
 * One skier on a track. Gravity pulls, the skis grip sideways (carve) or slide (skid), walls bounce, and
 * lips launch. The player and every rival run exactly this code with the same Controls.
 */
export class Skier {
  x = 0; y = 0; z = 0;
  vx = 0; vy = 0; vz = 0;
  yaw = 0;
  hint = 0;
  grounded = true;
  airT = 0;
  s = 0; d = 0;
  speed = 0;
  /** Normal of the snow underfoot (for posing). */
  nx = 0; ny = 1; nz = 0;
  /** Carve: seconds charged, direction, current tier. */
  charge = 0; chargeDir = 0; tier: Tier = 0;
  private releaseT = 0;
  boostT = 0;
  stunT = 0;
  invulnT = 0;
  respawnT = 0;
  /** Trick state: allowed this air, done, animation time. */
  canTrick = false; tricked = false; trickT = 0;
  hopPrev = false;
  /** Slip angle (rad) of the skis vs the motion; > ~0.2 is a skid. */
  slip = 0;
  steerNow = 0;
  /** On an ice stretch this step (for sound). */
  onIce = false;
  lastSafe = 0;
  /** Extra forward push (m/s^2) the race may give a rival for its class; 0 for the player. */
  assist = 0;
  readonly events: SkierEvent[] = [];
  private readonly hit = new Hit();
  private onPad = false;

  constructor(readonly track: Track) {}

  /** Stand at track coordinates, facing down the track. */
  place(s: number, d: number, v = 0): void {
    const t = this.track, p = t.point(s, d, 0.02);
    this.x = p.x; this.y = p.y; this.z = p.z;
    this.hint = t.idx(s);
    this.yaw = t.heading(s);
    const i = this.hint;
    this.vx = t.tx[i] * v; this.vy = t.ty[i] * v; this.vz = t.tz[i] * v;
    this.grounded = true; this.airT = 0; this.s = s; this.d = d; this.lastSafe = s;
    this.charge = 0; this.tier = 0; this.boostT = 0; this.stunT = 0; this.canTrick = false; this.tricked = false;
  }

  get stunned(): boolean { return this.stunT > 0; }
  get boosting(): boolean { return this.boostT > 0; }

  /** Spin out (snowballs, ice patches). Returns false while invulnerable. */
  stun(t = 1.0): boolean {
    if (this.invulnT > 0 || this.respawnT > 0 || this.boostT > 0.9) return false;
    this.stunT = Math.max(this.stunT, t);
    this.charge = 0; this.tier = 0;
    this.events.push({ k: 'stun' });
    return true;
  }

  boost(t: number): void { this.boostT = Math.max(this.boostT, t); }

  step(dt: number, c: Controls): void {
    const P = PHYS, t = this.track, h = this.hit;
    if (this.respawnT > 0) {
      this.respawnT -= dt;
      if (this.respawnT <= 0) { this.place(Math.max(2, this.lastSafe - 8), 0, 14); this.invulnT = 2; this.events.push({ k: 'respawn' }); }
      return;
    }
    this.invulnT = Math.max(0, this.invulnT - dt);
    this.boostT = Math.max(0, this.boostT - dt);
    const stunned = this.stunT > 0;
    if (stunned) {
      this.stunT = Math.max(0, this.stunT - dt);
      if (this.stunT === 0 && Math.hypot(this.vx, this.vz) > 1) this.yaw = Math.atan2(this.vx, this.vz);
    }
    const steer = stunned ? 0 : clamp(c.steer, -1, 1);
    this.steerNow = steer;
    const hopEdge = c.hop && !this.hopPrev && !stunned;
    this.hopPrev = c.hop;
    if (this.trickT > 0) this.trickT = Math.max(0, this.trickT - dt);

    t.query(this.x, this.y, this.z, this.hint, h);
    this.hint = h.i;
    let spd = Math.hypot(this.vx, this.vy, this.vz);

    if (this.grounded) {
      const nx = h.nx, ny = h.ny, nz = h.nz;
      this.nx = nx; this.ny = ny; this.nz = nz;
      // Skis' forward and right in the snow plane.
      let fx = Math.sin(this.yaw), fy = 0, fz = Math.cos(this.yaw);
      const fn = fx * nx + fz * nz;
      fx -= fn * nx; fy -= fn * ny; fz -= fn * nz;
      const fl = Math.hypot(fx, fy, fz) || 1; fx /= fl; fy /= fl; fz /= fl;
      const rx = fy * nz - fz * ny, ry = fz * nx - fx * nz, rz = fx * ny - fy * nx;
      let vf = this.vx * fx + this.vy * fy + this.vz * fz;
      let vl = this.vx * rx + this.vy * ry + this.vz * rz;
      const vn = this.vx * nx + this.vy * ny + this.vz * nz;

      // Carve charge: hold a turn, release (or switch sides) to fire.
      const carving = Math.abs(steer) > 0.5 && spd > 9;
      if (carving && (this.chargeDir === 0 || sign(steer) === this.chargeDir)) {
        this.chargeDir = sign(steer);
        this.charge += dt * (0.65 + 0.35 * Math.abs(steer)) * (h.ice ? 1.25 : 1);
        this.releaseT = 0;
        const tier: Tier = this.charge >= P.tiers[2] ? 3 : this.charge >= P.tiers[1] ? 2 : this.charge >= P.tiers[0] ? 1 : 0;
        if (tier > this.tier) this.events.push({ k: 'tierUp', tier });
        this.tier = tier;
      } else if (this.chargeDir !== 0) {
        const flipped = carving && sign(steer) !== this.chargeDir;
        this.releaseT += dt;
        if (flipped || this.releaseT > P.grace || spd < 6) {
          if (this.tier > 0) { this.boost(P.burst[this.tier - 1]); this.events.push({ k: 'turbo', tier: this.tier }); }
          this.charge = 0; this.tier = 0; this.chargeDir = 0; this.releaseT = 0;
          if (flipped) { this.chargeDir = sign(steer); this.charge = dt; }
        }
      }

      // Steering: yaw rate falls with speed; a held carve turns a little tighter.
      const rate = Math.min(P.turnMax, P.turnA / Math.max(spd, 6)) * (this.chargeDir !== 0 && this.charge > 0.25 ? 1.12 : 1);
      this.yaw -= steer * rate * dt;

      // Grip: rotate the motion toward the skis; past the grip limit the skis skid and scrub speed.
      this.onIce = h.ice;
      const grip = (h.ice ? P.gripIce : P.grip) * Math.max(0.3, ny);
      this.slip = Math.atan2(Math.abs(vl), Math.abs(vf) + 0.01);
      if (stunned) {
        // Spinning out: no grip, just sliding to a crawl (the spin itself is drawn, not simulated).
        vl *= 1 - Math.min(1, dt * 2);
      } else {
        // The edges push sideways only: at a small slip angle that bends the path almost for free (a carve);
        // at a big one most of it is braking (a skid).
        vl -= sign(vl) * Math.min(Math.abs(vl), grip * dt);
        if (vf < 0) vf *= 1 - Math.min(1, dt * 3);
      }

      // Forces in the snow plane: gravity, drag, friction, skating, turbo.
      const tuck = Math.abs(steer) < 0.2 && !stunned;
      const cd = (tuck ? P.cdTuck : P.cd) * (this.boostT > 0 ? P.boostDrag : 1);
      let af = -P.g * fy - cd * vf * Math.abs(vf) - P.mu * P.g * ny * sign(vf);
      if (vf < P.skateV && !stunned) af += (P.skateV - vf) * P.skateA / P.skateV * 6;
      if (this.boostT > 0) af += P.boostA * clamp(1 - vf / P.boostTop, 0, 1) * 2.2;
      if (!stunned) af += this.assist;
      if (stunned) af -= vf * 1.6;
      // Gravity's sideways part (banks pull you down the slope, toward the inside of a berm).
      const al = -P.g * ry;
      vf += af * dt; vl += al * dt;
      // Gravity into the snow too: over a crest faster than it can hold you, you take off.
      const vnG = vn - P.g * ny * dt;
      this.vx = fx * vf + rx * vl + nx * vnG;
      this.vy = fy * vf + ry * vl + ny * vnG;
      this.vz = fz * vf + rz * vl + nz * vnG;

      if (hopEdge) {
        this.vx += nx * P.hopV; this.vy += ny * P.hopV; this.vz += nz * P.hopV;
        this.grounded = false; this.airT = 0; this.canTrick = this.nearLip(h.s, 7); this.tricked = false;
        this.events.push({ k: 'hop' });
      }
    } else {
      this.airT += dt;
      this.vy -= P.g * dt;
      const k = 0.0011 * spd;
      this.vx -= this.vx * k * dt; this.vy -= this.vy * k * dt; this.vz -= this.vz * k * dt;
      this.yaw -= steer * P.airTurn * dt * 0.6;
      // Ease the skis toward the direction of travel so landings line up.
      const my = Math.atan2(this.vx, this.vz);
      if (Math.hypot(this.vx, this.vz) > 3) this.yaw += wrapAngle(my - this.yaw) * Math.min(1, dt * 2.2);
      if (hopEdge && this.canTrick && !this.tricked && this.airT < 0.9) {
        this.tricked = true; this.trickT = 0.55; this.events.push({ k: 'trick' });
      }
    }

    spd = Math.hypot(this.vx, this.vy, this.vz);
    if (spd > P.vmax) { const k = P.vmax / spd; this.vx *= k; this.vy *= k; this.vz *= k; }
    const prevI = this.hint;
    this.x += this.vx * dt; this.y += this.vy * dt; this.z += this.vz * dt;

    // Where are we now?
    t.query(this.x, this.y, this.z, this.hint, h);
    this.hint = h.i; this.s = h.s; this.d = h.d;
    const crossedLip = h.i > prevI ? this.lipBetween(prevI, h.i + 1) : false;

    if (this.grounded) {
      const vn = this.vx * h.nx + this.vy * h.ny + this.vz * h.nz;
      if (!h.ground || h.h > 0.4 || crossedLip || vn > 0.6) {
        this.grounded = false; this.airT = 0; this.tricked = false;
        this.canTrick = crossedLip || vn > 2.2 || this.nearLip(h.s, 3);
        if (!h.ground) this.canTrick = this.canTrick || crossedLip;
      } else {
        this.x -= h.nx * h.h; this.y -= h.ny * h.h; this.z -= h.nz * h.h;
        this.vx -= h.nx * vn; this.vy -= h.ny * vn; this.vz -= h.nz * vn;
      }
    } else if (h.ground && h.h <= 0 && h.h > -2.5) {
      // Landing.
      const vn = -(this.vx * h.nx + this.vy * h.ny + this.vz * h.nz);
      this.x -= h.nx * h.h; this.y -= h.ny * h.h; this.z -= h.nz * h.h;
      if (vn > 0) { this.vx += h.nx * vn; this.vy += h.ny * vn; this.vz += h.nz * vn; }
      const hard = vn > P.hardLand && !this.tricked;
      if (hard) { this.vx *= 0.78; this.vy *= 0.78; this.vz *= 0.78; }
      const my = Math.atan2(this.vx, this.vz), off = Math.abs(wrapAngle(my - this.yaw));
      if (off > 1.4 && Math.hypot(this.vx, this.vz) > 8) this.stun(0.9);
      if (this.tricked && this.trickT < 0.2 && !this.stunned) { this.boost(0.8); this.events.push({ k: 'turbo', tier: 1 }); }
      this.events.push({ k: 'land', v: vn, hard });
      this.grounded = true; this.canTrick = false; this.tricked = false; this.trickT = 0;
    }

    // Walls and divider islands.
    const r = P.radius, wl = h.wallL, wr = h.wallR;
    let push = 0;
    if (wr && h.d > h.hw - r) push = h.hw - r - h.d;
    else if (wl && h.d < -h.hw + r) push = -h.hw + r - h.d;
    const dpush = t.dividerPush(h.s, h.d, r);
    if (dpush !== 0) push = dpush;
    if (push !== 0) {
      this.x += h.rx * push; this.y += h.ry * push; this.z += h.rz * push;
      const vr = this.vx * h.rx + this.vy * h.ry + this.vz * h.rz;
      if (vr * push < 0) {
        const imp = Math.abs(vr);
        const k = -vr * (1 + P.wallRest);
        this.vx += h.rx * k; this.vy += h.ry * k; this.vz += h.rz * k;
        const sp = Math.hypot(this.vx, this.vy, this.vz) || 1, scrub = clamp(imp / sp, 0, 1) * 0.32;
        this.vx *= 1 - scrub; this.vy *= 1 - scrub; this.vz *= 1 - scrub;
        // Turn the skis off the wall so you don't grind along it.
        const ty = Math.atan2(h.tx, h.tz);
        this.yaw += wrapAngle(ty - this.yaw) * clamp(imp / 8, 0.2, 0.8);
        if (imp > 2.5) { this.events.push({ k: 'wall', v: imp }); this.charge = 0; this.tier = 0; this.chargeDir = 0; }
      }
    }

    // Dash pads.
    let pad = false;
    if (this.grounded) for (const p of t.pads) if (h.s >= p.s0 && h.s <= p.s1 && h.d >= p.d0 && h.d <= p.d1) { pad = true; break; }
    if (pad && !this.onPad) { this.boost(1.1); this.events.push({ k: 'pad' }); }
    this.onPad = pad;

    // Fell off or into a gap.
    if (!this.grounded && (h.h < -10 || this.airT > 6)) {
      this.respawnT = 1.1; this.events.push({ k: 'fall' });
      this.vx = this.vy = this.vz = 0;
    }
    if (this.grounded && h.ground && Math.abs(h.d) < h.hw - 1.5) this.lastSafe = h.s;
    this.speed = Math.hypot(this.vx, this.vy, this.vz);
  }

  private lipBetween(a: number, b: number): boolean {
    const f = this.track.flags;
    for (let i = a; i <= b && i < f.length; i++) if (f[i] & F_LIP) return true;
    return false;
  }

  /** Is a jump lip within `m` metres ahead of (or just behind) s? */
  nearLip(s: number, m: number): boolean {
    const f = this.track.flags, i0 = Math.max(0, Math.floor(s / DS) - 2), i1 = Math.min(f.length - 1, Math.floor((s + m) / DS));
    for (let i = i0; i <= i1; i++) if (f[i] & F_LIP) return true;
    return false;
  }
}
