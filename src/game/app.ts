import * as THREE from 'three';
import { AudioEngine } from '../audio/audio';
import { clamp, damp, lerp, wrapAngle } from '../core/math';
import { CameraRig, type CamTarget } from '../render/camera';
import { CourseView } from '../render/courseView';
import { AvalancheView, GateView, PickupView, PrizeView, Puffs, Tracks, Weather } from '../render/fx';
import { Gfx, type Quality } from '../render/gfx';
import { biomeOf } from '../render/biome';
import { BoostView, MoverView, PowerView } from '../render/power';
import { disposeTree, nameTag } from '../render/materials';
import { SkierRig, YetiRig, type PoseState, type RigOpts } from '../render/rig';
import { Bot } from '../sim/bot';
import { NO_INPUT, Skier, type SkierInput } from '../sim/skier';
import { hex } from '../ui/format';
import { Hud } from '../ui/hud';
import { Editor, type EditorHost } from '../ui/editor';
import { Menus, type CupResult, type MenuHost } from '../ui/menus';
import { CUPS } from '../world/courses';
import type { CourseDef, EventDef } from '../world/types';
import { World } from '../world/world';
import { JACKETS, skiById } from './gear';
import { Input, type Action } from './input';
import { levels } from './levels';
import { applyResult, cupLock, nextEvent } from './progress';
import { cupDone, cupPlace, cupRace, cupTable, nextRating, scoreRace, startCup, TROPHY, type CupRun } from './cup';
import { Run, type RunEvent, type RunTune, type SfxName } from './run';
import { decodeGhost, defaultSave, GHOST_FIELDS, GHOST_HZ, loadSave, writeSave, type SaveData } from './save';
import type { CoachDevice } from './tutorial';

const STEP = 1 / 60;
type Mode = 'boot' | 'menu' | 'play' | 'paused' | 'results';
interface Snap { x: number; y: number; z: number; heading: number; airSpin: number; airPitch: number; lean: number }
interface Actor { rig: SkierRig | YetiRig; tag: THREE.Sprite | null; grab: number; spray: number; spark: number }
interface Attract { skier: Skier; bot: Bot; actor: Actor; prev: Snap; frozen: boolean; slowT: number }

const snapOf = (s: Skier): Snap => ({ x: s.x, y: s.y, z: s.z, heading: s.heading, airSpin: s.airSpin, airPitch: s.airPitch, lean: s.lean });
const store = (() => { try { return window.localStorage; } catch { return null; } })();

/**
 * Owns the frame loop and every long-lived system. Moves between menus (with a bot skiing
 * behind them), runs, pause and results; turns Run events into sound, particles and HUD.
 */
export class App implements MenuHost, EditorHost {
  readonly gfx: Gfx;
  readonly audio = new AudioEngine();
  readonly input: Input;
  readonly cam: CameraRig;
  readonly puffs: Puffs;
  readonly tracks: Tracks;
  readonly weather: Weather;
  readonly hud = new Hud();
  readonly menus: Menus;
  readonly editor: Editor;
  /** Set while a level is being test-ridden from the editor. */
  private testing: { bot: boolean } | null = null;
  save: SaveData;
  mode: Mode = 'boot';
  world: World | null = null;
  course: CourseDef | null = null;
  view: CourseView | null = null;
  run: Run | null = null;
  /** The cup being raced, if any: four races back to back on points. */
  cup: CupRun | null = null;
  get inCup(): boolean { return !!this.cup; }
  /** Debug/e2e: let a bot drive the player. */
  autopilotOn = false;
  /** Debug/e2e: simulation speed multiplier. */
  timeScale = 1;
  private autopilot: Bot | null = null;
  private lastEvent: EventDef | null = null;
  private worlds = new Map<string, World>();
  private actors: Actor[] = [];
  private ghost: SkierRig | null = null;
  private runViews: { dispose(): void; update?(t: number): void }[] = [];
  private avalanche: AvalancheView | null = null;
  private movers: MoverView | null = null;
  private sprayCol = 0xffffff;
  private boosts: BoostView | null = null;
  private powerView: PowerView | null = null;
  private drawn: { x: number; y: number; z: number; heading: number }[] = [];
  private attract: Attract | null = null;
  private acc = 0;
  private last = performance.now();
  private t = 0;
  private orbiting = false;
  private ghostI = 0;
  private smokeAcc = 0;
  /** Current whiteout strength applied to fog and sky. */
  private wo = 0;
  private snowK = 0;
  private pinV = new THREE.Vector3();
  private woColor = new THREE.Color(0xe9eef5);
  /** Slow-motion beat: sim speed multiplier, held for `slowHold` seconds then eased back to 1. */
  private slow = 1;
  private slowHold = 0;
  private fpsEl = document.getElementById('fps')!;
  private fps = { t: 0, n: 0, v: 60, show: false, debug: false };
  private pose: PoseState = {
    x: 0, y: 0, z: 0, heading: 0, revert: 0, airPitch: 0, airSpin: 0, tumble: 0, crouch: 0, lean: 0, tuck: 0,
    grabType: null, grabBlend: 0, airborne: false, grinding: null, brake: false, slide: false, vx: 0, vz: 0, flowT: 0, sink: 0,
  };
  private target: CamTarget = { x: 0, y: 0, z: 0, vx: 0, vz: 0, airborne: false, flow: false };
  private ground = (x: number, z: number): number => this.world!.heightAt(x, z);
  private loading = document.getElementById('loading')!;

