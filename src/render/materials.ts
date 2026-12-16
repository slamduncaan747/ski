import * as THREE from 'three';

// Smooth 16-step light ramp: soft painterly falloff rather than hard cartoon bands.
const rampData = new Uint8Array(16 * 4);
for (let i = 0; i < 16; i++) {
  const v = Math.round(255 * (0.34 + 0.66 * Math.pow(i / 15, 0.8)));
  rampData.set([v, v, v, 255], i * 4);
}
export const RAMP = new THREE.DataTexture(rampData, 16, 1, THREE.RGBAFormat);
RAMP.minFilter = RAMP.magFilter = THREE.LinearFilter;
RAMP.needsUpdate = true;

const cache = new Map<string, THREE.MeshToonMaterial>();

/** Toon material. Pass `fresh` for one that will be mutated (dyed, faded). Otherwise shared per colour. */
export function toon(color: number, o: THREE.MeshToonMaterialParameters = {}, fresh = false): THREE.MeshToonMaterial {
  const simple = !fresh && Object.keys(o).length === 0;
  if (simple) {
    const key = color.toString(16);
    let m = cache.get(key);
    if (!m) cache.set(key, m = new THREE.MeshToonMaterial({ color, gradientMap: RAMP }));
    return m;
  }
  return new THREE.MeshToonMaterial({ color, gradientMap: RAMP, ...o });
}

export const INK = 0x1b2440;

/** A plane sign with canvas-drawn text, visible from both sides. */
export function textSign(text: string, bg: string, w: number, h: number, fg = '#fff8ea'): THREE.Group {
  const c = document.createElement('canvas');
  c.width = 512; c.height = Math.max(64, Math.round((512 * h) / w));
  const g = c.getContext('2d')!;
  g.fillStyle = bg; g.beginPath(); g.roundRect(4, 4, c.width - 8, c.height - 8, 26); g.fill();
  g.lineWidth = 8; g.strokeStyle = '#1b2440'; g.stroke();
  g.fillStyle = fg; g.font = `${Math.round(c.height * 0.56)}px Anton, Impact, Arial Black, sans-serif`;
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText(text, c.width / 2, c.height / 2 + 3, c.width - 50);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
  const geo = new THREE.PlaneGeometry(w, h), mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, fog: true });
  const grp = new THREE.Group(), a = new THREE.Mesh(geo, mat), b = new THREE.Mesh(geo, mat);
  b.rotation.y = Math.PI; grp.add(a, b);
  return grp;
}

/** Name tag sprite floating over rivals. */
export function nameTag(text: string, color: string): THREE.Sprite {
  const c = document.createElement('canvas');
  c.width = 256; c.height = 64;
  const g = c.getContext('2d')!;
  g.font = '34px Anton, Impact, sans-serif';
  const w = Math.min(244, g.measureText(text).width + 34);
  g.fillStyle = color; g.beginPath(); g.roundRect((256 - w) / 2, 8, w, 48, 20); g.fill();
  g.lineWidth = 5; g.strokeStyle = '#1b2440'; g.stroke();
  g.fillStyle = '#fff'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(text, 128, 34);
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthTest: false, transparent: true }));
  s.scale.set(2.6, 0.65, 1); s.renderOrder = 10;
  return s;
}

/** Dispose every geometry/material/texture under an object. Shared cached materials are skipped. */
export function disposeTree(root: THREE.Object3D): void {
  const shared = new Set<THREE.Material>(cache.values());
  root.traverse(o => {
    const m = o as THREE.Mesh;
    if (m.geometry) m.geometry.dispose();
    const mats = Array.isArray(m.material) ? m.material : m.material ? [m.material] : [];
    for (const mat of mats) {
      if (shared.has(mat)) continue;
      for (const v of Object.values(mat)) if (v instanceof THREE.Texture && v !== RAMP) v.dispose();
      mat.dispose();
    }
  });
}
