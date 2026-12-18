import { SURFACE_NAMES } from '../world/themes';
import { clamp, fmtInt, fmtTime } from '../core/math';
import { Combo } from '../game/combo';
import type { FeedbackStyle, Run } from '../game/run';
import { FLOW_TIME } from '../sim/skier';
import { ITEM_KINDS, ITEMS } from '../game/power';
import { esc, hex, KIND_ICON, KIND_LABEL } from './format';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;

/** Writes text only when it changed, so the per-frame HUD update doesn't thrash layout. */
class Text {
  private v = '';
  constructor(readonly el: HTMLElement, private html = false) {}
  set(v: string): void { if (v !== this.v) { this.v = v; if (this.html) this.el.innerHTML = v; else this.el.textContent = v; } }
}
const show = (el: HTMLElement, on: boolean) => el.classList.toggle('hidden', !on);

export interface HudExtras {
  /** Seconds ahead (negative) or behind (positive) the ghost, if racing one. */
  split: number | null;
  ghostZ: number | null;
}

/** The in-run heads-up display. Pure DOM; reads a Run each frame. */
export class Hud {
  readonly root = $('hud');
  private evName = new Text($('evName'));
  private metricChip = $('metricChip');
  private metricIco = new Text($('metricIco'));
  private metric = new Text($('metric'));
  private standings = $('standings');
  private timer = new Text($('timer'));
  private target = new Text($('target'));
  private split = $('split');
  private splitT = new Text(this.split);
  private combo = $('combo');
  private comboPts = new Text($('comboPts'));
  private comboMult = new Text($('comboMult'));
  private comboList = new Text($('comboList'));
  private comboBar = $('comboBar');
  private air = $('airInfo');
  private airSpin = new Text($('airSpin'));
  private airMult = new Text($('airMult'));
  private landArc = $('landArc');
  private airCls = '';
  /** Predicted air time when this jump started, for the landing ring. */
  private air0 = 0;
  private flashEl = $('flash');
  private surf = $('surfChip');
  private surfV = '';
  private alt = $('alt');
  private altT = new Text(this.alt);
  private coinChip = $('coinChip');
  private coinN = new Text($('coinN'));
  private callouts = $('callout');
  private coach = $('coach');
  private coachT = new Text(this.coach, true);
  private meter = $('meter');
  private needle = $('needle');
  private speed = $('speed');
  private speedV = -1;
  private flowW = $('flowW');
  private flowFill = $('flowFill');
  private track = $('progTrack');
  private prompt = $('prompt');
  private promptT = new Text(this.prompt, true);
  private banner = $('banner');
  private zoneTag = $('zoneTag');
  private zoneT = 0;
  private place = $('place');
  private placeN = new Text($('placeN'));
  private placeS = new Text($('placeS'));
  private placeOf = new Text($('placeOf'));
  private lastPlace = 0;
  private bannerT = 0;
  private vig = { danger: $('danger'), speed: $('speedLines'), flow: $('flowGlow') };
  private marks: HTMLElement[] = [];
  private ghostMark: HTMLElement | null = null;
  private fill: HTMLElement | null = null;
  private aval: HTMLElement | null = null;
  private rows: HTMLElement[] = [];
  private lastMult = 0;
  private holdHint = $('holdHint');
  private ripples = $('ripples');
  private coarse = matchMedia?.('(pointer: coarse)').matches ?? false;
  private standT = 0;
  private itemBtn = $('itemBtn');
  private itemIco = new Text($('itemIco'));
  private itemN = new Text($('itemN'));
  private itemCls = '';
  private clock = 0;

  show(on: boolean): void {
    show(this.root, on);
    if (!on) { this.vig.danger.style.opacity = '0'; this.vig.speed.style.opacity = '0'; this.vig.flow.classList.remove('on'); }
  }

  /** A ripple where a finger landed (teal left, coral right), gold where a two-handed lift popped a jump. */
  ripple(x: number, y: number, kind: 'touch' | 'pop', side: number): void {
    if (this.ripples.childElementCount > 12) this.ripples.firstElementChild?.remove();
    const r = this.el('i', `rip ${kind === 'pop' ? 'j' : side > 0 ? 'l' : 'r'}`, this.ripples);
    r.style.left = `${x}px`; r.style.top = `${y}px`;
    r.addEventListener('animationend', () => r.remove());
  }