  constructor(root: HTMLElement) {
    this.save = loadSave(store);
    this.gfx = new Gfx(root);
    this.cam = new CameraRig(this.gfx.camera);
    const sc = this.gfx.scene;
    this.puffs = new Puffs(sc);
    this.tracks = new Tracks(sc);
    this.weather = new Weather(sc);
    this.input = new Input(this.gfx.renderer.domElement, document.getElementById('touch')!);
    this.input.onAny = () => this.audio.init();
    this.input.onMark = m => this.hud.ripple(m.x, m.y, m.kind, m.side);
    addEventListener('pointerdown', () => this.audio.init(), { capture: true });
    this.menus = new Menus(this);
    this.editor = new Editor(this);
    document.getElementById('pauseBtn')!.onclick = () => this.pause();
    const itemBtn = document.getElementById('itemBtn')!;
    itemBtn.addEventListener('pointerdown', e => { e.preventDefault(); e.stopPropagation(); this.audio.init(); if (this.mode === 'play') this.run?.useItem(); });
    document.addEventListener('visibilitychange', () => { if (document.hidden && this.mode === 'play') this.pause(); });
    this.applySettings();
    if (/debug/.test(location.hash)) { this.fps.debug = true; (window as unknown as { __app: App }).__app = this; }
  }

  async boot(): Promise<void> {
    await document.fonts?.load('40px Anton').catch(() => undefined);
    const c = levels.get(this.save.lastCourse) ?? levels.list()[0];
    await this.loadCourse(c);
    this.toMenus();
    this.menus.showTitle();
    requestAnimationFrame(this.frame);
  }

  // ---------- MenuHost ----------
  persist(): void { writeSave(store, this.save); }
  click(): void { this.audio.init(); this.audio.ui(); }

  applySettings(): void {
    const S = this.save.settings, A = this.audio;
    A.mix = { master: S.master, music: S.music, sfx: S.sfx }; A.applyMix();
    if (this.gfx.quality !== S.quality) this.gfx.setQuality(S.quality as Quality);
    this.cam.style = S.cam;
    this.input.scheme = S.touch === 'buttons' ? 'buttons' : 'hold';
    document.body.dataset.touch = this.input.scheme;
    this.fps.show = S.fps || this.fps.debug;
    this.fpsEl.classList.toggle('hidden', !this.fps.show);
    if (this.course) this.weather.density = this.course.theme.snowfall * (S.quality === 'low' ? 0.4 : 1);
  }

  resetProgress(): void {
    const { settings, admin } = this.save;
    this.save = { ...defaultSave(), settings, admin };
    this.persist();
    this.dress();
  }

  play(courseId: string, eventId: string | null): void {
    const course = levels.get(courseId) ?? levels.list()[0];
    const ev = eventId ? course.events.find(e => e.id === eventId) ?? null : null;
    this.menus.hide();
    this.audio.init();
    this.save.lastCourse = course.id;
    if (ev?.kind === 'tutorial') this.save.seenIntro = true;
    this.persist();
    void this.loadCourse(course).then(() => this.beginRun(ev));
  }

  restart(): void {
    if (!this.world || this.mode === 'boot' || this.mode === 'menu' || this.cup) return;
    this.menus.hide();
    this.beginRun(this.lastEvent);
  }

  /** Start a cup: the field is matched to your rating and rides your skis for all four races. */
  startCup(id: string): void {
    const c = startCup(id, this.save.rating, this.save.gear.ski, Math.floor(Math.random() * 1e6));
    if (!c || cupLock(this.save, c.def)) return;
    this.cup = c;
    const r = cupRace(c);
    this.play(r.course.id, r.event.id);
  }

  next(): void {
    if (this.cup) {
      if (cupDone(this.cup)) { this.quit(); return; }
      this.cup.i++;
      const r = cupRace(this.cup);
      this.play(r.course.id, r.event.id);
      return;
    }
    const ev = this.lastEvent, n = ev ? nextEvent(this.save, ev.id) : null;
    if (n) this.play(n.course.id, n.event.id); else this.quit();
  }

  quit(): void {
    this.cup = null;
    this.toMenus();
    if (this.testing) { this.testing = null; this.menus.showEditor(); this.editor.shown(); return; }
    this.menus.showMap();
  }

  // ---------- Level editor ----------
  editLevel(which: string): void {
    const def = which === 'new' || which === 'import' ? levels.create('My Level') : levels.get(which);
    if (!def) return;
    this.menus.showEditor();
    this.editor.edit(def, which === 'new');
    this.editor.shown();
    if (which === 'import') this.editor.openImport();
  }

  editorBack(): void { this.editor.back(); }

  closeEditor(): void {
    this.menus.showTitle();
    this.menus.openAdmin();
  }

  test(courseId: string, eventId: string | null, bot: boolean): void {
    this.testing = { bot };
    this.play(courseId, eventId);
  }

  pause(): void {
    if (this.mode !== 'play') return;
    this.mode = 'paused';
    this.audio.setLive(false);
    this.input.clear();
    this.menus.openPause();
  }

  resume(): void {
    if (this.mode !== 'paused') return;
    this.menus.closePanel();
    this.mode = 'play'; this.acc = 0;
    this.audio.setLive(true);
  }

  gearPreview(on: boolean): void {
    const a = this.attract;
    if (!a || !this.world) return;
    a.frozen = on;
    if (on) {
      const T = this.world.terrain, z = 2;
      a.skier.reset(T.cx(z), z, T.fallYaw(z)); a.prev = snapOf(a.skier);
      this.cam.snap(); this.cam.startOrbit();
    } else { this.cam.mode = 'chase'; this.cam.snap(); }
  }

