import { fmtTime } from '../core/math';
import { CHARS, charById } from '../game/chars';
import { recommendedClass, type Cup, type RaceResult } from '../game/cup';
import type { SaveData } from '../game/save';
import { CLASSES, type ClassId } from '../sim/race';
import { Track } from '../track/track';
import { CUP, trackById } from '../track/tracks';
import { h, ordinal, portrait } from './art';
import { drawTrack, fitTrack } from './trackMap';

const THEME_BG: Record<string, [string, string]> = {
  pines: ['#5fb3ff', '#2e8050'], cavern: ['#1b2f6e', '#62e6ff'], canyon: ['#ff9a5a', '#9e472f'], summit: ['#101a40', '#4f3a9e'],
};
const CLASS_TXT: Record<ClassId, string> = {
  green: 'Relaxed rivals. Learn the carve turbo and the jumps.',
  blue: 'Proper racers who carve, hop and fight for items.',
  black: 'Rivals take every racing line and every turbo. Bring it.',
};

/** All the menu screens. Each call replaces whatever screen is showing. */
export class Menus {
  readonly el = h('div');
  private cache = new Map<string, HTMLCanvasElement>();
  onSound: (() => void) | null = null;

  constructor(parent: HTMLElement) { this.el.id = 'menu'; parent.append(this.el); }

  clear(): void { this.el.innerHTML = ''; }

  private screen(dim = true): HTMLDivElement {
    this.clear();
    const s = h('div', 'screen' + (dim ? ' dim' : ''));
    this.el.append(s);
    return s;
  }

  private btn(label: string, cls: string, fn: () => void): HTMLButtonElement {
    const b = h('button', 'btn ' + cls, label);
    b.addEventListener('click', () => { this.onSound?.(); fn(); });
    return b;
  }

  loading(text = 'Loading'): void {
    const s = this.screen();
    s.append(h('div', 'big loading', text + '…'));
  }

  title(save: SaveData, play: () => void, settings: () => void, help: () => void): void {
    const s = this.screen(false);
    s.style.background = 'linear-gradient(rgba(10,14,30,.15), rgba(10,14,30,.05) 40%, rgba(10,14,30,.55))';
    s.append(h('div', 'big logo', `Alpine Apex<em>${CUP.name}</em>`));
    s.append(h('div', 'tagline', 'Kart racing on skis'));
    const go = this.btn('Play', '', play);
    go.id = 'playBtn';
    const best = save.cups[save.cls];
    s.append(go);
    const row = h('div', 'row');
    row.append(this.btn('How to play', 'alt', help), this.btn('Settings', 'alt', settings));
    s.append(row);
    if (best) s.append(h('div', 'sub', `Best ${CLASSES[save.cls].name} finish: ${best.place}${ordinal(best.place)} · rating ${save.rating}`));
  }

  help(back: () => void): void {
    const s = this.screen();
    s.append(h('h2', 'big', 'How to race'));
    const p = h('div', 'panel help');
    p.innerHTML = `
      <div><b>Carve for turbo.</b> Hold a turn and sparks build: blue, then orange, then purple. Let go, or flick to the other side, to fire a turbo. Longer carves, bigger turbos.</div>
      <div><b>Rocket start.</b> Press hop just as the countdown hits <b>1</b>. Too early and you stall.</div>
      <div><b>Hop and trick.</b> Hop off a kicker or crest and you trick in the air; land it for a speed boost. Hop over gaps!</div>
      <div><b>Items.</b> Ski through ? boxes. Rockets boost, snowballs fly straight, homing snowballs chase the racer ahead, ice patches drop behind you.</div>
      <div><b>Phone:</b> hold the left or right half of the screen to carve. Both thumbs at once to hop. Swipe up or tap the item slot to use an item.</div>
      <div><b>Keys:</b> ← → or A D carve · Space hop · Shift item · Esc pause. Gamepads work too.</div>`;
    s.append(p, this.btn('Got it', '', back));
  }

  settings(save: SaveData, change: () => void, back: () => void): void {
    const s = this.screen();
    s.append(h('h2', 'big', 'Settings'));
    const p = h('div', 'panel');
    const slider = (label: string, key: 'music' | 'sfx') => {
      const l = h('label', '', `<span>${label}</span>`);
      const r = h('input'); r.type = 'range'; r.min = '0'; r.max = '1'; r.step = '0.05'; r.value = String(save[key]);
      r.addEventListener('input', () => { save[key] = Number(r.value); change(); });
      l.append(r); p.append(l);
    };
    slider('Music', 'music'); slider('Sound effects', 'sfx');
    s.append(p, this.btn('Back', '', back));
  }

