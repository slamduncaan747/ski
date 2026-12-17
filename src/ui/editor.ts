import { clamp } from '../core/math';
import { suggestStars } from '../game/autorun';
import { clone, isCustomId, levels, MARKERS, newEvent, normalize, THEME_KEYS, toJSON } from '../game/levels';
import { THEMES } from '../world/themes';
import type { CourseDef, EventKind, MoverDef, PickupSpec, TerrainFeature, ZoneDef } from '../world/types';
import { World } from '../world/world';
import { esc, fmtTarget, hex, KIND_ICON, KIND_LABEL } from './format';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;

export interface EditorHost {
  click(): void;
  /** Ride the stored level (or watch a bot ride it), then come back here. */
  test(courseId: string, eventId: string | null, bot: boolean): void;
  /** Leave the editor for the admin screen. */
  closeEditor(): void;
}

type Kind = 'kicker' | 'rail' | 'boost' | 'rock' | 'trees' | 'ice' | 'rollers' | 'berm' | 'fork' | 'snowcat' | 'boulder' | 'coins' | 'zone' | 'secret';
type Tool = 'select' | Exclude<Kind, 'secret'>;
interface Handle { lx: number; z: number; set(lx: number, z: number): void }
interface Item { kind: Kind; ref: object; handles: Handle[] }
type Field =
  | { t: 'num'; label: string; min: number; max: number; step: number; get(): number; set(v: number): void; unit?: string }
  | { t: 'seg'; label: string; opts: [string, string][]; get(): string; set(v: string): void }
  | { t: 'text'; label: string; get(): string; set(v: string): void }
  | { t: 'bool'; label: string; get(): boolean; set(v: boolean): void };

const TOOLS: [Tool, string, string][] = [
  ['select', '✋', 'Move'], ['kicker', '⛰️', 'Kicker'], ['rail', '➖', 'Rail'], ['boost', '⏩', 'Boost'], ['snowcat', '🚜', 'Snowcat'],
  ['boulder', '⚪', 'Boulder'], ['coins', '🪙', 'Coins'], ['rock', '🪨', 'Rock'], ['trees', '🌲', 'Trees'], ['ice', '🧊', 'Ice'],
  ['rollers', '〰️', 'Whoops'], ['berm', '↪️', 'Berm'], ['fork', '🔀', 'Fork'], ['zone', '🏷️', 'Zone'],
];
const NAMES: Record<Kind, string> = {
  kicker: 'Kicker', rail: 'Rail', boost: 'Boost pad', rock: 'Rock', trees: 'Tree island', ice: 'Ice patch', rollers: 'Whoops (rollers)', berm: 'Berm',
  fork: 'Fork', snowcat: 'Snowcat', boulder: 'Rolling snowball', coins: 'Coin trail', zone: 'Zone', secret: 'Golden goggles (secret)',
};
const MINI = 34;
const HIT = 22;

/**
 * The level editor: a top-down map of the run, straightened along its centreline and drawn the way you
 * see it skiing down (summit at the top, your left on the left). Place set pieces with the tool strip,
 * drag them about, tune them in the sheet, then save and ride it.
 */
export class Editor {
  def: CourseDef | null = null;
  private host: EditorHost;
  private canvas = $<HTMLCanvasElement>('edCanvas');
  private ctx = this.canvas.getContext('2d')!;
  private sheet = $('edSheet');
  private panel = $('edPanel');
  private tool: Tool = 'select';
  private sel: object | null = null;
  private items: Item[] = [];
  private s = 4;
  private zTop = -40;
  private W = 0;
  private H = 0;
  private dirty = false;
  private undoStack: string[] = [];
  private ptrs = new Map<number, { x: number; y: number }>();
  private drag: { handle: Handle | null; item: Item | null; mode: 'item' | 'pan' | 'mini' | 'pinch'; x0: number; y0: number; z0: number; moved: boolean; d0: number; s0: number } | null = null;
  private queued = false;
  private shape = { steep: 1, twist: 1, slopes: [] as [number, number][], center: [] as [number, number, number][] };
  private resizeOb: ResizeObserver | null = null;

  constructor(host: EditorHost) {
    this.host = host;
    const tools = $('edTools');
    tools.innerHTML = TOOLS.map(([t, ico, label]) => `<button data-tool="${t}" class="${t === 'select' ? 'on' : ''}"><span>${ico}</span>${label}</button>`).join('');
    tools.querySelectorAll<HTMLElement>('[data-tool]').forEach(b => { b.onclick = () => { host.click(); this.setTool(b.dataset.tool as Tool); }; });
    $('edBack').onclick = () => { host.click(); this.back(); };
    $('edName').onclick = () => { host.click(); this.openCourse(); };
    $('edUndo').onclick = () => { host.click(); this.undo(); };
    $('edSave').onclick = () => { host.click(); this.store(); };
    $('edTest').onclick = () => { host.click(); this.openTest(); };
    this.root.querySelectorAll<HTMLElement>('[data-zoom]').forEach(b => {
      b.onclick = () => { host.click(); this.zoom(Number(b.dataset.zoom) > 0 ? 1.35 : 1 / 1.35, this.H / 2); };
    });
    const c = this.canvas;
    c.addEventListener('pointerdown', e => this.down(e));
    c.addEventListener('pointermove', e => this.move(e));
    c.addEventListener('pointerup', e => this.up(e));
    c.addEventListener('pointercancel', e => { this.ptrs.delete(e.pointerId); this.drag = null; });
    c.addEventListener('wheel', e => {
      e.preventDefault();
      if (e.ctrlKey || e.metaKey) this.zoom(e.deltaY < 0 ? 1.12 : 1 / 1.12, e.offsetY);
      else { this.zTop += e.deltaY / this.s; this.clampView(); this.redraw(); }
    }, { passive: false });
    addEventListener('keydown', e => {
      if (!this.open || this.panel.classList.contains('hidden') === false) return;
      const t = e.target as HTMLElement;
      if (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT') return;
      if ((e.key === 'Delete' || e.key === 'Backspace') && this.sel) { e.preventDefault(); e.stopImmediatePropagation(); this.remove(); }
      if (e.key === 'z' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); this.undo(); }
    }, { capture: true });
  }

  private get root(): HTMLElement { return $('editor'); }
  get open(): boolean { return !this.root.classList.contains('hidden') && !!this.def; }

  // ---------- Lifecycle ----------
  /** Start editing a copy of `def`. */
  edit(def: CourseDef, dirty = false): void {
    this.def = normalize(toJSON(def), def);
    this.dirty = dirty; this.undoStack = []; this.sel = null; this.tool = 'select';
    this.resetShape();
    this.closePanel();
    this.syncTools();
    this.sizeCanvas();
    this.s = this.W ? (this.W - MINI) / (2 * (this.def.pisteW + 30)) : 4;
    this.zTop = -40;
    this.refresh();
  }

  /** Called when the editor screen is shown again (after a test ride). */
  shown(): void {
    this.sizeCanvas(); this.refresh();
    if (!this.resizeOb && 'ResizeObserver' in window) {
      this.resizeOb = new ResizeObserver(() => { if (this.open) { this.sizeCanvas(); this.redraw(); } });
      this.resizeOb.observe($('edStage'));
    }
  }

  /** Esc / back button. */
  back(): void {
    if (!this.panel.classList.contains('hidden')) { this.closePanel(); return; }
    if (this.sel) { this.select(null); return; }
    if (!this.dirty) { this.host.closeEditor(); return; }
    this.openPanel('Unsaved changes', `<p>Save your changes to <b>${esc(this.def!.name)}</b> before leaving?</p>`, [
      { label: 'Discard', fn: () => { this.dirty = false; this.closePanel(); this.host.closeEditor(); } },
      { label: 'Save', primary: true, fn: () => { this.store(); this.closePanel(); this.host.closeEditor(); } },
    ]);
  }

