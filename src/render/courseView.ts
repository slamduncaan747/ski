import * as THREE from 'three';
import { clamp, lerp, makeRng, smooth } from '../core/math';
import type { CourseDef, PropDef } from '../world/types';
import type { World } from '../world/world';
import { disposeTree, textSign, toon } from './materials';
import { mergeStatic } from './merge';
import { makePenguin, SkierRig } from './rig';

const WOOD = 0xb5693f, WOOD_D = 0x7a4430;
const JACKETS = [0xff6b5a, 0x3fb6a8, 0xffc23d, 0x7b6cff, 0xff8fc7, 0x2f6fe4];
const HATS = ['bobble', 'beanie', 'viking', 'cat', 'party', 'crown'];

export interface PenguinActor { g: THREE.Group; a: number; r: number; sp: number; cx: number; cz: number; flop: number; fa: number; id: number }

let snowTex: THREE.CanvasTexture | null = null;
function makeSnowTex(): THREE.CanvasTexture {
  const c = document.createElement('canvas'); c.width = c.height = 256;
  const g = c.getContext('2d')!, rnd = makeRng(7);
  g.fillStyle = '#fff'; g.fillRect(0, 0, 256, 256);
  // Groomer corduroy down the fall line, so speed and slope shape read at a glance.
  for (let x = 0; x < 256; x += 16) { g.fillStyle = 'rgba(100,118,165,.12)'; g.fillRect(x, 0, 5, 256); g.fillStyle = 'rgba(140,150,180,.05)'; g.fillRect(x + 5, 0, 2, 256); }
  for (let i = 0; i < 260; i++) { g.fillStyle = `rgba(110,125,210,${0.06 + rnd() * 0.08})`; g.beginPath(); g.ellipse(rnd() * 256, rnd() * 256, 3 + rnd() * 9, 1.5 + rnd() * 3, rnd() * 3, 0, 7); g.fill(); }
  for (let i = 0; i < 900; i++) { g.fillStyle = `rgba(${150 + rnd() * 60},${170 + rnd() * 50},230,${0.04 + rnd() * 0.05})`; g.beginPath(); g.ellipse(rnd() * 256, rnd() * 256, 2 + rnd() * 6, 1 + rnd() * 2, rnd() * 3, 0, 7); g.fill(); }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  return t;
}

/**
 * Builds and animates everything visible for one course. Owns its scene graph so switching
 * courses is a dispose() and a new CourseView.
 */
export class CourseView {
  readonly root = new THREE.Group();
  readonly world: World;
  readonly smokers: THREE.Vector3[] = [];
  readonly penguins: PenguinActor[] = [];
  private crowd: { rig: SkierRig; x: number; z: number; ph: number }[] = [];
  private chairs: { g: THREE.Group; ph: number }[] = [];
  private lift: { a: THREE.Vector3; b: THREE.Vector3; towers: { x: number; z: number; top: number }[] } | null = null;
  private clouds: { s: THREE.Sprite; sp: number }[] = [];
  private flags: THREE.Mesh[] = [];
  readonly goggles: THREE.Group;
  private glowMats: THREE.MeshToonMaterial[] = [];
  private rnd: () => number;

  constructor(world: World, scene: THREE.Scene) {
    this.world = world;
    this.rnd = makeRng(world.def.seed * 13 + 1);
    scene.add(this.root);
    this.buildTerrain();
    this.buildForest();
    this.buildBackdrop();
    this.buildFeatures();
    this.buildMarkers();
    for (const p of world.def.props) this.buildProp(p);
    this.goggles = this.buildGoggles();
    // Animated props keep their own meshes; everything else is baked into a few batched draws.
    for (const c of this.chairs) mergeStatic(c.g);
    for (const p of this.penguins) mergeStatic(p.g);
    this.flags.length = 0;
    const skip = new Set<THREE.Object3D>([this.goggles, ...this.chairs.map(c => c.g), ...this.penguins.map(p => p.g), ...this.crowd.map(c => c.rig.root)]);
    mergeStatic(this.root, skip);
  }

  get def(): CourseDef { return this.world.def; }
  private h(x: number, z: number): number { return this.world.heightAt(x, z); }
  private W(lx: number, z: number): [number, number] { return [this.world.cx(z) + lx, z]; }

  private mesh(geo: THREE.BufferGeometry, mat: THREE.Material | THREE.Material[], x: number, y: number, z: number, parent: THREE.Object3D = this.root): THREE.Mesh {
    const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = m.receiveShadow = true; parent.add(m); return m;
  }

