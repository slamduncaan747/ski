import * as THREE from 'three';
import { clamp, fbm, lerp, makeRng, smooth } from '../core/math';
import type { CourseDef, PropDef } from '../world/types';
import type { World } from '../world/world';
import { biomeOf } from './biome';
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
  for (let i = 0; i < 260; i++) { g.fillStyle = `rgba(110,125,210,${0.08 + rnd() * 0.1})`; g.beginPath(); g.ellipse(rnd() * 256, rnd() * 256, 3 + rnd() * 9, 1.5 + rnd() * 3, rnd() * 3, 0, 7); g.fill(); }
  for (let i = 0; i < 900; i++) { g.fillStyle = `rgba(${150 + rnd() * 60},${170 + rnd() * 50},230,${0.05 + rnd() * 0.07})`; g.beginPath(); g.ellipse(rnd() * 256, rnd() * 256, 2 + rnd() * 6, 1 + rnd() * 2, rnd() * 3, 0, 7); g.fill(); }
  // Chatter across the corduroy and scattered ice crystals: detail that streams under you at speed (the
  // stripes alone run with you and hide how fast you are going).
  for (let i = 0; i < 240; i++) { g.fillStyle = `rgba(95,110,190,${0.07 + rnd() * 0.09})`; g.fillRect(rnd() * 256, rnd() * 256, 6 + rnd() * 16, 1 + rnd() * 1.5); }
  for (let i = 0; i < 160; i++) { g.fillStyle = `rgba(255,255,255,${0.5 + rnd() * 0.5})`; g.fillRect(rnd() * 256, rnd() * 256, 1.5, 1.5); }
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
  private trail: THREE.InstancedMesh | null = null;
  /** Forest bands: full trees near the camera, cheap silhouettes further out. */
  private lod: { z0: number; z1: number; reach: number; near: THREE.Object3D[]; far: THREE.Object3D; on: boolean }[] = [];
  private rnd: () => number;

  constructor(world: World, scene: THREE.Scene) {
    this.world = world;
    this.rnd = makeRng(world.def.seed * 13 + 1);
    scene.add(this.root);
    this.buildTerrain();
    this.buildValley();
    this.buildForest();
    this.buildBackdrop();
    this.buildFeatures();
    this.buildTunnels();
    this.buildCrevasses();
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
    const B = biomeOf(th.biome), bio = th.biome ?? 'snow', space = bio === 'space', floating = !!d.floating;
    // Lakes and ice patches in each world: frozen ponds, chocolate, obsidian glass, a dark tarn, starlight.
    const pond: Record<string, [number, number]> = { snow: [0x8fd3f0, 0xd8f3ff], ice: [0x8fd3f0, 0xd8f3ff], candy: [0x6b3a24, 0x9a5c38], lava: [0x1c1620, 0x4a3a5a], spooky: [0x2e2c4a, 0x5a5a8a], space: [0x2a1a6a, 0x8a6aff] };
    const ice = C(pond[bio][0]), iceW = C(pond[bio][1]), crevA = C(B.crev[0]), crevB = C(B.crev[1]), c = new THREE.Color();
    const slick = bio === 'candy' ? C(0xff9ad0) : bio === 'lava' ? C(0x2a2030) : ice;
    const sun = new THREE.Vector3(...th.sunDir).normalize();
    const STEP = 2, cols = Math.floor((T.lx1 - T.lx0) / STEP) + 1;
    for (let zs = T.z0; zs < T.z1 - 1; zs += 100) {
      const rows = Math.floor(Math.min(100, T.z1 - 1 - zs) / STEP) + 1;
      const pos = new Float32Array(rows * cols * 3), col = new Float32Array(rows * cols * 3), uv = new Float32Array(rows * cols * 2);
      const cut = floating ? new Uint8Array(rows * cols) : null, pdA = floating ? new Float32Array(rows * cols) : null;
      let pi = 0, ui = 0;
      for (let r = 0; r < rows; r++) for (let q = 0; q < cols; q++) {
        const z = zs + r * STEP, x = T.cx(z) + T.lx0 + q * STEP, h = T.heightAt(x, z), pd = T.pisteDist(x, z);
        const gx = (T.heightAt(x + 2, z) - T.heightAt(x - 2, z)) / 4, gz = (T.heightAt(x, z + 2) - T.heightAt(x, z - 2)) / 4, s = Math.hypot(gx, gz);
        pos[pi] = x; pos[pi + 1] = h; pos[pi + 2] = z;
        const groomed = pd < 2 && s < 0.6;
        uv[ui++] = groomed ? x / 9 : 0.06; uv[ui++] = z / 9;
        const nl = Math.hypot(gx, 1, gz), ndl = (-gx * sun.x + sun.y - gz * sun.z) / nl;
        const cav = (T.heightAt(x + 6, z) + T.heightAt(x - 6, z) + T.heightAt(x, z + 6) + T.heightAt(x, z - 6)) / 4 - h;
        c.copy(snowW).lerp(snowB, clamp(0.3 - ndl * 0.42 + cav * 0.07 + Math.sin(x * 0.05) * Math.sin(z * 0.04) * 0.05, 0, 0.7));
        c.lerp(snowSun, clamp((ndl - 0.62) * 1.8, 0, 0.45));
        // Piste edge: a soft blue band makes the run's boundary readable at speed.
        const edge = smooth((pd + 1) / 3) * (1 - smooth((pd - 5) / 6));
        c.lerp(snowB, edge * 0.28 + smooth(pd / 30) * 0.12);
        if (s > 0.8) {
          const band = 0.5 + 0.5 * Math.sin(h * 0.07 + Math.sin(x * 0.021 + z * 0.008) * 1.6);
          const rk = smooth((s - 0.8) / 0.5) * clamp(0.35 + 0.65 * Math.abs(Math.sin(x * 0.031 + z * 0.017) * Math.sin(z * 0.023 - h * 0.05)), 0, 1);
          c.lerp(band > 0.5 ? rockB : rockA, rk * 0.85);
        }
        const cv = T.crevasses.length ? T.crevasseAt(x, z) : null;
        if (cv) c.lerp(crevA, smooth(cv.open * 1.4)).lerp(crevB, smooth((cv.open - 0.45) * 2));
        else if (T.onLake(x, z)) c.copy(ice).lerp(iceW, 0.5 + 0.5 * Math.sin(x * 0.3 + z * 0.11) * Math.sin(z * 0.23));
        else if (T.onIce(x, z)) c.lerp(slick, 0.38 + 0.14 * Math.sin(x * 0.5 + z * 0.09)).lerp(iceW, 0.25 * (0.5 + 0.5 * Math.sin(z * 0.31 - x * 0.2))); // packed ice: a glossy sheen
        if (space && pd < 0.5) {
          // Rainbow road: lanes of colour across the track, pulsing chevrons along it.
          const u = clamp((T.pisteDist(x, z) + d.pisteW) / (2 * d.pisteW), 0, 1);
          const v = ((x - T.cx(z)) * T.cosYaw(z) + d.pisteW) / (2 * d.pisteW), across = ((v % 1) + 1) % 1, band = Math.floor(across * 6);
          c.setHSL(band / 6 + 0.02, 0.9, 0.62 + 0.08 * Math.sin(z * 0.5));
          const chev = ((z * 0.08 - Math.abs(across - 0.5) * 1.6) % 1 + 1) % 1;
          c.lerp(C(0xffffff), chev < 0.08 ? 0.5 : 0);
          c.multiplyScalar(0.8 + 0.2 * u);
        }
        if (pdA) pdA[pi / 3] = pd;
        col[pi] = c.r; col[pi + 1] = c.g; col[pi + 2] = c.b;
        pi += 3;
      }
      if (cut && pdA) {
        // A floating road ends in a clean lip: every vertex past it folds onto a short glowing skirt
        // under the edge, so the road has a thickness and nothing else is drawn in the void.
        const LIP = 0.8, skirt = C(0x2a1a6a), neon = C(0x7ae8ff);
        for (let r = 0; r < rows; r++) {
          const z = zs + r * STEP, row = r * cols;
          for (let q = 0; q < cols; q++) {
            if (pdA[row + q] <= LIP) continue;
            let best = -1;
            for (let k = 1; k < cols && best < 0; k++) {
              if (q - k >= 0 && pdA[row + q - k] <= LIP) best = q - k;
              else if (q + k < cols && pdA[row + q + k] <= LIP) best = q + k;
            }
            if (best < 0) { cut[row + q] = 1; continue; }
            const nb = best + (q > best ? 1 : -1), a = pdA[row + best], b = pdA[row + nb], t = clamp((LIP - a) / Math.max(1e-3, b - a), 0, 1);
            const xa = pos[(row + best) * 3], xe = xa + (pos[(row + nb) * 3] - xa) * t, j = (row + q) * 3;
            pos[j] = xe; pos[j + 1] = T.heightAt(xe, z) - 1.6; pos[j + 2] = z;
            const far = Math.abs(q - best) > 1;
            cut[row + q] = far ? 2 : 1; // 1 = the skirt itself, 2 = folded away behind it
            c.copy(far ? skirt : neon); col[j] = c.r; col[j + 1] = c.g; col[j + 2] = c.b;
          }
        }
      }
      const idx: number[] = [];
      for (let r = 0; r < rows - 1; r++) for (let q = 0; q < cols - 1; q++) {
        const a = q + r * cols, b = a + 1, dd = a + cols, e = dd + 1;
        // A floating road ends at its edges: nothing is drawn past them, nor in its gaps.
        if (cut && cut[a] && cut[b] && cut[dd] && cut[e]) continue;
        if (cut && (cut[a] === 2 || cut[b] === 2 || cut[dd] === 2 || cut[e] === 2)) continue;
        idx.push(a, dd, b, b, dd, e);
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      g.setAttribute('color', new THREE.BufferAttribute(col, 3));
      g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
      g.setIndex(idx); g.computeVertexNormals(); g.computeBoundingSphere();
      const m = new THREE.Mesh(g, mat); m.receiveShadow = true; m.userData.noMerge = true; this.root.add(m);
    }
  }

  // ---------- Far valley ----------
  /**
   * Low-res land beyond the playable grid, flush with its edges, falling away to a valley floor far below.
   * Without it an open ridge shows the end of the world; with it the run sits high on a real mountain.
   */
  private buildValley(): void {
    if (this.def.floating) return; // a road in space has no valley under it
    const T = this.world.terrain, th = this.def.theme, seed = this.def.seed, STEP = 40, X = 1600;
    const zEnd = T.z0 + 2 * Math.floor((T.z1 - 1 - T.z0) / 2);
    // Axis samples: coarse outside the grid, finer along it so the seam follows the terrain's edge, and exactly on the edge.
    const axis = (a: number, b: number, lo: number, hi: number): number[] => {
      const out: number[] = [];
      for (let v = a - STEP; v > lo - STEP; v -= STEP) out.unshift(v);
      for (let v = a; v < b - 10; v += 20) out.push(v);
      out.push(b);
      for (let v = b + STEP; v < hi + STEP; v += STEP) out.push(v);
      return out;
    };
    const xs = axis(T.lx0, T.lx1, -X, X), zs = axis(T.z0, zEnd, T.z0 - 900, zEnd + 1400), nx = xs.length, nz = zs.length;
    const treeY = T.profAt(this.def.length) + 60;
    const far = (x: number, z: number): number => {
      const zc = clamp(z, T.z0, zEnd);
      const b = T.profAt(zc) - 300 + Math.max(0, T.z0 - z) * 0.35 - Math.max(0, z - zEnd) * 0.12;
      return b + 170 * fbm(x / 520, z / 520, 3, seed + 5) + 55 * fbm(x / 140, z / 140, 2, seed + 9);
    };
    // Columns are offsets across the run (lx), so the seam follows the run's path through corners.
    const H = new Float32Array(nx * nz), WX = new Float32Array(nx * nz);
    for (let k = 0; k < nz; k++) for (let i = 0; i < nx; i++) {
      const lx = xs[i], z = zs[k], zc = clamp(z, T.z0, zEnd), lxc = clamp(lx, T.lx0, T.lx1), c0 = T.cx(zc);
      const x = c0 + lx, xc = c0 + lxc, dd = Math.hypot(lx - lxc, z - zc);
      WX[i + k * nx] = x;
      H[i + k * nx] = dd < 0.01 ? T.heightAt(x, z) : lerp(T.heightAt(xc, zc), far(x, z), smooth(dd / 420));
    }
    const pos = new Float32Array(nx * nz * 3), col = new Float32Array(nx * nz * 3), c = new THREE.Color();
    const snowW = new THREE.Color(th.snowLit), snowB = new THREE.Color(th.snowShade), rockA = new THREE.Color(th.rock[0]), rockB = new THREE.Color(th.rock[1]);
    const forest = new THREE.Color(th.pine[1]).lerp(snowB, 0.3), sun = new THREE.Vector3(...th.sunDir).normalize();
    for (let k = 0; k < nz; k++) for (let i = 0; i < nx; i++) {
      const j = i + k * nx, x = WX[j], z = zs[k], h = H[j];
      const i0 = Math.max(0, i - 1), i1 = Math.min(nx - 1, i + 1), k0 = Math.max(0, k - 1), k1 = Math.min(nz - 1, k + 1);
      const gx = (H[i1 + k * nx] - H[i0 + k * nx]) / Math.max(1, xs[i1] - xs[i0]), gz = (H[i + k1 * nx] - H[i + k0 * nx]) / Math.max(1, zs[k1] - zs[k0]);
      const s = Math.hypot(gx, gz), ndl = (-gx * sun.x + sun.y - gz * sun.z) / Math.hypot(gx, 1, gz);
      c.copy(snowW).lerp(snowB, clamp(0.32 - ndl * 0.4, 0, 0.7));
      if (s > 0.7) c.lerp(Math.sin(h * 0.05 + x * 0.01) > 0 ? rockA : rockB, smooth((s - 0.7) / 0.5) * 0.8);
      const woods = smooth((treeY - h) / 140) * (fbm(x / 110, z / 110, 2, seed + 3) > -0.15 ? 0.75 : 0.25);
      c.lerp(forest, woods * clamp(1.3 - s, 0, 1));
      pos[j * 3] = x; pos[j * 3 + 1] = h; pos[j * 3 + 2] = z;
      col[j * 3] = c.r; col[j * 3 + 1] = c.g; col[j * 3 + 2] = c.b;
    }
    // Quads inside the playable grid are skipped: the real terrain covers them.
    const idx: number[] = [], inX = (i: number) => xs[i] >= T.lx0 && xs[i + 1] <= T.lx1, inZ = (k: number) => zs[k] >= T.z0 && zs[k + 1] <= zEnd;
    for (let k = 0; k < nz - 1; k++) for (let i = 0; i < nx - 1; i++) {
      if (inX(i) && inZ(k)) continue;
      const a = i + k * nx, b = a + 1, dd = a + nx, e = dd + 1;
      idx.push(a, dd, b, b, dd, e);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    g.setIndex(idx); g.computeVertexNormals(); g.computeBoundingSphere();
    const m = new THREE.Mesh(g, new THREE.MeshToonMaterial({ color: 0xffffff, vertexColors: true }));
    m.userData.noMerge = true; this.root.add(m);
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

  /** Distant spruce: two stacked cones, ~20 triangles, same silhouette and colours as the full tree. */
  private spruceFarGeo(): THREE.BufferGeometry {
    const th = this.def.theme, P: number[] = [], Cc: number[] = [];
    const green = new THREE.Color(th.pine[0]), dark = new THREE.Color(th.pine[1]), snow = new THREE.Color(0xf2f5fb), c = new THREE.Color();
    for (const [r, h, y0, sn] of [[0.5, 0.55, 0.38, 0.25], [0.3, 0.45, 0.72, 0.5]]) {
      const g = new THREE.ConeGeometry(r, h, 6, 1, true).toNonIndexed(), p = g.attributes.position;
      for (let i = 0; i < p.count; i++) {
        const y = p.getY(i), up = (y + h / 2) / h;
        P.push(p.getX(i), y + y0, p.getZ(i));
        c.copy(dark).lerp(green, up * 0.9).lerp(snow, up * sn); Cc.push(c.r, c.g, c.b);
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
    const W = this.world, BAND = 140, tmp = new THREE.Object3D(), rnd = makeRng(this.def.seed + 99), B = biomeOf(this.def.theme.biome);
    // Each world has its own trees: spruce, ice crystals, candy, charred trunks, haunted limbs.
    const kinds = B.flora ? B.flora() : [{ near: this.spruceGeo(), far: this.spruceFarGeo() }];
    const trunkGeo = new THREE.CylinderGeometry(0.5, 0.6, 1, 6), rockGeo = B.rock();
    const coneMat = toon(0xffffff, { vertexColors: true, side: THREE.DoubleSide }), plain = toon(0xffffff, {}, true);
    const glow = this.def.theme.biome === 'ice' || this.def.theme.biome === 'space';
    if (glow) { coneMat.emissive = new THREE.Color(0x2a4a7a); coneMat.emissiveIntensity = 0.5; }
    const bands = new Map<number, typeof W.trees>();
    // Bands along the run, split into the trees lining it and the ones up on the walls (odd keys), which drop to
    // silhouettes sooner.
    for (const t of W.trees) {
      const k = Math.floor(t.z / BAND) * 2 + (Math.abs(t.x - W.cx(t.z)) > 55 ? 1 : 0);
      let l = bands.get(k); if (!l) bands.set(k, l = []); l.push(t);
    }
    const tints = B.tints.map(c => new THREE.Color(c)), larch = new THREE.Color(0xd8c7a0), bark = new THREE.Color(0x4a3527);
    const spruce = !B.flora;
    for (const [k, list] of bands) {
      const z0 = Math.floor(k / 2) * BAND, near: THREE.Object3D[] = [], far: THREE.Object3D[] = [];
      // Trees pick a variant at random; each variant is one instanced draw per band.
      const pick = list.map(() => Math.floor(rnd() * kinds.length));
      kinds.forEach((kd, v) => {
        const mine = list.filter((_, i) => pick[i] === v);
        if (!mine.length) return;
        const cones = new THREE.InstancedMesh(kd.near, coneMat, mine.length), farM = new THREE.InstancedMesh(kd.far, coneMat, mine.length);
        const trunks = spruce ? new THREE.InstancedMesh(trunkGeo, plain, mine.length) : null;
        mine.forEach((t, i) => {
          const ht = (9 + rnd() * 4) * t.s, wd = ht * (0.42 + rnd() * 0.1), tint = spruce && t.larch ? larch : tints[Math.floor(rnd() * tints.length)];
          tmp.position.set(t.x, t.y + (spruce ? 0.2 * t.s : -0.1), t.z); tmp.scale.set(wd, ht, wd); tmp.rotation.set((rnd() - 0.5) * 0.04, rnd() * 6, (rnd() - 0.5) * 0.04); tmp.updateMatrix();
          cones.setMatrixAt(i, tmp.matrix); cones.setColorAt(i, tint);
          farM.setMatrixAt(i, tmp.matrix); farM.setColorAt(i, tint);
          if (trunks) {
            tmp.position.set(t.x, t.y + t.s, t.z); tmp.scale.set(0.32 * t.s, 2 * t.s, 0.32 * t.s); tmp.rotation.set(0, 0, 0); tmp.updateMatrix();
            trunks.setMatrixAt(i, tmp.matrix); trunks.setColorAt(i, bark);
          }
        });
        for (const im of trunks ? [cones, trunks] : [cones]) { im.castShadow = im.receiveShadow = true; im.computeBoundingSphere(); this.root.add(im); near.push(im); }
        farM.computeBoundingSphere(); farM.visible = false; this.root.add(farM); far.push(farM);
      });
      const farG = new THREE.Group(); for (const f of far) { f.removeFromParent(); farG.add(f); }
      farG.visible = false; this.root.add(farG);
      this.lod.push({ z0, z1: z0 + BAND, reach: k % 2 ? 110 : 250, near, far: farG, on: true });
    }
    if (W.rocks.length) {
      const cap = B.rockCap, n = W.rocks.length * (cap === null ? 1 : 2);
      const rocks = new THREE.InstancedMesh(rockGeo, plain, n), rcs = (B.rockTints ?? [this.def.theme.rock[0]]).map(c => new THREE.Color(c));
      const sc = new THREE.Color(cap ?? 0xffffff), T = this.world.terrain;
      let j = 0;
      W.rocks.forEach(r => {
        if (B.rockUpright) {
          // Tombstones stand up and face the run.
          tmp.position.set(r.x, r.y + r.s * 0.35, r.z); tmp.scale.set(r.s, r.s, r.s); tmp.rotation.set((rnd() - 0.5) * 0.12, T.fallYaw(r.z) + (rnd() - 0.5) * 0.5, (rnd() - 0.5) * 0.15);
        } else {
          tmp.position.set(r.x, r.y + r.s * 0.25, r.z); tmp.scale.set(r.s, r.s * 0.8, r.s * 1.1); tmp.rotation.set(0.2, r.ry, 0.1);
        }
        tmp.updateMatrix(); rocks.setMatrixAt(j, tmp.matrix); rocks.setColorAt(j++, rcs[Math.floor(rnd() * rcs.length)]);
        if (cap === null) return;
        tmp.position.y = r.y + r.s * 0.62; tmp.scale.set(r.s * 0.85, r.s * 0.45, r.s * 0.95); tmp.updateMatrix();
        rocks.setMatrixAt(j, tmp.matrix); rocks.setColorAt(j++, sc);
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
    // A course that starts on an open summit looks across at its neighbours, not up at them.
    const mid = this.def.length / 2, tall = (this.def.zones?.[0]?.open ?? 0) > 0.5 ? 0.6 : 1, bio = th.biome ?? 'snow';
    if (bio === 'space') { this.buildPlanets(mid); return; }
    for (let i = 0; i < (bio === 'lava' ? 0 : 26); i++) {
      const a = (i / 26) * Math.PI * 2 + rnd() * 0.2, hgt = (560 + rnd() * 900) * tall, rad = 320 + rnd() * 320;
      // Keep each peak's foot well clear of the run.
      const R = Math.max(1150 + rnd() * 1100, rad * 1.75 + 600);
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
    const tint = new THREE.Color(th.skyHorizon).lerp(new THREE.Color(bio === 'lava' ? 0x3a2a2a : bio === 'spooky' ? 0x8a7aa8 : 0xffffff), bio === 'lava' ? 0.8 : 0.6);
    if (bio === 'lava') this.buildVolcanoes(mid, peak, peakMat);
    for (let i = 0; i < 18; i++) {
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: ct, transparent: true, depthWrite: false, opacity: 0.55 + rnd() * 0.3, color: tint, fog: false }));
      const sz = 600 + rnd() * 700; s.scale.set(sz, sz * 0.42, 1);
      const a = rnd() * Math.PI * 2, R = 2500 + rnd() * 1200;
      s.position.set(Math.cos(a) * R, 700 + rnd() * 700, mid + Math.sin(a) * R); this.root.add(s); this.clouds.push({ s, sp: 2 + rnd() * 4 });
    }
  }

  /** Space: no mountains, just planets, a ringed giant and a moon hanging in the dark. */
  private buildPlanets(mid: number): void {
    const rnd = this.rnd, ball = (r: number, a: number, b: number, bands: number) => {
      const g = new THREE.SphereGeometry(r, 40, 24), p = g.attributes.position, col: number[] = [], c = new THREE.Color(), A = new THREE.Color(a), Bc = new THREE.Color(b);
      for (let i = 0; i < p.count; i++) { const y = p.getY(i) / r; c.copy(A).lerp(Bc, 0.5 + 0.5 * Math.sin(y * bands + Math.sin(p.getX(i) / r * 3))); col.push(c.r, c.g, c.b); }
      g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
      return new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, fog: false }));
    };
    const giant = ball(520, 0xff9a5a, 0xffe0a8, 9); giant.position.set(-1900, 500, mid + 1600); giant.rotation.z = 0.3; this.root.add(giant);
    const ring = new THREE.Mesh(new THREE.RingGeometry(700, 1050, 64), new THREE.MeshBasicMaterial({ color: 0xffd6a0, transparent: true, opacity: 0.55, side: THREE.DoubleSide, fog: false }));
    ring.position.copy(giant.position); ring.rotation.set(-1.2, 0.2, 0.35); this.root.add(ring);
    const blue = ball(260, 0x3a6aff, 0x8ae8ff, 5); blue.position.set(1500, 300, mid + 2300); this.root.add(blue);
    const moon = ball(120, 0xcfc8e8, 0x8a82b0, 14); moon.position.set(700, 700, mid + 2800); this.root.add(moon);
    // Drifting star crystals far below the road.
    const gem = new THREE.OctahedronGeometry(1, 0), cols = [0xff6ad8, 0x6ad8ff, 0xffe46a, 0xa06aff];
    const ims = cols.map(c => new THREE.InstancedMesh(gem, new THREE.MeshBasicMaterial({ color: c, fog: true }), 40));
    const tmp = new THREE.Object3D(), T = this.world.terrain;
    ims.forEach(im => {
      for (let i = 0; i < 40; i++) {
        const z = rnd() * (this.def.length + 400) - 200, side = rnd() < 0.5 ? -1 : 1, x = T.cx(z) + side * (40 + rnd() * 260);
        tmp.position.set(x, T.profAt(z) - 30 - rnd() * 160, z); tmp.scale.setScalar(2 + rnd() * 7); tmp.rotation.set(rnd() * 3, rnd() * 3, rnd() * 3); tmp.updateMatrix();
        im.setMatrixAt(i, tmp.matrix);
      }
      im.computeBoundingSphere(); im.userData.noMerge = true; this.root.add(im);
    });
  }

  /** Volcano world: black cones with glowing craters ring the run. */
  private buildVolcanoes(mid: number, peak: (rad: number, hgt: number, seed: number) => THREE.BufferGeometry, mat: THREE.Material): void {
    const rnd = this.rnd, T = this.world.terrain, glow = new THREE.MeshBasicMaterial({ color: 0xff6a1a, fog: false });
    for (let i = 0; i < 14; i++) {
      const a = (i / 14) * Math.PI * 2 + rnd() * 0.3, hgt = 500 + rnd() * 700, rad = 300 + rnd() * 260, R = Math.max(1200 + rnd() * 900, rad * 1.75 + 600);
      const x = Math.cos(a) * R, z = mid + Math.sin(a) * R * 1.25, base = T.profAt(clamp(z, T.z0, T.z1)) - 240;
      const g = peak(rad * 1.3, hgt, rnd() * 10);
      const m = new THREE.Mesh(g, mat); m.position.set(x, base + hgt / 2, z); m.rotation.y = rnd() * 3; this.root.add(m);
      // A crater of lava where the snow line would be.
      const lip = new THREE.Mesh(new THREE.CylinderGeometry(rad * 0.16, rad * 0.24, hgt * 0.06, 16), glow);
      lip.position.set(x, base + hgt * 0.97, z); this.root.add(lip);
    }
  }

  // ---------- Kickers, rails ----------
  private buildFeatures(): void {
    const W = this.world;
    // Ramps in each world's materials: snow and orange, wafer, basalt, old bone, starlight.
    const K: Record<string, [number, number, number]> = {
      snow: [0xff7a3d, 0xfff4e6, 0xe8473c], ice: [0x3f8fd8, 0xeefaff, 0x2f6fe4], candy: [0xd99a4a, 0xffd88a, 0xff4fa0],
      lava: [0x2a2228, 0x4a3f48, 0xff6a1a], spooky: [0x4a3c58, 0xcfc6e0, 0x9b6cff], space: [0x6a4aff, 0xffffff, 0xff4fd8],
    };
    const [sc, tc, lc] = K[this.def.theme.biome ?? 'snow'];
    const side = toon(sc), top = toon(tc), lipM = toon(lc);
    for (const k of W.kickers) {
      const geo = new THREE.BoxGeometry(k.hw * 2, 1, k.len, 1, 1, 12), p = geo.attributes.position;
      for (let i = 0; i < p.count; i++) {
        const wx = k.x + p.getX(i), wz = k.z + p.getZ(i), t = (p.getZ(i) + k.len / 2) / k.len;
        p.setXYZ(i, wx, this.h(wx, wz) + (p.getY(i) > 0 ? k.h * Math.pow(Math.max(0, t), 1.7) + 0.05 : -0.8), wz);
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
    const d = this.def, T = this.world.terrain, list: [number, number][] = [], black: [number, number][] = [], trail: [number, number][] = [];
    const add = (to: [number, number][], x: number, z: number) => { if (!this.world.near(x, z, 1.5).length) to.push([x, z]); };
    // Close together, so they flick past at speed.
    for (let z = 20; z < d.length - 20; z += 13) {
      if (T.tunnelAt(z)?.k) continue;
      const c = T.cx(z), fk = T.forkAt(z);
      if (fk && fk.f > 0.3) {
        // Split run: blue (or the course colour) down the groomed lane, black poles down the chute.
        for (const s of [-1, 1]) { add(list, c + fk.groom + s * (fk.groomW + 2), z); add(black, c + fk.chute + s * (fk.chuteW + 1.2), z); }
      } else for (const s of [-1, 1]) add(list, c + s * (d.pisteW + 3), z);
    }
    // Whiteout zones: glowing poles every few metres, the only thing you can see when the cloud comes in.
    for (const zn of d.zones ?? []) if (zn.whiteout) {
      const z1 = (d.zones!.find(q => q.z > zn.z)?.z ?? d.length) + 20;
      for (let z = zn.z - 20; z < z1; z += 11) {
        const c = T.cx(z), fk = T.forkAt(z);
        if (fk && fk.f > 0.3) for (const s of [-1, 1]) { trail.push([c + fk.groom + s * (fk.groomW + 1), z]); trail.push([c + fk.chute + s * (fk.chuteW + 0.8), z]); }
        else for (const s of [-1, 1]) trail.push([c + s * (d.pisteW + 1), z]);
      }
    }
    const tmp = new THREE.Object3D();
    const poles = (pts: [number, number][], pc: number, tc: number) => {
      if (!pts.length) return;
      const pole = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.07, 0.07, 1.8, 5), toon(pc), pts.length);
      const tip = new THREE.InstancedMesh(new THREE.BoxGeometry(0.17, 0.35, 0.17), toon(tc), pts.length);
      pts.forEach(([x, z], i) => {
        const y = this.h(x, z);
        tmp.position.set(x, y + 0.9, z); tmp.updateMatrix(); pole.setMatrixAt(i, tmp.matrix);
        tmp.position.set(x, y + 1.85, z); tmp.updateMatrix(); tip.setMatrixAt(i, tmp.matrix);
      });
      for (const im of [pole, tip]) { im.castShadow = true; im.computeBoundingSphere(); this.root.add(im); }
    };
    if (d.floating) {
      // A road in space: glowing beads along its lip, cycling colours, instead of poles in the void.
      const beads: [number, number][] = [];
      for (let z = 6; z < d.length + 40; z += 6) {
        const c = T.cx(z), fk = T.forkAt(z);
        if (fk && fk.f > 0.3) for (const s of [-1, 1]) { beads.push([c + fk.groom + s * (fk.groomW + 0.4), z]); beads.push([c + fk.chute + s * (fk.chuteW + 0.4), z]); }
        else for (const s of [-1, 1]) beads.push([c + (s * (d.pisteW + 0.4)) / Math.max(0.5, T.cosYaw(z)), z]);
      }
      const cols = [0xff4fd8, 0x4fd8ff, 0xffe45a, 0x8a6aff, 0x5aff9a];
      const im = new THREE.InstancedMesh(new THREE.OctahedronGeometry(0.35, 0), new THREE.MeshBasicMaterial({ color: 0xffffff }), beads.length), cc = new THREE.Color();
      beads.forEach(([x, z], i) => { tmp.position.set(x, this.h(x, z) + 0.45, z); tmp.updateMatrix(); im.setMatrixAt(i, tmp.matrix); im.setColorAt(i, cc.setHex(cols[Math.floor(z / 6) % cols.length])); });
      im.computeBoundingSphere(); im.userData.noMerge = true; this.root.add(im);
    } else {
      poles(list, d.marker, 0xff7a3d);
      poles(black, 0x1b2440, 0xffc23d);
    }
    if (trail.length) {
      // Unfogged, self-lit beacons: they read through the whiteout.
      const geo = new THREE.CylinderGeometry(0.16, 0.16, 2.6, 6), mat = new THREE.MeshBasicMaterial({ color: 0xff9a3d, fog: false, transparent: true, opacity: 0 });
      const im = new THREE.InstancedMesh(geo, mat, trail.length);
      trail.forEach(([x, z], i) => { tmp.position.set(x, this.h(x, z) + 1.3, z); tmp.updateMatrix(); im.setMatrixAt(i, tmp.matrix); });
      im.computeBoundingSphere(); im.userData.noMerge = true; im.visible = false;
      this.trail = im; this.root.add(im);
    }
    // A sign where each fork splits.
    for (const f of T.forks) {
      const z = f.z0 + 18, x = T.cx(z), y = this.h(x, z);
      const sg = textSign(f.chute > 0 ? '◀ CHUTE  ·  COINS ▶' : '◀ COINS  ·  CHUTE ▶', '#1b2440', 7, 1.1, '#ffc23d');
      sg.position.set(x, y + 2.6, z); sg.rotation.y = Math.PI; this.root.add(sg);
      for (const s of [-1, 1]) this.mesh(new THREE.CylinderGeometry(0.09, 0.09, 2.6, 5), toon(0x2b2f4a), x + s * 2.6, y + 1.2, z);
    }
  }

  // ---------- Crevasses ----------
  /** Red-and-white poles along the near rim of every crevasse, and tall blue flags either side of the bridges. */
  private buildCrevasses(): void {
    const T = this.world.terrain, bio = this.def.theme.biome ?? 'snow';
    const red = toon(bio === 'space' ? 0xff4fd8 : bio === 'lava' ? 0xff7a1a : 0xe8473c), white = toon(bio === 'lava' ? 0x1b1620 : 0xfffaf3), blue = toon(0x2f6fe4), pole = new THREE.CylinderGeometry(0.09, 0.09, 1.7, 6);
    const flagG = new THREE.PlaneGeometry(1.1, 0.75), mastG = new THREE.CylinderGeometry(0.07, 0.07, 3.6, 6);
    for (const f of T.crevasses) {
      if (f.lava) {
        // A river of lava fills the slot, self-lit so it glows in the dark.
        const zc = f.z, rows = 8, cols = Math.max(2, Math.ceil((f.lx1 - f.lx0) / 3)), P: number[] = [], Cc: number[] = [], idx: number[] = [], c = new THREE.Color();
        for (let r = 0; r <= rows; r++) for (let q = 0; q <= cols; q++) {
          const z = zc - f.w / 2 - 1 + (r / rows) * (f.w + 2), lx = f.lx0 - 1 + (q / cols) * (f.lx1 - f.lx0 + 2), x = T.cx(z) + lx;
          P.push(x, T.heightAt(T.cx(zc) + lx, zc - f.w / 2 - 3) - f.d * 0.55, z);
          c.setHex(0xff5a0a).lerp(new THREE.Color(0xffd23a), 0.5 + 0.5 * Math.sin(lx * 0.7 + z * 1.3) * Math.sin(z * 0.4 - lx * 0.3)); Cc.push(c.r, c.g, c.b);
        }
        for (let r = 0; r < rows; r++) for (let q = 0; q < cols; q++) { const a = q + r * (cols + 1), b = a + 1, d = a + cols + 1, e = d + 1; idx.push(a, d, b, b, d, e); }
        const g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(Cc, 3)); g.setIndex(idx);
        const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide })); m.userData.noMerge = true; this.root.add(m);
        this.smokers.push(new THREE.Vector3(T.cx(zc) + (f.lx0 + f.lx1) / 2, T.heightAt(T.cx(zc), zc - f.w / 2 - 3) - 1, zc));
      }
      const zr = f.z - f.w / 2 - 0.8;
      for (let lx = f.lx0; lx <= f.lx1; lx += 2.2) {
        if ((f.bridges ?? []).some(([b, w]) => Math.abs(lx - b) < w + 0.6)) continue;
        const x = T.cx(zr) + lx, y = T.heightAt(x, zr), i = Math.round(lx / 2.2);
        const m = this.mesh(pole, i % 2 ? red : white, x, y + 0.85, zr); m.castShadow = false;
      }
      for (const [b, w] of f.bridges ?? []) for (const sd of [-1, 1]) for (const zz of [f.z - f.w / 2 - 1.2, f.z + f.w / 2 + 1.2]) {
        const x = T.cx(zz) + b + sd * (w + 0.4), y = T.heightAt(x, zz);
        this.mesh(mastG, white, x, y + 1.8, zz).castShadow = false;
        const fl = this.mesh(flagG, blue, x + sd * 0.55, y + 3.2, zz); fl.castShadow = false; (fl.material as THREE.Material).side = THREE.DoubleSide;
      }
    }
  }

  // ---------- Caves ----------
  /**
   * A thick shell over the run: an inner vault the camera sees from inside, an outer hump of rock or
   * glacier ice, and portal faces joining them. Ice caves are studded with glowing crystals; rock tunnels
   * hang lanterns. The terrain already raised sheer walls, so the shell's feet sink into them.
   */
  private buildTunnels(): void {
    const T = this.world.terrain, th = this.def.theme, seed = this.def.seed;
    for (const f of T.tunnels) {
      const ice = !!f.ice, N = 16, z0 = f.z0 - 3, z1 = f.z1 + 3, rows = Math.ceil((z1 - z0) / 3) + 1;
      const P: number[] = [], Cc: number[] = [], idx: number[] = [], c = new THREE.Color();
      const inA = new THREE.Color(ice ? 0xbff0ff : th.rock[0]), inB = new THREE.Color(ice ? 0x4aa6e8 : th.rock[1]);
      const outA = new THREE.Color(ice ? 0xdff6ff : th.snowLit), outB = new THREE.Color(ice ? 0x8fcfee : th.rock[0]);
      const ring = (z: number, outer: boolean): void => {
        const cx = T.cx(z), cs = Math.max(0.5, T.cosYaw(z)), floor = T.heightAt(cx, z);
        for (let i = 0; i <= N; i++) {
          const a = (i / N) * Math.PI, n = fbm(i * 0.7, z * 0.08, 2, seed + (outer ? 11 : 5));
          const rx = (outer ? f.w + 9 + n * 4 : f.w + 1.2 + n * 0.8), ry = outer ? f.h + 7 + n * 3 : f.h + n * 1.2;
          const lx = -Math.cos(a) * rx, y = floor - 1.5 + Math.sin(a) * (ry + 1.5);
          P.push(cx + lx / cs, y, z);
          const k = 0.5 + 0.5 * Math.sin(z * 0.21 + i * 1.3) * Math.sin(z * 0.05 - i);
          if (outer) c.copy(outA).lerp(outB, clamp(1 - Math.sin(a) * 1.3 + k * 0.3, 0, 1) * 0.6);
          else c.copy(inA).lerp(inB, clamp(k * 0.8 + (ice ? Math.sin(a) * 0.3 : 0.2), 0, 1));
          Cc.push(c.r, c.g, c.b);
        }
      };
      for (let r = 0; r < rows; r++) ring(Math.min(z1, z0 + r * 3), false);
      for (let r = 0; r < rows; r++) ring(Math.min(z1, z0 + r * 3), true);
      const W = N + 1, O = rows * W;
      for (let r = 0; r < rows - 1; r++) for (let i = 0; i < N; i++) {
        const a = r * W + i, b = a + 1, d = a + W, e = d + 1;
        idx.push(a, b, d, b, e, d); // inner vault faces in
        idx.push(O + a, O + d, O + b, O + b, O + d, O + e); // outer hump faces out
      }
      for (const r of [0, rows - 1]) for (let i = 0; i < N; i++) {
        const a = r * W + i, b = a + 1;
        if (r === 0) idx.push(a, O + a, b, b, O + a, O + b); else idx.push(a, b, O + a, b, O + b, O + a);
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
      g.setAttribute('color', new THREE.Float32BufferAttribute(Cc, 3));
      g.setIndex(idx); g.computeVertexNormals();
      const m = new THREE.Mesh(g, new THREE.MeshToonMaterial({ color: 0xffffff, vertexColors: true, side: THREE.DoubleSide }));
      m.castShadow = m.receiveShadow = true; m.userData.noMerge = true; this.root.add(m);
      // Lights inside: glowing crystals in ice, lanterns in rock. Self-lit, so they read in the dark.
      const rnd = makeRng(seed * 3 + Math.round(f.z0));
      const glowCols = ice ? [0x7ff3ff, 0x5ec8ff, 0xb08cff, 0x9fffe0] : [0xffc46b];
      const mats = glowCols.map(col => new THREE.MeshBasicMaterial({ color: col, fog: false }));
      const gem = new THREE.OctahedronGeometry(1, 0), lamp = new THREE.BoxGeometry(0.5, 0.7, 0.5);
      for (let z = f.z0 + 4; z < f.z1 - 2; z += ice ? 3.2 : 9) for (const side of [-1, 1]) {
        if (!ice && rnd() < 0.2) continue;
        const cx = T.cx(z), cs = Math.max(0.5, T.cosYaw(z)), lx = side * (f.w + 0.4), floor = T.heightAt(cx, z);
        const y = floor + (ice ? 0.6 + rnd() * (f.h * 0.75) : f.h * 0.55);
        const n = ice ? 2 + Math.floor(rnd() * 3) : 1;
        for (let i = 0; i < n; i++) {
          const gm = this.mesh(ice ? gem : lamp, mats[Math.floor(rnd() * mats.length)], cx + (lx - side * rnd() * 0.4) / cs, y + i * 0.5, z + (rnd() - 0.5) * 1.6);
          gm.castShadow = false; gm.receiveShadow = false;
          if (ice) {
            gm.scale.set(0.5 + rnd() * 0.45, 1.2 + rnd() * 1.8, 0.5 + rnd() * 0.45);
            gm.rotation.set(rnd() - 0.5, rnd() * 3, side * (0.3 + rnd() * 0.5));
          }
        }
      }
      // Portal signs read from the approach.
      this.buildProp({ kind: 'sign', lx: f.w + 2, z: f.z0 - 14, text: ice ? 'ICE CAVE' : 'TUNNEL', bg: ice ? '#2f6fe4' : '#1b2440', w: 4.5, h: 1.1, ry: 0.3 });
    }
  }

  /** Whiteout strength 0..1: the trail beacons fade in. */
  setWhiteout(k: number): void {
    if (!this.trail) return;
    this.trail.visible = k > 0.02;
    (this.trail.material as THREE.MeshBasicMaterial).opacity = Math.min(1, k * 1.4);
  }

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
          rig.pose({ x, y: this.h(x, z), z, heading: s > 0 ? -Math.PI / 2 : Math.PI / 2, revert: 0, airPitch: 0, airSpin: 0, tumble: 0, crouch: 0.15, lean: 0, tuck: 0, grabType: null, grabBlend: 0, airborne: false, grinding: null, brake: false, slide: false, vx: 0, vz: 0, flowT: 0, sink: 0 }, 1, (a, b) => this.h(a, b));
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
    // Forest LOD: full trees from a little behind the camera to a band's reach ahead, silhouettes beyond.
    for (const b of this.lod) {
      const on = b.z0 - focusZ < b.reach && focusZ - b.z1 < 90;
      if (on === b.on) continue;
      b.on = on; b.far.visible = !on;
      for (const o of b.near) o.visible = on;
    }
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