  /** Build per-run widgets (progress markers, standings rows). */
  setup(run: Run, colors: number[]): void {
    const ev = run.event;
    this.evName.set(ev ? `${KIND_ICON[ev.kind]} ${ev.name}` : `${KIND_ICON.freeride} ${run.course.name} · ${KIND_LABEL.freeride}`);
    this.callouts.innerHTML = '';
    this.banner.innerHTML = '';
    show(this.zoneTag, false); this.zoneT = 0; this.lastPlace = 0;
    show(this.combo, false); show(this.air, false); show(this.meter, false); show(this.coach, false);
    this.setPrompt(null);
    this.track.innerHTML = '<span class="flag">🏁</span>';
    this.fill = this.el('div', 'fill', this.track);
    this.aval = run.kind === 'avalanche' || run.course.zones?.some(z => z.avalanche) ? this.el('div', 'aval', this.track) : null;
    this.ghostMark = run.ghostData ? this.el('div', 'm ghost', this.track) : null;
    this.marks = run.racers.map((_, i) => {
      const m = this.el('div', i === 0 ? 'm me' : 'm', this.track);
      if (i) m.style.background = hex(colors[i] ?? 0xffffff);
      return m;
    });
    this.standings.innerHTML = '';
    this.rows = [];
    const racing = run.racers.length > 1;
    show(this.standings, racing);
    if (racing) this.rows = run.racers.map((r, i) => {
      const li = this.el('li', i === 0 ? 'me' : '', this.standings);
      li.innerHTML = `<span class="pos"></span><span class="dot" style="background:${hex(colors[i] ?? 0xffc23d)}"></span><span>${esc(r.name)}</span><span class="gap"></span>`;
      return li;
    });
    show(this.split, false);
    this.lastMult = 0;
    show(this.itemBtn, !!run.power);
    this.root.classList.toggle('power', !!run.power);
    this.itemCls = '';
  }

  private el(tag: string, cls: string, parent: HTMLElement): HTMLElement {
    const e = document.createElement(tag); if (cls) e.className = cls; parent.appendChild(e); return e;
  }

