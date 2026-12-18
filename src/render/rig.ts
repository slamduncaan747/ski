import * as THREE from 'three';
import { clamp, damp } from '../core/math';
import { toon } from './materials';

/** The subset of skier state a rig needs to pose itself. */
export interface PoseState {
  x: number; y: number; z: number; heading: number; revert: number;
  airPitch: number; airSpin: number; tumble: number; crouch: number; lean: number; tuck: number;
  grabType: string | null; grabBlend: number; airborne: boolean; grinding: unknown; brake: boolean; slide: boolean;
  vx: number; vz: number; flowT: number;
  /** 0..1 how deep the skis ride in powder. */
  sink: number;
}

export interface Rig {
  root: THREE.Group;
  pose(s: PoseState, dt: number, ground: (x: number, z: number) => number): void;
  kick(a: number): void;
}

export interface RigOpts { jacket: number; hat: string; ski?: number; pants?: number; ghost?: boolean }

const V = THREE.Vector3, UP = new V(0, 1, 0);
const _a = new V(), _b = new V(), _d = new V();

let shadowTex: THREE.CanvasTexture | null = null;
/** A soft round contact shadow (radial fade, no hard edge) that lies flat on the slope. */
function blobShadow(r: number): THREE.Mesh {
  if (!shadowTex && typeof document !== 'undefined') {
    const c = document.createElement('canvas'); c.width = c.height = 64;
    const x = c.getContext('2d');
    if (x) {
      const g = x.createRadialGradient(32, 32, 0, 32, 32, 32);
      g.addColorStop(0, 'rgba(0,0,0,1)'); g.addColorStop(0.55, 'rgba(0,0,0,0.55)'); g.addColorStop(1, 'rgba(0,0,0,0)');
      x.fillStyle = g; x.fillRect(0, 0, 64, 64);
    }
    shadowTex = new THREE.CanvasTexture(c);
  }
  const geo = new THREE.PlaneGeometry(r * 2, r * 2).rotateX(-Math.PI / 2);
  return new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: 0x1c2233, alphaMap: shadowTex, transparent: true, opacity: 0.22, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }));
}
const _n = new V(), _sq = new THREE.Quaternion();
/** Sit a contact shadow on the ground under (x,z), tilted to the slope so it never floats or clips. */
function placeShadow(m: THREE.Mesh, x: number, z: number, ground: (x: number, z: number) => number, air: number): void {
  const g = ground(x, z), e = 0.9;
  _n.set(ground(x - e, z) - ground(x + e, z), 2 * e, ground(x, z - e) - ground(x, z + e)).normalize();
  m.quaternion.copy(_sq.setFromUnitVectors(UP, _n));
  m.position.set(x, g + 0.04, z);
  m.scale.setScalar(clamp(1 - air * 0.06, 0.35, 1));
  (m.material as THREE.MeshBasicMaterial).opacity = clamp(0.22 - air * 0.012, 0.05, 0.22);
}

export const HAT_IDS = ['bobble', 'beanie', 'viking', 'cat', 'party', 'crown', 'horns', 'helmet'] as const;

/** Chibi skier: big head, chunky skis, scarf that streams in the wind, squash-and-stretch landings. */
export class SkierRig implements Rig {
  readonly root = new THREE.Group();
  private yawG = new THREE.Group();
  private airG = new THREE.Group();
  private leanG = new THREE.Group();
  private hips = new THREE.Group();
  private headG = new THREE.Group();
  private hatG = new THREE.Group();
  private skis: THREE.Group[] = [];
  private thighs: THREE.Mesh[] = [];
  private arms: { s: number; up: THREE.Mesh; mit: THREE.Mesh; pole: THREE.Mesh }[] = [];
  private scarf: THREE.Mesh[] = [];
  private jacketMat: THREE.MeshToonMaterial;
  readonly shadow: THREE.Mesh;
  private q = new THREE.Quaternion();
  private tq = new THREE.Quaternion();
  private nrm = new V();
  private squash = 0;
  private squashV = 0;
  private t = 0;
  private mat: (c: number) => THREE.Material;

