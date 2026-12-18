import { fmtInt } from '../core/math';
import { HATS, JACKETS, SKIS } from '../game/gear';
import { cupLock, isUnlocked, type Reward } from '../game/progress';
import type { RunResult } from '../game/run';
import { totalStars, type SaveData, type Settings } from '../game/save';
import { isCustomId, levels } from '../game/levels';
import { ALL_EVENTS, CUPS, cupOf, findEvent, MAX_STARS } from '../world/courses';
import { ratingSkill } from '../game/cup';
import type { CourseDef, EventDef } from '../world/types';
import { esc, fmtMetric, fmtTarget, hex, KIND_GOAL, KIND_ICON, KIND_LABEL, starHtml } from './format';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;

export interface MenuHost {
  readonly save: SaveData;
  persist(): void;
  applySettings(): void;
  play(courseId: string, eventId: string | null): void;
  resume(): void;
  restart(): void;
  quit(): void;
  next(): void;
  gearPreview(on: boolean): void;
  dress(): void;
  click(): void;
  resetProgress(): void;
  /** Open the level editor on a level id, a new level ('new') or the import box ('import'). */
  editLevel(which: string): void;
  /** Esc / back while the level editor is up. */
  editorBack(): void;
  /** Race a cup: four races back to back, points for every finish. */
  startCup(id: string): void;
  readonly inCup: boolean;
}

/** What the results screen shows after a cup race: the points table and, after the last race, the trophy. */
export interface CupResult {
  title: string;
  done: boolean;
  /** Your place in the cup table. */
  place: number;
  trophy: string;
  rows: { name: string; pts: number; last: number; you: boolean }[];
  rating: number;
  delta: number;
  /** A cup this result just opened. */
  unlocked?: string;
}

const ORD = ['', '1st', '2nd', '3rd', '4th', '5th', '6th'];

export type Screen = 'title' | 'map' | 'results' | 'editor' | 'none';

/** Title, map, results and the modal panels (intro, pause, settings, gear, controls). */
export class Menus {
  screen: Screen = 'none';
  private host: MenuHost;
  private title = $('title');
  private map = $('map');
  private results = $('results');
  private editor = $('editor');
  private panel = $<HTMLDialogElement>('panel');
  private pTitle = $('panelTitle');
  private pBody = $('panelBody');
  private pFoot = $('panelFoot');
  private onBack: (() => void) | null = null;
  private gearTab: 'skis' | 'hats' | 'jackets' = 'skis';
  panelKind: string | null = null;

  constructor(host: MenuHost) {
    this.host = host;
    this.panel.addEventListener('cancel', e => e.preventDefault());
    $('tPlay').onclick = () => {
      host.click();
      const s = host.save;
      if (!totalStars(s) && !s.seenIntro) host.play('bunny', 'bunny-tutorial');
      else this.showMap();
    };
    $('tFree').onclick = () => { host.click(); host.play(host.save.lastCourse, null); };
    $('tGear').onclick = () => { host.click(); this.openGear(); };
    $('tSettings').onclick = () => { host.click(); this.openSettings(null); };
    $('tControls').onclick = () => { host.click(); this.openControls(null); };
    $('tAdmin').onclick = () => { host.click(); this.openAdmin(); };
    this.map.querySelector<HTMLElement>('[data-back]')!.onclick = () => { host.click(); this.showTitle(); };
    $('resMap').onclick = () => { host.click(); host.quit(); };
    $('resRetry').onclick = () => { host.click(); host.restart(); };
    $('resNext').onclick = () => { host.click(); host.next(); };
  }

  get panelOpen(): boolean { return this.panel.open; }

  private setScreen(s: Screen): void {
    this.screen = s;
    this.title.classList.toggle('hidden', s !== 'title');
    this.map.classList.toggle('hidden', s !== 'map');
    this.results.classList.toggle('hidden', s !== 'results');
    this.editor.classList.toggle('hidden', s !== 'editor');
  }

  showEditor(): void { this.closePanel(); this.setScreen('editor'); }

  hide(): void { this.closePanel(); this.setScreen('none'); }