  /** Re-dress the player (and the menu skier) after a gear change. */
  dress(): void {
    const a = this.attract;
    if (a) { this.dropActor(a.actor); a.actor = this.makeActor(this.look()); a.skier.stats = skiById(this.save.gear.ski); }
  }

  // ---------- Course / run lifecycle ----------
  private look(): RigOpts {
    const g = this.save.gear;
    return { jacket: JACKETS[g.jacket] ?? JACKETS[0], hat: g.hat, ski: skiById(g.ski).color };
  }

  private async loadCourse(c: CourseDef): Promise<void> {
    if (this.world && this.course === c) return;
    this.loading.classList.remove('hidden');
    await new Promise<void>(r => requestAnimationFrame(() => setTimeout(r, 30)));
    this.endRun(); this.stopAttract();
    this.view?.dispose(); this.movers?.dispose(); this.boosts?.dispose();
    let w = this.worlds.get(c.id);
    // Edited levels are new objects, so a stale world for the same id is rebuilt.
    if (!w || w.def !== c) { w = new World(c); this.worlds.set(c.id, w); }
    this.world = w; this.course = c;
    this.view = new CourseView(w, this.gfx.scene);
    this.movers = w.movers.length ? new MoverView(w, this.gfx.scene) : null;
    this.boosts = w.boosts.length ? new BoostView(w, this.gfx.scene) : null;
    this.gfx.applyTheme(c.theme);
    // The world's own spray, tracks and falling particles.
    const kit = biomeOf(c.theme.biome);
    this.sprayCol = kit.spray ?? c.theme.snowLit;
    (this.tracks.mesh.material as THREE.MeshBasicMaterial).color.setHex(kit.track);
    (this.weather.points.material as THREE.PointsMaterial).color.setHex(kit.weather);
    this.audio.setTheme(c.theme);
    this.applySettings();
    this.tracks.clear(); this.puffs.clear();
    const T = w.terrain;
    this.gfx.camera.position.set(T.cx(-8), T.heightAt(T.cx(-8), -8) + 4, -8);
    this.gfx.camera.lookAt(T.cx(10), T.heightAt(T.cx(10), 10), 10);
    this.gfx.renderer.compile(this.gfx.scene, this.gfx.camera);
    this.loading.classList.add('hidden');
  }

  private makeActor(o: RigOpts | 'yeti', tag?: { name: string; color: number }): Actor {
    const rig = o === 'yeti' ? new YetiRig() : new SkierRig(o);
    this.gfx.scene.add(rig.root, rig.shadow);
    let sprite: THREE.Sprite | null = null;
    if (tag) { sprite = nameTag(tag.name, hex(tag.color === 0xf6f8ff ? 0x7fb3e6 : tag.color)); this.gfx.scene.add(sprite); }
    return { rig, tag: sprite, grab: 0, spray: 0, spark: 0 };
  }

  private dropActor(a: Actor): void {
    a.rig.root.removeFromParent(); a.rig.shadow.removeFromParent();
    disposeTree(a.rig.root); disposeTree(a.rig.shadow);
    if (a.tag) { a.tag.removeFromParent(); a.tag.material.map?.dispose(); a.tag.material.dispose(); }
  }

  private beginRun(ev: EventDef | null): void {
    const w = this.world!, s = this.save, sc = this.gfx.scene;
    this.endRun(); this.stopAttract();
    this.lastEvent = ev;
    const ghostStr = ev?.ghost ? s.ghosts[ev.id] : undefined;
    const A = s.admin, base = skiById(s.gear.ski), auto = this.autopilotOn || A.autopilot || !!this.testing?.bot;
    const tune: RunTune = { god: A.god, rivalPace: A.rivalPace, itemRate: A.itemRate, autoItems: auto };
    const race = this.cup && ev ? { ...ev, rivals: this.cup.rivals } : ev;
    const run = this.run = new Run(w, race, {
      stats: { ...base, speed: base.speed * A.speed }, ghost: ghostStr ? decodeGhost(ghostStr) : null,
      flakesTaken: new Set(s.flakes), secretFound: s.secrets.includes(w.def.id),
      seed: Math.floor(Math.random() * 1e6), tune,
    });
    const colors: number[] = [];
    for (const r of run.racers) {
      if (!r.def) { this.actors.push(this.makeActor(this.look())); colors.push(JACKETS[s.gear.jacket] ?? JACKETS[0]); continue; }
      this.actors.push(this.makeActor(r.def.yeti ? 'yeti' : { jacket: r.def.jacket, hat: r.def.hat }, { name: r.name, color: r.def.jacket }));
      colors.push(r.def.yeti ? 0x7fb3e6 : r.def.jacket);
    }
    if (run.ghostData) { this.ghost = new SkierRig({ ...this.look(), ghost: true }); sc.add(this.ghost.root); }
    if (run.gates.length) this.runViews.push(new GateView(run.gates, w, sc));
    if (run.tokens.length) this.runViews.push(new PickupView(run.tokens, 'token', sc));
    if (run.flakes.length) this.runViews.push(new PickupView(run.flakes, 'flake', sc));
    if (run.coins.length) this.runViews.push(new PickupView(run.coins, 'coin', sc));
    if (run.prizes.length) this.runViews.push(new PrizeView(run.prizes, sc));
    if (run.kind === 'avalanche' || w.def.zones?.some(z => z.avalanche)) this.avalanche = new AvalancheView(w, sc);
    if (run.power) this.powerView = new PowerView(run.power, w, run.racers.length, sc);
    this.autopilot = auto ? new Bot(w, {
      skill: 0.92, line: 0, tricks: run.kind !== 'power' && run.kind !== 'rivals', seed: 9, gates: run.gates, pickups: run.tokens.length ? run.tokens : undefined,
      dyn: () => run.dynamic(), seek: () => run.power?.wants(0) ?? [], risk: 1,
    }) : null;
    this.hud.setup(run, colors);
    this.hud.show(true);
    this.tracks.clear(); this.puffs.clear();
    this.acc = 0; this.orbiting = false; this.ghostI = 0;
    this.cam.style = s.settings.cam; this.cam.mode = 'chase'; this.cam.shake = 0; this.cam.snap();
    if (run.state === 'countdown') this.cam.startIntro();
    this.mode = 'play';
    this.audio.setTheme(w.def.theme); this.audio.setLive(true);
  }