  classSelect(save: SaveData, pick: (c: ClassId) => void, back: () => void): void {
    const s = this.screen();
    s.append(h('h2', 'big', 'Pick your class'));
    s.append(h('div', 'sub', `Your rating: ${save.rating}`));
    const cards = h('div', 'cards');
    const rec = recommendedClass(save.rating);
    for (const id of ['green', 'blue', 'black'] as ClassId[]) {
      const c = h('button', `card cls-${id}`);
      c.dataset.cls = id;
      const best = save.cups[id];
      c.innerHTML = `${id === rec ? '<span class="tag">MATCHED</span>' : ''}<div class="big" style="color:#141a33;text-shadow:none"><span class="sym ${id}"></span>${CLASSES[id].name}</div>
        <p>${CLASS_TXT[id]}</p>${best ? `<div class="medal">${best.place <= 3 ? ['🥇', '🥈', '🥉'][best.place - 1] : '🏁'} Best: ${best.place}${ordinal(best.place)}</div>` : ''}`;
      c.addEventListener('click', () => { this.onSound?.(); pick(id); });
      cards.append(c);
    }
    s.append(cards, this.btn('Back', 'alt small', back));
  }

  charSelect(save: SaveData, pick: (id: string) => void, back: () => void): void {
    const s = this.screen();
    s.append(h('h2', 'big', 'Choose your racer'));
    const info = h('div', 'sub', charById(save.char).blurb);
    const grid = h('div', 'chars');
    let sel = save.char;
    const go = this.btn('Start cup', '', () => pick(sel));
    go.id = 'startCup';
    for (const c of CHARS) {
      const b = h('button', 'char' + (c.id === sel ? ' sel' : ''));
      b.dataset.char = c.id;
      b.style.background = `linear-gradient(160deg, #${c.accent.toString(16).padStart(6, '0')}, #${c.jacket.toString(16).padStart(6, '0')})`;
      b.innerHTML = `<img src="${portrait(c.id)}" alt=""><div class="nm big">${c.name}</div>`;
      b.addEventListener('click', () => {
        this.onSound?.();
        if (sel === c.id) { pick(sel); return; }
        sel = c.id;
        grid.querySelectorAll('.char').forEach(x => x.classList.toggle('sel', (x as HTMLElement).dataset.char === sel));
        info.textContent = c.blurb;
      });
      grid.append(b);
    }
    const row = h('div', 'row');
    row.append(this.btn('Back', 'alt small', back), go);
    s.append(grid, info, row);
  }

  private trackArt(id: string, w: number, hgt: number): HTMLCanvasElement {
    const key = `${id}:${w}x${hgt}`;
    const hit = this.cache.get(key);
    if (hit) return hit;
    const def = trackById(id), t = new Track(def);
    const c = document.createElement('canvas'); c.width = w; c.height = hgt;
    const ctx = c.getContext('2d')!;
    const [a, b] = THEME_BG[def.theme] ?? ['#456', '#123'];
    const g = ctx.createLinearGradient(0, 0, w, hgt); g.addColorStop(0, a); g.addColorStop(1, b);
    ctx.fillStyle = g; ctx.fillRect(0, 0, w, hgt);
    const f = fitTrack(t, hgt * 0.95, hgt, 26);
    ctx.save(); ctx.translate(w - hgt * 0.95 - 10, 0);
    drawTrack(ctx, t, f, 10, '#fff');
    ctx.restore();
    this.cache.set(key, c);
    return c;
  }

