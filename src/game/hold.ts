import { clamp } from '../core/math';

/**
 * Touch scheme "hold": the screen is split down the middle, and every input is a hold.
 *
 *  On the snow
 *  - Hold one side: carve that way. The edge bites harder the longer you hold, so short holds steer gently.
 *  - Hold both: tuck for speed and load your legs for a jump.
 *  - Lift both together: pop. Hold both up a kicker and let go at the lip for a perfect pop.
 *  - Lift one finger first: no jump; you roll straight into a carve on the side still held.
 *  - Drag a held finger down: brake (power-slide if you are also carving).
 *
 *  In the air
 *  - Hold one side: spin that way. Hold both: backflip. Every extra rotation multiplies the trick, but you
 *    must let go in time to land: the skier straightens up as soon as you release.
 *  - Hold nothing on a big air: the skier grabs for style points.
 *
 * Pure logic (no DOM) so it can be unit-tested: feed it pointer downs, moves and ups with timestamps in
 * seconds, and sample it once per frame.
 */
export const HOLD = {
  /** Both fingers must lift within this window of each other to pop. */
  releaseWindow: 0.12,
  /** Seconds of holding to reach full edge. */
  edgeRamp: 0.22,
  /** Edge angle the instant a side goes down. */
  edgeStart: 0.55,
  /** Vertical drag (px) that counts as a brake. */
  dragY: 34,
  /** Air time, with no finger down, before the skier grabs by themself. */
  autoGrab: 0.5,
} as const;

export interface HoldSample {
  steer: number; up: boolean; down: boolean; jump: boolean; grab: boolean;
  /** Abandon a loaded jump without popping. */
  drop: boolean;
}

/** Something worth drawing feedback for: a finger landing, or a pop. */
export interface HoldMark { kind: 'touch' | 'pop'; x: number; y: number; side: number }

interface Touch { id: number; side: 1 | -1; x: number; y0: number; y: number; t0: number }

export class HoldControls {
  private touches: Touch[] = [];
  /** Both sides were held: the next release decides between a pop and a hand-off into a carve. */
  private loaded = false;
  /** A first finger lifted out of a loaded hold at this time; the other must follow within the window. */
  private liftT = -1;
  private liftX = 0;
  private liftY = 0;
  private airSince = -1;
  private lastUp = -9;
  private dropNext = false;
  readonly marks: HoldMark[] = [];

  /** A finger went down at x (of a surface `width` wide). */
  down(id: number, x: number, y: number, t: number, width: number): void {
    const side: 1 | -1 = x < width / 2 ? 1 : -1; // steer +1 turns left
    this.touches = this.touches.filter(o => o.id !== id);
    this.touches.push({ id, side, x, y0: y, y, t0: t });
    this.marks.push({ kind: 'touch', x, y, side });
  }

  move(id: number, y: number): void {
    const o = this.touches.find(q => q.id === id);
    if (o) o.y = y;
  }

  up(id: number, t: number): void {
    const o = this.touches.find(q => q.id === id);
    if (!o) return;
    this.touches = this.touches.filter(q => q !== o);
    this.lastUp = t;
    if (!this.loaded) return;
    if (this.liftT < 0) {
      // First finger out of a two-handed hold: start the pop window.
      this.liftT = t; this.liftX = o.x; this.liftY = o.y;
      if (!this.touches.length) this.pop(o); // both lifted in the same event
    } else if (t - this.liftT <= HOLD.releaseWindow && !this.touches.length) this.pop(o);
  }

  private pop(o: Touch): void {
    this.loaded = false; this.liftT = -1;
    this.marks.push({ kind: 'pop', x: (this.liftX + o.x) / 2, y: (this.liftY + o.y) / 2, side: 0 });
  }

  clear(): void { this.touches = []; this.loaded = false; this.liftT = -1; this.marks.length = 0; this.airSince = -1; this.dropNext = false; }

  get held(): number { return this.touches.length; }

  /** Resolve gestures at time t and return the controls to apply. */
  sample(t: number, airborne: boolean): HoldSample {
    const out: HoldSample = { steer: 0, up: false, down: false, jump: false, grab: false, drop: false };
    if (airborne) { if (this.airSince < 0) this.airSince = t; } else this.airSince = -1;
    if (this.dropNext) { out.drop = true; this.dropNext = false; }
    // The pop window ran out with a finger still down: it was a hand-off, not a jump.
    if (this.loaded && this.liftT >= 0 && t - this.liftT > HOLD.releaseWindow) {
      this.loaded = false; this.liftT = -1; out.drop = true;
    }
    let left: Touch | null = null, right: Touch | null = null;
    for (const o of this.touches) {
      if (o.side > 0) { if (!left || o.t0 > left.t0) left = o; } else if (!right || o.t0 > right.t0) right = o;
    }
    const drag = this.touches.some(o => o.y - o.y0 > HOLD.dragY);

    if (airborne) {
      // Fingers left down from the ground don't count as a pop any more.
      this.loaded = false; this.liftT = -1;
      if (left && right) out.down = true; // backflip
      else if (left || right) out.steer = (left ?? right)!.side;
      else if (this.airSince >= 0 && t - this.airSince > HOLD.autoGrab && t - this.lastUp > 0.15) out.grab = true;
      return out;
    }

    if (left && right) {
      // Both down: tuck and load. A brake drag wins over the tuck.
      this.loaded = true; this.liftT = -1;
      out.jump = true;
      if (drag) out.down = true; else out.up = true;
      return out;
    }
    if (this.loaded && this.liftT >= 0) {
      // Inside the pop window: keep the legs loaded, but already lean towards the finger still down.
      out.jump = true;
    }
    const o = left ?? right;
    if (o) {
      const age = t - o.t0;
      out.steer = o.side * clamp(HOLD.edgeStart + (age / HOLD.edgeRamp) * (1 - HOLD.edgeStart), HOLD.edgeStart, 1);
      if (drag) out.down = true;
    }
    return out;
  }

  /** Request a crouch cancel on the next sample (e.g. the run was paused mid-hold). */
  cancel(): void { this.dropNext = true; this.loaded = false; this.liftT = -1; }
}
