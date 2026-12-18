import * as THREE from 'three';
import { clamp, makeRng } from '../core/math';
import type { Prize } from '../game/run';
import type { Gate, Pickup, World } from '../world/world';
import { disposeTree, textSign, toon } from './materials';

const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _p = new THREE.Vector3(), _s = new THREE.Vector3(), _c = new THREE.Color();

/** Soft chunky snow puffs: one instanced draw call for every spray, landing and smoke particle. */
export class Puffs {
  readonly mesh: THREE.InstancedMesh;
  private N = 700;
  private px = new Float32Array(this.N * 3);
  private pv = new Float32Array(this.N * 3);
  private life = new Float32Array(this.N);
  private max = new Float32Array(this.N);
  private size = new Float32Array(this.N);
  private grav = new Float32Array(this.N);
  private i = 0;

  constructor(scene: THREE.Scene) {
    this.mesh = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.5, 1), toon(0xffffff, {}, true), this.N);
    this.mesh.frustumCulled = false;
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    for (let k = 0; k < this.N; k++) { this.mesh.setMatrixAt(k, _m.makeScale(0, 0, 0)); this.mesh.setColorAt(k, _c.setHex(0xffffff)); }
    scene.add(this.mesh);
  }

  emit(x: number, y: number, z: number, vx: number, vy: number, vz: number, n = 2, size = 1, col = 0xffffff, life = 0.55, gravity = 6): void {
    for (let k = 0; k < n; k++) {
      const i = this.i; this.i = (this.i + 1) % this.N;
      this.px[i * 3] = x + (Math.random() - 0.5) * 0.8; this.px[i * 3 + 1] = y + 0.3; this.px[i * 3 + 2] = z + (Math.random() - 0.5) * 0.8;
      this.pv[i * 3] = vx + (Math.random() - 0.5) * 3; this.pv[i * 3 + 1] = vy + Math.random() * 2; this.pv[i * 3 + 2] = vz + (Math.random() - 0.5) * 3;
      this.max[i] = this.life[i] = life * (0.7 + Math.random() * 0.6);
      this.size[i] = size * (0.4 + Math.random() * 0.6); this.grav[i] = gravity;
      this.mesh.setColorAt(i, _c.setHex(col));
    }
    this.mesh.instanceColor!.needsUpdate = true;
  }

  update(dt: number): void {
    const P = this.px, V = this.pv;
    for (let i = 0; i < this.N; i++) {
      if (this.life[i] <= 0) continue;
      this.life[i] -= dt;
      if (this.life[i] <= 0) { this.mesh.setMatrixAt(i, _m.makeScale(0, 0, 0)); continue; }
      V[i * 3 + 1] -= this.grav[i] * dt; V[i * 3] *= 0.97; V[i * 3 + 2] *= 0.97;
      P[i * 3] += V[i * 3] * dt; P[i * 3 + 1] += V[i * 3 + 1] * dt; P[i * 3 + 2] += V[i * 3 + 2] * dt;
      const k = this.life[i] / this.max[i], s = this.size[i] * (k < 0.7 ? k / 0.7 : 1) * (1.3 - k * 0.3);
      _m.compose(_p.set(P[i * 3], P[i * 3 + 1], P[i * 3 + 2]), _q, _s.set(s, s, s));
      this.mesh.setMatrixAt(i, _m);
    }
    this.mesh.instanceMatrix.needsUpdate = true;
  }

  clear(): void { this.life.fill(0); for (let i = 0; i < this.N; i++) this.mesh.setMatrixAt(i, _m.makeScale(0, 0, 0)); this.mesh.instanceMatrix.needsUpdate = true; }
}

/** Ski tracks pressed into the snow: a ring buffer of quads shared by every skier. */
export class Tracks {
  private N = 3000;
  private pos = new Float32Array(this.N * 36);
  private geo = new THREE.BufferGeometry();
  private i = 0;
  private n = 0;
  private last = new Map<number, { x: number; z: number; p: number[][] }>();
  readonly mesh: THREE.Mesh;

  constructor(scene: THREE.Scene) {
    this.geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    (this.geo.attributes.position as THREE.BufferAttribute).setUsage(THREE.DynamicDrawUsage);
    this.mesh = new THREE.Mesh(this.geo, new THREE.MeshBasicMaterial({ color: 0x9db6e8, transparent: true, opacity: 0.42, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2 }));
    this.mesh.frustumCulled = false; scene.add(this.mesh);
  }