  private store(): void {
    if (!this.def) return;
    levels.put(this.def);
    this.dirty = false; this.resetShape(); this.refresh();
    this.toast('Saved');
  }

  private resetShape(): void {
    const d = this.def!;
    this.shape = { steep: 1, twist: 1, slopes: clone(d.slopes), center: clone(d.center) };
  }

  private snapshot(): void {
    this.undoStack.push(JSON.stringify(toJSON(this.def!)));
    if (this.undoStack.length > 60) this.undoStack.shift();
    this.dirty = true;
  }

  private undo(): void {
    const s = this.undoStack.pop();
    if (!s || !this.def) return;
    this.def = normalize(JSON.parse(s), this.def);
    this.sel = null; this.resetShape(); this.refresh();
    this.toast('Undone');
  }

  // ---------- Items ----------
  private build(): void {
    const d = this.def!, out: Item[] = [], W = d.pisteW;
    const P = (o: { lx: number; z: number }): Handle => ({ lx: o.lx, z: o.z, set: (lx, z) => { o.lx = lx; o.z = z; } });
    const T = (t: [number, number, number]): Handle => ({ lx: t[0], z: t[1], set: (lx, z) => { t[0] = lx; t[1] = z; } });
    const band = (f: { z0: number; z1: number }, lx: number, onLx?: (lx: number) => void): Handle[] => [
      { lx, z: f.z0, set: (l, z) => { const len = f.z1 - f.z0; f.z0 = z; f.z1 = z + len; onLx?.(l); } },
      { lx, z: f.z1, set: (_l, z) => { f.z1 = Math.max(f.z0 + 20, z); } },
    ];
    for (const z of d.zones ?? []) out.push({ kind: 'zone', ref: z, handles: [{ lx: W + 8, z: z.z, set: (_l, nz) => { z.z = nz; } }] });
    for (const f of d.features) {
      if (f.kind === 'ice') out.push({ kind: 'ice', ref: f, handles: [P(f)] });
      else if (f.kind === 'rollers') out.push({ kind: 'rollers', ref: f, handles: band(f, 0) });
      else if (f.kind === 'fork') out.push({ kind: 'fork', ref: f, handles: band(f, 0) });
      else if (f.kind === 'berm') {
        const b = f;
        out.push({ kind: 'berm', ref: f, handles: band(f, b.side * (W - 3), l => { b.side = l >= 0 ? 1 : -1; }) });
      }
    }
    for (const t of d.trees.islands) out.push({ kind: 'trees', ref: t, handles: [T(t)] });
    for (const t of d.rocks) out.push({ kind: 'rock', ref: t, handles: [T(t)] });
    for (const b of d.boosts ?? []) out.push({ kind: 'boost', ref: b, handles: [P(b)] });
    for (const k of d.kickers) out.push({ kind: 'kicker', ref: k, handles: [P(k)] });
    for (const r of d.rails) out.push({ kind: 'rail', ref: r, handles: [P(r)] });
    for (const c of d.coins ?? []) {
      if (c.kind === 'line') {
        const l = c;
        out.push({ kind: 'coins', ref: c, handles: [
          { lx: l.lx0, z: l.z0, set: (lx, z) => { const dl = lx - l.lx0, dz = z - l.z0; l.lx0 = lx; l.z0 = z; l.lx1 += dl; l.z1 += dz; } },
          { lx: l.lx1, z: l.z1, set: (lx, z) => { l.lx1 = lx; l.z1 = z; } },
        ] });
      } else if (c.kind === 'arc') {
        const a = c;
        out.push({ kind: 'coins', ref: c, handles: [{ lx: a.lx, z: a.z0, set: (lx, z) => { const len = a.z1 - a.z0; a.lx = lx; a.z0 = z; a.z1 = z + len; } }] });
      } else if (c.kind === 'point') out.push({ kind: 'coins', ref: c, handles: [P(c)] });
    }
    for (const m of d.movers ?? []) {
      const mm = m;
      if (m.kind === 'snowcat') out.push({ kind: 'snowcat', ref: m, handles: [
        { lx: mm.lx0, z: mm.z0, set: (lx, z) => { mm.lx0 = lx; mm.z0 = z; } },
        { lx: mm.lx1, z: mm.z0, set: (lx, z) => { mm.lx1 = lx; mm.z0 = z; } },
      ] });
      else out.push({ kind: 'boulder', ref: m, handles: [
        { lx: mm.lx0, z: mm.z0, set: (lx, z) => { const dz = (mm.z1 ?? mm.z0) - mm.z0; mm.lx0 = lx; mm.z0 = z; mm.z1 = z + dz; } },
        { lx: mm.lx1, z: mm.z1 ?? mm.z0, set: (lx, z) => { mm.lx1 = lx; mm.z1 = z; } },
      ] });
    }
    out.push({ kind: 'secret', ref: d.secret, handles: [P(d.secret)] });
    this.items = out;
  }

  private ownerOf(kind: Kind): unknown[] {
    const d = this.def!;
    switch (kind) {
      case 'kicker': return d.kickers;
      case 'rail': return d.rails;
      case 'boost': return (d.boosts ??= []);
      case 'rock': return d.rocks;
      case 'trees': return d.trees.islands;
      case 'ice': case 'rollers': case 'berm': case 'fork': return d.features;
      case 'snowcat': case 'boulder': return (d.movers ??= []);
      case 'coins': return (d.coins ??= []);
      case 'zone': return (d.zones ??= []);
      case 'secret': return [];
    }
  }

  private add(kind: Exclude<Kind, 'secret'>, lx: number, z: number): void {
    const d = this.def!, W = d.pisteW;
    let o: object;
    switch (kind) {
      case 'kicker': o = { lx, z, h: 2 }; break;
      case 'rail': o = { lx, z, len: 14, h: 0.6, kind: 'rail' }; break;
      case 'boost': o = { lx, z }; break;
      case 'rock': o = [lx, z, 1.8]; break;
      case 'trees': o = [lx, z, 5]; break;
      case 'ice': o = { kind: 'ice', lx, z, r: 8, rz: 24 } satisfies TerrainFeature; break;
      case 'rollers': o = { kind: 'rollers', z0: z, z1: z + 60, spacing: 16, amp: 1.2, halfW: Math.max(8, W - 4) } satisfies TerrainFeature; break;
      case 'berm': o = { kind: 'berm', z0: z, z1: z + 80, side: lx >= 0 ? 1 : -1, h: 3.5, w: 9 } satisfies TerrainFeature; break;
      case 'fork': o = { kind: 'fork', z0: z, z1: z + 200, split: 18, chute: 1, ridge: 5, prize: 'gate' } satisfies TerrainFeature; break;
      case 'snowcat': o = { kind: 'snowcat', lx0: -(W - 6), lx1: W - 6, z0: z, period: 16 } satisfies MoverDef; break;
      case 'boulder': o = { kind: 'boulder', lx0: W + 20, z0: z - 25, lx1: -(W + 20), z1: z + 20, period: 7 } satisfies MoverDef; break;
      case 'coins': o = { kind: 'line', lx0: lx, z0: z, lx1: lx, z1: z + 60, n: 6 } satisfies PickupSpec; break;
      case 'zone': o = { z, name: 'New Zone' } satisfies ZoneDef; break;
    }
    this.snapshot();
    const list = this.ownerOf(kind);
    list.push(o);
    if (kind === 'zone') (list as ZoneDef[]).sort((a, b) => a.z - b.z);
    this.sel = o;
    this.refresh();
  }