  private endRun(): void {
    for (const a of this.actors) this.dropActor(a);
    this.actors = [];
    if (this.ghost) { this.ghost.root.removeFromParent(); disposeTree(this.ghost.root); this.ghost = null; }
    for (const v of this.runViews) v.dispose();
    this.runViews = [];
    this.avalanche?.dispose(); this.avalanche = null;
    this.powerView?.dispose(); this.powerView = null;
    if (this.wo || this.snowK) { this.wo = 1; this.snowK = 0; this.applyAtmos(0, 0); this.wo = 0; }
    this.run = null; this.autopilot = null;
    this.hud.show(false); this.hud.clearBanner();
    this.audio.setLive(false);
  }

  private toMenus(): void {
    this.endRun();
    this.mode = 'menu';
    this.startAttract();
  }

  private startAttract(): void {
    if (this.attract || !this.world) return;
    const w = this.world, skier = new Skier(w, skiById(this.save.gear.ski));
    const bot = new Bot(w, { skill: 0.88, line: 0.2, tricks: true, seed: Math.floor(Math.random() * 1000), risk: Math.random() });
    this.attract = { skier, bot, actor: this.makeActor(this.look()), prev: snapOf(skier), frozen: false, slowT: 0 };
    this.resetAttract();
    this.tracks.clear();
    this.cam.mode = 'chase'; this.cam.style = 'chase'; this.cam.snap();
  }

  private resetAttract(): void {
    const a = this.attract!, T = this.world!.terrain, z = 6;
    a.skier.reset(T.cx(z) + 4, z, T.fallYaw(z), 9);
    a.prev = snapOf(a.skier); a.slowT = 0;
    this.cam.snap();
  }

  private stopAttract(): void {
    if (!this.attract) return;
    this.dropActor(this.attract.actor);
    this.attract = null;
  }

  private showResults(): void {
    const run = this.run!, r = run.result!;
    this.mode = 'results';
    const reward = applyResult(this.save, run.course, run.event, r);
    this.persist();
    const n = run.event && !this.testing && !this.cup ? nextEvent(this.save, run.event.id) : null;
    document.getElementById('resMap')!.textContent = this.testing ? 'Editor' : this.cup ? 'Quit cup' : 'Map';
    this.hud.show(false); this.hud.clearBanner();
    this.audio.setLive(false);
    const cup = this.cup ? this.scoreCup(run) : undefined;
    this.menus.showResults(r, reward, run.event, run.course, !!n || (!!this.cup && !cupDone(this.cup)), i => this.audio.star(i), cup);
  }

  /** Points for the race just run, your new rating, and at the end of the cup, the trophy. */
  private scoreCup(run: Run): CupResult {
    const c = this.cup!, s = this.save;
    // Racers still on the hill when the race closed are placed by how far down they got.
    const order = run.standings().map(r => r.id), place = order.indexOf(0) + 1;
    scoreRace(c, order);
    const before = s.rating;
    s.rating = nextRating(s.rating, place, order.length);
    const done = cupDone(c), table = cupTable(c), cp = cupPlace(c);
    const first = done && !s.cups[c.def.id];
    if (done && (!s.cups[c.def.id] || cp < s.cups[c.def.id])) s.cups[c.def.id] = cp;
    const opened = first ? CUPS.find(k => k.requires === c.def.id)?.name : undefined;
    this.persist();
    return {
      title: `${c.def.name} · Race ${c.i + 1} of ${c.def.races.length}`, done, place: cp, trophy: done ? TROPHY[cp] ?? '' : '',
      rows: table.map(t => ({ name: t.name, pts: t.pts, last: t.last, you: t.id === 0 })),
      rating: s.rating, delta: s.rating - before, unlocked: opened,
    };
  }

  // ---------- Input ----------
  private onAction(a: Action): void {
    if (a === 'debug') {
      this.fps.debug = !this.fps.debug; this.fps.show = this.fps.debug || this.save.settings.fps;
      this.fpsEl.classList.toggle('hidden', !this.fps.show);
      return;
    }
    const M = this.menus;
    if (this.mode === 'play') {
      if (a === 'pause') this.pause();
      else if (a === 'item') this.run?.useItem();
      else if (a === 'restart') this.restart();
      else if (a === 'reset') this.run?.respawn();
      else if (a === 'cam') {
        const S = this.save.settings; S.cam = S.cam === 'chase' ? 'high' : 'chase';
        this.cam.style = S.cam; this.persist();
        this.hud.callout(S.cam === 'chase' ? 'Chase cam' : 'High cam', 'info');
      }
      return;
    }
    if (this.mode === 'paused') {
      if (a === 'pause' || a === 'back') { if (!M.back()) this.resume(); }
      else if (a === 'restart' && M.panelKind === 'pause') this.restart();
      else if (a === 'confirm') M.confirm();
      else if (a === 'prev' || a === 'next') M.nav(a === 'next' ? 1 : -1);
      return;
    }
    if (this.mode === 'menu' || this.mode === 'results') {
      if (a === 'pause' || a === 'back') M.back();
      else if (a === 'confirm') M.confirm();
      else if (a === 'prev' || a === 'next') M.nav(a === 'next' ? 1 : -1);
      else if (a === 'restart' && this.mode === 'results' && !M.panelOpen) this.restart();
    }
  }