  /** Lay a track segment for skier `id`. Call with `up` when the skier leaves the snow. */
  stamp(id: number, x: number, z: number, h: number, ground: (x: number, z: number) => number, up = false): void {
    if (up) { this.last.delete(id); return; }
    const L = this.last.get(id);
    if (L && Math.hypot(x - L.x, z - L.z) < 0.6) return;
    const pts: number[][] = [];
    for (const s of [-1, 1]) {
      const ox = Math.cos(h) * s * 0.22, oz = -Math.sin(h) * s * 0.22;
      for (const w of [-0.06, 0.06]) { const px = x + ox + Math.cos(h) * w, pz = z + oz - Math.sin(h) * w; pts.push([px, ground(px, pz) + 0.05, pz]); }
    }
    if (L && Math.hypot(x - L.x, z - L.z) < 3) {
      let k = this.i * 36;
      for (const j of [0, 2]) for (const p of [L.p[j], L.p[j + 1], pts[j], L.p[j + 1], pts[j + 1], pts[j]]) { this.pos[k++] = p[0]; this.pos[k++] = p[1]; this.pos[k++] = p[2]; }
      this.i = (this.i + 1) % this.N; this.n = Math.min(this.N, this.n + 1);
      this.geo.setDrawRange(0, this.n * 12);
      this.geo.attributes.position.needsUpdate = true;
    }
    this.last.set(id, { x, z, p: pts });
  }

  clear(): void { this.n = 0; this.i = 0; this.last.clear(); this.geo.setDrawRange(0, 0); }
}

/** Falling snow around the camera, plus white speed streaks at high speed. */
export class Weather {
  private N = 600;
  private pos = new Float32Array(this.N * 3);
  private geo = new THREE.BufferGeometry();
  readonly points: THREE.Points;
  private SK = 90;
  private spos = new Float32Array(this.SK * 6);
  private sgeo = new THREE.BufferGeometry();
  private smat = new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, depthWrite: false });
  private streaks: THREE.LineSegments;
  private sp = Array.from({ length: 90 }, () => ({ x: 0, y: 0, z: -1e5 }));
  density = 0.3;

  constructor(scene: THREE.Scene) {
    for (let i = 0; i < this.pos.length; i++) this.pos[i] = Math.random() * 60 - 30;
    this.geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    this.points = new THREE.Points(this.geo, new THREE.PointsMaterial({ color: 0xffffff, size: 0.16, transparent: true, opacity: 0.85, depthWrite: false }));
    this.points.frustumCulled = false; scene.add(this.points);
    this.sgeo.setAttribute('position', new THREE.BufferAttribute(this.spos, 3));
    this.streaks = new THREE.LineSegments(this.sgeo, this.smat); this.streaks.frustumCulled = false; scene.add(this.streaks);
  }

  update(dt: number, t: number, x: number, y: number, z: number, vx: number, vz: number, ground: (x: number, z: number) => number): void {
    const n = Math.round(this.N * this.density);
    this.geo.setDrawRange(0, n);
    const w = (v: number) => v - 60 * Math.floor((v + 30) / 60), P = this.pos;
    for (let i = 0; i < n * 3; i += 3) {
      P[i] = x + w(P[i] - x + dt * (1.2 + Math.sin(i + t)));
      P[i + 1] = y + 6 + w(P[i + 1] - y - 6 - dt * (1.1 + (i % 7) * 0.2));
      P[i + 2] = z + w(P[i + 2] - z + dt * 0.3);
    }
    this.geo.attributes.position.needsUpdate = true;
    const v = Math.hypot(vx, vz), a = clamp((v - 16) / 18, 0, 1) * 0.6;
    this.smat.opacity = a; this.streaks.visible = a > 0.01;
    if (!this.streaks.visible) return;
    const fx = vx / v, fz = vz / v, L = v * 0.09;
    for (let i = 0; i < this.SK; i++) {
      const p = this.sp[i], rel = (p.x - x) * fx + (p.z - z) * fz, side = (p.x - x) * fz - (p.z - z) * fx;
      if (rel < -6 || rel > 40 || Math.abs(side) > 12) {
        const f = 6 + Math.random() * 34, sd = (Math.random() < 0.5 ? -1 : 1) * (1.5 + Math.random() * 9);
        p.x = x + fx * f + fz * sd; p.z = z + fz * f - fx * sd; p.y = ground(p.x, p.z) + 0.2 + Math.random() * 3.5;
      }
      this.spos.set([p.x, p.y, p.z, p.x - fx * L, p.y + L * 0.2, p.z - fz * L], i * 6);
    }
    this.sgeo.attributes.position.needsUpdate = true;
  }
}

