import type { SimEvent } from '../sim/skier';

/** How the player is playing, so prompts name the right controls. */
export type CoachDevice = 'keys' | 'pad' | 'taps' | 'buttons';
type Text = Record<CoachDevice, string>;
interface Step { text: Text; until: (c: Coach) => boolean; after?: number }

const all = (t: string): Text => ({ keys: t, pad: t, taps: t, buttons: t });

/** Coach for the First Tracks event: contextual prompts keyed to where you are and what you have done. */
export class Coach {
  z = 0;
  carves = 0;
  tuckT = 0;
  strides = 0;
  rampTakeoffs = 0;
  landed = 0;
  tricks = 0;
  grinds = 0;
  braked = false;
  bestCombo = 0;
  finished = false;
  device: CoachDevice = 'keys';
  private i = 0;
  private shownAt = 0;
  private t = 0;
  current: string | null = null;
  private steps: Step[] = [
    {
      text: {
        keys: 'Steer with <kbd>A</kbd> <kbd>D</kbd> or <kbd>←</kbd> <kbd>→</kbd>. Carve some turns!',
        pad: 'Steer with the <b>left stick</b>. Carve some turns!',
        taps: 'Tap the <b>left</b> and <b>right</b> side of the screen in turn to <b>skate</b>. Tap faster to go faster!',
        buttons: '<b>Drag</b> anywhere to steer. Carve some turns!',
      },
      until: c => (c.device === 'taps' ? c.strides >= 8 : c.carves >= 2) || c.z > 130,
    },
    {
      text: {
        keys: 'Hold <kbd>W</kbd> to <b>tuck</b> for speed. Tap it to skate on the flats.',
        pad: 'Hold <b>RT</b> to <b>tuck</b> for speed.',
        taps: '<b>Hold</b> a side to <b>turn</b> that way. Keep tapping between turns to stay fast.',
        buttons: 'Hold <b>TUCK</b> for speed.',
      },
      until: c => (c.device === 'taps' ? c.carves >= 2 : c.tuckT > 1.2) || c.z > 195,
    },
    {
      text: {
        keys: 'Kicker ahead! <b>Hold <kbd>SPACE</kbd></b> up the ramp for a <b>perfect pop</b>.',
        pad: 'Kicker ahead! <b>Hold A</b> up the ramp for a <b>perfect pop</b>.',
        taps: 'Kicker ahead! Put <b>both thumbs down together</b> and hold them up the ramp for a <b>perfect pop</b>.',
        buttons: 'Kicker ahead! <b>Hold JUMP</b> up the ramp for a <b>perfect pop</b>.',
      },
      until: c => c.rampTakeoffs > 0 || c.z > 250,
    },
    {
      text: {
        keys: 'In the air: <kbd>A</kbd> <kbd>D</kbd> to <b>spin</b>, <kbd>SHIFT</kbd> to <b>grab</b>. Let go to land straight.',
        pad: 'In the air: stick to <b>spin</b>, <b>X</b> to <b>grab</b>. Let go to land straight.',
        taps: 'In the air: hold a side to <b>spin</b>, hold <b>both</b> to <b>grab</b>. Let go to land straight.',
        buttons: 'In the air: drag to <b>spin</b>, <b>GRAB</b> to grab. Let go to land straight.',
      },
      until: c => c.landed > 0 || c.z > 280,
    },
    {
      text: {
        ...all('Box ahead: ride <b>straight</b> onto it. Steer against the wobble to balance.'),
        taps: 'Box ahead: ride <b>straight</b> onto it. Hold the side opposite the wobble to balance.',
      },
      until: c => c.grinds > 0 || c.z > 330,
    },
    { text: all('Land tricks back to back before the combo bar empties to <b>multiply</b> your points.'), until: c => c.z > 440, after: 2 },
    {
      text: {
        keys: '<kbd>S</kbd> brakes. <kbd>S</kbd> + steer does a <b>power-slide</b>.',
        pad: '<b>LT</b> brakes. <b>LT</b> + steer does a <b>power-slide</b>.',
        taps: 'Hold a side and <b>drag down</b> to brake into a <b>power-slide</b>.',
        buttons: '<b>BRAKE</b> + steer does a <b>power-slide</b>.',
      },
      until: c => c.braked || c.z > 560,
    },
    {
      text: {
        ...all('Tricks, gaps and close calls fill <b>FLOW</b>. When it is full you go faster!'),
        taps: 'Careful: tapping both sides at once <b>jumps</b>. Tricks and close calls fill <b>FLOW</b> for extra speed!',
      },
      until: c => c.z > 660, after: 2,
    },
    {
      text: {
        keys: 'Big kicker! Hold <kbd>SPACE</kbd>, then <kbd>D</kbd> in the air for a <b>360</b>. <kbd>W</kbd>/<kbd>S</kbd> flip.',
        pad: 'Big kicker! Hold <b>A</b>, then push the stick in the air for a <b>360</b>. Up/down flips.',
        taps: 'Big kicker! Both thumbs down up the ramp, then hold one side in the air for a <b>360</b>. Drag up or down to flip.',
        buttons: 'Big kicker! Hold <b>JUMP</b>, then drag in the air for a <b>360</b>. <b>TUCK</b>/<b>BRAKE</b> flip.',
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
    else if (e.t === 'stride') this.strides++;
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
