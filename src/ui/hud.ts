import { clamp, fmtTime } from '../core/math';
import { charById } from '../game/chars';
import type { Race } from '../sim/race';
import { PHYS } from '../sim/skier';
import { h, ITEM_IDS, itemIcon, ordinal } from './art';
import { drawTrack, fitTrack, project, type MapFit } from './trackMap';

/** The race HUD: timer, minimap, item slot, place, speed, carve charge, countdown and call-outs. */
export class Hud {
  readonly el = h('div');
  private timer = h('div', 'big');
  private place = h('div', 'big');
  private slot = h('button');
  private slotImg = h('img');
  private slotHint = h('div');
  private speed = h('div', 'big');
  private bars: HTMLElement[] = [];
  private banner = h('div', 'big');
  private toastEl = h('div', 'big');
  private count = h('div');
  private hint = h('div');
  private finishEl = h('div', 'big');
  private boostGlow = h('div');
  private map = h('canvas');
  private mapBase = document.createElement('canvas');
  private fit: MapFit;
  private mapT = 0;
  private lastPlace = 0;
  private bannerT = 0;
  private spinT = 0;
  private spinI = 0;
  private dots: string[];
  onRoulette: (() => void) | null = null;

  constructor(parent: HTMLElement, private race: Race, private touch: boolean, onItem: () => void, onPause: () => void) {
    this.el.id = 'hud';
    const tl = h('div', 'tl');
    const pause = h('button'); pause.id = 'pauseBtn'; pause.setAttribute('aria-label', 'Pause');
    pause.addEventListener('click', onPause);
    pause.addEventListener('touchstart', e => { e.preventDefault(); onPause(); }, { passive: false });
    this.timer.id = 'timer';
    tl.append(pause, this.timer);
    this.map.id = 'minimap';
    const MS = 264;
    this.map.width = this.map.height = MS; this.mapBase.width = this.mapBase.height = MS;
    this.fit = fitTrack(race.track, MS, MS, 18);
    drawTrack(this.mapBase.getContext('2d')!, race.track, this.fit, 9, 'rgba(255,255,255,.95)');
    this.dots = race.racers.map(r => '#' + charById(r.info.id).jacket.toString(16).padStart(6, '0'));

    this.slot.id = 'itemSlot'; this.slot.setAttribute('aria-label', 'Use item');
    this.slot.append(this.slotImg); this.slotImg.alt = ''; this.slotImg.style.visibility = 'hidden';
    const fire = (e: Event) => { e.preventDefault(); onItem(); };
    this.slot.addEventListener('touchstart', fire, { passive: false });
    this.slot.addEventListener('mousedown', fire);
    this.slotHint.id = 'itemHint';
    this.place.id = 'place';
    const bl = h('div', 'bl');
    this.speed.id = 'speed';
    const charge = h('div'); charge.id = 'charge';
    for (let i = 0; i < 3; i++) { const bar = h('i'); const fill = h('b'); bar.append(fill); charge.append(bar); this.bars.push(fill); }
    bl.append(charge, this.speed);
    this.banner.id = 'banner';
    this.toastEl.id = 'toast';
    this.count.id = 'count';
    this.finishEl.id = 'finishBanner';
    this.boostGlow.id = 'boostGlow';
    this.hint.id = 'hint';
    this.hint.innerHTML = touch
      ? '<div><b>Hold a side</b>carve left / right</div><div><b>Both thumbs</b>hop &amp; trick</div><div><b>Swipe up</b>or tap the item</div>'
      : '<div><b>&larr; &rarr;</b>carve, release for turbo</div><div><b>Space</b>hop &amp; trick</div><div><b>Shift</b>use item</div>';
    this.el.append(this.boostGlow, tl, this.map, this.slot, this.slotHint, this.place, bl, this.banner, this.toastEl, this.count, this.finishEl, this.hint);
    parent.append(this.el);
  }

  /** Elements whose touches must not steer. */
  get buttons(): HTMLElement[] { return [this.slot, this.el.querySelector('#pauseBtn') as HTMLElement]; }