/** The avalanche: a churning wall of snow boulders spanning the valley. */
export class AvalancheView {
  readonly root = new THREE.Group();
  private mesh: THREE.InstancedMesh;
  private balls: { lx: number; dz: number; r: number; ph: number; sp: number }[] = [];
  private world: World;

  constructor(world: World, scene: THREE.Scene) {
    this.world = world;
    const rnd = makeRng(5), span = world.terrain.wallW(0) + 50;
    for (let i = 0; i < 220; i++) this.balls.push({ lx: (rnd() - 0.5) * 2 * span, dz: -rnd() * 26, r: 3 + rnd() * 7, ph: rnd() * 6, sp: 2 + rnd() * 3 });
    this.mesh = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 1), toon(0xf4f7ff, { emissive: 0x9aa8c8, emissiveIntensity: 0.25 }, true), this.balls.length);
    this.mesh.frustumCulled = false; this.mesh.castShadow = true;
    this.root.add(this.mesh); scene.add(this.root);
  }

  update(zFront: number, t: number, puffs: Puffs, live = true): void {
    this.root.visible = live;
    if (!live) return;
    const T = this.world.terrain;
    this.balls.forEach((b, i) => {
      const z = zFront + b.dz + Math.sin(t * b.sp + b.ph) * 2, x = T.cx(z) + b.lx;
      const y = T.heightAt(x, z) + b.r * (0.6 + 0.25 * Math.sin(t * b.sp * 1.3 + b.ph)) - b.dz * 0.25;
      const s = b.r * (0.9 + 0.15 * Math.sin(t * 3 + b.ph));
      _q.setFromAxisAngle(_p.set(1, 0, 0), t * b.sp * 0.6 + b.ph);
      this.mesh.setMatrixAt(i, _m.compose(_p.set(x, y, z), _q, _s.set(s, s * 0.9, s)));
    });
    this.mesh.instanceMatrix.needsUpdate = true;
    for (let k = 0; k < 3; k++) {
      const lx = (Math.random() - 0.5) * 120, z = zFront + 4, x = T.cx(z) + lx;
      puffs.emit(x, T.heightAt(x, z) + 2, z, (Math.random() - 0.5) * 6, 6 + Math.random() * 6, 14, 1, 3.2, 0xf2f5ff, 1.1, 3);
    }
  }

  dispose(): void { this.root.removeFromParent(); disposeTree(this.root); }
}

/** Glowing pickups: snowflakes, event tokens or fork-lane coins. Hidden as they are collected. */
export class PickupView {
  readonly mesh: THREE.InstancedMesh;
  private list: Pickup[];
  private kind: 'flake' | 'token' | 'coin';

  constructor(list: Pickup[], kind: 'flake' | 'token' | 'coin', scene: THREE.Scene) {
    this.list = list; this.kind = kind;
    const geo = kind === 'flake' ? new THREE.OctahedronGeometry(0.5) : new THREE.CylinderGeometry(kind === 'coin' ? 0.5 : 0.75, kind === 'coin' ? 0.5 : 0.75, 0.14, 16).rotateX(Math.PI / 2);
    const mat = kind === 'flake' ? toon(0x7fe0ff, { emissive: 0x3fb6e8, emissiveIntensity: 0.7 }, true)
      : kind === 'coin' ? toon(0xffd84a, { emissive: 0xffb000, emissiveIntensity: 0.8 }, true) : toon(0xffc23d, { emissive: 0xffa020, emissiveIntensity: 0.65 }, true);
    this.mesh = new THREE.InstancedMesh(geo, mat, Math.max(1, list.length));
    this.mesh.frustumCulled = false;
    scene.add(this.mesh);
    this.update(0);
  }

  update(t: number): void {
    this.list.forEach((p, i) => {
      if (p.got) { this.mesh.setMatrixAt(i, _m.makeScale(0, 0, 0)); return; }
      _q.setFromAxisAngle(_p.set(0, 1, 0), t * 2.2 + i * 0.4);
      const s = this.kind === 'flake' ? 1 : 1 + 0.08 * Math.sin(t * 5 + i);
      this.mesh.setMatrixAt(i, _m.compose(_p.set(p.x, p.y + Math.sin(t * 2 + i) * 0.15, p.z), _q, _s.set(s, this.kind === 'flake' ? s * 1.4 : s, s)));
    });
    this.mesh.instanceMatrix.needsUpdate = true;
  }