  private remove(): void {
    const it = this.items.find(i => i.ref === this.sel);
    if (!it || it.kind === 'secret') return;
    this.snapshot();
    const list = this.ownerOf(it.kind), i = list.indexOf(it.ref);
    if (i >= 0) list.splice(i, 1);
    this.sel = null;
    this.refresh();
  }

  private duplicate(): void {
    const it = this.items.find(i => i.ref === this.sel);
    if (!it || it.kind === 'secret' || it.kind === 'zone') return;
    this.snapshot();
    const copy = clone(it.ref) as Record<string, number> | number[];
    const shift = (k: string) => { if (!Array.isArray(copy) && typeof copy[k] === 'number') copy[k] += 30; };
    if (Array.isArray(copy)) copy[1] += 30; else ['z', 'z0', 'z1'].forEach(shift);
    this.ownerOf(it.kind).push(copy);
    this.sel = copy;
    this.refresh();
  }

  private select(o: object | null): void { this.sel = o; this.refresh(); }

  private setTool(t: Tool): void { this.tool = t; this.syncTools(); this.hint(); }

  private syncTools(): void {
    $('edTools').querySelectorAll<HTMLElement>('[data-tool]').forEach(b => b.classList.toggle('on', b.dataset.tool === this.tool));
    this.hint();
  }

  private hint(): void {
    const h = $('edHint');
    h.textContent = this.tool === 'select' ? 'Tap something to edit it · drag to move · drag empty snow to scroll' : `Tap the run to place: ${NAMES[this.tool]}`;
  }

  private refresh(): void {
    if (!this.def) return;
    this.build();
    if (this.sel && !this.items.some(i => i.ref === this.sel)) this.sel = null;
    $('edName').innerHTML = `${esc(this.def.name)} <small>⚙</small>`;
    $('edSave').classList.toggle('primary', this.dirty);
    $('edSave').textContent = this.dirty ? 'Save' : 'Saved';
    ($('edUndo') as HTMLButtonElement).disabled = !this.undoStack.length;
    this.renderSheet();
    this.redraw();
  }

  // ---------- View ----------
  private sizeCanvas(): void {
    const st = $('edStage'), r = st.getBoundingClientRect(), dpr = Math.min(2, devicePixelRatio || 1);
    if (!r.width || !r.height) return;
    this.W = r.width; this.H = r.height;
    this.canvas.width = Math.round(r.width * dpr); this.canvas.height = Math.round(r.height * dpr);
    this.canvas.style.width = `${r.width}px`; this.canvas.style.height = `${r.height}px`;
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (this.def && this.s < 0.5) this.s = (this.W - MINI) / (2 * (this.def.pisteW + 26));
  }

  private get cx(): number { return (this.W - MINI) / 2; }
  /** Map x for a lateral offset. Mirrored so the skier's left is on the left, as in the game. */
  private px(lx: number): number { return this.cx - lx * this.s; }
  private py(z: number): number { return (z - this.zTop) * this.s; }
  private lxAt(px: number): number { return (this.cx - px) / this.s; }
  private zAt(py: number): number { return py / this.s + this.zTop; }

  private clampView(): void {
    const d = this.def!;
    this.zTop = clamp(this.zTop, -120, d.length + 140 - this.H / this.s);
  }

  private zoom(k: number, aboutY: number): void {
    const z = this.zAt(aboutY), base = (this.W - MINI) / (2 * (this.def!.pisteW + 26));
    this.s = clamp(this.s * k, base * 0.5, base * 6);
    this.zTop = z - aboutY / this.s;
    this.clampView(); this.redraw();
  }

  private redraw(): void {
    if (this.queued) return;
    this.queued = true;
    requestAnimationFrame(() => { this.queued = false; this.draw(); });
  }

  // ---------- Pointer ----------
  /** The handle under a point: the selection's own handles first, then the nearest of everything else. */
  private pick(x: number, y: number): { item: Item; handle: Handle } | null {
    const near = (its: Item[]) => {
      let best: { item: Item; handle: Handle } | null = null, bd = HIT;
      for (const it of its) for (const h of it.handles) {
        const d = Math.hypot(this.px(h.lx) - x, this.py(h.z) - y);
        if (d < bd) { bd = d; best = { item: it, handle: h }; }
      }
      return best;
    };
    const sel = this.items.find(i => i.ref === this.sel);
    return (sel && near([sel])) || near([...this.items].reverse());
  }

  private down(e: PointerEvent): void {
    if (!this.def) return;
    e.preventDefault();
    this.canvas.setPointerCapture(e.pointerId);
    this.ptrs.set(e.pointerId, { x: e.offsetX, y: e.offsetY });
    if (this.ptrs.size === 2) {
      const [a, b] = [...this.ptrs.values()];
      this.drag = { handle: null, item: null, mode: 'pinch', x0: 0, y0: (a.y + b.y) / 2, z0: this.zTop, moved: true, d0: Math.hypot(a.x - b.x, a.y - b.y), s0: this.s };
      return;
    }
    const x = e.offsetX, y = e.offsetY;
    if (x > this.W - MINI) { this.drag = { handle: null, item: null, mode: 'mini', x0: x, y0: y, z0: this.zTop, moved: true, d0: 0, s0: 0 }; this.scrub(y); return; }
    const hit = this.pick(x, y);
    this.drag = { handle: hit?.handle ?? null, item: hit?.item ?? null, mode: hit ? 'item' : 'pan', x0: x, y0: y, z0: this.zTop, moved: false, d0: 0, s0: 0 };
  }

  private move(e: PointerEvent): void {
    if (!this.ptrs.has(e.pointerId)) return;
    this.ptrs.set(e.pointerId, { x: e.offsetX, y: e.offsetY });
    const g = this.drag;
    if (!g) return;
    if (g.mode === 'pinch') {
      if (this.ptrs.size < 2) return;
      const [a, b] = [...this.ptrs.values()], d = Math.hypot(a.x - b.x, a.y - b.y);
      const mid = (a.y + b.y) / 2;
      this.zoom((g.s0 * (d / Math.max(20, g.d0))) / this.s, mid);
      return;
    }
    if (g.mode === 'mini') { this.scrub(e.offsetY); return; }
    const dx = e.offsetX - g.x0, dy = e.offsetY - g.y0;
    if (!g.moved && Math.hypot(dx, dy) < 6) return;
    if (!g.moved && g.mode === 'item' && g.item) { this.snapshot(); this.sel = g.item.ref; }
    g.moved = true;
    if (g.mode === 'pan') { this.zTop = g.z0 - dy / this.s; this.clampView(); this.redraw(); return; }
    if (g.handle) {
      const lx = Math.round(this.lxAt(e.offsetX) * 2) / 2, z = Math.round(this.zAt(e.offsetY));
      // Handles write straight through to the level data, so a stale handle still moves the right thing.
      g.handle.set(clamp(lx, -110, 110), clamp(z, -100, this.def!.length + 150));
      this.build(); this.redraw();
    }
  }

  private up(e: PointerEvent): void {
    this.ptrs.delete(e.pointerId);
    const g = this.drag;
    if (!g) return;
    if (g.mode === 'pinch') { if (!this.ptrs.size) this.drag = null; return; }
    this.drag = null;
    if (g.moved) { if (g.mode === 'item') this.refresh(); return; }
    if (g.item) { this.host.click(); this.select(g.item.ref); return; }
    if (this.tool !== 'select') {
      this.host.click();
      this.add(this.tool, Math.round(this.lxAt(g.x0) * 2) / 2, Math.round(this.zAt(g.y0)));
      return;
    }
    if (this.sel) this.select(null);
  }

  private scrub(y: number): void {
    const d = this.def!, span = d.length + 160, k = (this.H - 16) / span;
    const zc = (y - 8) / k - 80;
    this.zTop = zc - this.H / this.s / 2;
    this.clampView(); this.redraw();
  }

