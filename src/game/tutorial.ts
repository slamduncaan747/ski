import type { SimEvent } from '../sim/skier';

/** How the player is playing, so prompts name the right controls. */
export type CoachDevice = 'keys' | 'pad' | 'hold' | 'buttons';
type Text = Record<CoachDevice, string>;
interface Step { text: Text; until: (c: Coach) => boolean; after?: number }

const all = (t: string): Text => ({ keys: t, pad: t, hold: t, buttons: t });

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
  turbos = 0;
  finished = false;
  device: CoachDevice = 'keys';
  private i = 0;
  private shownAt = 0;
  private t = 0;
  current: string | null = null;
  private steps: Step[] = [
    {
      text: {
        keys: '<kbd>A</kbd> <kbd>D</kbd> or <kbd>←</kbd> <kbd>→</kbd> <b>turn</b> your skis. Let go and you hold your line, so <b>ski every corner</b>!',
        pad: 'The <b>left stick</b> turns your skis. Let go and you hold your line, so <b>ski every corner</b>!',
        hold: '<b>Hold</b> the left or right side of the screen to <b>turn</b> that way; hold longer to turn harder. Let go and you hold your line, so <b>ski every corner</b>!',
        buttons: '<b>Drag</b> anywhere to turn. Let go and you hold your line, so <b>ski every corner</b>!',
      },
      until: c => c.carves >= 2 || c.z > 110,
    },
    {
      text: {
        ...all('Hold a <b>deep turn</b> round a corner: sparks go <b style="color:#5ec8ff">blue</b>, then <b style="color:#ffa23a">orange</b>. Straighten up to fire a <b>TURBO</b>!'),
      },
      until: c => c.turbos > 0 || c.z > 170,
    },
    {
      text: {
        keys: 'Run straight and you <b>tuck</b> for speed. <kbd>W</kbd> holds the tuck through gentle turns.',
        pad: 'Run straight and you <b>tuck</b> for speed. <b>RT</b> holds the tuck through gentle turns.',
        hold: '<b>Let go</b> of the screen to <b>tuck</b>: straight down the fall line, full speed.',
        buttons: 'Hold <b>TUCK</b> for speed.',
      },
      until: c => c.tuckT > 1.2 || c.z > 195,
    },
    {
      text: {
        keys: 'Kicker ahead! <b>Hold <kbd>SPACE</kbd></b> up the ramp for a <b>perfect pop</b>.',
        pad: 'Kicker ahead! <b>Hold A</b> up the ramp for a <b>perfect pop</b>.',
        hold: 'Kicker ahead! Hold <b>both sides</b> up the ramp, then <b>lift a thumb</b> at the lip for a <b>perfect pop</b>.',
        buttons: 'Kicker ahead! <b>Hold JUMP</b> up the ramp for a <b>perfect pop</b>.',
      },
      until: c => c.rampTakeoffs > 0 || c.z > 250,
    },
    {
      text: {
        keys: 'In the air: <kbd>A</kbd> <kbd>D</kbd> to <b>spin</b>, <kbd>SHIFT</kbd> to <b>grab</b>. Let go before you land!',
        pad: 'In the air: stick to <b>spin</b>, <b>X</b> to <b>grab</b>. Let go before you land!',
        hold: 'In the air: hold a side to <b>spin</b>, both to <b>backflip</b>. <b>Let go</b> before you land!',
        buttons: 'In the air: drag to <b>spin</b>, <b>GRAB</b> to grab. Let go before you land!',
      },
      until: c => c.landed > 0 || c.z > 280,
    },
    {
      text: {
        ...all('Box ahead: ride <b>straight</b> onto it. Steer against the wobble to balance.'),
        hold: 'Box ahead: ride <b>straight</b> onto it. Hold the side opposite the wobble to balance.',
      },
      until: c => c.grinds > 0 || c.z > 330,
    },
    { text: all('Land tricks back to back before the combo bar empties to <b>multiply</b> your points.'), until: c => c.z > 440, after: 2 },
    {
      text: {
        keys: '<kbd>S</kbd> brakes. <kbd>S</kbd> + steer does a <b>power-slide</b>.',
        pad: '<b>LT</b> brakes. <b>LT</b> + steer does a <b>power-slide</b>.',
        hold: 'Hold a side and <b>drag down</b> to brake into a <b>power-slide</b>.',
        buttons: '<b>BRAKE</b> + steer does a <b>power-slide</b>.',
      },
      until: c => c.braked || c.z > 560,
    },
    {
      text: {
        ...all('Rollers: hold <b>JUMP</b> over the top, let go on the <b>way down</b> to <b>PUMP</b> for speed. Turbos, <b>close calls</b> and clean landings fill <b>FLOW</b>!'),
        hold: 'Rollers: hold <b>both sides</b> over the top, let go on the <b>way down</b> to <b>PUMP</b> for speed. Turbos and close calls fill <b>FLOW</b>!',
      },
      until: c => c.z > 660, after: 2,
    },
    {
      text: {
        keys: 'Big kicker! Hold <kbd>SPACE</kbd>, then <kbd>D</kbd> in the air. Every extra <b>360</b> multiplies your combo, but land straight or you wipe out!',
        pad: 'Big kicker! Hold <b>A</b>, then push the stick in the air. Every extra <b>360</b> multiplies your combo, but land straight!',
        hold: 'Big kicker! Both sides up the ramp, lift at the lip, then press a side to spin. Every extra <b>360</b> multiplies your combo, but <b>let go in time</b>!',
        buttons: 'Big kicker! Hold <b>JUMP</b>, then drag in the air. Every extra <b>360</b> multiplies your combo, but land straight!',
      },
      until: c => c.z > 760,
    },
    { text: all('Bring it home through the finish arch!'), until: c => c.finished },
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
    else if (e.t === 'turbo') this.turbos++;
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
    this.current = this.i < this.steps.length ? this.steps[this.i].text[this.device] : null;
    return this.current;
  }
}
