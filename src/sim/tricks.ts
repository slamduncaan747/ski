import { TAU } from '../core/math';

export type GrabType = 'mute' | 'indy' | 'nose' | 'tail';
export interface GrabRecord { type: GrabType; t: number }
/** A scored trick. `rot` counts full rotations (360s of spin plus flips): each one multiplies the combo. */
export interface Trick { name: string; pts: number; rot: number }

export const GRAB_NAMES: Record<GrabType, string> = { mute: 'Mute', indy: 'Indy', nose: 'Nose Grab', tail: 'Tail Grab' };

/** Rotation counts from raw air angles. */
export function rotations(spin: number, pitch: number): { spinDeg: number; flips: number; back: boolean; left: boolean } {
  const spinK = Math.round(spin / Math.PI);
  return { spinDeg: Math.abs(spinK) * 180, flips: Math.round(Math.abs(pitch) / TAU), back: pitch < 0, left: spin > 0 };
}

/** Name and score an air from its final rotation, grabs and hang time. Returns null for a plain hop. */
export function airTrick(spin: number, pitch: number, grabs: GrabRecord[], airTime: number): Trick | null {
  const { spinDeg, flips, back } = rotations(spin, pitch);
  const held = grabs.filter(g => g.t >= 0.2);
  let name = '';
  let pts = 0;
  if (flips && spinDeg >= 360) {
    name = (flips >= 2 ? 'Double ' : '') + (back ? 'Cork ' : 'Misty ') + spinDeg;
    pts = (spinDeg / 180) * 130 + flips * 520;
    pts *= 1.3;
  } else if (flips) {
    name = (flips === 2 ? 'Double ' : flips >= 3 ? 'Triple ' : '') + (back ? 'Backflip' : 'Frontflip');
    pts = flips * 520 * (flips > 1 ? 1.2 : 1);
  } else if (spinDeg >= 180) {
    name = String(spinDeg);
    pts = (spinDeg / 180) * 130 * (spinDeg >= 720 ? 1.15 : 1);
  }
  for (const g of held) {
    const tweak = g.t > 0.8;
    name += (name ? ' ' : '') + (tweak ? 'Tweaked ' : '') + GRAB_NAMES[g.type];
    pts += 150 + Math.min(g.t, 2) * 260;
  }
  if (held.length > 1) pts *= 1.1;
  if (!name) {
    if (airTime < 0.85) return null;
    return { name: 'Big Air', pts: Math.round(80 + airTime * 70), rot: 0 };
  }
  if (airTime > 1.3) pts += 120;
  return { name, pts: Math.round(pts), rot: Math.floor(spinDeg / 360) + flips };
}

export function grindTrick(kind: 'rail' | 'box' | 'log', t: number): Trick {
  const name = kind === 'box' ? 'Boxslide' : kind === 'log' ? 'Log Slide' : '50-50 Grind';
  return { name, pts: Math.round(150 + t * 330), rot: 0 };
}