  // ---------- Terrain ----------
  private buildTerrain(): void {
    const T = this.world.terrain, th = this.def.theme, d = this.def;
    snowTex ??= makeSnowTex();
    const mat = new THREE.MeshToonMaterial({ color: 0xffffff, vertexColors: true, map: snowTex });
    const C = (h: number) => new THREE.Color(h);
    const snowW = C(th.snowLit), snowB = C(th.snowShade), snowSun = C(th.snowWarm), rockA = C(th.rock[0]), rockB = C(th.rock[1]);
    const ice = C(0x8fd3f0), iceW = C(0xd8f3ff), c = new THREE.Color();
    const sun = new THREE.Vector3(...th.sunDir).normalize();
    const STEP = 2, cols = Math.floor((T.x1 - T.x0) / STEP) + 1;
    for (let zs = T.z0; zs < T.z1 - 1; zs += 100) {
      const rows = Math.floor(Math.min(100, T.z1 - 1 - zs) / STEP) + 1;
      const pos = new Float32Array(rows * cols * 3), col = new Float32Array(rows * cols * 3), uv = new Float32Array(rows * cols * 2);
      let pi = 0, ui = 0;
      for (let r = 0; r < rows; r++) for (let q = 0; q < cols; q++) {
        const x = T.x0 + q * STEP, z = zs + r * STEP, h = T.heightAt(x, z), lx = x - T.cx(z), alx = Math.abs(lx);
        const gx = (T.heightAt(x + 2, z) - T.heightAt(x - 2, z)) / 4, gz = (T.heightAt(x, z + 2) - T.heightAt(x, z - 2)) / 4, s = Math.hypot(gx, gz);
        pos[pi] = x; pos[pi + 1] = h; pos[pi + 2] = z;
        const groomed = alx < d.pisteW + 2 && s < 0.6;
        uv[ui++] = groomed ? x / 9 : 0.06; uv[ui++] = z / 9;
        const nl = Math.hypot(gx, 1, gz), ndl = (-gx * sun.x + sun.y - gz * sun.z) / nl;
        const cav = (T.heightAt(x + 6, z) + T.heightAt(x - 6, z) + T.heightAt(x, z + 6) + T.heightAt(x, z - 6)) / 4 - h;
        c.copy(snowW).lerp(snowB, clamp(0.3 - ndl * 0.42 + cav * 0.07 + Math.sin(x * 0.05) * Math.sin(z * 0.04) * 0.05, 0, 0.7));
        c.lerp(snowSun, clamp((ndl - 0.62) * 1.8, 0, 0.45));
        // Piste edge: a soft blue band makes the run's boundary readable at speed.
        const edge = smooth((alx - d.pisteW + 1) / 3) * (1 - smooth((alx - d.pisteW - 5) / 6));
        c.lerp(snowB, edge * 0.28 + smooth((alx - d.pisteW) / 30) * 0.12);
        if (s > 0.8) {
          const band = 0.5 + 0.5 * Math.sin(h * 0.07 + Math.sin(x * 0.021 + z * 0.008) * 1.6);
          const rk = smooth((s - 0.8) / 0.5) * clamp(0.35 + 0.65 * Math.abs(Math.sin(x * 0.031 + z * 0.017) * Math.sin(z * 0.023 - h * 0.05)), 0, 1);
          c.lerp(band > 0.5 ? rockB : rockA, rk * 0.85);
        }
        if (T.onLake(x, z)) c.copy(ice).lerp(iceW, 0.5 + 0.5 * Math.sin(x * 0.3 + z * 0.11) * Math.sin(z * 0.23));
        col[pi] = c.r; col[pi + 1] = c.g; col[pi + 2] = c.b;
        pi += 3;
      }
      const idx: number[] = [];
      for (let r = 0; r < rows - 1; r++) for (let q = 0; q < cols - 1; q++) { const a = q + r * cols, b = a + 1, dd = a + cols, e = dd + 1; idx.push(a, dd, b, b, dd, e); }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      g.setAttribute('color', new THREE.BufferAttribute(col, 3));
      g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
      g.setIndex(idx); g.computeVertexNormals(); g.computeBoundingSphere();
      const m = new THREE.Mesh(g, mat); m.receiveShadow = true; m.userData.noMerge = true; this.root.add(m);
    }
  }

  // ---------- Forest ----------
  private spruceGeo(): THREE.BufferGeometry {
    const th = this.def.theme, P: number[] = [], Cc: number[] = [];
    const green = new THREE.Color(th.pine[0]), dark = new THREE.Color(th.pine[1]), snow = new THREE.Color(0xf2f5fb), c = new THREE.Color();
    const tiers = 7, seg = 11;
    for (let t = 0; t < tiers; t++) {
      const f = t / (tiers - 1), r = 0.5 * (1 - f * 0.82), h = 0.3 - f * 0.06, y0 = 0.14 + f * 0.72;
      const g = new THREE.ConeGeometry(r, h, seg, 1, true).toNonIndexed(), p = g.attributes.position;
      for (let i = 0; i < p.count; i++) {
        let x = p.getX(i), y = p.getY(i), z = p.getZ(i);
        const a = Math.atan2(z, x), rim = y < 0;
        if (rim) { const j = 0.78 + 0.22 * ((((Math.round(a / ((Math.PI * 2) / seg)) % 2) + 2) % 2)) + Math.sin(a * 3 + t) * 0.06; x *= j; z *= j; y -= 0.05 * j; }
        P.push(x, y + y0, z);
        const up = (y + h / 2) / h, sn = clamp((up - 0.35 + Math.sin(a * 5 + t * 2) * 0.18) * 2.4, 0, 1) * (t > 0 ? 0.9 : 0.7);
        c.copy(dark).lerp(green, up * 0.9).lerp(snow, sn); Cc.push(c.r, c.g, c.b);
      }
      g.dispose();
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(Cc, 3));
    geo.computeVertexNormals();
    return geo;
  }