  // ---------- Drawing ----------
  private draw(): void {
    const d = this.def, g = this.ctx;
    if (!d || !this.W) return;
    const W = this.W, H = this.H, s = this.s, pw = d.pisteW;
    const z0 = this.zTop, z1 = this.zAt(H);
    g.clearRect(0, 0, W, H);
    // Forest and snow.
    g.fillStyle = '#cfdccf'; g.fillRect(0, 0, W - MINI, H);
    g.fillStyle = '#f7fbff';
    const top = Math.max(0, this.py(-60)), bot = Math.min(H, this.py(d.length + 90));
    g.fillRect(this.px(pw), top, pw * 2 * s, bot - top);
    // Fork lanes.
    for (const f of d.features) if (f.kind === 'fork') this.drawFork(f);
    // Scattered trees outside the piste.
    g.fillStyle = 'rgba(35, 80, 58, .5)';
    const step = 12;
    for (let z = Math.floor(z0 / step) * step; z < z1 + step; z += step) {
      for (const sgn of [1, -1]) for (let k = 0; k < 4; k++) {
        const h = Math.sin(z * 12.9898 + k * 78.233 + sgn * 3.1) * 43758.5453, fr = h - Math.floor(h);
        if (fr > d.trees.density * 0.55) continue;
        const lx = sgn * (pw + 5 + k * 9 + fr * 6);
        this.tree(this.px(lx), this.py(z + fr * step), 2.2 * s);
      }
    }
    // Grid.
    g.font = '600 11px system-ui, sans-serif'; g.textBaseline = 'middle';
    for (let z = Math.ceil(z0 / 50) * 50; z < z1; z += 50) {
      const y = this.py(z);
      g.strokeStyle = z % 250 === 0 ? 'rgba(27,36,64,.22)' : 'rgba(27,36,64,.09)'; g.lineWidth = 1;
      g.beginPath(); g.moveTo(this.px(pw), y); g.lineTo(this.px(-pw), y); g.stroke();
      g.fillStyle = 'rgba(27,36,64,.55)'; g.textAlign = 'left'; g.fillText(`${z} m`, 4, y);
    }
    // Piste edges.
    g.strokeStyle = hex(d.marker); g.lineWidth = 2; g.setLineDash([8, 8]);
    for (const lx of [pw, -pw]) { g.beginPath(); g.moveTo(this.px(lx), top); g.lineTo(this.px(lx), bot); g.stroke(); }
    g.setLineDash([]);
    // Start and finish.
    this.line(0, '#3fbf6a', 'START');
    const fy = this.py(d.length);
    for (let i = 0; i < pw * 2 / 2; i++) { g.fillStyle = i % 2 ? '#1b2440' : '#fff'; g.fillRect(this.px(pw) + i * 2 * s, fy - 3, 2 * s, 6); }
    g.fillStyle = '#1b2440'; g.textAlign = 'center'; g.font = '400 14px Anton, Impact, sans-serif'; g.fillText('FINISH', this.cx, fy + 14);
    // Items.
    for (const it of this.items) this.drawItem(it, it.ref === this.sel);
    // Handles of the selection.
    const sel = this.items.find(i => i.ref === this.sel);
    if (sel) for (const [i, h] of sel.handles.entries()) {
      g.beginPath(); g.arc(this.px(h.lx), this.py(h.z), i ? 7 : 9, 0, Math.PI * 2);
      g.fillStyle = '#fff'; g.fill(); g.lineWidth = 3; g.strokeStyle = i ? '#7b6cff' : '#2f6fe4'; g.stroke();
    }
    this.drawMini();
  }

  private tree(x: number, y: number, r: number): void {
    const g = this.ctx;
    g.beginPath(); g.moveTo(x, y - r * 1.2); g.lineTo(x + r * 0.8, y + r * 0.6); g.lineTo(x - r * 0.8, y + r * 0.6); g.closePath(); g.fill();
  }

  private line(z: number, color: string, label: string): void {
    const g = this.ctx, y = this.py(z), pw = this.def!.pisteW;
    g.strokeStyle = color; g.lineWidth = 3;
    g.beginPath(); g.moveTo(this.px(pw), y); g.lineTo(this.px(-pw), y); g.stroke();
    g.fillStyle = color; g.textAlign = 'center'; g.font = '400 13px Anton, Impact, sans-serif'; g.fillText(label, this.cx, y - 10);
  }

  /** A fork: the groomed lane swings wide one way, the icy chute runs tight the other, a wooded ridge between. */
  private drawFork(f: Extract<TerrainFeature, { kind: 'fork' }>): void {
    const g = this.ctx, s = this.s, ya = this.py(f.z0 + 30), yb = this.py(f.z1 - 30);
    if (yb <= ya) return;
    const cs = f.chuteSplit ?? f.split * 0.55, lw = f.laneW ?? this.def!.pisteW * 0.62, cw = f.chuteW ?? 5;
    g.save();
    g.fillStyle = 'rgba(255,255,255,.9)';
    g.fillRect(Math.min(this.px(-f.chute * (f.split + lw)), this.px(-f.chute * (f.split - lw))), ya, lw * 2 * s, yb - ya);
    g.fillStyle = 'rgba(150, 205, 240, .6)';
    g.fillRect(Math.min(this.px(f.chute * (cs + cw)), this.px(f.chute * (cs - cw))), ya, cw * 2 * s, yb - ya);
    g.fillStyle = 'rgba(35, 80, 58, .6)';
    const ea = lw - f.split, eb = cs - cw, r = Math.max(1.5, (eb - ea) / 2) * s, mid = this.px(f.chute * (ea + eb) / 2);
    g.beginPath(); g.ellipse(mid, (ya + yb) / 2, r, (yb - ya) / 2, 0, 0, Math.PI * 2); g.fill();
    g.restore();
  }