  constructor(o: RigOpts) {
    const ghost = !!o.ghost;
    this.mat = ghost
      ? (c: number) => new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: 0.32, depthWrite: false })
      : (c: number) => toon(c);
    const R = this.root;
    R.add(this.yawG); this.yawG.add(this.airG); this.airG.position.y = 0.85; this.airG.add(this.leanG); this.leanG.position.y = -0.85;
    this.jacketMat = ghost ? (this.mat(o.jacket) as THREE.MeshToonMaterial) : toon(o.jacket, {}, true);
    const skiCol = o.ski ?? 0xff4d4d, pants = o.pants ?? 0x29355e;
    for (const s of [-1, 1]) {
      const g = new THREE.Group(); this.leanG.add(g);
      const base = this.box(0.26, 0.08, 1.9, skiCol); base.position.z = 0.05; g.add(base);
      const tip = this.box(0.26, 0.08, 0.42, skiCol); tip.position.set(0, 0.1, 1.08); tip.rotation.x = -0.55; g.add(tip);
      const tail = this.box(0.26, 0.08, 0.3, skiCol); tail.position.set(0, 0.06, -0.98); tail.rotation.x = 0.35; g.add(tail);
      const boot = this.blob(0x2b2f4a, 0.28, 0.3, 0.44); boot.position.set(0, 0.2, 0); g.add(boot);
      g.userData.s = s; this.skis.push(g);
    }
    this.thighs = [this.blob(pants, 1, 1, 1, 10), this.blob(pants, 1, 1, 1, 10)];
    this.thighs.forEach(t => this.leanG.add(t));
    this.leanG.add(this.hips);
    const torso = this.blob(o.jacket, 0.7, 1.0, 0.5, 16); torso.material = this.jacketMat; torso.position.y = 0.44; this.hips.add(torso);
    const zip = this.blob(0xfff3dd, 0.06, 0.62, 0.04); zip.position.set(0, 0.46, 0.21); this.hips.add(zip);
    const pack = this.blob(0x2b2f4a, 0.44, 0.5, 0.26); pack.position.set(0, 0.5, -0.26); this.hips.add(pack);
    this.headG.position.y = 1.1; this.headG.scale.setScalar(0.5); this.hips.add(this.headG);
    const head = this.blob(0xffd2b0, 0.92, 0.88, 0.88, 18); this.headG.add(head);
    const hair = this.blob(0x6b3a2a, 0.96, 0.86, 0.7, 16); hair.position.set(0, 0.02, -0.16); this.headG.add(hair);
    for (const s of [-1, 1]) { const tuft = this.blob(0x6b3a2a, 0.3, 0.34, 0.3, 8); tuft.position.set(s * 0.36, -0.2, -0.12); this.headG.add(tuft); }
    const cheekL = this.blob(0xf2b49c, 0.16, 0.1, 0.05), cheekR = this.blob(0xf2b49c, 0.16, 0.1, 0.05);
    cheekL.position.set(-0.27, -0.12, 0.38); cheekR.position.set(0.27, -0.12, 0.38); this.headG.add(cheekL, cheekR);
    const band = new THREE.Mesh(new THREE.TorusGeometry(0.45, 0.055, 6, 20), this.mat(0x2b2f4a)); band.rotation.x = Math.PI / 2; band.position.y = 0.06; this.headG.add(band);
    const lens = this.blob(0xff9a3c, 0.62, 0.26, 0.26, 12); lens.position.set(0, 0.07, 0.36); this.headG.add(lens);
    this.headG.add(this.hatG);
    for (let i = 0; i < 6; i++) { const sg = this.blob(i % 2 ? 0xfff3dd : 0xe8473c, 0.24, 0.12, 0.3, 8); sg.scale.multiplyScalar(0.65); this.hips.add(sg); this.scarf.push(sg); }
    const neck = new THREE.Mesh(new THREE.TorusGeometry(0.15, 0.06, 6, 14), this.mat(0xe8473c)); neck.rotation.x = Math.PI / 2; neck.position.y = 0.9; this.hips.add(neck);
    for (const s of [-1, 1]) {
      const up = this.blob(o.jacket, 1, 1, 1, 10); up.material = this.jacketMat;
      const mit = this.blob(0x2b2f4a, 0.14, 0.15, 0.15, 10);
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 1.25, 5), this.mat(0x2b2f4a));
      this.leanG.add(up, mit, pole); this.arms.push({ s, up, mit, pole });
    }
    this.setHat(o.hat);
    this.shadow = blobShadow(0.75);
    this.root.traverse(m => { if ((m as THREE.Mesh).isMesh) (m as THREE.Mesh).castShadow = !ghost; });
  }

  private blob(col: number, sx: number, sy: number, sz: number, seg = 14): THREE.Mesh {
    const m = new THREE.Mesh(new THREE.SphereGeometry(0.5, seg, Math.max(8, (seg * 0.7) | 0)), this.mat(col));
    m.scale.set(sx, sy, sz);
    return m;
  }
  private box(w: number, h: number, d: number, col: number): THREE.Mesh { return new THREE.Mesh(new THREE.BoxGeometry(w, h, d), this.mat(col)); }

  setHat(id: string): void {
    const H = this.hatG;
    while (H.children.length) H.remove(H.children[0]);
    const add = <T extends THREE.Object3D>(m: T): T => { H.add(m); return m; };
    const cone = (r: number, h: number, seg: number, col: number) => new THREE.Mesh(new THREE.ConeGeometry(r, h, seg), this.mat(col));
    if (id === 'bobble' || id === 'beanie') {
      const cap = add(this.blob(id === 'bobble' ? 0xffc23d : 0x3fb6a8, 0.98, 0.62, 0.98, 16)); cap.position.y = 0.2;
      const rim = add(new THREE.Mesh(new THREE.TorusGeometry(0.45, 0.08, 6, 18), this.mat(id === 'bobble' ? 0xe8473c : 0x2f6fe4))); rim.rotation.x = Math.PI / 2; rim.position.y = 0.14;
      if (id === 'bobble') { const pom = add(this.blob(0xe8473c, 0.32, 0.32, 0.32, 10)); pom.position.y = 0.56; }
    } else if (id === 'viking') {
      const cap = add(this.blob(0x9aa3b5, 0.98, 0.66, 0.98, 16)); cap.position.y = 0.2;
      for (const s of [-1, 1]) { const horn = add(cone(0.11, 0.5, 8, 0xfff3dd)); horn.position.set(s * 0.5, 0.38, 0); horn.rotation.z = -s * 0.9; }
    } else if (id === 'cat') {
      const cap = add(this.blob(0xff8fc7, 0.96, 0.58, 0.96, 16)); cap.position.y = 0.2;
      for (const s of [-1, 1]) { const ear = add(cone(0.17, 0.32, 4, 0xff8fc7)); ear.position.set(s * 0.26, 0.52, 0); ear.rotation.z = -s * 0.25; }
    } else if (id === 'party') {
      const c = add(cone(0.3, 0.75, 12, 0x7b6cff)); c.position.y = 0.62;
      const pom = add(this.blob(0xffc23d, 0.2, 0.2, 0.2)); pom.position.y = 1.02;
    } else if (id === 'crown') {
      const ring = add(new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.38, 0.26, 10, 1, true), this.mat(0xffc23d))); ring.position.y = 0.5;
      (ring.material as THREE.Material).side = THREE.DoubleSide;
      for (let i = 0; i < 5; i++) { const sp = add(cone(0.07, 0.2, 5, 0xffc23d)); const a = (i / 5) * Math.PI * 2; sp.position.set(Math.cos(a) * 0.36, 0.7, Math.sin(a) * 0.36); }
      const gem = add(this.blob(0xe8473c, 0.1, 0.1, 0.1)); gem.position.set(0, 0.52, 0.38);
    } else if (id === 'horns') {
      const cap = add(this.blob(0xf6f8ff, 1.0, 0.66, 1.0, 16)); cap.position.y = 0.2;
      for (const s of [-1, 1]) { const horn = add(cone(0.12, 0.55, 6, 0x7fb3e6)); horn.position.set(s * 0.42, 0.55, 0); horn.rotation.z = -s * 0.5; }
    } else if (id === 'helmet') {
      const cap = add(this.blob(0xfff4e6, 1.02, 0.72, 1.04, 18)); cap.position.y = 0.16;
      const stripe = add(this.blob(0x2f6fe4, 0.22, 0.74, 1.06, 12)); stripe.position.y = 0.17;
    }
  }

  dye(c: number): void { this.jacketMat.color.setHex(c); }
  kick(a: number): void { this.squashV += a; }

  pose(r: PoseState, dt: number, ground: (x: number, z: number) => number): void {
    this.t += dt;
    const R = this.root;
    R.position.set(r.x, r.y, r.z);
    // Align to the smoothed ground normal on the snow; stay upright in the air.
    if (!r.airborne && !r.grinding) {
      const gx = (ground(r.x + 1.2, r.z) - ground(r.x - 1.2, r.z)) / 2.4, gz = (ground(r.x, r.z + 1.2) - ground(r.x, r.z - 1.2)) / 2.4;
      this.nrm.set(-gx, 1, -gz).normalize();
    } else this.nrm.set(0, 1, 0);
    this.tq.setFromUnitVectors(UP, this.nrm); this.q.slerp(this.tq, damp(12, dt)); R.quaternion.copy(this.q);
    this.yawG.rotation.y = r.heading + r.revert;
    const tum = r.tumble;
    this.airG.rotation.set(r.airPitch + (tum ? Math.sin(this.t * 14) * tum * 0.8 : 0), r.airSpin, tum ? Math.sin(this.t * 9) * tum : 0, 'YXZ');
    // Squash & stretch spring.
    this.squashV += (-this.squash * 160 - this.squashV * 14) * dt; this.squash += this.squashV * dt;
    const sq = clamp(this.squash, -0.35, 0.35) * 0.35;
    this.hips.scale.set(1 + sq * 0.6, 1 - sq, 1 + sq * 0.6);
    const crouch = clamp(r.crouch, 0, 1), lean = r.lean, grab = r.grabBlend, gt = r.grabType;
    this.leanG.rotation.z = -lean * 0.42; this.leanG.rotation.x = r.tuck * 0.25;
    const hipY = 1.02 - crouch * 0.4 - grab * 0.25 - r.tuck * 0.12;
    this.hips.position.set(lean * 0.12, hipY, -crouch * 0.12);
    this.hips.rotation.set(0.12 + crouch * 0.55 + r.tuck * 0.45, 0, lean * 0.15);
    this.headG.rotation.set(-crouch * 0.45 - r.tuck * 0.36, 0, 0);
    const spread = r.slide ? 0.1 : 0;
    for (const g of this.skis) {
      const s = g.userData.s as number, gs = grab * (gt === 'mute' ? 0 : s * 0.18);
      // In powder the skis ride under the surface.
      const kx = s * (0.2 + spread) + gs, sink = r.airborne ? 0 : r.sink * 0.28;
      g.position.set(kx, grab * 0.32 + (r.airborne ? 0.05 : 0) - sink, 0);
      g.rotation.set(grab * (gt === 'tail' ? 0.45 : gt === 'nose' ? -0.4 : 0), r.brake && !r.slide ? -s * 0.35 : 0, -lean * 0.55);
      _a.set(kx, 0.32 + grab * 0.32 - sink, 0); _b.set(s * 0.17 + this.hips.position.x, hipY - 0.05, this.hips.position.z);
      this.link(this.thighs[s < 0 ? 0 : 1], _a, _b, 0.25);
    }
    const sp = Math.hypot(r.vx, r.vz);
    for (const a of this.arms) {
      _a.set(a.s * 0.27 + lean * 0.12, hipY + 0.82, -0.02);
      const hand = _b;
      if (grab > 0.2) {
        const sk = this.skis[a.s < 0 ? 0 : 1].position;
        hand.set(sk.x * (gt === 'mute' ? 0.4 : 1), sk.y + 0.4, gt === 'tail' ? -0.55 : gt === 'nose' ? 0.7 : 0.1);
        hand.lerp(_d.set(a.s * 0.7, hipY + 0.3, 0.2), 1 - grab);
      } else if (r.airborne) hand.set(a.s * 0.75, hipY + 0.7 + Math.sin(this.t * 6 + a.s) * 0.04, 0.15);
      else hand.set(a.s * (0.42 - r.tuck * 0.22), hipY + 0.32 + r.tuck * 0.22, 0.42 + r.tuck * 0.24 - crouch * 0.1);
      this.link(a.up, _a, hand, 0.19); a.mit.position.copy(hand);
      a.pole.visible = grab < 0.2;
      a.pole.position.copy(hand).add(_d.set(a.s * 0.05, -0.45, -0.35 - Math.min(0.3, sp * 0.01)));
      a.pole.rotation.set(-0.6 - Math.min(0.5, sp * 0.015) - r.tuck * 0.5, 0, a.s * 0.1);
    }
    const wind = 0.5 + sp * 0.02;
    this.scarf.forEach((sg, i) => {
      sg.position.set(Math.sin(this.t * 7 - i * 0.9) * 0.05 * (i + 1) * wind - lean * i * 0.04, 0.66 - i * (0.02 + crouch * 0.03) + Math.sin(this.t * 9 - i) * 0.02 * Math.min(1, sp * 0.05) * i, -0.22 - i * 0.19);
      sg.rotation.x = -0.3;
    });
    placeShadow(this.shadow, r.x, r.z, ground, Math.max(0, r.y - ground(r.x, r.z)));
  }

  private link(m: THREE.Mesh, a: THREE.Vector3, b: THREE.Vector3, w: number): void {
    m.position.lerpVectors(a, b, 0.5);
    _d.copy(b).sub(a);
    m.scale.set(w, _d.length() + w * 0.6, w);
    m.quaternion.setFromUnitVectors(UP, _d.normalize());
  }
}