  private buildForest(): void {
    const W = this.world, BAND = 140, tmp = new THREE.Object3D(), rnd = makeRng(this.def.seed + 99);
    const coneGeo = this.spruceGeo(), trunkGeo = new THREE.CylinderGeometry(0.5, 0.6, 1, 6), rockGeo = new THREE.DodecahedronGeometry(1, 1);
    const coneMat = toon(0xffffff, { vertexColors: true, side: THREE.DoubleSide }), plain = toon(0xffffff, {}, true);
    const bands = new Map<number, typeof W.trees>();
    for (const t of W.trees) { const k = Math.floor(t.z / BAND); let l = bands.get(k); if (!l) bands.set(k, l = []); l.push(t); }
    const tints = [0xffffff, 0xf0f4ee, 0xe2ebe4, 0xf6f2ea, 0xdfe6e8].map(c => new THREE.Color(c)), larch = new THREE.Color(0xd8c7a0), bark = new THREE.Color(0x4a3527);
    for (const list of bands.values()) {
      const cones = new THREE.InstancedMesh(coneGeo, coneMat, list.length), trunks = new THREE.InstancedMesh(trunkGeo, plain, list.length);
      list.forEach((t, i) => {
        const ht = (9 + rnd() * 4) * t.s, wd = ht * (0.42 + rnd() * 0.1);
        tmp.position.set(t.x, t.y + 0.2 * t.s, t.z); tmp.scale.set(wd, ht, wd); tmp.rotation.set((rnd() - 0.5) * 0.04, rnd() * 6, (rnd() - 0.5) * 0.04); tmp.updateMatrix();
        cones.setMatrixAt(i, tmp.matrix); cones.setColorAt(i, t.larch ? larch : tints[Math.floor(rnd() * tints.length)]);
        tmp.position.set(t.x, t.y + t.s, t.z); tmp.scale.set(0.32 * t.s, 2 * t.s, 0.32 * t.s); tmp.rotation.set(0, 0, 0); tmp.updateMatrix();
        trunks.setMatrixAt(i, tmp.matrix); trunks.setColorAt(i, bark);
      });
      for (const im of [cones, trunks]) { im.castShadow = im.receiveShadow = true; im.computeBoundingSphere(); this.root.add(im); }
    }
    if (W.rocks.length) {
      const rocks = new THREE.InstancedMesh(rockGeo, plain, W.rocks.length * 2), rc = new THREE.Color(this.def.theme.rock[0]), sc = new THREE.Color(0xf4f6fa);
      W.rocks.forEach((r, i) => {
        tmp.position.set(r.x, r.y + r.s * 0.25, r.z); tmp.scale.set(r.s, r.s * 0.8, r.s * 1.1); tmp.rotation.set(0.2, r.ry, 0.1); tmp.updateMatrix();
        rocks.setMatrixAt(i * 2, tmp.matrix); rocks.setColorAt(i * 2, rc);
        tmp.position.y = r.y + r.s * 0.62; tmp.scale.set(r.s * 0.85, r.s * 0.45, r.s * 0.95); tmp.updateMatrix();
        rocks.setMatrixAt(i * 2 + 1, tmp.matrix); rocks.setColorAt(i * 2 + 1, sc);
      });
      rocks.castShadow = rocks.receiveShadow = true; rocks.computeBoundingSphere(); this.root.add(rocks);
    }
  }