  private drawItem(it: Item, on: boolean): void {
    const g = this.ctx, s = this.s, d = this.def!;
    const o = it.ref as Record<string, number>;
    g.save();
    g.lineWidth = on ? 3 : 1.5;
    const outline = on ? '#2f6fe4' : 'rgba(27,36,64,.75)';
    switch (it.kind) {
      case 'kicker': {
        const hw = o.hw ?? 3.6, len = o.len ?? Math.max(7, o.h * 2.6), x = this.px(o.lx), y = this.py(o.z);
        g.fillStyle = o.h > 2.4 ? '#ff7a3d' : '#ffb15c';
        g.beginPath(); g.moveTo(x - hw * s, y + len / 2 * s); g.lineTo(x + hw * s, y + len / 2 * s); g.lineTo(x + hw * s * 0.8, y - len / 2 * s); g.lineTo(x - hw * s * 0.8, y - len / 2 * s); g.closePath();
        g.fill(); g.strokeStyle = outline; g.stroke();
        g.fillStyle = '#1b2440'; g.fillRect(x - hw * s, y + len / 2 * s - 2, hw * 2 * s, 3);
        break;
      }
      case 'rail': {
        const r = it.ref as { lx: number; z: number; len: number; kind: string };
        const x = this.px(r.lx), ya = this.py(r.z - r.len / 2), yb = this.py(r.z + r.len / 2);
        g.strokeStyle = r.kind === 'box' ? '#2f6fe4' : r.kind === 'log' ? '#8a5a2b' : '#6b7280';
        g.lineWidth = Math.max(4, (r.kind === 'rail' ? 0.4 : 1) * s) + (on ? 3 : 0); g.lineCap = 'round';
        g.beginPath(); g.moveTo(x, ya); g.lineTo(x, yb); g.stroke();
        break;
      }
      case 'boost': {
        const w = o.w ?? 4, x = this.px(o.lx), y = this.py(o.z);
        g.fillStyle = 'rgba(63, 230, 255, .85)'; g.fillRect(x - w / 2 * s, y - 2.5 * s, w * s, 5 * s);
        g.strokeStyle = '#fff'; g.lineWidth = 2;
        for (const k of [-1.2, 0.6]) { g.beginPath(); g.moveTo(x - w / 3 * s, y + k * s); g.lineTo(x, y + (k + 1.4) * s); g.lineTo(x + w / 3 * s, y + k * s); g.stroke(); }
        if (on) { g.strokeStyle = outline; g.lineWidth = 3; g.strokeRect(x - w / 2 * s, y - 2.5 * s, w * s, 5 * s); }
        break;
      }
      case 'rock': {
        const t = it.ref as number[];
        g.fillStyle = '#7c8494'; g.beginPath(); g.arc(this.px(t[0]), this.py(t[1]), Math.max(4, t[2] * s), 0, Math.PI * 2); g.fill();
        g.strokeStyle = outline; g.stroke();
        break;
      }
      case 'trees': {
        const t = it.ref as number[];
        g.fillStyle = '#23503a';
        for (let i = 0; i < t[2]; i++) {
          const a = i * 2.4, rr = Math.sqrt(i / Math.max(1, t[2])) * 4;
          this.tree(this.px(t[0] + Math.cos(a) * rr), this.py(t[1] + Math.sin(a) * rr * 1.2), Math.max(5, 1.8 * s));
        }
        if (on) { g.strokeStyle = outline; g.beginPath(); g.arc(this.px(t[0]), this.py(t[1]), 6 * s, 0, Math.PI * 2); g.stroke(); }
        break;
      }
      case 'ice': {
        g.fillStyle = 'rgba(140, 200, 245, .55)'; g.strokeStyle = on ? outline : 'rgba(80,140,200,.8)';
        g.beginPath(); g.ellipse(this.px(o.lx), this.py(o.z), o.r * s, (o.rz ?? o.r) * s, 0, 0, Math.PI * 2); g.fill(); g.stroke();
        break;
      }
      case 'rollers': {
        const y0 = this.py(o.z0), y1 = this.py(o.z1), hw = o.halfW * s;
        g.fillStyle = 'rgba(123, 108, 255, .12)'; g.fillRect(this.cx - hw, y0, hw * 2, y1 - y0);
        g.strokeStyle = on ? outline : 'rgba(123,108,255,.6)'; g.lineWidth = on ? 3 : 2;
        for (let z = o.z0; z <= o.z1; z += o.spacing) { const y = this.py(z); g.beginPath(); g.moveTo(this.cx - hw, y); g.lineTo(this.cx + hw, y); g.stroke(); }
        this.label('WHOOPS', this.cx, y0 + 10);
        break;
      }
      case 'berm': {
        const f = it.ref as { side: number; z0: number; z1: number; w?: number }, w = (f.w ?? 10) * s;
        const xe = this.px(f.side * d.pisteW), x = f.side > 0 ? xe : xe - w;
        const gr = g.createLinearGradient(xe, 0, f.side > 0 ? xe + w : xe - w, 0);
        gr.addColorStop(0, 'rgba(255,122,61,.55)'); gr.addColorStop(1, 'rgba(255,122,61,.05)');
        g.fillStyle = gr; g.fillRect(f.side > 0 ? x : xe - w, this.py(f.z0), w, (f.z1 - f.z0) * s);
        if (on) { g.strokeStyle = outline; g.strokeRect(f.side > 0 ? x : xe - w, this.py(f.z0), w, (f.z1 - f.z0) * s); }
        this.label('BERM', this.px(f.side * (d.pisteW - 3)), this.py((f.z0 + f.z1) / 2));
        break;
      }
      case 'fork': {
        g.strokeStyle = on ? outline : 'rgba(27,36,64,.35)'; g.setLineDash([6, 6]);
        g.strokeRect(this.px(d.pisteW), this.py(o.z0), d.pisteW * 2 * s, (o.z1 - o.z0) * s); g.setLineDash([]);
        this.label('FORK', this.cx, this.py(o.z0) + 10);
        break;
      }
      case 'snowcat': case 'boulder': {
        const m = it.ref as MoverDef, za = m.z0, zb = m.kind === 'boulder' ? m.z1 ?? m.z0 : m.z0;
        g.strokeStyle = m.kind === 'snowcat' ? '#e0a400' : '#5b6b84'; g.lineWidth = on ? 3 : 2; g.setLineDash([7, 5]);
        g.beginPath(); g.moveTo(this.px(m.lx0), this.py(za)); g.lineTo(this.px(m.lx1), this.py(zb)); g.stroke(); g.setLineDash([]);
        if (m.kind === 'snowcat') {
          const x = this.px((m.lx0 + m.lx1) / 2), y = this.py(za);
          g.fillStyle = '#ffc23d'; g.fillRect(x - 2.8 * s, y - 2 * s, 5.6 * s, 4 * s); g.strokeStyle = outline; g.lineWidth = on ? 3 : 1.5; g.strokeRect(x - 2.8 * s, y - 2 * s, 5.6 * s, 4 * s);
        } else {
          g.fillStyle = '#fff'; g.strokeStyle = outline; g.beginPath(); g.arc(this.px(m.lx0), this.py(za), 2.3 * s, 0, Math.PI * 2); g.fill(); g.stroke();
        }
        break;
      }
      case 'coins': {
        const c = it.ref as PickupSpec;
        g.fillStyle = '#ffc23d'; g.strokeStyle = '#b07800'; g.lineWidth = 1.5;
        const dot = (lx: number, z: number) => { g.beginPath(); g.arc(this.px(lx), this.py(z), Math.max(3, 0.7 * s), 0, Math.PI * 2); g.fill(); g.stroke(); };
        if (c.kind === 'line') for (let i = 0; i < c.n; i++) { const t = c.n > 1 ? i / (c.n - 1) : 0; dot(c.lx0 + (c.lx1 - c.lx0) * t, c.z0 + (c.z1 - c.z0) * t); }
        else if (c.kind === 'arc') for (let i = 0; i < c.n; i++) dot(c.lx, c.z0 + (c.z1 - c.z0) * (c.n > 1 ? i / (c.n - 1) : 0));
        else if (c.kind === 'point') dot(c.lx, c.z);
        break;
      }
      case 'zone': {
        const zz = it.ref as ZoneDef, y = this.py(zz.z);
        g.strokeStyle = on ? outline : 'rgba(27,36,64,.6)'; g.lineWidth = on ? 3 : 1.5; g.setLineDash([3, 4]);
        g.beginPath(); g.moveTo(0, y); g.lineTo(this.W - MINI, y); g.stroke(); g.setLineDash([]);
        const tag = `${zz.whiteout ? '🌫 ' : ''}${zz.avalanche ? '🏔 ' : ''}${zz.name}`;
        g.font = '400 13px Anton, Impact, sans-serif'; g.textAlign = 'right';
        const tw = g.measureText(tag).width + 12, x = this.px(-(d.pisteW + 8)) + 8;
        g.fillStyle = on ? '#2f6fe4' : '#1b2440'; g.fillRect(x - tw, y - 9, tw, 18);
        g.fillStyle = '#fff'; g.fillText(tag, x - 6, y + 1);
        break;
      }
      case 'secret': {
        g.font = `${Math.max(16, 3 * s)}px system-ui`; g.textAlign = 'center';
        g.fillText('🥽', this.px(o.lx), this.py(o.z));
        break;
      }
    }
    g.restore();
  }