  // ---------- Title ----------
  showTitle(): void {
    this.closePanel();
    const s = this.host.save, stars = totalStars(s);
    $('tPlaySub').textContent = !stars && !s.seenIntro ? 'FIRST TRACKS' : 'CAREER';
    $('tStats').innerHTML = [
      `★ ${stars} / ${MAX_STARS}`, `🪙 ${fmtInt(s.coins)}`, s.flakes.length ? `❄ ${s.flakes.length} snowflakes` : '', s.stats.runs ? `${s.stats.runs} runs` : '',
    ].filter(Boolean).map(t => `<span>${t}</span>`).join('');
    this.setScreen('title');
    $('tPlay').focus({ preventScroll: true });
  }

  // ---------- Map ----------
  showMap(): void {
    this.closePanel();
    const s = this.host.save, have = totalStars(s);
    $('mapStars').textContent = `${have}★`;
    $('mapCoins').textContent = `${fmtInt(s.coins)} 🪙`;
    const body = $('mapBody');
    body.innerHTML = '';
    let focusEl: HTMLElement | null = null;
    for (const cup of CUPS) {
      const card = document.createElement('section');
      card.className = 'course cup';
      const best = s.cups[cup.id], lvl = Math.round(ratingSkill(s.rating) * 100);
      const races = cup.races.map((id, i) => `<li><b>${i + 1}</b>${esc(findEvent(id)?.course.name ?? id)}</li>`).join('');
      card.innerHTML = `<div class="hero" style="background:linear-gradient(170deg, ${cup.color}, #0d2a52)">
          <span class="cstars">${best ? `Best: ${['', '🏆 Gold', '🥈 Silver', '🥉 Bronze'][best] ?? ORD[best]}` : 'Not raced yet'}</span>
          <h3>🏆 ${esc(cup.name)}</h3><p>${esc(cup.tagline)}</p></div>
        <div class="list"><ol class="races">${races}</ol>
          <div class="sub cupInfo">Rating ${s.rating} · rivals ride your skis at level ${lvl}</div></div>`;
      const lock = cupLock(s, cup);
      if (lock) {
        card.classList.add('locked');
        card.insertAdjacentHTML('beforeend', `<div class="lock"><b>🔒 ${esc(lock.name)}</b>Finish the ${esc(lock.name)} to open this cup and its mountains.</div>`);
      } else {
        const go = document.createElement('button'); go.className = 'btn primary cupGo'; go.textContent = 'Race the cup';
        go.onclick = () => { this.host.click(); this.host.startCup(cup.id); };
        card.querySelector('.list')!.appendChild(go);
        focusEl ??= go;
      }
      body.appendChild(card);
    }
    levels.list().forEach((c, ci) => {
      const open = isUnlocked(s, c), th = c.theme;
      const got = c.events.reduce((n, e) => n + (s.stars[e.id] ?? 0), 0);
      const card = document.createElement('section');
      card.className = 'course' + (open ? '' : ' locked');
      card.style.animationDelay = `${ci * 0.05}s`;
      card.innerHTML = `<div class="hero" style="background:linear-gradient(170deg, ${hex(th.skyTop)}, ${hex(th.skyMid)} 55%, ${hex(th.skyHorizon)})">
          <span class="cstars">${got} / ${c.events.length * 3} ★</span><span class="grade" style="background:${hex(c.marker)}"></span>
          ${isCustomId(c.id) ? '<span class="ctag">CUSTOM</span>' : levels.isEdited(c.id) ? '<span class="ctag">EDITED</span>' : ''}
          <h3>${esc(c.name)}</h3><p>${esc(c.tagline)}</p></div>`;
      const cl = cupLock(s, cupOf(c.id));
      if (!open && cl) {
        card.insertAdjacentHTML('beforeend', `<div class="lock"><b>🔒 ${esc(cl.name)}</b>Finish the ${esc(cl.name)} to unlock.</div>`);
      } else if (!open) {
        card.insertAdjacentHTML('beforeend', `<div class="lock"><b>🔒 ${c.unlock} ★</b>Earn ${c.unlock - have} more star${c.unlock - have === 1 ? '' : 's'} to unlock.</div>`);
      } else {
        const list = document.createElement('div'); list.className = 'list';
        for (const ev of c.events) {
          const b = document.createElement('button'); b.className = 'ev';
          const best = s.best[ev.id];
          b.innerHTML = `<span class="ico">${KIND_ICON[ev.kind]}</span><span><div class="nm">${esc(ev.name)}</div>
            <div class="sub">${KIND_LABEL[ev.kind]}${best !== undefined ? ` · Best ${fmtMetric(ev, best)}` : ''}</div></span>
            <span class="st">${starHtml(s.stars[ev.id] ?? 0)}</span>`;
          b.onclick = () => { this.host.click(); this.openIntro(c, ev); };
          list.appendChild(b);
          if (!focusEl && c.id === s.lastCourse && (s.stars[ev.id] ?? 0) < 3) focusEl = b;
        }
        const fr = document.createElement('button'); fr.className = 'ev free';
        const fl = c.flakes.length ? ` · ❄ ${s.flakes.filter(f => f.startsWith(c.id + ':')).length} found` : '';
        fr.innerHTML = `<span class="ico">${KIND_ICON.freeride}</span><span><div class="nm">Free ride</div><div class="sub">No clock. Hunt snowflakes and secrets${fl}${s.secrets.includes(c.id) ? ' · 🥽' : ''}</div></span>`;
        fr.onclick = () => { this.host.click(); this.host.play(c.id, null); };
        list.appendChild(fr);
        card.appendChild(list);
      }
      body.appendChild(card);
      if (c.id === s.lastCourse) requestAnimationFrame(() => card.scrollIntoView({ inline: 'center', block: 'nearest' }));
    });
    this.setScreen('map');
    ((focusEl as HTMLElement | null) ?? body.querySelector<HTMLElement>('.ev'))?.focus({ preventScroll: true });
  }

