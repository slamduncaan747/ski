import { clamp } from '../core/math';
import type { SkierInput } from '../sim/skier';
import { TapControls } from './taps';

export type TouchScheme = 'taps' | 'buttons';

export type Action = 'pause' | 'restart' | 'reset' | 'confirm' | 'back' | 'cam' | 'debug' | 'prev' | 'next';

/**
 * Keyboard, gamepad and touch merged into one SkierInput, plus edge-triggered menu actions.
 * Digital steering is eased into an analog value by the skier sim itself.
 * Touch has two schemes: "taps" (tap screen sides to skate, both to jump; see taps.ts) and
 * "buttons" (drag to steer plus on-screen buttons).
 */
export class Input {
  readonly state: SkierInput = { steer: 0, up: false, down: false, jump: false, grab: false, stride: 0 };
  readonly taps = new TapControls();
  scheme: TouchScheme = 'taps';
  /** Set by the game: accept screen taps as riding input (only while a run is on screen). */
  tapsLive = false;
  /** Set by the game: the player is in the air (taps then mean spin / grab / flip). */
  airborne = false;
  /** Called with each recognised tap for on-screen feedback. */
  onTap: ((x: number, y: number, kind: 'stride' | 'jump' | null, side: number) => void) | null = null;
  private keys = new Set<string>();
  private actions: Action[] = [];
  private padPrev: boolean[] = [];
  private touchSteer = 0;
  private touchId: number | null = null;
  private touchX0 = 0;
  private touchBtns = new Set<string>();
  lastDevice: 'keys' | 'pad' | 'touch' = matchMedia?.('(pointer: coarse)').matches ? 'touch' : 'keys';
  onAny: (() => void) | null = null;