  /** The track card before a race. `ready` turns the button on once the world is built. */
  trackIntro(cup: Cup, go: () => void): (ready: boolean) => void {
    const s = this.screen(false);
    s.style.background = 'linear-gradient(rgba(10,14,30,.55), rgba(10,14,30,.05) 45%, rgba(10,14,30,.6))';
    s.style.justifyContent = 'flex-end';
    const def = trackById(cup.trackId);
    const pips = h('div', 'pips');
    cup.tracks.forEach((_, i) => pips.append(h('i', i < cup.race ? 'on' : i === cup.race ? 'now' : '')));
    s.append(h('div', 'big', `${CLASSES[cup.cls].name} · Race ${cup.race + 1} of ${cup.tracks.length}`), pips);
    const card = h('div', 'trackCard');
    card.append(this.trackArt(def.id, 560, 250));
    const info = h('div', 'info', `<div class="big">${def.name}</div><p>${def.blurb}</p>`);
    card.append(info);
    s.append(card);
    const b = this.btn('Loading…', '', go);
    b.id = 'raceBtn';
    b.disabled = true; b.style.opacity = '.6';
    s.append(b);
    return ready => { b.disabled = !ready; b.style.opacity = ready ? '1' : '.6'; b.textContent = ready ? 'Race!' : 'Loading…'; };
  }

  results(cup: Cup, res: RaceResult[], next: () => void): void {
    const s = this.screen();
    const me = res.find(r => r.id === cup.player)!;
    s.append(h('h2', 'big', me.place === 1 ? 'You won!' : `You finished ${me.place}${ordinal(me.place)}`));
    const table = h('div', 'table');
    res.forEach((r, i) => {
      const c = charById(r.id);
      const row = h('div', 'tr' + (r.id === cup.player ? ' me' : ''));
      row.style.animationDelay = `${i * 0.06}s`;
      row.innerHTML = `<div class="pl">${r.place}</div><img src="${portrait(r.id)}" alt=""><div class="n">${c.name}</div><div class="t">${fmtTime(r.time)}</div><div class="pts">${cup.points.get(r.id)! - r.points}<span class="gain">+${r.points}</span></div>`;
      table.append(row);
    });
    s.append(table);
    const b = this.btn(cup.done ? 'Final standings' : 'Standings', '', () => this.standings(cup, next));
    b.id = 'nextBtn';
    s.append(b);
  }

  standings(cup: Cup, next: () => void): void {
    const s = this.screen();
    s.append(h('h2', 'big', cup.done ? 'Final standings' : `Standings after race ${cup.race}`));
    const table = h('div', 'table');
    cup.standings().forEach((r, i) => {
      const c = charById(r.id);
      const row = h('div', 'tr' + (r.id === cup.player ? ' me' : ''));
      row.style.animationDelay = `${i * 0.06}s`;
      row.innerHTML = `<div class="pl">${i + 1}</div><img src="${portrait(r.id)}" alt=""><div class="n">${c.name}</div><div class="t"></div><div class="pts">${r.points}</div>`;
      table.append(row);
    });
    s.append(table);
    const b = this.btn(cup.done ? 'Awards' : 'Next race', '', next);
    b.id = 'nextBtn';
    s.append(b);
  }

  podium(cup: Cup, ratingFrom: number, ratingTo: number, again: () => void, home: () => void): void {
    const s = this.screen();
    const st = cup.standings(), rank = cup.playerRank();
    s.append(h('div', 'trophy', rank === 1 ? '🏆' : rank <= 3 ? ['', '🥈', '🥉'][rank - 1] : '🏁'));
    s.append(h('h2', 'big', rank <= 3 ? `${CUP.name}: ${rank}${ordinal(rank)} place!` : `You placed ${rank}${ordinal(rank)}`));
    const pod = h('div', 'podium');
    for (const i of [1, 0, 2]) {
      const r = st[i];
      const step = h('div', `step s${i + 1}`);
      step.innerHTML = `<img src="${portrait(r.id)}" alt=""><div class="big" style="font-size:20px">${charById(r.id).name}${r.id === cup.player ? ' (you)' : ''}</div><div class="blk big">${i + 1}</div>`;
      pod.append(step);
    }
    s.append(pod);
    const d = ratingTo - ratingFrom;
    s.append(h('div', 'sub', `Rating ${ratingFrom} → <b>${ratingTo}</b> (${d >= 0 ? '+' : ''}${d})`));
    const row = h('div', 'row');
    row.append(this.btn('Race again', '', again), this.btn('Title', 'alt', home));
    s.append(row);
  }

  pause(resume: () => void, restart: () => void, quit: () => void): void {
    const s = this.screen();
    s.append(h('h2', 'big', 'Paused'));
    const r = this.btn('Resume', '', resume); r.id = 'resumeBtn';
    s.append(r, this.btn('Restart race', 'alt', restart), this.btn('Quit cup', 'alt', quit));
  }
}