  private label(t: string, x: number, y: number): void {
    const g = this.ctx;
    g.font = '400 12px Anton, Impact, sans-serif'; g.textAlign = 'center'; g.fillStyle = 'rgba(27,36,64,.65)'; g.fillText(t, x, y);
  }

  /** The whole run on the right edge, with its real bends, and the part on screen. */
  private drawMini(): void {
    const g = this.ctx, d = this.def!, x0 = this.W - MINI, span = d.length + 160, k = (this.H - 16) / span;
    g.fillStyle = '#1b2440'; g.fillRect(x0, 0, MINI, this.H);
    const amp = d.center.reduce((a, c) => a + Math.abs(c[0]), 0) || 1, sx = (MINI / 2 - 6) / Math.max(amp, 25);
    const cxz = (z: number) => d.center.reduce((a, [am, f, p]) => a + am * Math.sin(z * f + p), 0);
    g.strokeStyle = '#fff'; g.lineWidth = 3; g.beginPath();
    for (let z = -80; z <= d.length + 80; z += 10) {
      const x = x0 + MINI / 2 - cxz(z) * sx, y = 8 + (z + 80) * k;
      if (z === -80) g.moveTo(x, y); else g.lineTo(x, y);
    }
    g.stroke();
    g.fillStyle = 'rgba(255,194,61,.35)'; g.strokeStyle = '#ffc23d'; g.lineWidth = 2;
    const ya = 8 + (this.zTop + 80) * k, yb = 8 + (this.zAt(this.H) + 80) * k;
    g.fillRect(x0 + 2, ya, MINI - 4, Math.max(4, yb - ya)); g.strokeRect(x0 + 2, ya, MINI - 4, Math.max(4, yb - ya));
    g.fillStyle = '#e8473c'; g.fillRect(x0 + 4, 8 + (d.length + 80) * k - 1, MINI - 8, 3);
  }

  // ---------- Property sheet ----------
  private fields(it: Item): Field[] {
    const o = it.ref as Record<string, unknown>;
    const n = (label: string, key: string, min: number, max: number, step: number, dflt: number, unit = ''): Field =>
      ({ t: 'num', label, min, max, step, unit, get: () => (typeof o[key] === 'number' ? o[key] as number : dflt), set: v => { o[key] = v; } });
    const t3 = (label: string, i: number, min: number, max: number, step: number, unit = ''): Field =>
      ({ t: 'num', label, min, max, step, unit, get: () => (it.ref as number[])[i], set: v => { (it.ref as number[])[i] = v; } });
    const len = (min: number, max: number): Field => ({ t: 'num', label: 'Length', min, max, step: 5, unit: 'm', get: () => (o.z1 as number) - (o.z0 as number), set: v => { o.z1 = (o.z0 as number) + v; } });
    const sideSeg = (key: string): Field => ({ t: 'seg', label: 'Side', opts: [['1', 'Left'], ['-1', 'Right']], get: () => String(o[key]), set: v => { o[key] = Number(v); } });
    switch (it.kind) {
      case 'kicker': return [n('Height', 'h', 0.8, 4.5, 0.1, 2, 'm'), n('Width', 'hw', 1.5, 6, 0.1, 3.6, 'm')];
      case 'rail': return [
        { t: 'seg', label: 'Type', opts: [['rail', 'Rail'], ['box', 'Box'], ['log', 'Log']], get: () => String(o.kind), set: v => { o.kind = v; } },
        n('Length', 'len', 4, 40, 1, 14, 'm'), n('Height', 'h', 0.2, 1.5, 0.05, 0.6, 'm')];
      case 'boost': return [n('Width', 'w', 2, 8, 0.5, 4, 'm')];
      case 'rock': return [t3('Size', 2, 0.6, 5, 0.1, 'm')];
      case 'trees': return [t3('Trees', 2, 1, 16, 1)];
      case 'ice': return [n('Width', 'r', 3, 25, 0.5, 8, 'm'), n('Length', 'rz', 4, 80, 1, 24, 'm')];
      case 'rollers': return [len(20, 300), n('Spacing', 'spacing', 8, 30, 1, 16, 'm'), n('Height', 'amp', 0.3, 2.5, 0.1, 1.2, 'm'), n('Half width', 'halfW', 6, 40, 1, 18, 'm')];
      case 'berm': return [len(30, 300), sideSeg('side'), n('Height', 'h', 1, 6, 0.1, 3.5, 'm'), n('Width', 'w', 4, 16, 0.5, 9, 'm')];
      case 'fork': return [len(140, 450), n('Split', 'split', 12, 28, 1, 18, 'm'),
        { t: 'seg', label: 'Chute', opts: [['1', 'Left'], ['-1', 'Right']], get: () => String(o.chute), set: v => { o.chute = Number(v); } },
        { t: 'seg', label: 'Prize', opts: [['gate', '×2 gate'], ['chest', 'Chest'], ['', 'None']], get: () => String(o.prize ?? ''), set: v => { o.prize = v || undefined; } }];
      case 'snowcat': return [n('Lap time', 'period', 6, 40, 0.5, 22, 's'), n('Phase', 'phase', 0, 1, 0.05, 0)];
      case 'boulder': return [n('Every', 'period', 3, 20, 0.5, 7, 's'), n('Phase', 'phase', 0, 1, 0.05, 0)];
      case 'coins': {
        const c = it.ref as PickupSpec;
        if (c.kind === 'point') return [n('Height', 'h', 0, 4, 0.1, 0, 'm')];
        if (c.kind === 'arc') return [n('Coins', 'n', 2, 20, 1, 5), n('Arc height', 'peak', 1, 8, 0.5, 4, 'm')];
        return [n('Coins', 'n', 2, 30, 1, 6), n('Height', 'h', 0, 4, 0.1, 0, 'm')];
      }
      case 'zone': return [
        { t: 'text', label: 'Name', get: () => String(o.name ?? ''), set: v => { o.name = v.slice(0, 28) || 'Zone'; } },
        { t: 'bool', label: 'Whiteout', get: () => o.whiteout === true, set: v => { o.whiteout = v || undefined; } },
        { t: 'bool', label: 'Avalanche', get: () => !!o.avalanche, set: v => { o.avalanche = v ? { pace: 0.97, head: 70 } : undefined; } },
        n('Trees', 'trees', 0, 2.5, 0.1, 1, '×')];
      case 'secret': return [];
    }
  }

