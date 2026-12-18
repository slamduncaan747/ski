import { clamp } from '../core/math';
import { EdgeHold } from '../sim/control';
import type { SkierInput } from '../sim/skier';
import { HoldControls, type HoldMark } from './hold';

export type TouchScheme = 'hold' | 'buttons';

export type Action = 'pause' | 'restart' | 'reset' | 'confirm' | 'back' | 'cam' | 'debug' | 'prev' | 'next' | 'item';

/**
 * Keyboard, gamepad and touch merged into one SkierInput, plus edge-triggered menu actions.
 * Digital steering (keys, d-pad, touch holds) goes through the same edge ramp as the AI rivals' thumbs:
 * a tap is a gentle line change, a hold carves deeper. Only an analog stick steers directly.
 * Touch has two schemes: "hold" (hold a screen side to carve, both to tuck, lift both to jump; see
 * hold.ts) and "buttons" (drag to steer plus on-screen buttons).
 */
export class Input {
  readonly state: SkierInput = { steer: 0, up: false, down: false, jump: false, grab: false, drop: false };
  readonly hold = new HoldControls();
  scheme: TouchScheme = 'hold';
  /** Set by the game: accept screen holds as riding input (only while a run is on screen). */
  holdLive = false;
  /** Set by the game: the player is in the air (holds then mean spin / flip). */
  airborne = false;
  /** Called for each finger down and each pop, for on-screen feedback. */
  onMark: ((m: HoldMark) => void) | null = null;
  private keys = new Set<string>();
  private actions: Action[] = [];
  private padPrev: boolean[] = [];
  private touchSteer = 0;
  private touchId: number | null = null;
  private touchX0 = 0;
  private touchBtns = new Set<string>();
  private keyEdge = new EdgeHold();
  lastDevice: 'keys' | 'pad' | 'touch' = matchMedia?.('(pointer: coarse)').matches ? 'touch' : 'keys';
  onAny: (() => void) | null = null;

  constructor(canvas: HTMLElement, touchRoot: HTMLElement) {
    addEventListener('keydown', e => {
      this.onAny?.();
      this.lastDevice = 'keys';
      // Typing in a field (level editor, import box) is not playing.
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || (t instanceof HTMLInputElement && t.type !== 'range'))) return;
      if (['Space', 'Enter', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code) && !(e.target instanceof HTMLInputElement)) e.preventDefault();
      if (e.repeat) return;
      this.keys.add(e.code);
      const map: Record<string, Action> = { Escape: 'pause', KeyP: 'pause', KeyR: 'restart', KeyQ: 'reset', Enter: 'confirm', KeyC: 'cam', Backquote: 'debug', Backspace: 'back', ArrowUp: 'prev', ArrowDown: 'next', Space: 'confirm', KeyE: 'item', KeyF: 'item' };
      const a = map[e.code];
      if (a) this.actions.push(a);
    });
    addEventListener('keyup', e => this.keys.delete(e.code));
    addEventListener('blur', () => this.clear());

    // Touch, "hold" scheme: listen on the window so fingers landing on HUD text still count.
    const riding = (e: PointerEvent) => this.scheme === 'hold' && this.holdLive && e.pointerType !== 'mouse'
      && !(e.target instanceof Element && e.target.closest('button, dialog, .screen'));
    addEventListener('pointerdown', e => {
      if (!riding(e)) return;
      this.onAny?.(); this.lastDevice = 'touch';
      this.hold.down(e.pointerId, e.clientX, e.clientY, e.timeStamp / 1000, innerWidth);
    });
    addEventListener('pointermove', e => { if (e.pointerType !== 'mouse') this.hold.move(e.pointerId, e.clientY); });
    const lift = (e: PointerEvent) => { if (e.pointerType !== 'mouse') this.hold.up(e.pointerId, e.timeStamp / 1000); };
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

  clear(): void { this.keys.clear(); this.touchBtns.clear(); this.touchSteer = 0; this.touchId = null; this.hold.clear(); this.state.drop = true; }

  /** Drain queued menu actions. */
  takeActions(): Action[] { const a = this.actions; this.actions = []; return a; }

  /** Poll keyboard, gamepad and touch into `state`. Call once per frame. */
  poll(): SkierInput {
    const k = this.keys, S = this.state, now = performance.now() / 1000;
    let keySide = (k.has('KeyA') || k.has('ArrowLeft') ? 1 : 0) - (k.has('KeyD') || k.has('ArrowRight') ? 1 : 0);
    let up = k.has('KeyW') || k.has('ArrowUp'), down = k.has('KeyS') || k.has('ArrowDown');
    let jump = k.has('Space'), grab = k.has('ShiftLeft') || k.has('ShiftRight') || k.has('KeyJ') || k.has('KeyK');
    let steer = 0, analog = false;
    if (this.touchId !== null && Math.abs(this.touchSteer) > 0.08) { steer = -this.touchSteer; analog = true; }
    let drop = false;
    if (this.scheme === 'hold') {
      const H = this.hold.sample(now, this.airborne);
      if (H.steer) steer = H.steer;
      up ||= H.up; down ||= H.down; jump ||= H.jump; grab ||= H.grab; drop = H.drop;
      if (H.item) this.actions.push('item');
      for (const m of this.hold.marks) this.onMark?.(m);
      this.hold.marks.length = 0;
    }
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
      if (dz(ax) !== 0) { steer = -dz(ax); analog = true; }
      if (btn(14)) keySide = 1; if (btn(15)) keySide = -1;
      if (ay < -0.5 || btn(12) || btn(7)) up = true;
      if (ay > 0.5 || btn(13) || btn(6)) down = true;
      if (btn(0)) jump = true;
      if (btn(2) || btn(5)) grab = true;
      const edges: [number, Action][] = [[9, 'pause'], [3, 'restart'], [4, 'reset'], [8, 'cam'], [12, 'prev'], [14, 'prev'], [13, 'next'], [15, 'next']];
      for (const [i, a] of edges) { if (btn(i) && !this.padPrev[i]) this.actions.push(a); }
      if (btn(0) && !this.padPrev[0]) this.actions.push('confirm');
      if (btn(1) && !this.padPrev[1]) this.actions.push('back', 'item');
      this.padPrev = gp.buttons.map(b => b.pressed);
      break;
    }
    // Keys and the d-pad ramp up like a held thumb; in the air they spin at full rate straight away.
    const keySteer = this.keyEdge.update(keySide, now);
    if (keySide && !analog && !steer) steer = this.airborne ? keySide : keySteer;
    S.steer = steer; S.up = up; S.down = down; S.jump = jump; S.grab = grab; S.drop = drop || !!S.drop && !jump;
    return S;
  }

  /** The sim has seen this frame's input: one-shot flags are spent. */
  consumed(): void { this.state.drop = false; }
}