  // ---------- Frame loop ----------
  private frame = (now: number): void => {
    requestAnimationFrame(this.frame);
    const dt = Math.min(0.1, Math.max(0, (now - this.last) / 1000));
    this.last = now;
    this.tickFps(dt);
    this.input.holdLive = this.mode === 'play' && !!this.run && !this.run.done && !this.autopilot;
    const inp = this.input.poll();
    for (const a of this.input.takeActions()) this.onAction(a);
    // The editor covers the screen: don't spend the GPU on a mountain nobody can see.
    if (!this.world || !this.view || this.menus.screen === 'editor') return;
    const wdt = this.mode === 'paused' ? 0 : dt;
    this.t += wdt;
    if (this.run && (this.mode === 'play' || this.mode === 'results')) this.stepRun(dt, inp);
    else if (this.attract && this.mode === 'menu') this.stepAttract(dt);

    if (this.run) this.drawRun(wdt);
    else if (this.attract) this.drawAttract(wdt);
    this.cam.update(Math.max(wdt, 1e-4), this.target, this.world);
    const tg = this.target;
    if (this.run) {
      const v = this.pinV.set(tg.x, tg.y + 1, tg.z).project(this.gfx.camera);
      this.hud.pin((v.x * 0.5 + 0.5) * innerWidth, (-v.y * 0.5 + 0.5) * innerHeight);
    }
    this.gfx.placeSun(tg.x, tg.y, tg.z);
    this.view.update(this.t, wdt, tg.z, this.run?.penguins);
    this.movers?.update(this.run ? this.run.age : this.t, wdt, this.puffs, this.sprayCol);
    this.boosts?.update(this.t);
    this.view.goggles.visible = this.run ? this.run.secretVisible : !this.save.secrets.includes(this.world.def.id);
    this.smoke(wdt, tg.z);
    this.puffs.update(wdt);
    const C = this.gfx.camera.position;
    this.weather.update(wdt, this.t, C.x, C.y, C.z, tg.vx, tg.vz, this.ground);
    this.gfx.render();
  };

  private stepRun(dt: number, inp: SkierInput): void {
    const run = this.run!, max = 8 * this.timeScale;
    if (this.slowHold > 0) this.slowHold -= dt; else this.slow += (1 - this.slow) * damp(9, dt);
    this.acc += dt * this.timeScale * this.slow;
    let n = 0;
    while (this.acc >= STEP && n < max) {
      const i = this.autopilot && !run.done ? this.autopilot.think(run.player, STEP) : this.mode === 'play' ? inp : NO_INPUT;
      if (run.coach) run.coach.device = this.coachDevice();
      run.tick(STEP, i);
      if (i === inp) this.input.consumed();
      for (const e of run.events) this.onRunEvent(e);
      run.events.length = 0;
      this.acc -= STEP; n++;
    }
    if (n >= max) this.acc = 0;
    this.input.airborne = !run.player.grounded;
    if (run.done && this.mode === 'play') {
      if (!this.orbiting && run.finishT > 0.8) { this.orbiting = true; this.cam.startOrbit(); }
      if (run.finishT > (run.state === 'failed' ? 2.4 : 2.8)) this.showResults();
    }
  }

  /** Which controls the tutorial should describe. */
  private coachDevice(): CoachDevice {
    const d = this.input.lastDevice;
    return d === 'touch' ? this.input.scheme : d;
  }

  /** A slow-motion beat (near misses): time drops to `scale` for `dur` real seconds. */
  private slowmo(scale: number, dur: number): void {
    if (this.autopilot) return;
    this.slow = Math.min(this.slow, scale); this.slowHold = Math.max(this.slowHold, dur);
    this.audio.muffle(dur + 0.05);
  }

  private stepAttract(dt: number): void {
    const a = this.attract!, L = this.world!.def.length;
    this.acc += dt;
    let n = 0;
    while (this.acc >= STEP && n < 8) {
      a.prev = snapOf(a.skier);
      a.skier.locked = a.frozen;
      a.skier.tick(STEP, a.frozen ? NO_INPUT : a.bot.think(a.skier, STEP));
      for (const e of a.skier.events) if (e.t === 'land') { a.actor.rig.kick(Math.min(1, e.impact * 0.04)); this.landPuff(a.skier.x, a.skier.y, a.skier.z, e.impact); }
      a.skier.events.length = 0;
      this.acc -= STEP; n++;
    }
    if (n === 8) this.acc = 0;
    a.slowT = !a.frozen && a.skier.speed < 2 ? a.slowT + dt : 0;
    if (!a.frozen && (a.skier.z > L - 20 || a.slowT > 3)) this.resetAttract();
  }

