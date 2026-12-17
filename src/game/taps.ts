import { clamp } from '../core/math';

/**
 * Touch scheme "tap sides": the screen is split down the middle.
 *  - Tap a side: a skating stride (speed). Alternate left-right; the faster you tap, the faster you go.
 *  - Tap both sides at (nearly) the same time: jump. Keep both held to crouch, let go to pop.
 *    Tapping fast makes near-misses likely, which is the risk: a stray jump costs your rhythm.
 *  - Hold a side: turn that way (stronger the longer you hold). Drag down while holding: brake.
 *  - In the air: hold a side to spin, drag up or down to flip, hold both to grab.
 * Pure logic (no DOM) so it can be unit-tested: feed it pointer downs, moves and ups with
 * timestamps in seconds, and sample it once per frame.
 */
export const TAP = {
  /** Two taps on opposite sides starting this close together are a jump. */
  pairWindow: 0.075,
  /** A touch held this long starts steering. */
  holdDelay: 0.13,
  /** Vertical drag (px) that counts as up / down. */
  dragY: 34,
  /** A quick both-sides tap still crouches this long, so it always gives a small hop. */
  minJump: 0.07,
  /** Strides waiting for a sim step; extra taps beyond this are dropped. */
  maxQueued: 3,
} as const;

export type TapKind = 'stride' | 'jump';

interface Touch {
  id: number;
  side: 1 | -1;
  y0: number;
  y: number;
  t0: number;
  released: boolean;
  /** pending: inside the pair window; held: a stride already sent, now steering; jump / grab: part of a two-finger gesture; spent: ignored until lifted. */
  state: 'pending' | 'held' | 'jump' | 'grab' | 'spent';
}

export interface TapSample { steer: number; up: boolean; down: boolean; jump: boolean; grab: boolean }

export class TapControls {
  private touches: Touch[] = [];
  private strides: (1 | -1)[] = [];
  private jumpUntil = -1;

  /** A finger went down at x (of a surface `width` wide). Returns 'jump' if it completed a two-sided tap. */
  down(id: number, x: number, y: number, t: number, width: number): TapKind | null {
    const side: 1 | -1 = x < width / 2 ? 1 : -1; // steer +1 turns left
    const mate = this.touches.find(o => o.state === 'pending' && o.side !== side && t - o.t0 <= TAP.pairWindow);
    const touch: Touch = { id, side, y0: y, y, t0: t, released: false, state: 'pending' };
    this.touches.push(touch);
    if (!mate) return null;
    mate.state = 'jump'; touch.state = 'jump';
    this.jumpUntil = t + TAP.minJump;
    return 'jump';
  }

  move(id: number, y: number): void {
    const o = this.touches.find(q => q.id === id && !q.released);
    if (o) o.y = y;
  }

  up(id: number): void {
    const o = this.touches.find(q => q.id === id && !q.released);
    if (o) o.released = true;
  }

  clear(): void { this.touches = []; this.strides = []; this.jumpUntil = -1; }

  /** Next stride side waiting to be applied (0 if none). */
  peekStride(): number { return this.strides[0] ?? 0; }
  /** A sim step used the stride: drop it. */
  takeStride(): void { this.strides.shift(); }

  /** Resolve gestures at time t and return the held controls. */
  sample(t: number, airborne: boolean): TapSample {
    // Taps whose pair window has closed without a partner are strides.
    for (const o of this.touches) if (o.state === 'pending' && t - o.t0 > TAP.pairWindow) {
      if (!airborne && this.strides.length < TAP.maxQueued) this.strides.push(o.side);
      o.state = 'held';
    }
    const pair = this.touches.filter(o => o.state === 'jump');
    if (airborne) for (const o of pair) o.state = 'grab'; // both sides together in the air is a grab, not a jump
    else if (pair.some(o => o.released)) for (const o of pair) o.state = 'spent'; // let go of either finger to pop
    const jump = (pair.length > 0 && !airborne && pair.every(o => o.state === 'jump')) || (!airborne && t < this.jumpUntil);
    if (airborne) this.jumpUntil = -1;

    this.touches = this.touches.filter(o => !o.released || o.state === 'pending');
    let steer = 0, up = false, down = false, held = 0, grab = false;
    for (const o of this.touches) {
      if (o.released) continue;
      if (o.state === 'grab') { grab = true; continue; }
      if (o.state !== 'held') continue;
      const age = t - o.t0;
      if (!airborne && age < TAP.holdDelay) continue;
      held++;
      // Ease in from a gentle turn to full lock, so short holds make small corrections.
      steer += o.side * (airborne ? 1 : clamp(0.55 + ((age - TAP.holdDelay) / 0.35) * 0.45, 0.55, 1));
      const dy = o.y - o.y0;
      if (dy > TAP.dragY) down = true;
      else if (dy < -TAP.dragY) up = true;
    }
    if (airborne && held >= 2) { grab = true; steer = 0; }
    return { steer: clamp(steer, -1, 1), up, down, jump, grab };
  }
}