  // ---------- Panels ----------
  private openPanel(kind: string, title: string, body: string, foot: { label: string; primary?: boolean; fn: () => void }[], back: (() => void) | null, cls = ''): void {
    this.panelKind = kind;
    this.panel.className = cls;
    this.pTitle.textContent = title;
    this.pBody.innerHTML = body;
    this.pFoot.innerHTML = '';
    for (const f of foot) {
      const b = document.createElement('button');
      b.className = 'btn' + (f.primary ? ' primary' : '');
      b.innerHTML = f.label;
      b.onclick = () => { this.host.click(); f.fn(); };
      this.pFoot.appendChild(b);
    }
    this.pFoot.classList.toggle('hidden', !foot.length);
    this.onBack = back;
    if (!this.panel.open) this.panel.showModal();
    this.pBody.scrollTop = 0;
    (this.pFoot.querySelector<HTMLElement>('.primary') ?? this.pBody.querySelector<HTMLElement>('button') ?? this.pFoot.querySelector<HTMLElement>('button'))?.focus({ preventScroll: true });
  }

  closePanel(): void {
    if (this.panelKind === 'gear') this.host.gearPreview(false);
    this.panelKind = null; this.onBack = null;
    if (this.panel.open) this.panel.close();
  }

  /** Esc / B button. Returns true if something handled it. */
  back(): boolean {
    if (this.panel.open) { const b = this.onBack; if (b) b(); else this.closePanel(); return true; }
    if (this.screen === 'map') { this.showTitle(); return true; }
    if (this.screen === 'results') { this.host.quit(); return true; }
    if (this.screen === 'editor') { this.host.editorBack(); return true; }
    return false;
  }

  /** Enter / A button when nothing is focused: press the primary button. */
  confirm(): void {
    if (this.screen === 'editor' && !this.panel.open) return;
    const scope = this.panel.open ? this.panel : this.screen === 'results' ? this.results : this.screen === 'title' ? this.title : this.map;
    const active = document.activeElement as HTMLElement | null;
    if (active && active !== document.body && scope.contains(active) && active.tagName === 'BUTTON') { active.click(); return; }
    scope.querySelector<HTMLElement>('.primary:not(.hidden)')?.click();
  }

  /** D-pad / arrow-key focus movement through the visible buttons. */
  nav(dir: 1 | -1): void {
    if (this.screen === 'editor' && !this.panel.open) return;
    const scope = this.panel.open ? this.panel : this.screen === 'results' ? this.results : this.screen === 'title' ? this.title : this.map;
    const items = [...scope.querySelectorAll<HTMLElement>('button:not([disabled]), input')].filter(e => e.offsetParent !== null);
    if (!items.length) return;
    const i = items.indexOf(document.activeElement as HTMLElement);
    const n = items[(i + dir + items.length) % items.length] ?? items[0];
    n.focus(); n.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }

