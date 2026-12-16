/** Combo chain: tricks add base points and multiplier; the chain banks once the timer runs dry on the ground. */
export class Combo {
  static readonly WINDOW = 2.4;
  base = 0;
  mult = 0;
  tricks: string[] = [];
  timer = 0;
  carves = 0;

  get active(): boolean { return this.base > 0; }
  get total(): number { return this.base * Math.max(1, this.mult); }

  add(name: string, pts: number, countsMult = true): void {
    this.base += Math.round(pts);
    if (countsMult) this.mult++;
    this.tricks.push(name);
    if (this.tricks.length > 6) this.tricks.shift();
    this.timer = Combo.WINDOW;
  }

  /** Keep the chain alive a little longer (carves, near misses, pickups). */
  extend(t: number): void { if (this.active) this.timer = Math.max(this.timer, t); }

  /** Advance; returns the banked total when the chain closes, else 0. `hold` pauses the clock (air, rails). */
  tick(dt: number, hold: boolean): number {
    if (!this.active || hold) return 0;
    this.timer -= dt;
    return this.timer <= 0 ? this.bank() : 0;
  }

  bank(): number { const t = this.total; this.reset(); return t; }
  drop(): number { const t = this.total; this.reset(); return t; }
  reset(): void { this.base = 0; this.mult = 0; this.tricks = []; this.timer = 0; this.carves = 0; }
}
