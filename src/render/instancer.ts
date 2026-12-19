import * as THREE from 'three';
import type { Library } from './assets';

/** Shared materials for every merged prop: vertex-coloured lit surfaces and self-lit glows. */
export const MATS = {
  lit: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.82, metalness: 0.0 }),
  litDouble: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.82, metalness: 0.0, side: THREE.DoubleSide }),
  glow: new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false }),
};

const CHUNK = 240;

/**
 * Collects placements of library models and builds instanced meshes, split into spatial chunks so the
 * camera and the shadow camera can skip what they can't see.
 */
for (const m of Object.values(MATS)) m.userData.keep = true;

export class Instancer {
  private items = new Map<string, { m: THREE.Matrix4; c?: THREE.Color }[]>();
  constructor(private readonly lib: Library) {}

  add(model: string, m: THREE.Matrix4, color?: THREE.Color): void {
    let a = this.items.get(model);
    if (!a) this.items.set(model, (a = []));
    a.push({ m: m.clone(), c: color });
  }

  /** Upright placement: position, yaw, uniform scale. */
  put(model: string, x: number, y: number, z: number, yaw = 0, s = 1, color?: THREE.Color, sy = s): void {
    const m = new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromAxisAngle(UP, yaw), new THREE.Vector3(s, sy, s));
    this.add(model, m, color);
  }

  build(opts: { shadows?: boolean; double?: Set<string> } = {}): THREE.Group {
    const g = new THREE.Group();
    const v = new THREE.Vector3();
    for (const [name, list] of this.items) {
      const model = this.lib.get(name);
      const chunks = new Map<string, typeof list>();
      for (const it of list) {
        v.setFromMatrixPosition(it.m);
        const key = Math.floor(v.x / CHUNK) + ',' + Math.floor(v.z / CHUNK);
        let a = chunks.get(key);
        if (!a) chunks.set(key, (a = []));
        a.push(it);
      }
      for (const part of [model.lit, model.glow]) {
        if (!part) continue;
        const glow = part === model.glow;
        for (const arr of chunks.values()) {
          const mat = glow ? MATS.glow : opts.double?.has(name) ? MATS.litDouble : MATS.lit;
          const im = new THREE.InstancedMesh(part, mat, arr.length);
          arr.forEach((it, i) => { im.setMatrixAt(i, it.m); if (it.c) im.setColorAt(i, it.c); });
          im.instanceMatrix.needsUpdate = true;
          if (im.instanceColor) im.instanceColor.needsUpdate = true;
          im.computeBoundingSphere();
          im.castShadow = !!opts.shadows && !glow;
          im.receiveShadow = !glow;
          im.name = name;
          g.add(im);
        }
      }
    }
    return g;
  }
}

export const UP = new THREE.Vector3(0, 1, 0);
