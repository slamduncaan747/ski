import * as THREE from 'three';

function canvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  return [c, c.getContext('2d')!];
}

function tex(c: HTMLCanvasElement, repeat = true, srgb = true): THREE.CanvasTexture {
  const t = new THREE.CanvasTexture(c);
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

/** Groomed corduroy: fine ridges running down the track, a little sparkle. */
export function corduroy(): THREE.CanvasTexture {
  const [c, g] = canvas(256, 256);
  g.fillStyle = '#ffffff'; g.fillRect(0, 0, 256, 256);
  for (let x = 0; x < 256; x += 8) {
    const grd = g.createLinearGradient(x, 0, x + 8, 0);
    grd.addColorStop(0, 'rgba(160,180,210,0.0)');
    grd.addColorStop(0.5, 'rgba(150,172,205,0.28)');
    grd.addColorStop(1, 'rgba(160,180,210,0.0)');
    g.fillStyle = grd; g.fillRect(x, 0, 8, 256);
  }
  for (let i = 0; i < 1400; i++) {
    const v = Math.random();
    g.fillStyle = v > 0.97 ? 'rgba(255,255,255,1)' : `rgba(140,160,195,${0.05 + v * 0.08})`;
    g.fillRect(Math.random() * 256, Math.random() * 256, 1 + Math.random() * 2, 1 + Math.random() * 2);
  }
  return tex(c);
}

/** Powder/terrain snow: soft mottling. */
export function powder(): THREE.CanvasTexture {
  const [c, g] = canvas(256, 256);
  g.fillStyle = '#ffffff'; g.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 260; i++) {
    const r = 6 + Math.random() * 26, x = Math.random() * 256, y = Math.random() * 256;
    const grd = g.createRadialGradient(x, y, 0, x, y, r);
    grd.addColorStop(0, `rgba(170,190,220,${0.05 + Math.random() * 0.08})`);
    grd.addColorStop(1, 'rgba(170,190,220,0)');
    g.fillStyle = grd;
    for (const dx of [-256, 0, 256]) for (const dy of [-256, 0, 256]) { g.beginPath(); g.arc(x + dx, y + dy, r, 0, Math.PI * 2); g.fill(); }
  }
  return tex(c);
}

/** Safety netting along the track edge (orange mesh with see-through holes) and other fence styles. */
export function fence(kind: 'net' | 'ice' | 'wood' | 'rope'): THREE.CanvasTexture {
  const [c, g] = canvas(128, 64);
  g.clearRect(0, 0, 128, 64);
  if (kind === 'net') {
    g.strokeStyle = '#ff7a1a'; g.lineWidth = 2.2;
    for (let x = -64; x < 192; x += 9) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x + 32, 64); g.stroke(); g.beginPath(); g.moveTo(x + 32, 0); g.lineTo(x, 64); g.stroke(); }
    g.fillStyle = '#ff7a1a'; g.fillRect(0, 0, 128, 6); g.fillRect(0, 58, 128, 6);
    g.fillStyle = '#1e5fd6'; g.fillRect(0, 0, 128, 3);
  } else if (kind === 'ice') {
    const grd = g.createLinearGradient(0, 0, 0, 64);
    grd.addColorStop(0, 'rgba(210,245,255,0.95)'); grd.addColorStop(1, 'rgba(120,200,255,0.55)');
    g.fillStyle = grd; g.fillRect(0, 0, 128, 64);
    g.strokeStyle = 'rgba(255,255,255,0.8)'; g.lineWidth = 1.5;
    for (let i = 0; i < 9; i++) { g.beginPath(); const x = Math.random() * 128; g.moveTo(x, 0); g.lineTo(x + (Math.random() - 0.5) * 30, 64); g.stroke(); }
  } else if (kind === 'wood') {
    for (let y = 0; y < 64; y += 16) {
      g.fillStyle = y % 32 === 0 ? '#8e5c3b' : '#7a4c30'; g.fillRect(0, y + 1, 128, 14);
    }
    g.fillStyle = '#e8383d'; g.fillRect(0, 0, 64, 8); g.fillStyle = '#ffffff'; g.fillRect(64, 0, 64, 8);
  } else {
    g.fillStyle = '#c9a46a'; g.fillRect(0, 6, 128, 4); g.fillRect(0, 36, 128, 4);
  }
  return tex(c);
}

/** Dash pad arrows (scrolled by the renderer). */
export function arrows(): THREE.CanvasTexture {
  const [c, g] = canvas(64, 128);
  const grd = g.createLinearGradient(0, 0, 0, 128);
  grd.addColorStop(0, '#ffef5a'); grd.addColorStop(1, '#ff7a1a');
  g.fillStyle = 'rgba(255,120,30,0.35)'; g.fillRect(0, 0, 64, 128);
  g.fillStyle = grd;
  for (const y of [8, 72]) { g.beginPath(); g.moveTo(6, y + 40); g.lineTo(32, y + 8); g.lineTo(58, y + 40); g.lineTo(58, y + 54); g.lineTo(32, y + 22); g.lineTo(6, y + 54); g.closePath(); g.fill(); }
  return tex(c);
}

export function checker(): THREE.CanvasTexture {
  const [c, g] = canvas(64, 16);
  for (let x = 0; x < 8; x++) for (let y = 0; y < 2; y++) { g.fillStyle = (x + y) % 2 ? '#111' : '#fff'; g.fillRect(x * 8, y * 8, 8, 8); }
  const t = tex(c); t.magFilter = THREE.NearestFilter;
  return t;
}

/** Soft round sprite for particles. */
export function dot(): THREE.CanvasTexture {
  const [c, g] = canvas(64, 64);
  const grd = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grd.addColorStop(0, 'rgba(255,255,255,1)'); grd.addColorStop(0.4, 'rgba(255,255,255,0.75)'); grd.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grd; g.fillRect(0, 0, 64, 64);
  return tex(c, false);
}

/** Item box glass: rainbow gradient faces. */
export function rainbow(): THREE.CanvasTexture {
  const [c, g] = canvas(128, 128);
  const grd = g.createLinearGradient(0, 0, 128, 128);
  ['#ff4d6d', '#ffb02e', '#ffe14d', '#4dff88', '#4dc3ff', '#a64dff'].forEach((col, i, a) => grd.addColorStop(i / (a.length - 1), col));
  g.fillStyle = grd; g.fillRect(0, 0, 128, 128);
  g.fillStyle = 'rgba(255,255,255,0.55)'; g.fillRect(10, 10, 108, 108);
  g.clearRect(18, 18, 92, 92);
  g.fillStyle = 'rgba(255,255,255,0.18)'; g.fillRect(18, 18, 92, 92);
  return tex(c, false);
}