  openIntro(c: CourseDef, ev: EventDef): void {
    const s = this.host.save, have = s.stars[ev.id] ?? 0, best = s.best[ev.id];
    const targets = ev.stars.map((t, i) => `<div class="${have > i ? 'got' : ''}"><small>${'★'.repeat(i + 1)}</small>${fmtTarget(ev, t)}</div>`).join('');
    const rivals = ev.rivals?.length ? `<p><b>Racing:</b></p><div class="rivals">${ev.rivals.map(r => `<span><i style="background:${hex(r.jacket)}"></i>${esc(r.name)}</span>`).join('')}</div>` : '';
    const body = `<div class="intro"><span class="kind">${KIND_ICON[ev.kind]} ${KIND_LABEL[ev.kind].toUpperCase()}</span> <span class="st">${starHtml(have)}</span>
      <p><b>${esc(ev.blurb)}</b></p><p>${KIND_GOAL[ev.kind]}</p>
      <div class="targets">${targets}</div>
      ${best !== undefined ? `<p>Personal best: <b>${fmtMetric(ev, best)}</b>${ev.ghost && s.ghosts[ev.id] ? ' · 👻 ghost ready' : ''}</p>` : ''}
      ${rivals}</div>`;
    this.openPanel('intro', ev.name, body, [
      { label: '‹ Back', fn: () => this.closePanel() },
      { label: 'START <kbd>Enter</kbd>', primary: true, fn: () => { this.closePanel(); this.host.play(c.id, ev.id); } },
    ], () => this.closePanel());
  }

  openPause(): void {
    const body = `<div class="menuCol">
      <button class="btn primary" data-a="resume">Resume</button>
      ${this.host.inCup ? '' : '<button class="btn" data-a="restart">Restart <kbd>R</kbd></button>'}
      <button class="btn" data-a="settings">Settings</button>
      <button class="btn" data-a="controls">How to play</button>
      <button class="btn" data-a="quit">${this.host.inCup ? 'Quit cup' : 'Quit to map'}</button></div>`;
    this.openPanel('pause', 'Paused', body, [], () => this.host.resume());
    const act: Record<string, () => void> = {
      resume: () => this.host.resume(), restart: () => this.host.restart(),
      settings: () => this.openSettings(() => this.openPause()), controls: () => this.openControls(() => this.openPause()),
      quit: () => this.host.quit(),
    };
    this.pBody.querySelectorAll<HTMLElement>('[data-a]').forEach(b => { b.onclick = () => { this.host.click(); act[b.dataset.a!](); }; });
  }

  openSettings(back: (() => void) | null): void {
    const S = this.host.save.settings;
    const seg = (key: keyof Settings, opts: [string, string][]) =>
      `<span class="seg" data-k="${key}">${opts.map(([v, l]) => `<button data-v="${v}" class="${String(S[key]) === v ? 'on' : ''}">${l}</button>`).join('')}</span>`;
    const slider = (key: 'master' | 'music' | 'sfx', label: string) =>
      `<div class="row"><label for="s_${key}">${label}</label><input id="s_${key}" type="range" min="0" max="1" step="0.05" value="${S[key]}" data-k="${key}" /></div>`;
    const body = `${slider('master', 'Volume')}${slider('music', 'Music')}${slider('sfx', 'Effects')}
      <div class="row"><label>Camera</label>${seg('cam', [['chase', 'Chase'], ['high', 'High']])}</div>
      <div class="row"><label>Graphics</label>${seg('quality', [['low', 'Low'], ['medium', 'Medium'], ['high', 'High']])}</div>
      <div class="row"><label>Shake</label>${seg('shake', [['true', 'On'], ['false', 'Off']])}</div>
      <div class="row"><label>FPS</label>${seg('fps', [['false', 'Hide'], ['true', 'Show']])}</div>
      <div class="row"><label>Touch</label>${seg('touch', [['hold', 'Hold sides'], ['buttons', 'Buttons']])}</div>
      <div class="row"><label class="danger">Progress</label><button class="btn small" id="resetBtn">Reset all progress</button></div>`;
    const done = back ?? (() => this.closePanel());
    this.openPanel('settings', 'Settings', body, [{ label: 'Done', primary: true, fn: done }], done);
    this.pBody.querySelectorAll<HTMLInputElement>('input[type=range]').forEach(inp => {
      inp.oninput = () => { (S as unknown as Record<string, number>)[inp.dataset.k!] = Number(inp.value); this.host.applySettings(); };
      inp.onchange = () => this.host.persist();
    });
    this.pBody.querySelectorAll<HTMLElement>('.seg').forEach(sg => {
      const k = sg.dataset.k as keyof Settings;
      sg.querySelectorAll<HTMLElement>('button').forEach(b => {
        b.onclick = () => {
          const v = b.dataset.v!;
          (S as unknown as Record<string, unknown>)[k] = v === 'true' ? true : v === 'false' ? false : v;
          sg.querySelectorAll('button').forEach(x => x.classList.toggle('on', x === b));
          this.host.click(); this.host.applySettings(); this.host.persist();
        };
      });
    });
    const rb = $('resetBtn');
    rb.onclick = () => {
      if (rb.dataset.armed) { this.host.resetProgress(); rb.textContent = 'Progress reset'; rb.setAttribute('disabled', ''); return; }
      rb.dataset.armed = '1'; rb.textContent = 'Tap again to confirm';
    };
  }