/** The yeti: a big fluffy snowboarder. Shares the PoseState so it can race with the same physics. */
export class YetiRig implements Rig {
  readonly root = new THREE.Group();
  private body = new THREE.Group();
  readonly shadow: THREE.Mesh;
  private t = 0;
  private sq = 0;
  private sqV = 0;
  private arms: THREE.Mesh[] = [];

  constructor() {
    const fur = toon(0xf6f8ff), g = this.body;
    this.root.add(g);
    const add = (geo: THREE.BufferGeometry, mat: THREE.Material, x: number, y: number, z: number) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = true; g.add(m); return m; };
    const sph = (r: number) => new THREE.SphereGeometry(r, 14, 10);
    const body = add(new THREE.IcosahedronGeometry(1.25, 1), fur, 0, 1.4, 0); body.scale.set(1, 1.15, 0.9);
    add(new THREE.IcosahedronGeometry(0.85, 1), fur, 0, 2.95, 0);
    const mask = add(sph(0.5), toon(0x7fb3e6), 0, 2.85, 0.5); mask.scale.set(1.1, 0.8, 0.6);
    for (const s of [-1, 1]) {
      const eye = add(sph(0.5), toon(0xffffff), s * 0.22, 2.98, 0.78); eye.scale.set(0.26, 0.3, 0.1);
      const pupil = add(sph(0.5), toon(0x1b2440), s * 0.2, 2.96, 0.83); pupil.scale.set(0.12, 0.15, 0.06);
      const horn = add(new THREE.ConeGeometry(0.13, 0.5, 6), toon(0xfff3dd), s * 0.5, 3.65, 0); horn.rotation.z = -s * 0.5;
      const arm = add(sph(0.5), fur, s * 1.25, 1.5, 0); arm.scale.set(0.5, 1.3, 0.5); arm.rotation.z = s * 0.4; this.arms.push(arm);
      const foot = add(sph(0.5), toon(0x7fb3e6), s * 0.5, 0.15, 0.15); foot.scale.set(0.6, 0.3, 0.9);
    }
    const mouth = add(sph(0.5), toon(0x1b2440), 0, 2.62, 0.82); mouth.scale.set(0.3, 0.1, 0.05);
    add(new THREE.BoxGeometry(1.1, 0.12, 3), toon(0x7b6cff), 0, 0.05, 0);
    g.scale.setScalar(0.82);
    this.shadow = blobShadow(1.3);
  }

  kick(a: number): void { this.sqV += a; }

  pose(r: PoseState, dt: number, ground: (x: number, z: number) => number): void {
    this.t += dt;
    this.root.position.set(r.x, r.y, r.z);
    this.root.rotation.set(0, r.heading + r.revert + Math.PI / 2 * 0.0, 0);
    this.sqV += (-this.sq * 120 - this.sqV * 10) * dt; this.sq += this.sqV * dt;
    const s = clamp(this.sq, -0.3, 0.3) * 0.3;
    this.body.scale.set(0.82 * (1 + s * 0.5), 0.82 * (1 - s), 0.82 * (1 + s * 0.5));
    this.body.rotation.set(r.airPitch + (r.tumble ? Math.sin(this.t * 12) * r.tumble : 0), r.airSpin, -r.lean * 0.35, 'YXZ');
    this.body.position.y = r.airborne ? 0 : Math.abs(Math.sin(this.t * 6)) * 0.08;
    this.arms.forEach((a, i) => { a.rotation.z = (i ? -1 : 1) * (0.4 + (r.airborne ? 0.9 : 0.2 * Math.sin(this.t * 4 + i))); });
    placeShadow(this.shadow, r.x, r.z, ground, Math.max(0, r.y - ground(r.x, r.z)));
  }
}

