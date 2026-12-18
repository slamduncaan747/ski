import { clamp } from '../core/math';

/**
 * How a digital "hold a side" input becomes a carve. Every rider without an analog stick goes through
 * this: touch holds, the A/D keys, and the AI rivals' thumbs. A fresh press is a gentle line change
 * (`start` of full lock); holding it deepens the carve to full lock over `ramp` seconds.
 */
export const EDGE = { start: 0.4, ramp: 0.45 } as const;

/** Steer magnitude (0..1) after holding a side for `age` seconds. */
export const edgeAt = (age: number): number => clamp(EDGE.start + (age / EDGE.ramp) * (1 - EDGE.start), EDGE.start, 1);

/** Tracks one digital side input (-1, 0, +1) and how long it has been held. */
export class EdgeHold {
  private side = 0;
  private since = 0;

  /** Feed the held side at time t (seconds); returns the steer to send to the skier. */
  update(side: number, t: number): number {
    const s = Math.sign(side);
    if (s !== this.side) { this.side = s; this.since = t; }
    return s ? s * edgeAt(t - this.since) : 0;
  }
}

/**
 * A thumb on a touch screen, for the AI: it wants an analog steer but can only hold a side down or let
 * go, and only notices the need to change every `react` seconds or so. Skilled riders react faster and
 * feather the edge (let go when the carve has gone deeper than they need); it is the same input the
 * player has, so rivals race by the same rules.
 */
export class Thumb {
  private side = 0;
  private since = 0;
  private next = 0;

  constructor(private react: number, private rnd: () => number) {}

  /** Desired analog steer in, the steer a held thumb actually produces out. */
  update(want: number, t: number): number {
    if (t >= this.next) {
      this.next = t + this.react * (0.7 + 0.6 * this.rnd());
      const cur = this.side ? edgeAt(t - this.since) : 0;
      let side = this.side;
      if (Math.abs(want) < 0.16) side = 0;
      else if (Math.sign(want) !== this.side) side = Math.sign(want);
      else if (cur > Math.abs(want) + 0.3) side = 0; // carving deeper than needed: let go
      if (side !== this.side) { this.side = side; this.since = t; }
    }
    return this.side ? this.side * edgeAt(t - this.since) : 0;
  }

  /** Let go now (loading a jump takes both thumbs). */
  release(t: number): void { this.side = 0; this.since = t; }
}