  countdown(n: number | 'GO'): void {
    this.count.innerHTML = '';
    const s = h('span', 'big' + (n === 'GO' ? ' go' : ''), n === 'GO' ? 'GO!' : String(n));
    this.count.append(s);
    if (n === 'GO') setTimeout(() => { this.hint.style.opacity = '0'; }, 2500);
  }

  zone(name: string, label = 'Now entering'): void {
    this.banner.innerHTML = `<small>${label}</small>${name}`;
    this.banner.classList.add('on');
    this.bannerT = 2.4;
  }

  toast(text: string, color = '#fff'): void {
    this.toastEl.classList.remove('on');
    void this.toastEl.offsetWidth;
    this.toastEl.textContent = text;
    this.toastEl.style.color = color;
    this.toastEl.classList.add('on');
  }

  finish(place: number): void {
    this.finishEl.innerHTML = `<span class="big" style="color:${place === 1 ? '#ffcf3a' : '#fff'}">FINISH!</span>`;
    this.hint.style.opacity = '0';
  }

  update(dt: number): void {
    const race = this.race, me = race.player, sk = me.sk;
    this.timer.textContent = fmtTime(Math.max(0, me.finishT ?? race.time));
    if (me.place !== this.lastPlace) {
      this.place.innerHTML = `${me.place}<sup>${ordinal(me.place)}</sup>`;
      this.place.className = 'big p' + me.place;
      if (this.lastPlace) { this.place.classList.add('bump'); setTimeout(() => this.place.classList.remove('bump'), 160); }
      this.lastPlace = me.place;
    }
    this.speed.innerHTML = `${Math.round(sk.speed * 3.6)}<small>km/h</small>`;
    const T = PHYS.tiers;
    for (let i = 0; i < 3; i++) {
      const lo = i === 0 ? 0.12 : T[i - 1], hi = T[i];
      this.bars[i].style.transform = `scaleX(${clamp((sk.charge - lo) / (hi - lo), 0, 1).toFixed(3)})`;
    }
    this.boostGlow.style.opacity = sk.boostT > 0 ? '1' : '0';

    // Item slot: a roulette while rolling, then the item, pulsing.
    if (me.roulette > 0) {
      this.spinT -= dt;
      if (this.spinT <= 0) {
        this.spinT = 0.07; this.spinI = (this.spinI + 1) % ITEM_IDS.length;
        this.slotImg.src = itemIcon(ITEM_IDS[this.spinI]); this.slotImg.style.visibility = 'visible';
        this.onRoulette?.();
      }
      this.slot.className = 'spin'; this.slotHint.textContent = '';
    } else if (me.item) {
      const src = itemIcon(me.item);
      if (!this.slotImg.src.endsWith(src)) this.slotImg.src = src;
      this.slotImg.style.visibility = 'visible';
      this.slot.className = 'ready';
      this.slotHint.textContent = this.touch ? 'TAP / SWIPE UP' : 'SHIFT';
    } else {
      this.slotImg.style.visibility = 'hidden'; this.slot.className = ''; this.slotHint.textContent = '';
    }

    if (this.bannerT > 0) { this.bannerT -= dt; if (this.bannerT <= 0) this.banner.classList.remove('on'); }

    this.mapT -= dt;
    if (this.mapT <= 0) {
      this.mapT = 1 / 15;
      const c = this.map.getContext('2d')!;
      c.clearRect(0, 0, this.map.width, this.map.height);
      c.drawImage(this.mapBase, 0, 0);
      const order = [...race.racers].sort((a, b) => (a === me ? 1 : 0) - (b === me ? 1 : 0));
      for (const r of order) {
        const [x, y] = project(this.fit, r.sk.x, r.sk.z);
        const mine = r === me;
        c.beginPath(); c.arc(x, y, mine ? 11 : 8, 0, Math.PI * 2);
        c.fillStyle = this.dots[race.racers.indexOf(r)]; c.fill();
        c.lineWidth = mine ? 4 : 2.5; c.strokeStyle = mine ? '#fff' : '#141a33'; c.stroke();
      }
    }
  }

  dispose(): void { this.el.remove(); }
}
