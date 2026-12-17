import { clamp } from '../core/math';

/**
 * Touch scheme "hold": the screen is split down the middle, and every input is a hold.
 *
 *  On the snow
 *  - Hands off: the skis run straight down the fall line in a tuck. Letting go is always safe and fast.
 *  - Hold one side: carve that way. The longer you hold, the further across the hill you carve; let go and
 *    the skis swing back to straight.
 *  - Hold both (a beat, so a quick side switch doesn't count): crouch and load a jump. Lift either thumb
 *    to pop; hold both up a kicker and ride off the lip for a perfect pop.
 *  - Drag a held finger down: brake (power-slide if you are also carving).
 *  - Swipe a thumb up: fire the power-up you are carrying (race mode).
 *
 *  In the air
 *  - Press a side to spin, both to backflip. Every extra rotation multiplies the trick, but you must let
 *    go in time to land: the skier straightens up as soon as you release.
 *  - Hold nothing on a big air: the skier grabs for style points.
 *
 * Pure logic (no DOM) so it can be unit-tested: feed it pointer downs, moves and ups with timestamps in
 * seconds, and sample it once per frame.
 */
export const HOLD = {
  /** Both thumbs down this long arms a jump; a shorter overlap is just switching sides. */
  armTime: 0.15,
  /** Seconds of holding to reach the full carve angle. */
  edgeRamp: 0.45,
  /** Carve depth (0..1) the instant a side goes down: a tap is a gentle line change. */
  edgeStart: 0.4,
  /** Vertical drag (px) that counts as a brake. */
  dragY: 34,
  /** Air time, with no finger down, before the skier grabs by themself. */
  autoGrab: 0.5,
} as const;

export interface HoldSample {
  steer: number; up: boolean; down: boolean; jump: boolean; grab: boolean;
  /** Abandon a loaded jump without popping. */
  drop: boolean;
  /** Fire the carried power-up (one frame). */
  item: boolean;
}

/** Something worth drawing feedback for: a finger landing, or a pop. */
export interface HoldMark { kind: 'touch' | 'pop'; x: number; y: number; side: number }

interface Touch { id: number; side: 1 | -1; x: number; y0: number; y: number; t0: number; flicked: boolean }

export class HoldControls {
  private touches: Touch[] = [];
  /** Both thumbs have been down long enough: lifting either one pops. */
  private armed = false;
  private airSince = -1;
  private lastUp = -9;
  private dropNext = false;
  private itemNext = false;
  readonly marks: HoldMark[] = [];

  /** A finger went down at x (of a surface `width` wide). */
  down(id: number, x: number, y: number, t: number, width: number): void {
    const side: 1 | -1 = x < width / 2 ? 1 : -1; // steer +1 turns left
    this.touches = this.touches.filter(o => o.id !== id);
    this.touches.push({ id, side, x, y0: y, y, t0: t, flicked: false });
    this.marks.push({ kind: 'touch', x, y, side });
  }

  move(id: number, y: number): void {
    const o = this.touches.find(q => q.id === id);
    if (!o) return;
    o.y = y;
    if (!o.flicked && o.y0 - y > HOLD.dragY) { o.flicked = true; this.itemNext = true; }
  }

  up(id: number, t: number): void {
    const o = this.touches.find(q => q.id === id);
    if (!o) return;
    this.touches = this.touches.filter(q => q !== o);
    this.lastUp = t;
    if (this.armed) {
      // The skier pops on the next sample, when the jump input lets go.
      this.armed = false;
      this.marks.push({ kind: 'pop', x: o.x, y: o.y, side: 0 });
    }
  }

  clear(): void { this.touches = []; this.armed = false; this.marks.length = 0; this.airSince = -1; this.dropNext = false; this.itemNext = false; }

  get held(): number { return this.touches.length; }

  /** Resolve gestures at time t and return the controls to apply. */
  sample(t: number, airborne: boolean): HoldSample {
    const out: HoldSample = { steer: 0, up: false, down: false, jump: false, grab: false, drop: false, item: this.itemNext };
    this.itemNext = false;
    if (airborne) { if (this.airSince < 0) this.airSince = t; } else this.airSince = -1;
    if (this.dropNext) { out.drop = true; this.dropNext = false; }
    let left: Touch | null = null, right: Touch | null = null;
    for (const o of this.touches) {
      if (o.side > 0) { if (!left || o.t0 > left.t0) left = o; } else if (!right || o.t0 > right.t0) right = o;
    }
    const drag = this.touches.some(o => o.y - o.y0 > HOLD.dragY);

    if (airborne) {
      // Thumbs left down from the ground don't arm anything in the air.
      this.armed = false;
      if (left && right) out.down = true; // backflip
      else if (left || right) out.steer = (left ?? right)!.side;
      else if (this.airSince >= 0 && t - this.airSince > HOLD.autoGrab && t - this.lastUp > 0.15) out.grab = true;
      return out;
    }

    if (left && right) {
      // Both down: a brake drag wins; otherwise tuck, and once held a beat, crouch and arm the jump.
      if (drag) { out.down = true; this.armed = false; return out; }
      out.up = true;
      if (t - Math.max(left.t0, right.t0) >= HOLD.armTime) { this.armed = true; out.jump = true; }
      return out;
    }
    const o = left ?? right;
    if (!o) { out.up = true; return out; } // hands off: straight and tucked
    const age = t - o.t0;
    out.steer = o.side * clamp(HOLD.edgeStart + (age / HOLD.edgeRamp) * (1 - HOLD.edgeStart), HOLD.edgeStart, 1);
    if (drag) out.down = true;
    return out;
  }

  /** Request a crouch cancel on the next sample (e.g. the run was paused mid-hold). */
  cancel(): void { this.dropNext = true; this.armed = false; }
}