  // ---------- Admin ----------
  openAdmin(): void {
    const s = this.host.save, A = s.admin;
    const tog = (k: 'unlockAll' | 'god' | 'autopilot', label: string, desc: string) =>
      `<div class="row"><label>${label}<small class="muted" style="display:block;font:600 11px var(--body)">${desc}</small></label><span class="seg" data-k="${k}"><button data-v="1" class="${A[k] ? 'on' : ''}">On</button><button data-v="0" class="${A[k] ? '' : 'on'}">Off</button></span></div>`;
    const sl = (k: 'speed' | 'rivalPace' | 'itemRate', label: string, min: number, max: number, step: number) =>
      `<div class="row"><label>${label}</label><input type="range" data-k="${k}" min="${min}" max="${max}" step="${step}" value="${A[k]}" /><output>${A[k].toFixed(2)}×</output></div>`;
    const lv = levels.list().map(c => `<div class="lvl"><span class="nm">${esc(c.name)}${isCustomId(c.id) ? '<span class="tag custom">CUSTOM</span>' : levels.isEdited(c.id) ? '<span class="tag">EDITED</span>' : ''}
      <small>${c.events.length} event${c.events.length === 1 ? '' : 's'} · ${fmtInt(c.length)} m${isCustomId(c.id) ? '' : ` · unlocks at ${c.unlock}★`}</small></span><button class="btn small" data-edit="${c.id}">Edit</button></div>`).join('');
    const body = `<div class="adm">
      <h4>Cheats</h4>
      ${tog('unlockAll', 'Unlock all', 'Every mountain and event')}${tog('god', 'God mode', 'You never wipe out')}${tog('autopilot', 'Autopilot', 'A bot skis for you')}
      ${sl('speed', 'Your speed', 0.6, 1.8, 0.05)}${sl('rivalPace', 'Rival pace', 0.5, 1.5, 0.05)}${sl('itemRate', 'Item boxes', 0.25, 3, 0.25)}
      <div class="btns"><button class="btn small" data-a="coins">+1,000 🪙</button><button class="btn small" data-a="stars">Award every ★</button><button class="btn small danger" data-a="reset">Reset progress</button></div>
      <h4>Level editor</h4>
      <p class="muted">Edit any mountain or build your own: kickers, rails, boost pads, snowcats, rolling snowballs, berms, whoops, forks, coins and zones. Save, ride it, share it as JSON.</p>
      ${lv}
      <div class="btns"><button class="btn small primary" data-a="new">+ New level</button><button class="btn small" data-a="import">Import JSON</button></div>
      <p class="muted" id="admMsg"></p></div>`;
    this.openPanel('admin', 'Admin', body, [{ label: 'Done', primary: true, fn: () => { this.closePanel(); if (this.screen === 'title') this.showTitle(); } }], () => this.closePanel(), 'wide');
    const P = this.pBody, msg = (t: string) => { $('admMsg').textContent = t; };
    P.querySelectorAll<HTMLElement>('.seg[data-k]').forEach(sg => {
      const k = sg.dataset.k as 'unlockAll' | 'god' | 'autopilot';
      sg.querySelectorAll<HTMLElement>('button').forEach(b => {
        b.onclick = () => {
          A[k] = b.dataset.v === '1';
          sg.querySelectorAll('button').forEach(x => x.classList.toggle('on', x === b));
          this.host.click(); this.host.persist();
        };
      });
    });
    P.querySelectorAll<HTMLInputElement>('input[type=range]').forEach(inp => {
      const k = inp.dataset.k as 'speed' | 'rivalPace' | 'itemRate';
      inp.oninput = () => { A[k] = Number(inp.value); inp.nextElementSibling!.textContent = `${A[k].toFixed(2)}×`; };
      inp.onchange = () => this.host.persist();
    });
    P.querySelectorAll<HTMLElement>('[data-edit]').forEach(b => { b.onclick = () => { this.host.click(); this.host.editLevel(b.dataset.edit!); }; });
    const act: Record<string, (b: HTMLElement) => void> = {
      coins: () => { s.coins += 1000; this.host.persist(); msg(`🪙 ${fmtInt(s.coins)} coins`); },
      stars: () => { for (const { event } of ALL_EVENTS) s.stars[event.id] = 3; this.host.persist(); msg(`★ ${totalStars(s)} / ${MAX_STARS}: everything unlocked`); },
      reset: b => {
        if (!b.dataset.armed) { b.dataset.armed = '1'; b.textContent = 'Tap again to confirm'; return; }
        this.host.resetProgress(); b.textContent = 'Progress reset'; b.setAttribute('disabled', '');
      },
      new: () => this.host.editLevel('new'),
      import: () => this.host.editLevel('import'),
    };
    P.querySelectorAll<HTMLElement>('[data-a]').forEach(b => { b.onclick = () => { this.host.click(); act[b.dataset.a!](b); }; });
  }

