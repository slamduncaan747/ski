import type { SimEvent } from '../sim/skier';

interface Step { text: string; until: (c: Coach) => boolean; after?: number }

/** Coach for the First Tracks event: contextual prompts keyed to where you are and what you have done. */
export class Coach {
  z = 0;
  carves = 0;
  tuckT = 0;
  rampTakeoffs = 0;
  landed = 0;
  tricks = 0;
  grinds = 0;
  braked = false;
  bestCombo = 0;
  finished = false;
  private i = 0;
  private shownAt = 0;
  private t = 0;
  current: string | null = null;
  private steps: Step[] = [
    { text: 'Steer with <kbd>A</kbd> <kbd>D</kbd> or <kbd>←</kbd> <kbd>→</kbd>. Carve some turns!', until: c => c.carves >= 2 || c.z > 130 },
    { text: 'Hold <kbd>W</kbd> to <b>tuck</b> for speed. Tap it to skate on the flats.', until: c => c.tuckT > 1.2 || c.z > 195 },
    { text: 'Kicker ahead! <b>Hold <kbd>SPACE</kbd></b> up the ramp for a <b>perfect pop</b>.', until: c => c.rampTakeoffs > 0 || c.z > 250 },
    { text: 'In the air: <kbd>A</kbd> <kbd>D</kbd> to <b>spin</b>, <kbd>SHIFT</kbd> to <b>grab</b>. Let go to land straight.', until: c => c.landed > 0 || c.z > 280 },
    { text: 'Box ahead: ride <b>straight</b> onto it. Steer against the wobble to balance.', until: c => c.grinds > 0 || c.z > 330 },
    { text: 'Land tricks back to back before the combo bar empties to <b>multiply</b> your points.', until: c => c.z > 440, after: 2 },
    { text: '<kbd>S</kbd> brakes. <kbd>S</kbd> + steer does a <b>power-slide</b>.', until: c => c.braked || c.z > 560 },
    { text: 'Tricks, gaps and close calls fill <b>FLOW</b>. When it is full you go faster!', until: c => c.z > 660, after: 2 },
    { text: 'Big kicker! Hold <kbd>SPACE</kbd>, then <kbd>D</kbd> in the air for a <b>360</b>. <kbd>W</kbd>/<kbd>S</kbd> flip.', until: c => c.z > 760 },
    { text: 'Bring it home through the finish arch!', until: c => c.finished },
  ];

  get goals(): { label: string; done: boolean }[] {
    return [
      { label: 'Reach the finish', done: this.finished },
      { label: 'Land 2 tricks', done: this.tricks >= 2 },
      { label: 'Ride the box', done: this.grinds > 0 },
      { label: 'Bank a 1,000 point combo', done: this.bestCombo >= 1000 },
    ];
  }

  onEvent(e: SimEvent, tucking: boolean): void {
    void tucking;
    if (e.t === 'carve') this.carves++;
    else if (e.t === 'takeoff' && e.ramp) this.rampTakeoffs++;
    else if (e.t === 'land') { this.landed++; if (e.trick) this.tricks++; }
    else if (e.t === 'grindEnd') { this.grinds++; this.tricks++; }
  }

  /** Returns the prompt to show (or null). */
  tick(dt: number, z: number, tuck: boolean, brake: boolean): string | null {
    this.t += dt; this.z = z;
    if (tuck) this.tuckT += dt;
    if (brake) this.braked = true;
    while (this.i < this.steps.length) {
      const s = this.steps[this.i];
      if (s.until(this) && this.t - this.shownAt > (s.after ?? 0.6)) { this.i++; this.shownAt = this.t; continue; }
      break;
    }
    this.current = this.i < this.steps.length ? this.steps[this.i].text : null;
    return this.current;
  }
}