  // ---------- Drawing ----------
  private poseOf(s: Skier, p: Snap, k: number, act: Actor, dt: number): PoseState {
    const P = this.pose;
    if (Math.hypot(s.x - p.x, s.z - p.z) > 6) k = 1;
    act.grab += ((s.grabType ? 1 : 0) - act.grab) * damp(14, dt);
    P.x = lerp(p.x, s.x, k); P.y = lerp(p.y, s.y, k); P.z = lerp(p.z, s.z, k);
    P.heading = p.heading + wrapAngle(s.heading - p.heading) * k;
    P.airSpin = Math.abs(s.airSpin - p.airSpin) > 1.2 ? s.airSpin : lerp(p.airSpin, s.airSpin, k);
    P.airPitch = Math.abs(s.airPitch - p.airPitch) > 1.2 ? s.airPitch : lerp(p.airPitch, s.airPitch, k);
    P.lean = lerp(p.lean, s.lean, k);
    P.revert = s.revert; P.tumble = s.tumble; P.crouch = s.crouch; P.tuck = s.tuck;
    P.grabType = s.grabType; P.grabBlend = act.grab; P.airborne = s.airborne; P.grinding = s.grinding;
    P.brake = s.brake; P.slide = s.slide; P.vx = s.vx; P.vz = s.vz; P.flowT = s.flowT; P.sink = s.sink;
    return P;
  }

  private drawSkier(id: number, s: Skier, prev: Snap, act: Actor, dt: number, k: number, mine: boolean): PoseState {
    const P = this.poseOf(s, prev, k, act, dt);
    act.rig.pose(P, dt, this.ground);
    if (dt > 0) {
      this.tracks.stamp(id, s.x, s.z, s.heading, this.ground, !s.grounded);
      // Snow spray off the outside edge of the turn: heavy plumes in powder, fine glittering chips on ice.
      if (s.grounded && s.speed > 3) {
        const pow = s.surface === 'powder', ice = s.surface === 'ice', q = this.gfx.quality === 'low' ? 0.5 : 1;
        const rate = (s.sprayK * (ice ? 50 : 60) + (pow ? 22 + s.speed * 1.4 : 0) + (s.tuck > 0.5 ? 4 : 0)) * (mine ? 1 : 0.5) * q;
        act.spray += rate * dt;
        const side = -(Math.sign(s.lean) || 1), lx = Math.cos(s.heading), lz = -Math.sin(s.heading), fx = Math.sin(s.heading), fz = Math.cos(s.heading);
        const col = this.sprayCol;
        while (act.spray >= 1) {
          act.spray--;
          const out = 2 + s.sprayK * 4;
          if (pow) this.puffs.emit(P.x - fx * 0.3, P.y - 0.25, P.z - fz * 0.3, s.vx * 0.22 + lx * side * out * 0.5, 2.4 + s.sprayK * 2.8 + Math.random() * 1.6, s.vz * 0.22 + lz * side * out * 0.5, 1, 0.85 + s.sprayK * 0.55 + s.speed * 0.01, col, 0.85, 4.5);
          else if (ice) this.puffs.emit(P.x - fx * 0.5, P.y - 0.15, P.z - fz * 0.5, s.vx * 0.35 + lx * side * out * 1.3, 0.6 + s.sprayK * 1.4, s.vz * 0.35 + lz * side * out * 1.3, 1, 0.2 + s.sprayK * 0.16, 0xe4f6ff, 0.32, 12);
          else this.puffs.emit(P.x - fx * 0.5, P.y - 0.1, P.z - fz * 0.5, s.vx * 0.3 + lx * side * out, 1.2 + s.sprayK * 2.4, s.vz * 0.3 + lz * side * out, 1, 0.45 + s.sprayK * 0.45, col, 0.45, 8);
        }
      } else act.spray = 0;
      // Carve charge sparks off the inside edge: blue once a turbo is charged, orange when it's a big one.
      if (s.charge > 0 && s.grounded) {
        act.spark += (mine ? 70 : 35) * dt;
        const col = s.charge === 2 ? 0xffa23a : 0x5ec8ff, side = Math.sign(s.steer) || 1;
        const lx = Math.cos(s.heading), lz = -Math.sin(s.heading), fx = Math.sin(s.heading), fz = Math.cos(s.heading);
        while (act.spark >= 1) {
          act.spark--;
          const r = Math.random() - 0.5, back = 0.6 + Math.random() * 0.5;
          this.puffs.emit(P.x - fx * back + lx * side * 0.25, P.y - 0.05, P.z - fz * back + lz * side * 0.25, s.vx * 0.55 + lx * side * (1 + r * 2), 1.4 + Math.random() * 2.2, s.vz * 0.55 + lz * side * (1 + r * 2), 1, 0.16 + Math.random() * 0.1, col, 0.28, 14);
        }
      } else act.spark = 0;
    }
    return P;
  }