  update(run: Run, dt: number, x: HudExtras): void {
    const p = run.player, ev = run.event, kind = run.kind, L = run.course.length;
    this.clock += dt;
    // Power-up slot: a roulette while it rolls, then the item, pulsing until you fire it.
    if (run.power) {
      const P = run.power.pockets[0];
      const cls = P.roll > 0 ? 'rolling' : P.item ? 'ready' : 'empty';
      if (cls !== this.itemCls) { this.itemCls = cls; this.itemBtn.className = cls; }
      this.itemIco.set(P.roll > 0 ? ITEMS[ITEM_KINDS[Math.floor(this.clock * 14) % ITEM_KINDS.length]].icon : P.item ? ITEMS[P.item].icon : '?');
      this.itemN.set(P.item && P.roll <= 0 && P.uses > 1 ? `×${P.uses}` : '');
    }
    // Show the hold zones while the clock counts down (touch "hold" scheme only).
    show(this.holdHint, this.coarse && document.body.dataset.touch === 'hold' && run.state === 'countdown');
    // Timer and next target.
    const time = kind === 'slalom' ? run.raceTime : run.time;
    this.timer.set(fmtTime(time));
    let target = '';
    if (ev && !run.done) {
      const th = ev.stars;
      if (kind === 'race' || kind === 'slalom') {
        for (let i = 2; i >= 0; i--) if (time <= th[i]) { target = `${'★'.repeat(i + 1)} ${fmtTime(th[i])}`; break; }
        if (!target) target = 'no star';
      } else if (kind === 'trick') {
        const sc = run.score + run.combo.total, i = th.findIndex(t => sc < t);
        target = i < 0 ? '★★★ done!' : `${'★'.repeat(i + 1)} ${fmtInt(th[i])}`;
      }
    }
    this.target.set(target);
    if (x.split !== null && run.state === 'running') {
      show(this.split, true);
      this.splitT.set(`${x.split <= 0 ? '−' : '+'}${Math.abs(x.split).toFixed(1)}`);
      this.split.className = x.split <= 0 ? 'ahead' : 'behind';
    } else show(this.split, false);

    // Event metric.
    let ico = '', val = '';
    switch (kind) {
      case 'slalom': ico = '🚩'; val = `${run.gates.filter(g => g.passed).length} / ${run.gates.length}`; break;
      case 'rivals': case 'power': {
        // Races show the place big in the corner instead, Mario Kart style.
        const pl = run.place();
        this.placeN.set(String(pl)); this.placeS.set(pl === 1 ? 'st' : pl === 2 ? 'nd' : pl === 3 ? 'rd' : 'th'); this.placeOf.set(`/${run.racers.length}`);
        if (pl !== this.lastPlace) { this.place.className = `p${Math.min(pl, 4)}${this.lastPlace ? (pl < this.lastPlace ? ' up' : ' down') : ''}`; this.lastPlace = pl; }
        break;
      }
      case 'trick': case 'freeride': ico = '✦'; val = fmtInt(run.score); break;
      case 'collect': ico = '🪙'; val = `${run.tokens.filter(t => t.got).length} / ${run.tokens.length}`; break;
      case 'avalanche': ico = '⚠'; val = `${Math.max(0, Math.round(p.z - run.avalancheZ))} m`; break;
      case 'tutorial': ico = '✓'; val = `${run.coach!.goals.filter(g => g.done).length} / 4`; break;
    }
    show(this.metricChip, !!val);
    show(this.place, kind === 'rivals' || kind === 'power');
    this.metricIco.set(ico); this.metric.set(val);

    // Combo.
    const C = run.combo;
    show(this.combo, C.active);
    if (C.active) {
      this.comboPts.set(fmtInt(C.base));
      this.comboMult.set(`× ${Math.max(1, C.mult)}`);
      if (C.mult !== this.lastMult) { this.comboMult.el.classList.remove('bump'); void this.comboMult.el.offsetWidth; this.comboMult.el.classList.add('bump'); }
      this.comboList.set((C.tricks.length > 4 ? '… + ' : '') + C.tricks.slice(-4).join(' + ')); // newest tricks stay visible
      this.comboBar.style.transform = `scaleX(${clamp(C.timer / Combo.WINDOW, 0, 1)})`;
    }
    this.lastMult = C.mult;

    // Air: the rotation you are building and what it will add to the multiplier, inside a ring that empties
    // towards touchdown. It warns while you are still rotating too close to the snow.
    const deg = Math.abs(p.airSpin) * 57.2958, spin = Math.floor((deg + 35) / 180) * 180, flips = Math.floor((Math.abs(p.airPitch) + 0.6) / (Math.PI * 2));
    if (!p.airborne || p.airTime < 0.05) this.air0 = 0;
    else if (!this.air0 && p.landIn > 0) this.air0 = p.landIn + p.airTime;
    const big = this.air0 > 0.7, inAir = p.airborne && p.tumble <= 0 && p.landIn > 0 && (big || spin >= 180 || flips > 0);
    show(this.air, inAir);
    if (inAir) {
      const rot = Math.floor(spin / 360) + flips, rotating = p.t - p.rotT < 0.08;
      this.airSpin.set([spin >= 180 ? String(spin) : '', flips ? `${flips > 1 ? flips + 'x ' : ''}FLIP` : '', p.grabType ? 'GRAB' : ''].filter(Boolean).join(' · '));
      this.airMult.set(rot ? `+${rot + 1}×` : '');
      const cls = !big ? 'hold' : rotating && p.landIn < 0.22 ? 'danger' : rotating && p.landIn < 0.5 ? 'warn' : '';
      if (cls !== this.airCls) { this.airCls = cls; this.air.className = cls; }
      this.landArc.style.strokeDashoffset = String(326.7 * (1 - clamp(p.landIn / Math.max(0.3, this.air0), 0, 1)));
    }

    // Surface underfoot.
    const sv = p.grounded && p.surface !== 'piste' ? p.surface : '';
    if (sv !== this.surfV) { this.surfV = sv; show(this.surf, !!sv); this.surf.className = `chip ${sv}`; const nm = SURFACE_NAMES[run.course.theme.biome ?? 'snow']; this.surf.textContent = sv === 'ice' ? `❄ ${nm.ice}` : sv === 'powder' ? `☁ ${nm.powder}` : ''; }

    // Rail balance.
    show(this.meter, !!p.grinding);
    if (p.grinding) this.needle.style.left = `${50 + clamp(p.bal, -1, 1) * 50}%`;

    // Coach.
    const coachOn = !!run.coachText && !run.done;
    show(this.coach, coachOn);
    if (coachOn) {
      const goals = run.coach!.goals.map(g => `<span class="${g.done ? 'ok' : ''}">${g.done ? '✓' : '○'} ${g.label}</span>`).join('');
      this.coachT.set(`${run.coachText}<div class="goals">${goals}</div>`);
    }

    // Speed and flow.
    const kmh = Math.round(p.speed * 3.6);
    if (kmh !== this.speedV) { this.speedV = kmh; this.speed.innerHTML = `${kmh}<small>km/h</small>`; }
    const flowOn = p.flowT > 0;
    this.flowW.classList.toggle('on', flowOn);
    this.flowFill.style.transform = `scaleX(${flowOn ? p.flowT / FLOW_TIME : p.flow})`;
    this.vig.flow.classList.toggle('on', flowOn);
    this.vig.speed.style.opacity = String(clamp((p.speed - 24) / 18, 0, 0.75) * (p.airborne ? 0.6 : 1));

    // Progress strip.
    const pc = (z: number) => `${clamp(z / L, 0, 1) * 100}%`;
    run.racers.forEach((r, i) => { this.marks[i].style.left = pc(r.skier.z); });
    if (this.fill) this.fill.style.width = pc(p.z);
    if (this.ghostMark) { show(this.ghostMark, x.ghostZ !== null); if (x.ghostZ !== null) this.ghostMark.style.left = pc(x.ghostZ); }
    if (this.aval) { show(this.aval, run.avalancheLive); this.aval.style.width = pc(Math.max(0, run.avalancheZ)); }
    const lead = p.z - run.avalancheZ;
    this.vig.danger.style.opacity = run.avalancheLive ? String(clamp((50 - lead) / 40, 0, 0.9)) : '0';

    // Altitude and coins.
    show(this.alt, !!run.course.alt);
    if (run.course.alt) this.altT.set(`⛰ ${fmtInt(Math.round(run.altitude / 5) * 5)} m`);
    show(this.coinChip, run.coinsGot > 0);
    this.coinN.set(String(run.coinsGot));

    // Standings (rivals), refreshed a few times a second.
    this.standT -= dt;
    if (this.rows.length && this.standT <= 0) {
      this.standT = 0.2;
      const order = run.standings(), me = order.findIndex(r => r.id === 0);
      order.forEach((r, k) => {
        // Phones only show the racers either side of you (CSS hides the rest).
        this.rows[r.id].classList.toggle('far', Math.abs(k - me) > 1);
        const li = this.rows[r.id];
        li.style.order = String(k);
        (li.firstElementChild as HTMLElement).textContent = String(k + 1);
        const gapEl = li.lastElementChild as HTMLElement;
        li.classList.toggle('done', r.finish !== null);
        gapEl.textContent = r.finish !== null ? fmtTime(r.finish) : r.id === 0 ? '' : `${r.skier.z > p.z ? '+' : '−'}${Math.abs(Math.round(r.skier.z - p.z))} m`;
      });
    }

    // Banner lifetime.
    if (this.bannerT > 0) { this.bannerT -= dt; if (this.bannerT <= 0) this.banner.classList.add('out'); }
    if (this.zoneT > 0) { this.zoneT -= dt; if (this.zoneT <= 0) this.zoneTag.classList.add('out'); }
  }