  openControls(back: (() => void) | null): void {
    const body = `<table class="keys">
      <tr><td><kbd>A</kbd><kbd>D</kbd> / <kbd>←</kbd><kbd>→</kbd></td><td>Carve. In the air: spin</td></tr>
      <tr><td><kbd>W</kbd> / <kbd>↑</kbd></td><td>Tuck for speed (tap to skate). In the air: front flip</td></tr>
      <tr><td><kbd>S</kbd> / <kbd>↓</kbd></td><td>Brake; with steer, power-slide. In the air: back flip</td></tr>
      <tr><td><kbd>Space</kbd></td><td>Hold to crouch, release to pop. Hold through a kicker lip for a perfect pop</td></tr>
      <tr><td><kbd>Shift</kbd> / <kbd>J</kbd></td><td>Grab (direction picks the grab)</td></tr>
      <tr><td><kbd>E</kbd> / <kbd>F</kbd></td><td>Fire your power-up (power races)</td></tr>
      <tr><td><kbd>Q</kbd></td><td>Back to the last safe spot</td></tr>
      <tr><td><kbd>R</kbd> · <kbd>Esc</kbd> · <kbd>C</kbd></td><td>Restart · pause · camera</td></tr>
      <tr><td>🎮 Gamepad</td><td>Stick steers, <b>A</b> jump, <b>B</b> power-up, <b>X</b>/<b>RB</b> grab, <b>RT</b> tuck, <b>LT</b> brake, <b>LB</b> reset, <b>Y</b> restart</td></tr>
      <tr><td>📱 Touch</td><td><b>Hold</b> the left or right side to <b>carve</b> that way: the longer you hold, the further across the hill you carve. <b>Let go</b> and the skis run <b>straight</b> down the fall line in a tuck. Hold <b>both</b> for a beat to load a jump, then <b>lift either thumb</b> to <b>pop</b> (at a kicker's lip for a perfect pop); a quick side switch never jumps. Drag a thumb down to brake, swipe one <b>up</b> to fire your power-up. In the air: press a side to <b>spin</b>, both to <b>backflip</b>, nothing to grab. Each extra rotation multiplies the trick, but let go in time to land! Prefer buttons? Switch <b>Touch</b> in Settings.</td></tr></table>
      <ul class="tips">
        <li>Land with your skis pointing downhill. Let go of steering before touchdown for a <b>perfect</b> landing.</li>
        <li>Tricks, gaps, close calls and carves chain into a <b>combo</b>. Keep it going before the bar runs out.</li>
        <li>Fill the <b>FLOW</b> meter for a burst of speed and a points multiplier.</li>
        <li>Brushing a tree costs speed. Hitting one head-on at speed is a wipeout.</li>
        <li>Each mountain hides snowflakes and a secret. Explore in <b>Free ride</b>.</li></ul>`;
    const done = back ?? (() => this.closePanel());
    this.openPanel('controls', 'How to play', body, [{ label: 'Got it', primary: true, fn: done }], done, 'wide');
  }

  openGear(): void {
    this.host.gearPreview(true);
    this.renderGear();
  }