  // ---------- Backdrop: towering peaks and painted clouds ----------
  private buildBackdrop(): void {
    const th = this.def.theme, rnd = this.rnd, T = this.world.terrain;
    const peakMat = toon(0xffffff, { vertexColors: true, fog: true }, true);
    const rockC = new THREE.Color(th.peaks[0]), rockD = new THREE.Color(th.peaks[1]), snowC = new THREE.Color(th.peaks[2]), cc = new THREE.Color();
    const peak = (rad: number, hgt: number, seed: number) => {
      const g = new THREE.ConeGeometry(rad, hgt, 40, 16, true), p = g.attributes.position, col: number[] = [];
      for (let i = 0; i < p.count; i++) {
        const x = p.getX(i), y = p.getY(i), z = p.getZ(i), a = Math.atan2(z, x), f = (y + hgt / 2) / hgt;
        const ridge = 1 + 0.28 * Math.abs(Math.sin(a * 3 + seed)) + 0.12 * Math.sin(a * 7 + seed * 2) + 0.06 * Math.sin(a * 17 + f * 9) - 0.18 * f * Math.sin(a * 2 + seed);
        const rr = ridge * (1 - f * 0.08); p.setX(i, x * rr); p.setZ(i, z * rr); p.setY(i, y + Math.sin(a * 5 + seed) * hgt * 0.03 * (1 - f));
        const gully = 0.5 + 0.5 * Math.sin(a * 11 + seed * 3), line = 0.42 + 0.12 * Math.sin(a * 4 + seed) + gully * 0.12;
        cc.copy(gully > 0.55 ? rockD : rockC).lerp(snowC, clamp((f - line) * 6, 0, 1) * (gully > 0.8 ? 0.55 : 1)); col.push(cc.r, cc.g, cc.b);
      }
      g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.computeVertexNormals();
      return g;
    };
    const mid = this.def.length / 2;
    for (let i = 0; i < 26; i++) {
      const a = (i / 26) * Math.PI * 2 + rnd() * 0.2, R = 1150 + rnd() * 1100, hgt = 560 + rnd() * 900, rad = 320 + rnd() * 320;
      const x = Math.cos(a) * R, z = mid + Math.sin(a) * R * 1.25, base = T.profAt(clamp(z, T.z0, T.z1)) - 240;
      const m = new THREE.Mesh(peak(rad * 1.3, hgt, rnd() * 10), peakMat); m.position.set(x, base + hgt / 2, z); m.rotation.y = rnd() * 3;
      this.root.add(m);
    }
    const cv = document.createElement('canvas'); cv.width = 512; cv.height = 256;
    const x2 = cv.getContext('2d')!;
    for (let k = 0; k < 26; k++) {
      const px = 70 + rnd() * 372, py = 120 + rnd() * 60 - Math.abs(px - 256) * 0.18, r = 40 + rnd() * 60, gr = x2.createRadialGradient(px, py, 0, px, py, r);
      gr.addColorStop(0, 'rgba(255,255,255,.9)'); gr.addColorStop(0.6, 'rgba(244,247,252,.55)'); gr.addColorStop(1, 'rgba(230,236,245,0)');
      x2.fillStyle = gr; x2.fillRect(0, 0, 512, 256);
    }
    x2.globalCompositeOperation = 'source-atop';
    const sh = x2.createLinearGradient(0, 80, 0, 230); sh.addColorStop(0, 'rgba(0,0,0,0)'); sh.addColorStop(1, 'rgba(160,172,198,.3)');
    x2.fillStyle = sh; x2.fillRect(0, 0, 512, 256);
    const ct = new THREE.CanvasTexture(cv); ct.colorSpace = THREE.SRGBColorSpace;
    const tint = new THREE.Color(th.skyHorizon).lerp(new THREE.Color(0xffffff), 0.6);
    for (let i = 0; i < 18; i++) {
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: ct, transparent: true, depthWrite: false, opacity: 0.55 + rnd() * 0.3, color: tint, fog: false }));
      const sz = 600 + rnd() * 700; s.scale.set(sz, sz * 0.42, 1);
      const a = rnd() * Math.PI * 2, R = 2500 + rnd() * 1200;
      s.position.set(Math.cos(a) * R, 700 + rnd() * 700, mid + Math.sin(a) * R); this.root.add(s); this.clouds.push({ s, sp: 2 + rnd() * 4 });
    }
  }

  // ---------- Kickers, rails ----------
  private buildFeatures(): void {
    const W = this.world;
    const side = toon(0xff7a3d), top = toon(0xfff4e6), lipM = toon(0xe8473c);
    for (const k of W.kickers) {
      const geo = new THREE.BoxGeometry(k.hw * 2, 1, k.len, 1, 1, 12), p = geo.attributes.position;
      for (let i = 0; i < p.count; i++) {
        const wx = k.x + p.getX(i), wz = k.z + p.getZ(i), t = (p.getZ(i) + k.len / 2) / k.len;
        p.setXYZ(i, wx, this.h(wx, wz) + (p.getY(i) > 0 ? k.h * Math.pow(t, 1.7) + 0.05 : -0.8), wz);
      }
      geo.computeVertexNormals();
      const m = new THREE.Mesh(geo, [side, side, top, side, side, side]); m.castShadow = m.receiveShadow = true; this.root.add(m);
      const lip = this.mesh(new THREE.BoxGeometry(k.hw * 2 + 0.2, 0.22, 0.5), lipM, k.x, this.h(k.x, k.z + k.len / 2 - 0.2) + k.h - 0.05, k.z + k.len / 2 - 0.2);
      lip.rotation.x = -Math.atan((k.h * 1.7) / k.len);
      for (const s of [-1, 1]) this.mesh(new THREE.ConeGeometry(0.35, 1, 8), side, k.x + s * (k.hw + 0.8), this.h(k.x + s * (k.hw + 0.8), k.z - k.len / 2 - 0.6) + 0.5, k.z - k.len / 2 - 0.6);
    }
    for (const r of W.rails) {
      const ya = r.y0 - (r.kind === 'box' ? 0.3 : r.kind === 'log' ? 0.42 : 0.15), yb = r.y1 - (r.kind === 'box' ? 0.3 : r.kind === 'log' ? 0.42 : 0.15);
      const geo = r.kind === 'log' ? new THREE.CylinderGeometry(0.42, 0.48, r.len, 8) : new THREE.BoxGeometry(r.kind === 'box' ? 1.4 : 0.32, r.kind === 'box' ? 0.5 : 0.22, r.len);
      const m = this.mesh(geo, toon(r.kind === 'box' ? 0x3fb6a8 : r.kind === 'log' ? 0x9a5a36 : 0xffc23d), r.x, (ya + yb) / 2 - (r.kind === 'box' ? 0.25 : 0), r.z);
      if (r.kind === 'log') m.rotation.x = Math.PI / 2 - Math.atan2(yb - ya, r.len); else m.rotation.x = -Math.atan2(yb - ya, r.len);
      if (r.kind !== 'log') for (const o of [-r.len * 0.38, r.len * 0.38]) this.mesh(new THREE.BoxGeometry(0.18, r.h, 0.18), toon(0x2b2f4a), r.x, this.h(r.x, r.z + o) + r.h / 2, r.z + o);
    }
  }

  private buildMarkers(): void {
    const d = this.def, T = this.world.terrain, list: [number, number][] = [];
    for (let z = 20; z < d.length - 20; z += 26) for (const s of [-1, 1]) {
      const x = T.cx(z) + s * (d.pisteW + 3);
      if (this.world.near(x, z, 1.5).length) continue;
      list.push([x, z]);
    }
    const pole = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.07, 0.07, 1.8, 5), toon(d.marker), list.length);
    const tip = new THREE.InstancedMesh(new THREE.BoxGeometry(0.17, 0.35, 0.17), toon(0xff7a3d), list.length);
    const tmp = new THREE.Object3D();
    list.forEach(([x, z], i) => {
      const y = this.h(x, z);
      tmp.position.set(x, y + 0.9, z); tmp.updateMatrix(); pole.setMatrixAt(i, tmp.matrix);
      tmp.position.set(x, y + 1.85, z); tmp.updateMatrix(); tip.setMatrixAt(i, tmp.matrix);
    });
    for (const im of [pole, tip]) { im.castShadow = true; im.computeBoundingSphere(); this.root.add(im); }
  }

  // ---------- Props ----------
  private hut(x: number, z: number, s: number, ry: number, roofCol: number, sign?: string): void {
    const g = new THREE.Group(), y = this.h(x, z); g.position.set(x, y, z); g.rotation.y = ry; this.root.add(g);
    const glow = this.def.theme.glow;
    const wood = toon(WOOD), dark = toon(WOOD_D), snowM = toon(0xfffaf3), roofM = toon(roofCol);
    const win = toon(0xffd27a, { emissive: 0xffb347, emissiveIntensity: 0.5 + glow * 0.8 }, true);
    this.mesh(new THREE.BoxGeometry(6 * s, 4 * s, 5 * s), wood, 0, 2 * s, 0, g);
    for (const [px, pz] of [[-3, -2.5], [3, -2.5], [-3, 2.5], [3, 2.5]]) this.mesh(new THREE.BoxGeometry(0.45 * s, 4.2 * s, 0.45 * s), dark, px * s, 2.1 * s, pz * s, g);
    for (const sd of [-1, 1]) {
      const r = this.mesh(new THREE.BoxGeometry(4.1 * s, 0.35 * s, 6.4 * s), roofM, sd * 1.6 * s, 5 * s, 0, g); r.rotation.z = -sd * 0.62;
      const sn = this.mesh(new THREE.BoxGeometry(4.2 * s, 0.5 * s, 6.6 * s), snowM, sd * 1.68 * s, 5.33 * s, 0, g); sn.rotation.z = -sd * 0.62;
    }
    for (const wx of [-1.6, 1.6]) { this.mesh(new THREE.BoxGeometry(1.1 * s, 1.1 * s, 0.12), win, wx * s, 2.2 * s, 2.52 * s, g); this.mesh(new THREE.BoxGeometry(1.4 * s, 0.14 * s, 0.3), dark, wx * s, 1.6 * s, 2.6 * s, g); }
    this.mesh(new THREE.BoxGeometry(1.2 * s, 2.3 * s, 0.14), dark, 0, 1.15 * s, -2.52 * s, g);
    const ch = this.mesh(new THREE.BoxGeometry(0.8 * s, 2.2 * s, 0.8 * s), toon(0x8d82a3), 1.6 * s, 6.2 * s, 1.2 * s, g);
    g.updateMatrixWorld(true);
    this.smokers.push(ch.getWorldPosition(new THREE.Vector3()).add(new THREE.Vector3(0, 1.2 * s, 0)));
    if (sign) { const t = textSign(sign, '#e8473c', 5 * s, 1.2 * s); t.position.set(0, 3.7 * s, 2.62 * s); g.add(t); }
    this.glowMats.push(win);
  }

  private buildProp(p: PropDef): void {
    const T = this.world.terrain, rnd = this.rnd;
    switch (p.kind) {
      case 'hut': this.hut(T.cx(p.z) + p.lx, p.z, p.s ?? 1, p.ry ?? 0, p.roof ?? 0x3d5a9e, p.sign); break;
      case 'bunting': {
        const z = p.z, span = p.span ?? 70, hh = p.h ?? 10, c = T.cx(z), xa = c - span / 2, xb = c + span / 2, ya = this.h(xa, z) + hh, yb = this.h(xb, z) + hh;
        const pts: THREE.Vector3[] = [];
        for (let i = 0; i <= 24; i++) { const t = i / 24; pts.push(new THREE.Vector3(lerp(xa, xb, t), lerp(ya, yb, t) - Math.sin(Math.PI * t) * 3, z)); }
        this.root.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineBasicMaterial({ color: 0x1b2440 })));
        const cols = [0xff6b5a, 0xffc23d, 0x3fb6a8, 0x7b6cff, 0xfffaf3], geo = new THREE.ConeGeometry(0.45, 1.1, 3);
        for (let i = 1; i < 24; i++) { const f = this.mesh(geo, toon(cols[i % 5]), pts[i].x, pts[i].y - 0.55, z); f.rotation.x = Math.PI; f.castShadow = false; f.userData.ph = i; this.flags.push(f); }
        for (const [x, y] of [[xa, ya], [xb, yb]]) this.mesh(new THREE.CylinderGeometry(0.16, 0.2, hh + 1, 6), toon(WOOD_D), x, y - hh / 2, z);
        break;
      }
      case 'lanterns': {
        const glow = this.def.theme.glow, lampM = toon(0xffd27a, { emissive: 0xffa53c, emissiveIntensity: 0.6 + glow * 1.2 }, true);
        this.glowMats.push(lampM);
        for (let z = p.z0; z <= p.z1; z += p.every) for (const s of [-1, 1]) {
          const x = T.cx(z) + s * p.lx;
          if (this.world.near(x, z, 1.2).length) continue;
          const y = this.h(x, z);
          this.mesh(new THREE.CylinderGeometry(0.1, 0.12, 2.6, 6), toon(0x2b2f4a), x, y + 1.3, z);
          this.mesh(new THREE.BoxGeometry(0.45, 0.55, 0.45), lampM, x, y + 2.75, z).castShadow = false;
        }
        break;
      }
      case 'sign': {
        const x = T.cx(p.z) + p.lx, y = this.h(x, p.z), w = p.w ?? 5, hh = p.h ?? 1;
        const sg = textSign(p.text, p.bg, w, hh, p.fg); sg.position.set(x, y + 2.4, p.z); sg.rotation.y = p.ry ?? 0; this.root.add(sg);
        for (const s of [-1, 1]) this.mesh(new THREE.CylinderGeometry(0.08, 0.08, 2.4, 5), toon(0x2b2f4a), x + Math.cos(p.ry ?? 0) * s * w * 0.4, y + 1.1, p.z - Math.sin(p.ry ?? 0) * s * w * 0.4);
        break;
      }
      case 'arch': {
        const c = T.cx(p.z), span = p.span ?? this.def.pisteW * 2 + 8, y = Math.max(this.h(c - span / 2, p.z), this.h(c + span / 2, p.z), this.h(c, p.z));
        const banner = textSign(p.text, p.color, Math.min(span * 0.5, 16), 2.4); banner.position.set(c, y + 8, p.z); this.root.add(banner);
        const beam = this.mesh(new THREE.BoxGeometry(span, 0.4, 0.4), toon(0x2b2f4a), c, y + 9.4, p.z); beam.castShadow = false;
        for (const s of [-1, 1]) { const x = c + s * span / 2, gy = this.h(x, p.z); this.mesh(new THREE.CylinderGeometry(0.3, 0.36, y + 9.6 - gy, 8), toon(0x2b2f4a), x, (y + 9.6 + gy) / 2, p.z); }
        break;
      }
      case 'bridge': {
        const c = T.cx(p.z) + p.lx, y = this.h(c - p.len / 2, p.z) + p.h;
        this.mesh(new THREE.BoxGeometry(p.len, 0.5, 4), toon(WOOD), c, y, p.z);
        for (const s of [-1, 1]) {
          this.mesh(new THREE.BoxGeometry(p.len, 0.2, 0.2), toon(WOOD_D), c, y + 1.2, p.z + s * 1.9);
          for (let i = 0; i <= 8; i++) this.mesh(new THREE.BoxGeometry(0.18, 1.2, 0.18), toon(WOOD_D), c - p.len / 2 + (i * p.len) / 8, y + 0.6, p.z + s * 1.9);
        }
        for (const px of [c - p.len / 2, c + p.len / 2]) { const gy = this.h(px, p.z); this.mesh(new THREE.BoxGeometry(0.8, y - gy, 0.8), toon(WOOD_D), px, (y + gy) / 2, p.z); }
        if (p.text) { const sg = textSign(p.text, '#ffc23d', 6, 1, '#1b2440'); sg.position.set(c, y + 2.4, p.z); this.root.add(sg); }
        break;
      }
      case 'snowman': {
        const x = T.cx(p.z) + p.lx, y = this.h(x, p.z), wM = toon(0xfffaf3);
        const ball = (r: number, yy: number) => this.mesh(new THREE.SphereGeometry(r, 14, 10), wM, x, y + yy, p.z);
        ball(1.1, 0.9); ball(0.8, 2.4); ball(0.55, 3.5);
        const nose = this.mesh(new THREE.ConeGeometry(0.1, 0.5, 6), toon(0xff8a3c), x, y + 3.5, p.z - 0.7); nose.rotation.x = -Math.PI / 2;
        this.mesh(new THREE.CylinderGeometry(0.4, 0.4, 0.6, 10), toon(0x1b2440), x, y + 4.2, p.z);
        this.mesh(new THREE.CylinderGeometry(0.6, 0.6, 0.08, 12), toon(0x1b2440), x, y + 3.9, p.z);
        const scarf = this.mesh(new THREE.TorusGeometry(0.55, 0.12, 6, 14), toon(0xe8473c), x, y + 3.0, p.z); scarf.rotation.x = Math.PI / 2;
        break;
      }
      case 'penguins': {
        const [cxp, czp] = this.W(p.lx, p.z);
        for (let i = 0; i < p.n; i++) {
          const g = makePenguin(), a = i * 2.1; this.root.add(g);
          this.penguins.push({ g, a, r: p.r * (0.45 + (i / p.n) * 0.55), sp: 0.25 + i * 0.06, cx: cxp, cz: czp, flop: 0, fa: 0, id: i });
        }
        break;
      }
      case 'crowd': {
        for (let i = 0; i < p.n; i++) {
          const rig = new SkierRig({ jacket: JACKETS[i % JACKETS.length], hat: HATS[i % HATS.length], ski: 0x3fb6a8 });
          const s = i % 2 ? 1 : -1, z = p.z0 + Math.floor(i / 2) * 5, x = T.cx(z) + s * (this.def.pisteW * 0.55 + (i % 3) * 1.5);
          rig.root.scale.setScalar(1.05); this.root.add(rig.root);
          rig.pose({ x, y: this.h(x, z), z, heading: s > 0 ? -Math.PI / 2 : Math.PI / 2, revert: 0, airPitch: 0, airSpin: 0, tumble: 0, crouch: 0.15, lean: 0, tuck: 0, grabType: null, grabBlend: 0, airborne: false, grinding: null, brake: false, slide: false, vx: 0, vz: 0, flowT: 0, push: 0 }, 1, (a, b) => this.h(a, b));
          mergeStatic(rig.root);
          this.crowd.push({ rig, x, z, ph: i * 0.7 + rnd() });
        }
        break;
      }
      case 'chairlift': {
        const L = this.world.lifts.find(l => Math.abs(l.b.z - p.z0) < 0.01 && Math.abs(l.a.z - p.z1) < 0.01)!;
        const a = new THREE.Vector3(L.a.x, 0, L.a.z), b = new THREE.Vector3(L.b.x, 0, L.b.z), towers = L.towers, len = Math.hypot(b.x - a.x, b.z - a.z);
        this.lift = { a, b, towers };
        const tm = toon(0x5d6b8f), dir = Math.atan2(b.x - a.x, b.z - a.z);
        for (const t of towers) {
          const y = this.h(t.x, t.z);
          this.mesh(new THREE.CylinderGeometry(0.35, 0.5, t.top - y, 8), tm, t.x, (y + t.top) / 2, t.z);
          const bar = this.mesh(new THREE.BoxGeometry(6.5, 0.4, 0.5), tm, t.x, t.top, t.z); bar.rotation.y = dir;
        }
        for (const off of [-2.6, 2.6]) {
          const pts: THREE.Vector3[] = [];
          for (let k = 0; k <= 120; k++) { const q = this.liftP(k / 120, off); pts.push(new THREE.Vector3(q[0], q[1], q[2])); }
          this.root.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineBasicMaterial({ color: 0x1b2440 })));
        }
        const cols = [0xff6b5a, 0xffc23d, 0x3fb6a8, 0x7b6cff, 0xff8fc7];
        const nChairs = Math.round(len / 36);
        for (let i = 0; i < nChairs; i++) {
          const g = new THREE.Group(), cm = toon(cols[i % 5]);
          this.mesh(new THREE.BoxGeometry(2, 0.25, 0.9), cm, 0, 0, 0, g); this.mesh(new THREE.BoxGeometry(2, 1, 0.18), cm, 0, 0.55, -0.42, g);
          this.mesh(new THREE.BoxGeometry(0.1, 2.2, 0.1), tm, 0, 1.2, -0.3, g);
          this.root.add(g); this.chairs.push({ g, ph: i / nChairs });
        }
        break;
      }
    }
  }

  private liftP(t: number, off: number): [number, number, number] {
    const L = this.lift!, n = L.towers.length - 1, f = t * n, i = Math.min(n - 1, Math.floor(f));
    const dir = Math.atan2(L.b.x - L.a.x, L.b.z - L.a.z);
    return [lerp(L.a.x, L.b.x, t) + Math.cos(dir) * off, lerp(L.towers[i].top, L.towers[i + 1].top, f - i), lerp(L.a.z, L.b.z, t) - Math.sin(dir) * off];
  }

  private buildGoggles(): THREE.Group {
    const [x, z] = this.W(this.def.secret.lx, this.def.secret.z), y = this.h(x, z), g = new THREE.Group();
    const lens = new THREE.Mesh(new THREE.TorusGeometry(0.6, 0.2, 8, 20), toon(0xffc23d, { emissive: 0xffa53c, emissiveIntensity: 0.8 }, true));
    lens.scale.set(1.5, 0.7, 1); g.add(lens);
    const strap = new THREE.Mesh(new THREE.TorusGeometry(1.0, 0.06, 6, 24), toon(0xe8473c)); strap.rotation.x = Math.PI / 2; strap.scale.set(1, 0.6, 1); g.add(strap);
    g.position.set(x, y + 1.6, z); this.root.add(g);
    // A ring of snowy boulders marks the hideout.
    const rockM = toon(0x8d82a3), snowM = toon(0xfffaf3), geo = new THREE.DodecahedronGeometry(1, 0);
    for (const r of this.world.secretRocks) {
      const ry = this.h(r.x, r.z);
      const m = this.mesh(geo, rockM, r.x, ry + r.s * 0.5, r.z); m.scale.set(r.s, r.s * 1.3, r.s); m.rotation.set(this.rnd(), this.rnd(), this.rnd());
      const c2 = this.mesh(geo, snowM, r.x, ry + r.s * 1.25, r.z); c2.scale.set(r.s * 0.8, r.s * 0.45, r.s * 0.8);
    }
    return g;
  }

  /** Per-frame animation of ambient props. */
  update(t: number, dt: number, focusZ: number, penguins?: readonly { x: number; z: number; flop: number; a: number; fa: number }[]): void {
    for (const c of this.clouds) { c.s.position.x += c.sp * dt; if (c.s.position.x > 3800) c.s.position.x = -3800; }
    if (this.lift) for (const c of this.chairs) {
      const u = (c.ph + t * 0.006) % 1, up = u < 0.5, s = up ? u * 2 : 2 - u * 2, [x, y, z] = this.liftP(s, up ? 2.6 : -2.6);
      c.g.position.set(x, y - 2.3, z); c.g.rotation.y = Math.atan2(this.lift.b.x - this.lift.a.x, this.lift.b.z - this.lift.a.z) + (up ? Math.PI : 0);
    }
    if (penguins) this.penguins.forEach((p, i) => {
      // Driven by the Run so knock-overs match the game logic.
      const q = penguins[i];
      if (!q) return;
      const hop = q.flop > 0 ? 0 : Math.abs(Math.sin(t * 7 + p.r)) * 0.12;
      p.g.position.set(q.x, this.h(q.x, q.z) + hop, q.z);
      p.g.rotation.set(q.flop > 0 ? (-Math.PI / 2) * Math.min(1, q.flop * 2) : 0, q.flop > 0 ? q.fa : q.a + Math.PI, q.flop > 0 ? 0 : Math.sin(t * 7 + p.r) * 0.12, 'YXZ');
    });
    else for (const p of this.penguins) {
      if (p.flop > 0) {
        p.flop -= dt; p.g.rotation.x = (-Math.PI / 2) * Math.min(1, p.flop);
        p.g.position.x += Math.sin(p.fa) * dt * 6 * p.flop; p.g.position.z += Math.cos(p.fa) * dt * 6 * p.flop;
        continue;
      }
      p.a += p.sp * dt; p.g.rotation.x = 0;
      const x = p.cx + Math.cos(p.a) * p.r, z = p.cz + Math.sin(p.a) * p.r;
      p.g.position.set(x, this.h(x, z) + Math.abs(Math.sin(t * 7 + p.r)) * 0.12, z);
      p.g.rotation.y = p.a + Math.PI; p.g.rotation.z = Math.sin(t * 7 + p.r) * 0.12;
    }
    for (const c of this.crowd) {
      const hype = Math.abs(focusZ - c.z) < 50 ? 1 : 0.3;
      c.rig.root.position.y = this.h(c.x, c.z) + Math.abs(Math.sin(t * (5 + hype * 3) + c.ph)) * 0.35 * hype;
    }
    for (const f of this.flags) f.rotation.z = Math.sin(t * 3 + f.userData.ph) * 0.15;
    if (this.goggles.visible) { this.goggles.rotation.y = t * 1.6; this.goggles.position.y = this.h(this.goggles.position.x, this.goggles.position.z) + 1.6 + Math.sin(t * 2) * 0.2; }
  }

  dispose(): void {
    this.root.removeFromParent();
    disposeTree(this.root);
  }
}