  private drawRun(dt: number): void {
    const run = this.run!, k = this.mode === 'paused' ? 1 : this.acc / STEP, p = run.player;
    let me: PoseState | null = null;
    run.racers.forEach((r, i) => {
      const act = this.actors[i];
      if (!act) return;
      const P = this.drawSkier(r.id, r.skier, r.prev, act, dt, k, i === 0);
      const d = this.drawn[i] ??= { x: 0, y: 0, z: 0, heading: 0 };
      d.x = P.x; d.y = P.y; d.z = P.z; d.heading = P.heading;
      if (i === 0) {
        me = P;
        const t = this.target;
        t.x = P.x; t.y = P.y; t.z = P.z; t.vx = p.vx; t.vz = p.vz; t.airborne = p.airborne || !!p.grinding; t.flow = p.flowT > 0;
      } else if (act.tag) {
        act.tag.position.set(P.x, P.y + (r.def?.yeti ? 3.7 : 2.6), P.z);
        // Hide it when the racer is right on top of the camera, where the tag would fill the screen.
        act.tag.visible = Math.abs(r.skier.z - p.z) < 70 && act.tag.position.distanceToSquared(this.gfx.camera.position) > 36;
      }
    });
    void me;
    // Ghost of the best run.
    let ghostZ: number | null = null, split: number | null = null;
    if (this.ghost) {
      const g = run.ghostAt(run.time);
      this.ghost.root.visible = !!g;
      if (g) {
        const P = this.pose, gy = this.ground(g[0], g[2]);
        Object.assign(P, { x: g[0], y: g[1], z: g[2], heading: g[3], airSpin: g[4], airPitch: g[5], lean: g[6], crouch: g[7], revert: 0, tumble: 0, tuck: 0, grabType: null, grabBlend: 0, airborne: g[1] - gy > 0.3, grinding: null, brake: false, slide: false, vx: 0, vz: 0, flowT: 0, sink: 0 });
        this.ghost.pose(P, dt, this.ground);
        this.ghost.root.visible = Math.hypot(g[0] - p.x, g[2] - p.z) > 1.5;
        ghostZ = g[2];
        const gt = this.ghostTimeAt(p.z);
        if (gt !== null && run.time > 1) split = run.time - gt;
      }
    }
    for (const v of this.runViews) v.update?.(this.t);
    this.powerView?.update(this.t, dt, run.racers.map(r => r.skier), this.drawn, this.puffs);
    if (this.avalanche && dt > 0) this.avalanche.update(run.avalancheZ, this.t, this.puffs, run.avalancheLive);
    this.applyAtmos(run.whiteout, run.zoneDef?.snow ?? 0);
    const cave = this.world?.terrain.tunnelAt(this.gfx.camera.position.z);
    this.gfx.setCave(cave?.k ?? 0, cave?.f.ice ?? true);
    this.hud.update(run, dt, { split, ghostZ });
    if (this.mode === 'play') {
      const lead = p.z - run.avalancheZ;
      this.audio.bed(clamp(p.speed / 40, 0, 1.3), Math.min(1, Math.abs(p.lean) * 1.2 + (p.slide ? 0.6 : 0)), p.airborne, p.surface, !!p.grinding,
        run.avalancheLive ? clamp((70 - lead) / 70, 0, 1) : 0, run.whiteout);
      this.audio.intensity = clamp((p.speed / 45) * 0.5 + (run.combo.active ? 0.25 : 0) + (p.flowT > 0 ? 0.35 : 0) + (run.avalancheLive ? 0.3 : 0), 0, 1);
    }
  }

  /**
   * Zone weather: fog closes in, snow thickens and the trail beacons light as a whiteout rolls through;
   * `snow` adds falling snow on its own. Cheap no-op when there is neither.
   */
  private applyAtmos(k: number, snow: number): void {
    if (!this.course) return;
    const th = this.course.theme, fog = this.gfx.scene.fog as THREE.Fog;
    this.snowK += (snow - this.snowK) * 0.02;
    if (k < 0.002 && this.wo === 0 && this.snowK < 0.002) return;
    this.wo = k;
    // Front-loaded: by half strength you can see ~300 m, at full ~70 m and the beacons are all you have.
    const kk = 1 - (1 - k) ** 3;
    fog.near = lerp(th.fogNear, 4, kk); fog.far = lerp(th.fogFar, 70, kk);
    fog.color.setHex(th.fog).lerp(this.woColor, kk);
    (this.gfx.scene.background as THREE.Color | null)?.setHex(th.skyMid).lerp(this.woColor, kk);
    this.gfx.setCloud(kk, this.woColor);
    const base = th.snowfall * (this.save.settings.quality === 'low' ? 0.4 : 1);
    this.weather.density = Math.min(1, lerp(base, 1, k) + this.snowK);
    this.view?.setWhiteout(k);
    if (k < 0.002) this.wo = 0;
  }

  private drawAttract(dt: number): void {
    const a = this.attract!, k = a.frozen ? 1 : this.acc / STEP;
    const P = this.drawSkier(99, a.skier, a.prev, a.actor, dt, k, true);
    const t = this.target;
    t.x = P.x; t.y = P.y; t.z = P.z; t.vx = a.skier.vx; t.vz = a.skier.vz; t.airborne = a.skier.airborne; t.flow = false;
  }

  /** Race time at which the ghost reached `z` (for the live split). */
  private ghostTimeAt(z: number): number | null {
    const g = this.run?.ghostData;
    if (!g) return null;
    const F = GHOST_FIELDS, n = g.length / F;
    if (n < 2 || z < g[2]) return null;
    while (this.ghostI < n - 2 && g[(this.ghostI + 1) * F + 2] < z) this.ghostI++;
    while (this.ghostI > 0 && g[this.ghostI * F + 2] > z) this.ghostI--;
    const z0 = g[this.ghostI * F + 2], z1 = g[(this.ghostI + 1) * F + 2];
    if (z > z1) return null;
    return (this.ghostI + clamp((z - z0) / (z1 - z0 || 1), 0, 1)) / GHOST_HZ;
  }

  private smoke(dt: number, focusZ: number): void {
    if (!dt || !this.view) return;
    this.smokeAcc += dt * 3;
    while (this.smokeAcc >= 1) {
      this.smokeAcc--;
      for (const s of this.view.smokers) if (Math.abs(s.z - focusZ) < 220) this.puffs.emit(s.x, s.y - 0.3, s.z, 0.4, 1, 0.15, 1, 1.3, 0xdfe3ec, 2.6, -0.25);
    }
  }

  // ---------- Run events → feedback ----------
  private onRunEvent(e: RunEvent): void {
    switch (e.k) {
      case 'callout': this.hud.callout(e.text, e.style, e.big); break;
      case 'banner': this.hud.showBanner(e.title, e.sub); break;
      case 'zone': this.hud.showZone(e.name, e.sub); break;
      case 'sfx': this.sfx(e.name, e.arg); break;
      case 'shake': if (this.save.settings.shake) this.cam.shake = Math.max(this.cam.shake, e.a); break;
      case 'slowmo': this.slowmo(e.scale, e.dur); this.cam.punch(e.scale < 0.3 ? 7 : 4); break;
      case 'flash': this.hud.flash(e.a); break;
      case 'fx': this.fx(e); break;
    }
  }