  constructor(canvas: HTMLElement, touchRoot: HTMLElement) {
    addEventListener('keydown', e => {
      this.onAny?.();
      this.lastDevice = 'keys';
      if (['Space', 'Enter', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code) && !(e.target instanceof HTMLInputElement)) e.preventDefault();
      if (e.repeat) return;
      this.keys.add(e.code);
      const map: Record<string, Action> = { Escape: 'pause', KeyP: 'pause', KeyR: 'restart', KeyQ: 'reset', Enter: 'confirm', KeyC: 'cam', Backquote: 'debug', Backspace: 'back', ArrowUp: 'prev', ArrowDown: 'next', Space: 'confirm' };
      const a = map[e.code];
      if (a) this.actions.push(a);
    });
    addEventListener('keyup', e => this.keys.delete(e.code));
    addEventListener('blur', () => this.clear());

    // Touch, "taps" scheme: listen on the window so fingers landing on HUD text still count.
    const riding = (e: PointerEvent) => this.scheme === 'taps' && this.tapsLive && e.pointerType !== 'mouse'
      && !(e.target instanceof Element && e.target.closest('button, dialog, .screen'));
    addEventListener('pointerdown', e => {
      if (!riding(e)) return;
      this.onAny?.(); this.lastDevice = 'touch';
      const side = e.clientX < innerWidth / 2 ? 1 : -1;
      const kind = this.taps.down(e.pointerId, e.clientX, e.clientY, e.timeStamp / 1000, innerWidth);
      this.onTap?.(e.clientX, e.clientY, kind, side);
    });
    addEventListener('pointermove', e => { if (e.pointerType !== 'mouse') this.taps.move(e.pointerId, e.clientY); });
    const lift = (e: PointerEvent) => { if (e.pointerType !== 'mouse') this.taps.up(e.pointerId); };
    addEventListener('pointerup', lift); addEventListener('pointercancel', lift);

    // Touch, "buttons" scheme: drag anywhere on the canvas to steer; buttons for the rest.
    canvas.addEventListener('pointerdown', e => {
      if (this.scheme !== 'buttons' || e.pointerType === 'mouse' || this.touchId !== null) return;
      this.onAny?.(); this.lastDevice = 'touch';
      this.touchId = e.pointerId; this.touchX0 = e.clientX; this.touchSteer = 0;
      canvas.setPointerCapture(e.pointerId);
    });
    canvas.addEventListener('pointermove', e => { if (e.pointerId === this.touchId) this.touchSteer = clamp((e.clientX - this.touchX0) / 55, -1, 1); });
    const end = (e: PointerEvent) => { if (e.pointerId === this.touchId) { this.touchId = null; this.touchSteer = 0; } };
    canvas.addEventListener('pointerup', end); canvas.addEventListener('pointercancel', end);
    for (const el of Array.from(touchRoot.querySelectorAll<HTMLElement>('[data-btn]'))) {
      const b = el.dataset.btn!;
      el.addEventListener('pointerdown', e => {
        e.preventDefault(); this.onAny?.(); this.lastDevice = 'touch'; el.setPointerCapture(e.pointerId);
        if (b === 'pause' || b === 'restart' || b === 'reset') this.actions.push(b); else this.touchBtns.add(b);
      });
      const up = () => this.touchBtns.delete(b);
      el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up); el.addEventListener('lostpointercapture', up);
    }
  }

  clear(): void { this.keys.clear(); this.touchBtns.clear(); this.touchSteer = 0; this.touchId = null; this.taps.clear(); this.state.stride = 0; }

  /** A sim step has applied the current stride: move on to the next queued one. */
  consumeStride(): void {
    if (!this.state.stride) return;
    this.taps.takeStride();
    this.state.stride = this.taps.peekStride();
  }

  /** Drain queued menu actions. */
  takeActions(): Action[] { const a = this.actions; this.actions = []; return a; }

  /** Poll keyboard, gamepad and touch into `state`. Call once per frame. */
  poll(): SkierInput {
    const k = this.keys, S = this.state;
    let steer = (k.has('KeyA') || k.has('ArrowLeft') ? 1 : 0) - (k.has('KeyD') || k.has('ArrowRight') ? 1 : 0);
    let up = k.has('KeyW') || k.has('ArrowUp'), down = k.has('KeyS') || k.has('ArrowDown');
    let jump = k.has('Space'), grab = k.has('ShiftLeft') || k.has('ShiftRight') || k.has('KeyJ') || k.has('KeyK');
    if (this.touchId !== null && Math.abs(this.touchSteer) > 0.08) steer = -this.touchSteer;
    if (this.scheme === 'taps') {
      const T = this.taps.sample(performance.now() / 1000, this.airborne);
      if (T.steer) steer = T.steer;
      up ||= T.up; down ||= T.down; jump ||= T.jump; grab ||= T.grab;
    }
    S.stride = this.taps.peekStride();
    if (this.touchBtns.has('tuck')) up = true;
    if (this.touchBtns.has('brake')) down = true;
    if (this.touchBtns.has('jump')) jump = true;
    if (this.touchBtns.has('grab')) grab = true;

    const pads = navigator.getGamepads?.() ?? [];
    for (const gp of pads) {
      if (!gp || !gp.connected) continue;
      const ax = gp.axes[0] ?? 0, ay = gp.axes[1] ?? 0, btn = (i: number) => !!gp.buttons[i]?.pressed;
      const dz = (v: number) => (Math.abs(v) < 0.18 ? 0 : (v - Math.sign(v) * 0.18) / 0.82);
      const any = gp.buttons.some(b => b.pressed) || Math.abs(ax) > 0.3 || Math.abs(ay) > 0.3;
      if (any) { this.lastDevice = 'pad'; this.onAny?.(); }
      if (dz(ax) !== 0) steer = -dz(ax);
      if (btn(14)) steer = 1; if (btn(15)) steer = -1;
      if (ay < -0.5 || btn(12) || btn(7)) up = true;
      if (ay > 0.5 || btn(13) || btn(6)) down = true;
      if (btn(0)) jump = true;
      if (btn(2) || btn(1) || btn(5)) grab = true;
      const edges: [number, Action][] = [[9, 'pause'], [3, 'restart'], [4, 'reset'], [8, 'cam'], [12, 'prev'], [14, 'prev'], [13, 'next'], [15, 'next']];
      for (const [i, a] of edges) { if (btn(i) && !this.padPrev[i]) this.actions.push(a); }
      if (btn(0) && !this.padPrev[0]) this.actions.push('confirm');
      if (btn(1) && !this.padPrev[1]) this.actions.push('back');
      this.padPrev = gp.buttons.map(b => b.pressed);
      break;
    }
    S.steer = steer; S.up = up; S.down = down; S.jump = jump; S.grab = grab;
    return S;
  }
}