  private renderSheet(): void {
    const it = this.items.find(i => i.ref === this.sel), sh = this.sheet;
    sh.classList.toggle('hidden', !it);
    $('edHint').classList.toggle('hidden', !!it);
    if (!it) { sh.innerHTML = ''; return; }
    const h = it.handles[0], fs = this.fields(it);
    const row = (f: Field, i: number) => {
      if (f.t === 'num') return `<div class="edRow"><label>${f.label}</label><input type="range" data-f="${i}" min="${f.min}" max="${f.max}" step="${f.step}" value="${f.get()}" /><output>${fmtNum(f.get(), f.step)}${f.unit ?? ''}</output></div>`;
      if (f.t === 'seg') return `<div class="edRow"><label>${f.label}</label><span class="seg">${f.opts.map(([v, l]) => `<button data-f="${i}" data-v="${v}" class="${f.get() === v ? 'on' : ''}">${l}</button>`).join('')}</span></div>`;
      if (f.t === 'text') return `<div class="edRow"><label>${f.label}</label><input type="text" data-f="${i}" value="${esc(f.get())}" maxlength="28" /></div>`;
      return `<div class="edRow"><label>${f.label}</label><span class="seg"><button data-f="${i}" data-v="1" class="${f.get() ? 'on' : ''}">On</button><button data-f="${i}" data-v="0" class="${f.get() ? '' : 'on'}">Off</button></span></div>`;
    };
    sh.innerHTML = `<div class="edSheetHead"><b>${NAMES[it.kind]}</b><span>${it.kind === 'zone' ? '' : `${h.lx >= 0 ? 'L' : 'R'} ${Math.abs(h.lx).toFixed(1)} m · `}${Math.round(h.z)} m down</span>
      <button class="x" data-a="close" aria-label="Close">✕</button></div>
      ${fs.map(row).join('')}
      <div class="edSheetFoot">${it.kind !== 'secret' && it.kind !== 'zone' ? '<button class="btn small" data-a="dup">Duplicate</button>' : ''}${it.kind !== 'secret' ? '<button class="btn small danger" data-a="del">Delete</button>' : '<small>Hidden golden goggles for free ride. Drag them somewhere sneaky.</small>'}</div>`;
    sh.querySelectorAll<HTMLInputElement>('input[type=range]').forEach(inp => {
      const f = fs[Number(inp.dataset.f)] as Extract<Field, { t: 'num' }>;
      let snapped = false;
      inp.oninput = () => {
        if (!snapped) { this.snapshot(); snapped = true; }
        f.set(Number(inp.value));
        inp.nextElementSibling!.textContent = `${fmtNum(f.get(), f.step)}${f.unit ?? ''}`;
        this.build(); this.redraw();
      };
      inp.onchange = () => { snapped = false; this.refresh(); };
    });
    sh.querySelectorAll<HTMLInputElement>('input[type=text]').forEach(inp => {
      const f = fs[Number(inp.dataset.f)] as Extract<Field, { t: 'text' }>;
      inp.onchange = () => { this.snapshot(); f.set(inp.value); this.refresh(); };
    });
    sh.querySelectorAll<HTMLElement>('.seg button').forEach(b => {
      b.onclick = () => {
        const f = fs[Number(b.dataset.f)];
        this.host.click(); this.snapshot();
        if (f.t === 'bool') f.set(b.dataset.v === '1'); else if (f.t === 'seg') f.set(b.dataset.v!);
        this.refresh();
      };
    });
    sh.querySelector<HTMLElement>('[data-a=close]')!.onclick = () => { this.host.click(); this.select(null); };
    const del = sh.querySelector<HTMLElement>('[data-a=del]'), dup = sh.querySelector<HTMLElement>('[data-a=dup]');
    if (del) del.onclick = () => { this.host.click(); this.remove(); };
    if (dup) dup.onclick = () => { this.host.click(); this.duplicate(); };
  }

  // ---------- Panels: course settings, events, test, import/export ----------
  private openPanel(title: string, body: string, foot: { label: string; primary?: boolean; fn: () => void }[]): void {
    $('edPTitle').textContent = title;
    $('edPBody').innerHTML = body;
    const f = $('edPFoot');
    f.innerHTML = '';
    for (const b of foot) {
      const el = document.createElement('button');
      el.className = 'btn' + (b.primary ? ' primary' : '');
      el.innerHTML = b.label;
      el.onclick = () => { this.host.click(); b.fn(); };
      f.appendChild(el);
    }
    this.panel.classList.remove('hidden');
    $('edPBody').scrollTop = 0;
  }

  private closePanel(): void { this.panel.classList.add('hidden'); }

  private openCourse(): void {
    const d = this.def!, custom = isCustomId(d.id), edited = !custom && levels.isEdited(d.id);
    const slider = (key: string, label: string, min: number, max: number, step: number, v: number, unit = '') =>
      `<div class="edRow"><label>${label}</label><input type="range" data-k="${key}" min="${min}" max="${max}" step="${step}" value="${v}" /><output>${fmtNum(v, step)}${unit}</output></div>`;
    const evRows = d.events.map((e, i) => `<div class="edEv"><span class="ico">${KIND_ICON[e.kind]}</span><input type="text" data-ev="${i}" value="${esc(e.name)}" maxlength="32" />
      <small>${KIND_LABEL[e.kind]} · ${e.stars.map(t => fmtTarget(e, t)).join(' / ')}</small><button class="x" data-del="${i}" aria-label="Remove event">✕</button></div>`).join('');
    const kinds: EventKind[] = ['race', 'rivals', 'power', 'trick', 'slalom', 'avalanche'];
    const body = `
      <div class="edRow"><label>Name</label><input type="text" data-t="name" value="${esc(d.name)}" maxlength="40" /></div>
      <div class="edRow"><label>Tagline</label><input type="text" data-t="tagline" value="${esc(d.tagline)}" maxlength="90" /></div>
      <div class="edRow"><label>Sky</label><select data-t="theme">${THEME_KEYS.map(k => `<option value="${k}" ${THEMES[k as keyof typeof THEMES] === d.theme ? 'selected' : ''}>${esc(THEMES[k as keyof typeof THEMES].label)}</option>`).join('')}</select></div>
      <div class="edRow"><label>Grade</label><span class="seg swatch" data-k="marker">${MARKERS.map(([c, l]) => `<button data-v="${c}" class="${d.marker === c ? 'on' : ''}" title="${l}" aria-label="${l}"><i style="background:${hex(c)}"></i></button>`).join('')}</span></div>
      ${slider('length', 'Length', 400, 3000, 50, d.length, ' m')}
      ${slider('pisteW', 'Piste width', 12, 40, 1, d.pisteW, ' m')}
      ${slider('steep', 'Steepness', 0.5, 1.8, 0.05, this.shape.steep, '×')}
      ${slider('twist', 'Twistiness', 0, 2.5, 0.05, this.shape.twist, '×')}
      ${slider('bumps', 'Bumps', 0, 2, 0.05, d.bumps, ' m')}
      ${slider('trees', 'Forest', 0, 2.5, 0.05, d.trees.density, '×')}
      <h4>Events</h4>${evRows || '<p class="muted">No events yet: the level is free ride only.</p>'}
      <div class="edAdd">${kinds.map(k => `<button class="btn small" data-add="${k}">+ ${KIND_ICON[k]} ${KIND_LABEL[k]}</button>`).join('')}</div>
      <button class="btn small wide" data-a="stars">🎯 Auto-set star targets (bots test-ride it)</button>
      <p class="muted" id="edMsg"></p>
      <h4>Level</h4>
      <div class="edAdd">
        <button class="btn small" data-a="export">Export JSON</button><button class="btn small" data-a="import">Import JSON</button>
        <button class="btn small" data-a="copy">Copy as new level</button>
        ${edited ? '<button class="btn small danger" data-a="reset">Reset to original</button>' : ''}
        ${custom ? '<button class="btn small danger" data-a="delete">Delete level</button>' : ''}
      </div>`;
    this.openPanel('Course', body, [{ label: 'Done', primary: true, fn: () => { this.closePanel(); this.refresh(); } }]);
    const P = $('edPBody');
    P.querySelectorAll<HTMLInputElement | HTMLSelectElement>('[data-t]').forEach(inp => {
      inp.onchange = () => {
        this.snapshot();
        const k = inp.dataset.t!;
        if (k === 'theme') d.theme = THEMES[inp.value as keyof typeof THEMES] ?? d.theme;
        else if (k === 'name') d.name = inp.value.slice(0, 40) || 'Untitled';
        else if (k === 'tagline') d.tagline = inp.value.slice(0, 90);
        this.refresh();
      };
    });
    P.querySelectorAll<HTMLElement>('.seg[data-k=marker] button').forEach(b => {
      b.onclick = () => {
        this.host.click(); this.snapshot(); d.marker = Number(b.dataset.v);
        P.querySelectorAll('.seg[data-k=marker] button').forEach(x => x.classList.toggle('on', x === b)); this.refresh();
      };
    });
    P.querySelectorAll<HTMLInputElement>('input[type=range]').forEach(inp => {
      let snapped = false;
      inp.oninput = () => {
        if (!snapped) { this.snapshot(); snapped = true; }
        const v = Number(inp.value), k = inp.dataset.k!;
        if (k === 'length') this.setLength(v);
        else if (k === 'pisteW') d.pisteW = v;
        else if (k === 'steep') { this.shape.steep = v; d.slopes = this.shape.slopes.map(([z, g]) => [z, g < 0.08 ? g : Math.min(0.85, g * v)]); }
        else if (k === 'twist') { this.shape.twist = v; d.center = this.shape.center.map(([a, f, p]) => [a * v, f, p]); }
        else if (k === 'bumps') d.bumps = v;
        else if (k === 'trees') d.trees.density = v;
        const step = Number(inp.step);
        inp.nextElementSibling!.textContent = `${fmtNum(v, step)}${k === 'length' || k === 'pisteW' || k === 'bumps' ? ' m' : '×'}`;
        this.build(); this.redraw();
      };
      inp.onchange = () => { snapped = false; this.refresh(); };
    });
    P.querySelectorAll<HTMLInputElement>('[data-ev]').forEach(inp => {
      inp.onchange = () => { this.snapshot(); d.events[Number(inp.dataset.ev)].name = inp.value.slice(0, 32) || 'Event'; this.refresh(); };
    });
    P.querySelectorAll<HTMLElement>('[data-del]').forEach(b => {
      b.onclick = () => { this.host.click(); this.snapshot(); d.events.splice(Number(b.dataset.del), 1); this.openCourse(); };
    });
    P.querySelectorAll<HTMLElement>('[data-add]').forEach(b => {
      b.onclick = () => { this.host.click(); this.snapshot(); d.events.push(newEvent(d, b.dataset.add as EventKind)); this.openCourse(); };
    });
    const act: Record<string, () => void> = {
      stars: () => this.calibrate(),
      export: () => this.openExport(),
      import: () => this.openImport(),
      copy: () => { const c = levels.create(`${d.name} copy`, d); this.edit(c, true); this.toast('Copied: save to keep it'); },
      reset: () => {
        const b = levels.builtIn(d.id)!;
        levels.reset(d.id); this.edit(b); this.toast('Back to the original');
      },
      delete: () => {
        const btn = P.querySelector<HTMLElement>('[data-a=delete]')!;
        if (!btn.dataset.armed) { btn.dataset.armed = '1'; btn.textContent = 'Tap again to delete'; return; }
        levels.remove(d.id); this.dirty = false; this.closePanel(); this.host.closeEditor();
      },
    };
    P.querySelectorAll<HTMLElement>('[data-a]').forEach(b => { b.onclick = () => { this.host.click(); act[b.dataset.a!]?.(); }; });
  }

