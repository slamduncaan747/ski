import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

const _inv = new THREE.Matrix4(), _m = new THREE.Matrix4();

/**
 * Bake every static mesh under `root` into one mesh per material (in root-local space), so a course's
 * hundreds of posts, signs, huts and rocks cost a handful of draw calls. Subtrees in `skip`, instanced
 * meshes and meshes flagged `userData.noMerge` are left alone.
 */
export function mergeStatic(root: THREE.Object3D, skip: ReadonlySet<THREE.Object3D> = new Set()): number {
  root.updateMatrixWorld(true);
  _inv.copy(root.matrixWorld).invert();
  const groups = new Map<string, { mat: THREE.Material; geos: THREE.BufferGeometry[]; cast: boolean; recv: boolean; meshes: THREE.Mesh[] }>();
  const visit = (o: THREE.Object3D) => {
    if (skip.has(o) || !o.visible) return;
    const m = o as THREE.Mesh;
    if (m.isMesh && !(m as THREE.InstancedMesh).isInstancedMesh && !m.userData.noMerge && !Array.isArray(m.material) && m.geometry.attributes.position) {
      const mat = m.material as THREE.Material & { map?: THREE.Texture | null; vertexColors?: boolean };
      const needUv = !!mat.map, needCol = !!mat.vertexColors;
      const src = m.geometry;
      if ((!needUv || src.attributes.uv) && (!needCol || src.attributes.color)) {
        let g = src.index ? src.toNonIndexed() : src.clone();
        for (const k of Object.keys(g.attributes)) if (!(k === 'position' || k === 'normal' || (k === 'uv' && needUv) || (k === 'color' && needCol))) g.deleteAttribute(k);
        if (!g.attributes.normal) g.computeVertexNormals();
        g.morphAttributes = {};
        _m.multiplyMatrices(_inv, m.matrixWorld);
        g.applyMatrix4(_m);
        if (_m.determinant() < 0) g = flipWinding(g);
        const key = `${mat.uuid}|${Object.keys(g.attributes).sort().join(',')}|${m.castShadow}|${m.receiveShadow}`;
        let grp = groups.get(key);
        if (!grp) groups.set(key, grp = { mat, geos: [], cast: m.castShadow, recv: m.receiveShadow, meshes: [] });
        grp.geos.push(g); grp.meshes.push(m);
      }
    }
    for (const c of [...o.children]) visit(c);
  };
  visit(root);
  let saved = 0;
  for (const g of groups.values()) {
    if (g.geos.length < 2) { g.geos.forEach(x => x.dispose()); continue; }
    const merged = mergeGeometries(g.geos, false);
    g.geos.forEach(x => x.dispose());
    if (!merged) continue;
    merged.computeBoundingSphere();
    const mesh = new THREE.Mesh(merged, g.mat);
    mesh.castShadow = g.cast; mesh.receiveShadow = g.recv;
    root.add(mesh);
    for (const m of g.meshes) m.removeFromParent();
    saved += g.meshes.length - 1;
  }
  return saved;
}

function flipWinding(g: THREE.BufferGeometry): THREE.BufferGeometry {
  for (const a of Object.values(g.attributes) as THREE.BufferAttribute[]) {
    const s = a.itemSize, arr = a.array as Float32Array;
    for (let t = 0; t + 2 < a.count; t += 3) for (let k = 0; k < s; k++) {
      const i1 = (t + 1) * s + k, i2 = (t + 2) * s + k, v = arr[i1];
      arr[i1] = arr[i2]; arr[i2] = v;
    }
  }
  return g;
}
