import * as THREE from 'three';
import { AudioEngine } from '../audio/audio';
import { clamp, makeRng } from '../core/math';
import { loadLibrary, type Library } from '../render/assets';
import { RaceScene } from '../render/raceScene';
import { Bot } from '../sim/bot';
import { Race, type ClassId, type RacerInfo } from '../sim/race';
import type { Skier } from '../sim/skier';
import { Track } from '../track/track';
import { CUP, TRACKS, trackById } from '../track/tracks';
import { Hud } from '../ui/hud';
import { Menus } from '../ui/menus';
import { CHARS, charById } from './chars';
import { Cup, rateCup } from './cup';
import { Input } from './input';
import { load, store, type SaveData } from './save';

type Mode = 'boot' | 'title' | 'intro' | 'race' | 'paused' | 'results';
const STEP = 1 / 120;

/**
 * The game: title (a live race of rivals behind the logo), class and racer select, then a four-race cup
 * with a track card, the race, results, standings and the podium.
 */
export class App {
  private renderer: THREE.WebGLRenderer;
  private lib!: Library;
  private input: Input;
  private audio = new AudioEngine();
  private save: SaveData = load();
  private menus: Menus;
  private hud: Hud | null = null;
  private race: Race | null = null;
  private scene: RaceScene | null = null;
  private cup: Cup | null = null;
  private mode: Mode = 'boot';
  /** Drives the player after the finish line (and in #autoplay). */
  private auto: Bot | null = null;
  private acc = 0;
  private time = 0;
  private last = performance.now();
  private phone: boolean;
  private doneT = -1;
  private attractIdx = 0;
  private attractT = 0;
  private trackCache = new Map<string, Track>();
  private q = new URLSearchParams(location.hash.slice(1));
  private itemDelay = 0;

  constructor(host: HTMLElement, private readonly ui: HTMLElement) {
    this.phone = Math.min(innerWidth, innerHeight) < 600 || matchMedia('(pointer: coarse)').matches;
    const r = this.renderer = new THREE.WebGLRenderer({ antialias: !this.phone, powerPreference: 'high-performance' });
    r.setPixelRatio(Math.min(devicePixelRatio, this.phone ? 1.6 : 2));
    r.setSize(innerWidth, innerHeight);
    r.shadowMap.enabled = true;
    r.shadowMap.type = THREE.PCFShadowMap;
    r.toneMapping = THREE.ACESFilmicToneMapping;
    r.toneMappingExposure = 1.05;
    host.appendChild(r.domElement);
    this.input = new Input(document.body);
    this.menus = new Menus(ui);
    this.menus.onSound = () => this.audio.ui();
    this.audio.mix = { music: this.save.music, sfx: this.save.sfx };
    const unlock = () => { this.audio.init(); this.audio.applyMix(); };
    addEventListener('pointerdown', unlock); addEventListener('keydown', unlock); addEventListener('touchstart', unlock);
    addEventListener('resize', () => this.resize());
    document.addEventListener('visibilitychange', () => { if (document.hidden && this.mode === 'race') this.pause(); });
    (window as unknown as { __game: App }).__game = this;
  }

  async start(): Promise<void> {
    this.menus.loading('Waxing skis');
    this.lib = await loadLibrary();
    requestAnimationFrame(t => this.frame(t));
    const one = this.q.get('race');
    if (one) {
      this.save.cls = (this.q.get('cls') as ClassId) ?? this.save.cls;
      this.cup = new Cup([trackById(one).id], this.save.cls, this.q.get('char') ?? this.save.char);
      this.intro();
    } else this.title();
  }

  // ------------------------------------------------------------------ worlds

  private track(id: string): Track {
    let t = this.trackCache.get(id);
    if (!t) { t = new Track(trackById(id)); this.trackCache.set(id, t); }
    return t;
  }

  private build(trackId: string, grid: RacerInfo[], cls: ClassId, seed: number): void {
    this.hud?.dispose(); this.hud = null;
    this.scene?.dispose();
    this.race = new Race(this.track(trackId), grid, cls, seed);
    this.scene = new RaceScene(this.race, this.lib, this.phone, innerWidth / innerHeight);
    this.scene.setViewport(innerHeight * this.renderer.getPixelRatio());
    this.acc = 0;
    this.doneT = -1;
    this.auto = null;
  }

  private resize(): void {
    this.renderer.setSize(innerWidth, innerHeight);
    if (this.scene) {
      this.scene.chase.cam.aspect = innerWidth / innerHeight;
      this.scene.chase.cam.updateProjectionMatrix();
      this.scene.setViewport(innerHeight * this.renderer.getPixelRatio());
    }
  }

  // ------------------------------------------------------------------ screens

  private title(): void {
    this.mode = 'title';
    this.input.setActive(false);
    this.audio.setLive(false);
    this.cup = null;
    this.attract();
    this.menus.title(this.save, () => this.pickClass(), () => this.menus.settings(this.save, () => this.mixChanged(), () => this.title()),
      () => this.menus.help(() => this.title()));
  }