  dispose(): void { this.mesh.removeFromParent(); this.mesh.geometry.dispose(); (this.mesh.material as THREE.Material).dispose(); }
}

/** Fork prizes in the chutes: a glowing ×2 multiplier arch, or a treasure chest. */
export class PrizeView {
  readonly root = new THREE.Group();
  private items: { p: Prize; g: THREE.Group; glow: THREE.Mesh }[] = [];

  constructor(prizes: Prize[], scene: THREE.Scene) {
    const gold = toon(0xffc23d, { emissive: 0xff9a20, emissiveIntensity: 0.6 }, true), wood = toon(0x9a5a36), ink = toon(0x2b2f4a);
    const glowMat = new THREE.MeshBasicMaterial({ color: 0xffd86a, transparent: true, opacity: 0.35, depthWrite: false, side: THREE.DoubleSide });
    for (const p of prizes) {
      const g = new THREE.Group(); g.position.set(p.x, p.y, p.z);
      let glow: THREE.Mesh;
      if (p.kind === 'gate') {
        const w = p.w * 2;
        for (const s of [-1, 1]) { const post = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.26, 5, 8), gold); post.position.set(s * w / 2, 2.5, 0); g.add(post); }
        const beam = new THREE.Mesh(new THREE.BoxGeometry(w + 0.6, 0.5, 0.5), gold); beam.position.y = 5; g.add(beam);
        const sign = textSign('×2 MULTIPLIER', '#7b6cff', Math.min(w, 7), 1.2); sign.position.y = 6.1; g.add(sign);
        glow = new THREE.Mesh(new THREE.PlaneGeometry(w, 5), glowMat); glow.position.y = 2.5; g.add(glow);
      } else {
        const box = new THREE.Mesh(new THREE.BoxGeometry(1.6, 1, 1.1), wood); box.position.y = 0.5; g.add(box);
        const lid = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.55, 1.6, 10, 1, false, 0, Math.PI).rotateZ(Math.PI / 2), wood); lid.position.y = 1; g.add(lid);
        for (const s of [-0.55, 0.55]) { const band = new THREE.Mesh(new THREE.BoxGeometry(0.16, 1.62, 1.16), gold); band.position.set(s, 0.78, 0); g.add(band); }
        const lock = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.36, 0.1), ink); lock.position.set(0, 0.85, -0.58); g.add(lock);
        glow = new THREE.Mesh(new THREE.SphereGeometry(1.7, 12, 8), glowMat); glow.position.y = 0.8; g.add(glow);
      }
      this.root.add(g); this.items.push({ p, g, glow });
    }
    scene.add(this.root);
  }

  update(t: number): void {
    for (const it of this.items) {
      it.g.visible = !it.p.got;
      if (it.p.kind === 'chest') it.g.rotation.y = Math.sin(t * 1.5) * 0.25;
      it.glow.scale.setScalar(1 + Math.sin(t * 5) * 0.08);
    }
  }

  dispose(): void { this.root.removeFromParent(); disposeTree(this.root); }
}

/** Slalom gates: pairs of poles with flag panels that turn green when passed, grey when missed. */
export class GateView {
  readonly root = new THREE.Group();
  private gates: Gate[];
  private panels: THREE.MeshToonMaterial[] = [];

  constructor(gates: Gate[], world: World, scene: THREE.Scene) {
    this.gates = gates;
    const poleGeo = new THREE.CylinderGeometry(0.07, 0.07, 2.4, 6), flagGeo = new THREE.PlaneGeometry(1.0, 0.8);
    for (const g of gates) {
      const m = toon(g.color === 'red' ? 0xe8473c : 0x2f6fe4, { side: THREE.DoubleSide }, true);
      this.panels.push(m);
      for (const s of [-1, 1]) {
        const x = g.x + (s * g.w) / 2, y = world.heightAt(x, g.z);
        const pole = new THREE.Mesh(poleGeo, m); pole.position.set(x, y + 1.2, g.z); pole.castShadow = true; this.root.add(pole);
        const flag = new THREE.Mesh(flagGeo, m); flag.position.set(x - s * 0.5, y + 1.9, g.z); this.root.add(flag);
      }
    }
    scene.add(this.root);
  }

  update(): void {
    this.gates.forEach((g, i) => {
      const m = this.panels[i];
      if (g.passed) m.color.setHex(0x3fd68a); else if (g.missed) m.color.setHex(0x8a8f9c);
    });
  }

  dispose(): void { this.root.removeFromParent(); disposeTree(this.root); }
}