  private renderGear(): void {
    const s = this.host.save, stars = totalStars(s), tab = this.gearTab;
    const tabs = `<div class="tabs">${(['skis', 'hats', 'jackets'] as const).map(t => `<button class="btn small${t === tab ? ' on' : ''}" data-tab="${t}">${t[0].toUpperCase() + t.slice(1)}</button>`).join('')}</div>`;
    let grid: string;
    const bar = (l: string, v: number) => `<span>${l}</span><i><b style="width:${Math.round(((v - 0.9) / 0.4) * 100)}%"></b></i>`;
    if (tab === 'skis') grid = `<div class="shop">${SKIS.map(k => {
      const own = s.owned.skis.includes(k.id), eq = s.gear.ski === k.id, locked = !own && stars < k.stars;
      const price = own ? (eq ? '' : 'Owned · equip') : locked ? `🔒 ${k.stars}★` : `🪙 ${k.price}`;
      return `<button class="shopItem${eq ? ' eq' : ''}${locked ? ' lock' : ''}" data-ski="${k.id}">
        <div class="sw" style="background:${hex(k.color)}"></div><div class="nm">${k.name}</div><div class="ds">${k.desc}</div>
        <div class="bars">${bar('SPD', k.speed)}${bar('TURN', k.turn)}${bar('POP', k.pop)}${bar('SPIN', k.spin)}</div><div class="pr">${price}</div></button>`;
    }).join('')}</div>`;
    else if (tab === 'hats') grid = `<div class="shop">${HATS.map(h => {
      const own = s.owned.hats.includes(h.id), eq = s.gear.hat === h.id, starLock = !!h.stars && stars < h.stars, locked = !own && (starLock || !!h.special);
      const price = own ? (eq ? '' : 'Owned · equip') : h.special ? `🔒 ${h.special}` : starLock ? `🔒 ${h.stars}★` : `🪙 ${h.price}`;
      return `<button class="shopItem${eq ? ' eq' : ''}${locked ? ' lock' : ''}" data-hat="${h.id}"><div class="nm">${h.name}</div><div class="ds">${h.desc}</div><div class="pr">${price}</div></button>`;
    }).join('')}</div>`;
    else grid = `<div class="swatches">${JACKETS.map((c, i) => `<button data-jacket="${i}" class="${s.gear.jacket === i ? 'on' : ''}" style="background:${hex(c)}" aria-label="Jacket ${i + 1}"></button>`).join('')}</div>`;
    const body = `<p style="margin:0 0 10px">🪙 <b>${fmtInt(s.coins)}</b> coins · ★ <b>${stars}</b> stars</p>${tabs}${grid}<p id="gearMsg" style="min-height:1.4em;margin:10px 0 0"></p>`;
    const keep = this.panel.open && this.panelKind === 'gear';
    const focusKey = keep ? (document.activeElement as HTMLElement | null)?.outerHTML.match(/data-(?:ski|hat|jacket|tab)="[^"]+"/)?.[0] : undefined;
    this.openPanel('gear', 'Gear', body, [{ label: 'Done', primary: true, fn: () => this.closePanel() }], () => this.closePanel(), 'side');
    if (focusKey) this.pBody.querySelector<HTMLElement>(`[${focusKey}]`)?.focus({ preventScroll: true });
    const msg = (t: string) => { $('gearMsg').textContent = t; };
    this.pBody.querySelectorAll<HTMLElement>('[data-tab]').forEach(b => { b.onclick = () => { this.host.click(); this.gearTab = b.dataset.tab as typeof tab; this.renderGear(); }; });
    this.pBody.querySelectorAll<HTMLElement>('[data-ski]').forEach(b => {
      b.onclick = () => {
        const k = SKIS.find(x => x.id === b.dataset.ski)!;
        if (!s.owned.skis.includes(k.id)) {
          if (stars < k.stars) return msg(`Earn ${k.stars} stars to unlock ${k.name}.`);
          if (s.coins < k.price) return msg(`You need ${k.price - s.coins} more coins.`);
          s.coins -= k.price; s.owned.skis.push(k.id);
        }
        s.gear.ski = k.id; this.host.click(); this.host.persist(); this.host.dress(); this.renderGear();
      };
    });
    this.pBody.querySelectorAll<HTMLElement>('[data-hat]').forEach(b => {
      b.onclick = () => {
        const h = HATS.find(x => x.id === b.dataset.hat)!;
        if (!s.owned.hats.includes(h.id)) {
          if (h.special) return msg(`${h.name}: ${h.special}.`);
          if (h.stars && stars < h.stars) return msg(`Earn ${h.stars} stars to unlock the ${h.name}.`);
          if (s.coins < h.price) return msg(`You need ${h.price - s.coins} more coins.`);
          s.coins -= h.price; s.owned.hats.push(h.id);
        }
        s.gear.hat = h.id; this.host.click(); this.host.persist(); this.host.dress(); this.renderGear();
      };
    });
    this.pBody.querySelectorAll<HTMLElement>('[data-jacket]').forEach(b => {
      b.onclick = () => { s.gear.jacket = Number(b.dataset.jacket); this.host.click(); this.host.persist(); this.host.dress(); this.renderGear(); };
    });
  }