  /** Change the run's length, carrying the finish area (pad, run-out, arch, crowd) along with it. */
  private setLength(L: number): void {
    const d = this.def!, old = d.length, dl = L - old;
    if (!dl) return;
    const tail = (z: number) => z > old - 45;
    for (const f of d.features) if (f.kind === 'pad' && tail(f.z)) f.z += dl;
    for (const s of d.slopes) if (tail(s[0])) s[0] += dl;
    for (const s of this.shape.slopes) if (tail(s[0])) s[0] += dl;
    for (const p of d.props) {
      const q = p as Record<string, unknown>;
      if (typeof q.z === 'number' && tail(q.z)) q.z += dl;
      if (typeof q.z0 === 'number' && tail(q.z0)) { q.z0 += dl; if (typeof q.z1 === 'number') q.z1 += dl; }
    }
    d.length = L;
  }

  private calibrate(): void {
    const d = this.def!, msg = $('edMsg');
    if (!d.events.length) { msg.textContent = 'Add an event first.'; return; }
    msg.textContent = 'Bots are test-riding your level…';
    setTimeout(() => {
      try {
        const w = new World(normalize(toJSON(d), d));
        for (const e of d.events) e.stars = suggestStars(w, e);
        this.snapshot();
        this.openCourse();
        $('edMsg').textContent = 'Star targets set from the bots\' runs.';
      } catch (err) {
        msg.textContent = `Could not test-ride it: ${(err as Error).message}`;
      }
    }, 60);
  }

  private openExport(): void {
    const d = this.def!, text = JSON.stringify(toJSON(d));
    this.openPanel('Export level', `<p>Copy this and paste it into <b>Import</b> on another device.</p><textarea id="edJson" readonly>${esc(text)}</textarea><p class="muted" id="edMsg"></p>`, [
      { label: '‹ Back', fn: () => this.openCourse() },
      { label: 'Download', fn: () => {
        const a = document.createElement('a');
        a.href = URL.createObjectURL(new Blob([JSON.stringify(toJSON(d), null, 1)], { type: 'application/json' }));
        a.download = `${d.id}.json`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
      } },
      { label: 'Copy', primary: true, fn: () => {
        const ta = $<HTMLTextAreaElement>('edJson');
        ta.select();
        void navigator.clipboard?.writeText(text).then(() => { $('edMsg').textContent = 'Copied to the clipboard.'; }, () => { $('edMsg').textContent = 'Select the text and copy it.'; });
      } },
    ]);
  }

  openImport(): void {
    this.openPanel('Import level', '<p>Paste a level\'s JSON. It comes in as a new custom level.</p><textarea id="edJson" placeholder="{ &quot;id&quot;: … }"></textarea><p class="muted" id="edMsg"></p>', [
      { label: '‹ Back', fn: () => this.openCourse() },
      { label: 'Import', primary: true, fn: () => {
        try {
          const def = levels.importJSON($<HTMLTextAreaElement>('edJson').value);
          this.edit(def, true);
          this.toast(`Imported ${def.name}: save to keep it`);
        } catch (err) {
          $('edMsg').textContent = `That didn't work: ${(err as Error).message}`;
        }
      } },
    ]);
  }

  private openTest(): void {
    const d = this.def!;
    const evs = d.events.map(e => `<button class="ev" data-ev="${e.id}"><span class="ico">${KIND_ICON[e.kind]}</span><span><div class="nm">${esc(e.name)}</div><div class="sub">${KIND_LABEL[e.kind]}</div></span></button>`).join('');
    this.openPanel('Test ride', `<div class="edRow"><label>Rider</label><span class="seg" id="edWho"><button data-v="me" class="on">Me</button><button data-v="bot">🤖 Bot</button></span></div>
      <div class="list edTestList"><button class="ev free" data-ev=""><span class="ico">${KIND_ICON.freeride}</span><span><div class="nm">Free ride</div><div class="sub">No clock</div></span></button>${evs}</div>
      <p class="muted">Saves the level first. Back in the pause menu returns you here.</p>`, [{ label: '‹ Back', fn: () => this.closePanel() }]);
    let bot = false;
    $('edPBody').querySelectorAll<HTMLElement>('#edWho button').forEach(b => {
      b.onclick = () => { this.host.click(); bot = b.dataset.v === 'bot'; $('edPBody').querySelectorAll('#edWho button').forEach(x => x.classList.toggle('on', x === b)); };
    });
    $('edPBody').querySelectorAll<HTMLElement>('[data-ev]').forEach(b => {
      b.onclick = () => {
        this.host.click();
        this.store(); this.closePanel();
        this.host.test(d.id, b.dataset.ev || null, bot);
      };
    });
  }

  private toast(t: string): void {
    const el = $('edToast');
    el.textContent = t; el.classList.remove('show'); void el.offsetWidth; el.classList.add('show');
  }
}

function fmtNum(v: number, step: number): string {
  return step >= 1 ? String(Math.round(v)) : step >= 0.1 ? v.toFixed(1) : v.toFixed(2);
}