  /** A race of six rivals behind the title, on each track in turn. */
  private attract(): void {
    const id = TRACKS[this.attractIdx++ % TRACKS.length].id;
    const grid = CHARS.map(c => ({ id: c.id, name: c.name, human: false }));
    this.build(id, grid, 'black', 7 + this.attractIdx);
    this.race!.time = -0.5;
    this.scene!.orbitT = null;
    this.scene!.tv = true;
    this.attractT = 0;
  }

  private mixChanged(): void { this.audio.mix = { music: this.save.music, sfx: this.save.sfx }; this.audio.applyMix(); store(this.save); }

  private pickClass(): void {
    this.menus.classSelect(this.save, cls => {
      this.save.cls = cls; store(this.save);
      this.menus.charSelect(this.save, id => {
        this.save.char = id; store(this.save);
        this.cup = new Cup(CUP.tracks, cls, id);
        this.intro();
      }, () => this.pickClass());
    }, () => this.title());
  }

  /** Track card over the grid while the world builds. */
  private intro(): void {
    const cup = this.cup!;
    this.mode = 'intro';
    this.input.setActive(false);
    this.audio.setLive(false);
    const ready = this.menus.trackIntro(cup, () => this.go());
    // Let the card paint before the (blocking) world build.
    setTimeout(() => {
      this.build(cup.trackId, cup.grid(), cup.cls, 1 + cup.race * 17 + Math.floor(Math.random() * 1000));
      this.scene!.orbitT = 0;
      const def = trackById(cup.trackId);
      this.audio.setSong(def.music.root, def.music.bpm);
      ready(true);
      if (this.q.has('autostart')) this.go();
    }, 60);
  }

  /** Into the countdown. */
  private go(): void {
    if (!this.race || !this.scene) return;
    this.menus.clear();
    this.scene.orbitT = null;
    this.scene.chase.snap();
    this.hud = new Hud(this.ui, this.race, this.input.usedTouch, () => this.input.queueItem(), () => this.pause());
    this.hud.onRoulette = () => this.audio.roulette();
    if (this.save.tutorialSeen && !this.q.has('hint')) (this.hud.el.querySelector('#hint') as HTMLElement).style.display = 'none';
    this.input.setExcluded(this.hud.buttons);
    this.input.setActive(true);
    this.mode = 'race';
    this.audio.setLive(true);
    this.audio.intensity = 0.2;
    if (this.q.has('autoplay')) this.auto = new Bot(0.9, makeRng(5));
    // Debug: #s=<metres> drops the whole field further down the course.
    const skip = Number(this.q.get('s') ?? 0);
    if (skip > 0) { this.race.time = 0; this.race.phase = 'run'; for (const r of this.race.racers) r.sk.place(skip + (r.sk.s - 10), r.sk.d, 18); }
  }

  private pause(): void {
    if (this.mode !== 'race') return;
    this.mode = 'paused';
    this.input.setActive(false);
    this.audio.setLive(false);
    this.menus.pause(() => {
      this.menus.clear(); this.mode = 'race'; this.input.setActive(true); this.audio.setLive(true); this.last = performance.now();
    }, () => { this.menus.clear(); this.intro(); }, () => this.title());
  }

  private raceOver(): void {
    const race = this.race!, cup = this.cup!;
    this.mode = 'results';
    this.input.setActive(false);
    this.hud?.el.classList.add('hidden');
    const order = race.ordered();
    const me = race.player;
    if (me.finishT !== null && !this.q.has('s')) {
      const id = race.track.def.id;
      if (!this.save.best[id] || me.finishT < this.save.best[id]) this.save.best[id] = me.finishT;
    }
    this.save.tutorialSeen = true;
    const res = cup.record(order.map(r => ({ id: r.info.id, time: r.finishT ?? race.time })));
    store(this.save);
    this.menus.results(cup, res, () => {
      if (!cup.done) { this.intro(); return; }
      const rank = cup.playerRank();
      const from = this.save.rating;
      if (cup.tracks.length === CUP.tracks.length) {
        this.save.rating = rateCup(from, cup.cls, rank);
        const prev = this.save.cups[cup.cls];
        if (!prev || rank < prev.place) this.save.cups[cup.cls] = { place: rank, points: cup.points.get(cup.player)! };
        store(this.save);
      }
      this.audio.setLive(false);
      if (rank <= 3) this.audio.fanfare();
      this.menus.podium(cup, from, this.save.rating, () => { this.cup = new Cup(cup.tracks, cup.cls, cup.player); this.intro(); }, () => this.title());
    });
  }

  // ------------------------------------------------------------------ loop

