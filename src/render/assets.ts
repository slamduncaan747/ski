import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import assetsUrl from '../assets/models/assets.json?url';

/** One prop model, merged for instancing: lit part, optional glowing part, and its size. */
export interface Model {
  lit: THREE.BufferGeometry | null;
  glow: THREE.BufferGeometry | null;
  radius: number;
  height: number;
}

/** The skier rig template and the hats, kept as node trees. */
export interface Library {
  models: Map<string, Model>;
  skier: THREE.Object3D;
  hats: Map<string, THREE.Object3D>;
  get(name: string): Model;
}

const EMPTY: Model = { lit: null, glow: null, radius: 1, height: 1 };

/** Bake each mesh's material colour into vertex colours and merge per asset (one draw call per asset). */
function mergeAsset(root: THREE.Object3D): Model {
  root.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(root.matrixWorld).invert();
  const lit: THREE.BufferGeometry[] = [], glow: THREE.BufferGeometry[] = [];
  root.traverse(o => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    const mat = m.material as THREE.MeshStandardMaterial;
    let g = m.geometry.clone();
    g.applyMatrix4(new THREE.Matrix4().multiplyMatrices(inv, m.matrixWorld));
    if (g.index) g = g.toNonIndexed();
    for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal') g.deleteAttribute(k);
    if (!g.attributes.normal) g.computeVertexNormals();
    const c = mat.color ?? new THREE.Color(1, 1, 1);
    const n = g.attributes.position.count, col = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b; }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    (mat.name.startsWith('glow') ? glow : lit).push(g);
  });
  const L = lit.length ? mergeGeometries(lit) : null, G = glow.length ? mergeGeometries(glow) : null;
  const box = new THREE.Box3();
  for (const g of [L, G]) if (g) { g.computeBoundingBox(); box.union(g.boundingBox!); g.computeBoundingSphere(); g.userData.keep = true; }
  const size = box.getSize(new THREE.Vector3());
  return { lit: L, glow: G, radius: Math.max(size.x, size.z) / 2, height: size.y };
}

export async function loadLibrary(): Promise<Library> {
  const gltf = await new GLTFLoader().loadAsync(assetsUrl);
  const models = new Map<string, Model>();
  const hats = new Map<string, THREE.Object3D>();
  let skier: THREE.Object3D | null = null;
  for (const root of [...gltf.scene.children]) {
    root.position.set(0, 0, 0); root.rotation.set(0, 0, 0); root.scale.set(1, 1, 1);
    if (root.name === 'skier') skier = root;
    else if (root.name.startsWith('hat_')) hats.set(root.name.slice(4), root);
    else models.set(root.name, mergeAsset(root));
  }
  if (!skier) throw new Error('assets.json has no skier');
  return { models, skier, hats, get: (n: string) => models.get(n) ?? EMPTY };
}
