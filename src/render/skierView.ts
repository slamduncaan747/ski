import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { clamp, damp, lerp } from '../core/math';
import type { Skier } from '../sim/skier';
import type { Library } from './assets';

export interface Look3 { jacket: number; accent: number; pants: number; hat: string }

const UPV = new THREE.Vector3(0, 1, 0);

/**
 * A posed skier: the Blender rig cloned and recoloured, then driven every frame from the simulation:
 * leaning into carves from the feet, tucking on straights, knees soaking landings, flips for tricks.
 */
export class SkierView {
  readonly root = new THREE.Group();
  private spin = new THREE.Group();
  private lean = new THREE.Group();
  private n: Record<string, THREE.Object3D> = {};
  private crouch = 0.3; private roll = 0; private yawVis = 0; private stunSpin = 0; private air = 0;
  private qa = new THREE.Quaternion(); private qb = new THREE.Quaternion(); private nrm = new THREE.Vector3();
  private mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55, metalness: 0.05 });

  constructor(lib: Library, look: Look3) {
    const rig = lib.skier.clone(true);
    const recolor = (name: string, c: THREE.Color): THREE.Color => {
      if (name === 'Jacket') return c.setHex(look.jacket);
      if (name === 'Accent' || name === 'Hat') return c.setHex(look.accent);
      if (name === 'Pants') return c.setHex(look.pants);
      return c;
    };
    bakeRig(rig, recolor, this.mat);
    for (const k of ['pelvis', 'torso', 'head', 'armL', 'armR', 'thighL', 'thighR', 'shinL', 'shinR', 'skiL', 'skiR']) {
      const o = rig.getObjectByName(k);
      if (o) this.n[k] = o;
    }
    // Feet-pivot lean, centre-of-mass spin.
    this.spin.position.y = 0.8; this.lean.position.y = -0.8;
    this.root.add(this.spin); this.spin.add(this.lean);
    for (const c of [...rig.children]) this.lean.add(c);
    const hat = lib.hats.get(look.hat);
    if (hat && this.n.head) {
      const h = hat.clone(true);
      bakeRig(h, recolor, this.mat);
      this.n.head.add(h);
    }
  }

  update(sk: Skier, dt: number, time: number): void {
    const R = this.root;
    R.visible = sk.respawnT <= 0 || Math.floor(time * 10) % 2 === 0 && sk.respawnT < 0.4;
    if (sk.invulnT > 0) R.visible = Math.floor(time * 14) % 3 !== 0;
    R.position.set(sk.x, sk.y, sk.z);
    // Stand on the snow's normal on the ground; ease to upright in the air.
    const g = sk.grounded ? 1 : 0;
    this.air = lerp(this.air, 1 - g, damp(8, dt));
    this.nrm.set(sk.nx, sk.ny, sk.nz).lerp(UPV, this.air * 0.8 + 0.25).normalize();
    this.qa.setFromUnitVectors(UPV, this.nrm);
    this.yawVis = sk.yaw;
    this.qb.setFromAxisAngle(UPV, this.yawVis);
    R.quaternion.copy(this.qa).multiply(this.qb);

    const steer = sk.steerNow, spd = sk.speed;
    const targetRoll = sk.grounded ? -steer * clamp(spd / 18, 0.2, 1) * 0.62 : -steer * 0.2;
    this.roll = lerp(this.roll, targetRoll, damp(9, dt));
    this.lean.rotation.z = this.roll;
    // Tricks: a flip; stun: a spin.
    if (sk.trickT > 0) this.spin.rotation.x = -(1 - sk.trickT / 0.55) * Math.PI * 2;
    else this.spin.rotation.x = lerp(this.spin.rotation.x % (Math.PI * 2), 0, damp(12, dt));
    if (sk.stunT > 0) this.stunSpin += dt * 14; else this.stunSpin = lerp(this.stunSpin % (Math.PI * 2), 0, damp(10, dt));
    this.spin.rotation.y = this.stunSpin;

    // Crouch: tucked when running straight and fast, deep in carves, knees up in the air.
    const tuck = Math.abs(steer) < 0.2 && spd > 12 ? 1 : 0;
    const want = !sk.grounded ? 0.75 : clamp(0.25 + tuck * 0.45 + Math.abs(steer) * 0.3, 0, 0.85);
    this.crouch = lerp(this.crouch, want, damp(7, dt));
    const c = this.crouch, n = this.n;
    const hip = 0.63 - c * 0.2;
    if (n.pelvis) { n.pelvis.position.y = hip + 0.03; n.pelvis.rotation.x = c * 0.35; }
    if (n.torso) n.torso.rotation.x = c * 0.45;
    if (n.head) n.head.rotation.x = -c * 0.6;
    const L1 = 0.31, L2 = 0.29, D = clamp(hip - 0.04, 0.25, L1 + L2 - 0.001);
    const a1 = Math.acos(clamp((L1 * L1 + D * D - L2 * L2) / (2 * L1 * D), -1, 1));
    const kb = Math.PI - Math.acos(clamp((L1 * L1 + L2 * L2 - D * D) / (2 * L1 * L2), -1, 1));
    const pel = c * 0.35;
    for (const s of ['L', 'R']) {
      if (n['thigh' + s]) n['thigh' + s].rotation.x = -a1 - pel;
      if (n['shin' + s]) n['shin' + s].rotation.x = kb;
    }
    // Arms: forward in a tuck, out for balance in a carve, wide in the air.
    const armX = -0.35 - tuck * 0.6 - c * 0.2, out = 0.12 + Math.abs(steer) * 0.25 + (1 - g) * 0.5;
    if (n.armL) { n.armL.rotation.x = armX + Math.sin(time * 3) * 0.03; n.armL.rotation.z = -out; }
    if (n.armR) { n.armR.rotation.x = armX - Math.sin(time * 3) * 0.03; n.armR.rotation.z = out; }
    // Skis stay flatter than the body.
    for (const s of ['skiL', 'skiR']) if (n[s]) n[s].rotation.z = -this.roll * 0.45;
  }
}

/**
 * One draw call per body part: bake each primitive's (recoloured) material colour into vertex colours and
 * merge the primitives that glTF split by material back into a single mesh.
 */
function bakeRig(root: THREE.Object3D, recolor: (name: string, c: THREE.Color) => THREE.Color, mat: THREE.Material): void {
  const groups: THREE.Object3D[] = [];
  root.traverse(o => groups.push(o));
  for (const node of groups) {
    const prims = (node as THREE.Mesh).isMesh ? [node as THREE.Mesh] : node.children.filter(c => (c as THREE.Mesh).isMesh && c.children.length === 0) as THREE.Mesh[];
    if (!prims.length) continue;
    const geos = prims.map(m => {
      let g = m.geometry.clone();
      if (g.index) g = g.toNonIndexed();
      for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal') g.deleteAttribute(k);
      if (m !== node) g.applyMatrix4(m.matrix);
      const src = m.material as THREE.MeshStandardMaterial;
      const c = recolor(src.name, src.color.clone());
      const n = g.attributes.position.count, col = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) { col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b; }
      g.setAttribute('color', new THREE.BufferAttribute(col, 3));
      return g;
    });
    const merged = mergeGeometries(geos)!;
    if ((node as THREE.Mesh).isMesh) {
      const m = node as THREE.Mesh;
      m.geometry = merged; m.material = mat; m.castShadow = true;
    } else {
      for (const p of prims) node.remove(p);
      const m = new THREE.Mesh(merged, mat);
      m.castShadow = true;
      node.add(m);
    }
  }
}