  private frame(now: number): void {
    requestAnimationFrame(t => this.frame(t));
    const dt = this.q.has('fixed') ? 1 / 30 : Math.min(0.05, (now - this.last) / 1000);
    this.last = now;
    if (!this.race || !this.scene) return;
    this.time += dt;
    const racing = this.mode === 'race' || this.mode === 'results';
    if (this.mode === 'title') this.stepAttract(dt);
    else if (racing) this.stepRace(dt);
    if (this.mode !== 'paused') this.scene.update(this.mode === 'intro' ? dt : dt, this.time);
    this.renderer.render(this.scene.scene, this.scene.chase.cam);
  }

  private stepAttract(dt: number): void {
    const race = this.race!, scene = this.scene!;
    this.acc += dt;
    while (this.acc >= STEP) {
      this.acc -= STEP;
      race.step(STEP, { steer: 0, hop: false }, false);
      race.events.length = 0;
      for (const r of race.racers) r.sk.events.length = 0;
    }
    this.attractT += dt;
    scene.focus = race.ordered()[0];
    if (this.attractT > 45 || race.phase === 'done') this.attract();
  }

  private stepRace(dt: number): void {
    const race = this.race!, scene = this.scene!, hud = this.hud!, me = race.player;
    if (this.input.takePause()) { this.pause(); return; }
    this.acc += dt;
    let wantItem = this.input.takeItem();
    if (this.auto && me.item && me.roulette <= 0) { this.itemDelay += dt; if (this.itemDelay > 1.2) { wantItem = true; this.itemDelay = 0; } }
    const skierEvents: { who: number; e: Skier['events'][number] }[] = [];
    while (this.acc >= STEP) {
      this.acc -= STEP;
      const ctl = this.auto ? this.auto.think(me.sk, STEP) : this.input.read();
      race.step(STEP, ctl, wantItem && this.mode === 'race');
      wantItem = false;
      race.racers.forEach((r, i) => { for (const e of r.sk.events) skierEvents.push({ who: i, e }); r.sk.events.length = 0; });
      this.handle(race, hud, skierEvents);
      scene.react(race.events, skierEvents);
      race.events.length = 0;
      skierEvents.length = 0;
    }
    hud.update(dt);
    const sk = me.sk;
    this.audio.bed(clamp(sk.speed / 32, 0, 1), Math.abs(sk.steerNow), !sk.grounded, sk.onIce);
    this.audio.intensity = clamp(0.2 + (sk.s / race.track.finishS) * 0.7 + (me.place <= 2 ? 0.15 : 0), 0, 1);
    if (this.doneT >= 0) { this.doneT += dt; if (this.doneT > 2.2 && this.mode === 'race') this.raceOver(); }
  }

  private handle(race: Race, hud: Hud, skierEvents: { who: number; e: Skier['events'][number] }[]): void {
    const me = race.player, a = this.audio, mi = race.racers.indexOf(me);
    for (const e of race.events) {
      switch (e.k) {
        case 'count': hud.countdown(e.n); a.count(false); break;
        case 'go': hud.countdown('GO'); a.count(true); break;
        case 'rocketStart': if (e.who === me) { hud.toast(e.ok ? 'ROCKET START!' : 'TOO EARLY!', e.ok ? '#ffcf3a' : '#ff6b6b'); a.rocketStart(e.ok); } break;
        case 'pickup': if (e.who === me) a.pickup(); break;
        case 'got': if (e.who === me) a.got(); break;
        case 'use':
          if (e.who === me) { if (e.item === 'rocket') a.rocket(); else if (e.item === 'ice') a.drop(); else a.throwIt(); }
          break;
        case 'hit':
          if (e.who === me) { a.hit(); hud.toast(e.by && e.by !== me ? `${charById(e.by.info.id).name} got you!` : 'OOF!', '#ff8a8a'); }
          else if (e.by === me) { a.hit(); hud.toast(`HIT ${charById(e.who.info.id).name.toUpperCase()}!`, '#7dff9a'); }
          break;
        case 'finish':
          if (e.who === me) {
            hud.finish(e.place); a.finish(e.place);
            this.auto = this.auto ?? new Bot(0.85, makeRng(3));
            this.input.setActive(false);
          }
          break;
        case 'bump': if (e.a === me || e.b === me) a.bump(); break;
        case 'zone': hud.zone(e.name); a.zone(); break;
        case 'done': this.doneT = 0; break;
      }
    }
    for (const { who, e } of skierEvents) {
      if (who !== mi) continue;
      switch (e.k) {
        case 'turbo': a.turbo(e.tier); if (e.tier >= 3) hud.toast('SUPER TURBO!', '#d98bff'); break;
        case 'tierUp': a.tierUp(e.tier); break;
        case 'hop': a.hop(); break;
        case 'trick': a.trick(); break;
        case 'land': a.land(e.hard); break;
        case 'wall': a.wall(e.v); break;
        case 'fall': a.fall(); hud.toast('WIPEOUT!', '#ff8a8a'); break;
        case 'respawn': a.respawn(); break;
        case 'pad': a.pad(); break;
      }
    }
  }
}
