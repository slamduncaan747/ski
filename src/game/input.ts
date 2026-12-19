import { clamp } from '../core/math';
import type { Controls } from '../sim/skier';

/**
 * Keyboard, gamepad and touch merged into one controller.
 *
 * Touch: hold the left or right half of the screen to carve that way; land both thumbs together
 * (or add the second thumb while carving) to hop. Swipe up anywhere, or tap the item slot, to use an item.
 */
export class Input {
  steer = 0;
  hop = false;
  private keys = new Set<string>();
  private touches = new Map<number, { side: -1 | 1; x0: number; y0: number; t0: number; swiped: boolean }>();
  private itemQueued = false;
  private pauseQueued = false;
  private padPrev: boolean[] = [];
  /** A touch hop latches on until the thumbs lift, so a quick tap still registers. */
  private touchHop = false;
  usedTouch = matchMedia('(pointer: coarse)').matches;
  /** Touches only steer while racing; otherwise they pass through to menu buttons. */
  active = false;
  /** Elements whose touches are not steering (item slot, pause button). */
  private exclude: HTMLElement[] = [];

  constructor(el: HTMLElement) {
    addEventListener('keydown', e => {
      if (e.repeat) return;
      this.keys.add(e.code);
      if (['ShiftLeft', 'ShiftRight', 'KeyE', 'KeyX', 'KeyK'].includes(e.code)) this.itemQueued = true;
      if (['Escape', 'KeyP'].includes(e.code)) this.pauseQueued = true;
      if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) e.preventDefault();
    });
    addEventListener('keyup', e => this.keys.delete(e.code));
    addEventListener('blur', () => { this.keys.clear(); this.touches.clear(); });
    const opts = { passive: false } as AddEventListenerOptions;
    el.addEventListener('touchstart', e => this.onStart(e), opts);
    el.addEventListener('touchmove', e => this.onMove(e), opts);
    el.addEventListener('touchend', e => this.onEnd(e), opts);
    el.addEventListener('touchcancel', e => this.onEnd(e), opts);
  }

  setExcluded(els: HTMLElement[]): void { this.exclude = els; }
  setActive(on: boolean): void { this.active = on; if (!on) { this.touches.clear(); this.touchHop = false; } this.itemQueued = false; this.pauseQueued = false; }

  private excluded(t: EventTarget | null): boolean {
    return t instanceof Node && this.exclude.some(x => x.contains(t));
  }

  private onStart(e: TouchEvent): void {
    this.usedTouch = true;
    if (!this.active) return;
    const now = performance.now() / 1000;
    for (const t of Array.from(e.changedTouches)) {
      if (this.excluded(t.target)) continue;
      const side: -1 | 1 = t.clientX < innerWidth / 2 ? -1 : 1;
      this.touches.set(t.identifier, { side, x0: t.clientX, y0: t.clientY, t0: now, swiped: false });
      const sides = new Set([...this.touches.values()].map(v => v.side));
      if (sides.size === 2) this.touchHop = true;
    }
    if (this.touches.size) e.preventDefault();
  }

  private onMove(e: TouchEvent): void {
    for (const t of Array.from(e.changedTouches)) {
      const s = this.touches.get(t.identifier);
      if (!s || s.swiped) continue;
      if (s.y0 - t.clientY > 60 && performance.now() / 1000 - s.t0 < 0.4 && Math.abs(t.clientX - s.x0) < 70) { s.swiped = true; this.itemQueued = true; }
    }
    if (this.touches.size) e.preventDefault();
  }

  private onEnd(e: TouchEvent): void {
    for (const t of Array.from(e.changedTouches)) this.touches.delete(t.identifier);
    const sides = new Set([...this.touches.values()].map(v => v.side));
    if (sides.size < 2) this.touchHop = false;
  }

  /** Item use since the last call (one-shot). */
  takeItem(): boolean { const v = this.itemQueued; this.itemQueued = false; return v; }
  queueItem(): void { this.itemQueued = true; }
  takePause(): boolean { const v = this.pauseQueued; this.pauseQueued = false; return v; }

  /** Sample everything into controls for this frame. */
  read(): Controls {
    const k = this.keys;
    let steer = (k.has('ArrowRight') || k.has('KeyD') ? 1 : 0) - (k.has('ArrowLeft') || k.has('KeyA') ? 1 : 0);
    let hop = k.has('Space') || k.has('ArrowUp') || k.has('KeyW');

    // Touch: one side steers; both sides hop (and steer straight).
    if (this.touches.size) {
      const sides = new Set([...this.touches.values()].map(v => v.side));
      if (sides.size === 1) steer = [...sides][0];
      else steer = 0;
    }
    if (this.touchHop) hop = true;

    // Gamepad.
    const pads = navigator.getGamepads ? navigator.getGamepads() : [];
    for (const p of pads) {
      if (!p) continue;
      const ax = p.axes[0] ?? 0;
      if (Math.abs(ax) > 0.18) steer = clamp((ax - Math.sign(ax) * 0.18) / 0.62, -1, 1);
      if (p.buttons[14]?.pressed) steer = -1;
      if (p.buttons[15]?.pressed) steer = 1;
      const b = (i: number) => !!p.buttons[i]?.pressed;
      if (b(0) || b(7) || b(5)) hop = true;
      const edge = (i: number) => b(i) && !this.padPrev[i];
      if (edge(2) || edge(1) || edge(4) || edge(6)) this.itemQueued = true;
      if (edge(9)) this.pauseQueued = true;
      this.padPrev = p.buttons.map(x => x.pressed);
      break;
    }
    this.steer = steer; this.hop = hop;
    return { steer, hop };
  }
}