  /** Pin the air widget to the skier's screen position (pixels), or hide it when off screen. */
  pin(x: number, y: number): void {
    this.air.style.left = `${x}px`; this.air.style.top = `${y}px`;
  }

  /** A white micro-flash (near misses). */
  flash(a: number): void {
    const f = this.flashEl;
    f.style.transition = 'none'; f.style.opacity = String(a);
    void f.offsetWidth;
    f.style.transition = 'opacity .32s ease-out'; f.style.opacity = '0';
  }

  callout(text: string, style: FeedbackStyle, big = false): void {
    const d = document.createElement('div');
    d.className = `co ${style}${big ? ' big' : ''}`;
    d.textContent = text;
    this.callouts.appendChild(d);
    while (this.callouts.children.length > 4) this.callouts.firstElementChild!.remove();
    setTimeout(() => d.remove(), 1800);
  }

  showBanner(title: string, sub?: string): void {
    const short = title.length <= 3;
    this.banner.classList.remove('out');
    this.banner.innerHTML = `<div class="b${title === 'GO!' ? ' go' : ''}${title.length > 8 ? ' long' : ''}">${esc(title)}</div>${sub ? `<div class="s">${esc(sub)}</div>` : ''}`;
    this.bannerT = short ? 0.85 : 2.6;
  }

  /** A section name: a small sign that slides in at the top, never over the track ahead. */
  showZone(name: string, sub?: string): void {
    this.zoneTag.className = '';
    this.zoneTag.innerHTML = `${esc(name)}${sub ? ` <small>${esc(sub)}</small>` : ''}`;
    this.zoneT = 2.4;
  }

  clearBanner(): void { this.banner.innerHTML = ''; this.bannerT = 0; }

  setPrompt(html: string | null): void {
    show(this.prompt, !!html);
    if (html) this.promptT.set(html);
  }
}