  // ---------- Results ----------
  showResults(r: RunResult, reward: Reward, event: EventDef | null, course: CourseDef, hasNext: boolean, star: (i: number) => void, cup?: CupResult): void {
    this.closePanel();
    $('resEvent').textContent = cup ? `${cup.title} · ${course.name}` : event ? `${course.name} · ${event.name}` : `${course.name} · Free ride`;
    const head = $('resHead');
    head.textContent = cup?.done ? `${cup.trophy || '🏁'} ${ORD[cup.place]} in the ${cup.title.split(' · ')[0]}` : r.headline;
    head.classList.toggle('fail', r.failed);
    $('resDetail').innerHTML = esc(r.detail) + (reward.personalBest ? '<span class="pb">NEW BEST</span>' : '');
    const st = $('resStars');
    st.classList.toggle('hidden', !event);
    st.innerHTML = starHtml(0);
    if (event) {
      const spans = st.querySelectorAll<HTMLElement>('.star');
      for (let i = 0; i < r.stars; i++) setTimeout(() => { spans[i].classList.add('on'); star(i); }, 350 + i * 260);
    }
    const goals = r.goals ? r.goals.map(g => `<div class="r"><span>${g.done ? '✅' : '⬜'} ${esc(g.label)}</span><span></span></div>`).join('') : '';
    const stats = [
      r.tricks ? `<div class="r"><span>Tricks landed</span><span>${r.tricks}</span></div>` : '',
      r.bestCombo ? `<div class="r"><span>Best combo</span><span>${fmtInt(r.bestCombo)}</span></div>` : '',
      r.gaps.length ? `<div class="r"><span>Gaps</span><span>${r.gaps.length}</span></div>` : '',
      r.penguins ? `<div class="r"><span>Penguins befriended</span><span>${r.penguins} 🐧</span></div>` : '',
      r.items ? `<div class="r"><span>Power-ups fired · hits landed · taken</span><span>${r.items.fired} · ${r.items.landed} · ${r.items.taken}</span></div>` : '',
    ].join('');
    const rewards = reward.lines.map((l, i) => `<div class="r${l.kind ? ' ' + l.kind : ''}" style="animation-delay:${0.4 + i * 0.07}s"><span>${esc(l.label)}</span><span>${l.value}</span></div>`).join('');
    const table = cup ? `<div class="cupTable">${cup.rows.map((t, i) =>
      `<div class="r${t.you ? ' you' : ''}" style="animation-delay:${0.2 + i * 0.06}s"><span>${ORD[i + 1]} · ${esc(t.name)}</span><span>${t.last ? `+${t.last} · ` : ''}<b>${t.pts}</b></span></div>`).join('')}
      <div class="r rating"><span>Rating</span><span>${cup.rating} (${cup.delta >= 0 ? '+' : ''}${cup.delta})</span></div>
      ${cup.unlocked ? `<div class="r unlock"><span>${esc(cup.unlocked)} unlocked!</span><span>🏆</span></div>` : ''}</div>` : '';
    $('resRows').innerHTML = table + goals + (cup ? '' : stats) + rewards;
    const next = $('resNext'), retry = $('resRetry');
    next.classList.toggle('hidden', !hasNext);
    next.textContent = cup ? 'Next race ›' : 'Next ›';
    retry.classList.toggle('hidden', !!cup);
    const nextPrimary = hasNext && (!!cup || (!r.failed && r.stars > 0));
    next.classList.toggle('primary', nextPrimary);
    retry.classList.toggle('primary', !nextPrimary);
    this.setScreen('results');
    (nextPrimary ? next : cup ? $('resMap') : retry).focus({ preventScroll: true });
  }
}