  private sfx(name: SfxName, arg?: number | string | boolean): void {
    const A = this.audio;
    switch (name) {
      case 'pop': A.pop(!!arg); break;
      case 'land': A.land(String(arg)); break;
      case 'flake': A.flake(Number(arg) || 0); break;
      case 'token': A.token(Number(arg) || 0); break;
      case 'count': A.count(!!arg); break;
      case 'near': { const n = Number(arg) || 1; A.near(n % 100, n >= 100); break; }
      case 'coin': A.coin(Number(arg) || 0); break;
      case 'carve': A.carve(Number(arg) || 0); break;
      case 'turbo': A.turbo(Number(arg) || 1); break;
      case 'secret': A.flow(); A.cash(); break;
      default: A[name](); break;
    }
  }

  private landPuff(x: number, y: number, z: number, impact: number): void {
    const n = 8 + Math.min(16, impact | 0), col = this.sprayCol;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2, v = 2.5 + Math.min(5, impact * 0.25);
      this.puffs.emit(x + Math.cos(a) * 0.5, y, z + Math.sin(a) * 0.5, Math.cos(a) * v, 1.5, Math.sin(a) * v, 1, 0.9 + impact * 0.02, col, 0.7, 6);
    }
  }

  private fx(e: Extract<RunEvent, { k: 'fx' }>): void {
    const P = this.puffs, a0 = this.actors[0];
    const burst = (n: number, col: number, speed: number, size: number, life: number, grav: number, up = 2) => {
      for (let i = 0; i < n; i++) {
        const a = Math.random() * Math.PI * 2, v = speed * (0.5 + Math.random() * 0.5);
        P.emit(e.x, e.y + 0.6, e.z, Math.cos(a) * v, up + Math.random() * up, Math.sin(a) * v, 1, size, col, life, grav);
      }
    };
    switch (e.type) {
      case 'land': {
        const imp = e.a ?? 8;
        this.landPuff(e.x, e.y, e.z, imp);
        a0?.rig.kick(Math.min(1, imp * 0.045));
        this.cam.bump(Math.min(0.35, imp * 0.014));
        break;
      }
      case 'bail': burst(26, this.sprayCol, 6, 1.3, 0.9, 6, 3); break;
      case 'pop': burst(7, this.sprayCol, 3, 0.8, 0.5, 6); break;
      case 'pickup': burst(10, 0x9fe8ff, 3, 0.45, 0.7, -3); break;
      case 'token': burst(12, 0xffd25a, 3.5, 0.5, 0.7, -3); break;
      case 'flow': burst(26, 0xb3a6ff, 6, 0.6, 0.8, -1, 1); break;
      case 'secret': burst(40, 0xffd25a, 6, 0.7, 1.2, -2, 3); break;
      case 'coin': burst(6, 0xffd84a, 2.5, 0.35, 0.5, -3); break;
      case 'chest': burst(46, 0xffd25a, 7, 0.7, 1.3, -1, 4); burst(20, 0xffffff, 4, 0.5, 0.9, -2, 3); break;
      case 'multi': burst(36, 0xb3a6ff, 7, 0.6, 1, -1, 2); this.hud.flash(0.35); break;
      case 'penguin': burst(10, 0xffffff, 3, 0.6, 0.6, 6); break;
      case 'respawn': burst(18, 0xffffff, 4, 0.9, 0.7, 4); this.cam.snap(); break;
      case 'boom': burst(60, this.sprayCol, 10, 1.6, 1.4, 5, 6); burst(18, 0xff8a3d, 6, 0.8, 0.6, -1, 3); break;
      case 'hit': burst(22, 0xffffff, 6, 0.9, 0.8, 6, 3); break;
      case 'block': burst(20, 0x8fe8ff, 5, 0.6, 0.6, -1, 2); break;
      case 'box': for (const c of [0xff6b5a, 0xffc23d, 0x3fd68a, 0x2f6fe4, 0x7b6cff]) burst(4, c, 4, 0.45, 0.6, -2, 2); break;
      case 'poof': burst(10, 0xffffff, 3, 0.6, 0.5, 5); break;
      case 'boost': burst(14, 0x5fe8ff, 4, 0.5, 0.5, -1, 1); this.cam.punch(3); break;
      case 'turbo1': burst(16, 0x5fb8ff, 5, 0.4, 0.45, -1, 1); this.cam.punch(2.5); break;
      case 'turbo2': burst(26, 0xffa13d, 6, 0.5, 0.55, -1, 1); this.cam.punch(4.5); this.cam.shake = Math.max(this.cam.shake, 0.25); break;
    }
  }

  private tickFps(dt: number): void {
    if (!this.fps.show) return;
    const F = this.fps;
    F.t += dt; F.n++;
    if (F.t >= 0.5) {
      F.v = Math.round(F.n / F.t); F.t = 0; F.n = 0;
      const info = this.gfx.renderer.info.render, p = this.run?.player ?? this.attract?.skier;
      this.fpsEl.textContent = `${F.v} fps · ${info.calls} draws · ${(info.triangles / 1000).toFixed(0)}k tris`
        + (this.fps.debug && p ? `\nz ${p.z.toFixed(0)}  lx ${(p.x - this.world!.cx(p.z)).toFixed(1)}  ${(p.speed * 3.6).toFixed(0)} km/h` : '');
    }
  }
}