export function makePenguin(): THREE.Group {
  const g = new THREE.Group();
  const b = (col: number, sx: number, sy: number, sz: number, x: number, y: number, z: number) => {
    const m = new THREE.Mesh(new THREE.SphereGeometry(0.5, 12, 9), toon(col)); m.scale.set(sx, sy, sz); m.position.set(x, y, z); m.castShadow = true; g.add(m); return m;
  };
  b(0x26304d, 0.8, 1.1, 0.75, 0, 0.55, 0);
  b(0xfffaf3, 0.6, 0.85, 0.5, 0, 0.5, 0.16);
  b(0x26304d, 0.62, 0.58, 0.58, 0, 1.2, 0);
  const beak = new THREE.Mesh(new THREE.ConeGeometry(0.08, 0.22, 6), toon(0xffa53c)); beak.rotation.x = Math.PI / 2; beak.position.set(0, 1.17, 0.32); g.add(beak);
  for (const s of [-1, 1]) {
    b(0xffffff, 0.13, 0.13, 0.05, s * 0.13, 1.28, 0.26); b(0x111111, 0.06, 0.07, 0.03, s * 0.12, 1.27, 0.29);
    b(0xffa53c, 0.22, 0.07, 0.3, s * 0.15, 0.03, 0.12);
    const w = b(0x26304d, 0.14, 0.55, 0.3, s * 0.42, 0.6, 0); w.rotation.z = s * 0.3;
  }
  return g;
}
