import type { Track } from '../track/track';

export interface MapFit { scale: number; ox: number; oy: number; ca: number; sa: number; cx: number; cz: number }

/** Fit a track's top-down shape into a w x h box, rotated so the course runs from top to bottom. */
export function fitTrack(t: Track, w: number, h: number, pad: number): MapFit {
  const n = t.n, dx = t.cx[n - 1] - t.cx[0], dz = t.cz[n - 1] - t.cz[0];
  const a = Math.atan2(dx, dz);
  const ca = Math.cos(a), sa = Math.sin(a);
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (let i = 0; i < n; i += 4) {
    const x = t.cx[i] * ca - t.cz[i] * sa, y = t.cx[i] * sa + t.cz[i] * ca;
    x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
  }
  const scale = Math.min((w - pad * 2) / (x1 - x0 || 1), (h - pad * 2) / (y1 - y0 || 1));
  return { scale, ox: w / 2 - (x0 + x1) / 2 * scale, oy: h / 2 - (y0 + y1) / 2 * scale, ca, sa, cx: 0, cz: 0 };
}

export function project(f: MapFit, x: number, z: number): [number, number] {
  return [f.ox + (x * f.ca - z * f.sa) * f.scale, f.oy + (x * f.sa + z * f.ca) * f.scale];
}

/** Draw the course: dark outline, coloured road, start and finish ticks. */
export function drawTrack(ctx: CanvasRenderingContext2D, t: Track, f: MapFit, width: number, road = '#ffffff', edge = 'rgba(20,26,51,.85)'): void {
  ctx.lineJoin = 'round'; ctx.lineCap = 'round';
  const path = () => {
    ctx.beginPath();
    for (let i = 0; i < t.n; i += 3) { const [x, y] = project(f, t.cx[i], t.cz[i]); if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y); }
  };
  path(); ctx.strokeStyle = edge; ctx.lineWidth = width + 4; ctx.stroke();
  path(); ctx.strokeStyle = road; ctx.lineWidth = width; ctx.stroke();
  const [sx, sy] = project(f, t.cx[20], t.cz[20]);
  const fi = Math.min(t.n - 1, Math.round(t.finishS));
  const [fx, fy] = project(f, t.cx[fi], t.cz[fi]);
  ctx.fillStyle = '#2fd17a'; ctx.beginPath(); ctx.arc(sx, sy, width * 0.9, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#141a33'; ctx.fillRect(fx - width, fy - width, width * 2, width * 2);
  ctx.fillStyle = '#fff'; ctx.fillRect(fx - width, fy - width, width, width); ctx.fillRect(fx, fy, width, width);
}
