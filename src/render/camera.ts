import * as THREE from 'three';
import { clamp, damp, smooth, wrapAngle } from '../core/math';
import type { World } from '../world/world';

export type CamMode = 'chase' | 'high' | 'orbit' | 'intro';
export interface CamTarget { x: number; y: number; z: number; vx: number; vz: number; airborne: boolean; flow: boolean }

/** Chase camera that sits behind the skier's line of travel, blended with the fall line for calm framing. */
export class CameraRig {
  readonly cam: THREE.PerspectiveCamera;
  mode: CamMode = 'chase';
  style: 'chase' | 'high' = 'chase';
  shake = 0;
  private yaw = 0;
  private camX = 0;
  private camY = 0;
  private off = new THREE.Vector3();
  private look = new THREE.Vector3();
  private snapNext = true;
  private orbitA = 0;
  private introT = 0;
  private dip = 0;
  private dipV = 0;
  private a = new THREE.Vector3();
  private b = new THREE.Vector3();

  constructor(cam: THREE.PerspectiveCamera) { this.cam = cam; }

  snap(): void { this.snapNext = true; }
  /** Downward camera kick on hard landings. */
  bump(a: number): void { this.dipV -= a; }
  startIntro(): void { this.mode = 'intro'; this.introT = 0; this.snapNext = true; }
  startOrbit(): void { this.mode = 'orbit'; this.orbitA = this.yaw + Math.PI * 0.85; }

  update(dt: number, t: CamTarget, world: World): void {
    const C = this.cam, T = world.terrain, snap = this.snapNext;
    const k = (n: number) => (snap ? 1 : damp(n, dt));
    const v = Math.hypot(t.vx, t.vz), tall = C.aspect < 0.8;
    const g = T.heightAt(t.x, t.z);
    this.dipV += (-this.dip * 90 - this.dipV * 12) * dt; this.dip += this.dipV * dt;

    if (this.mode === 'orbit') {
      this.orbitA += dt * 0.22;
      const R = 9, x = t.x + Math.sin(this.orbitA) * R, z = t.z + Math.cos(this.orbitA) * R;
      C.position.set(x, Math.max(T.heightAt(x, z) + 1.5, t.y + 3.2), z);
      C.lookAt(t.x, t.y + 1.2, t.z);
      this.fov(dt, 52);
      this.snapNext = false;
      return;
    }

    // Blend the run direction with the direction of travel.
    const fall = T.fallYaw(t.z);
    let yawT = fall;
    if (v > 3) yawT = fall + clamp(wrapAngle(Math.atan2(t.vx, t.vz) - fall) * 0.5, -0.55, 0.55);
    if (snap) this.yaw = yawT;
    this.yaw += wrapAngle(yawT - this.yaw) * k(2.2);
    const high = this.style === 'high', zf = clamp((v - 6) / 30, 0, 1);
    let dist = (high ? 10.5 : 8.2) + zf * 1.8 + (tall ? 2 : 0) + (t.airborne ? 1.2 : 0);
    let hgt = (high ? 8.5 : 3.9) + zf * 0.7 + (tall ? 3 : 0) + (t.airborne ? 0.8 : 0);
    const lookAhead = 8 + zf * 5, lookH = 1.1 + (t.airborne ? 0.8 : 0);

    if (this.mode === 'intro') {
      // Sweep from a wide front-on hero shot round to the chase position over the countdown.
      this.introT = Math.min(1, this.introT + dt / 3.2);
      const s = smooth(this.introT);
      const yawI = this.yaw + Math.PI * (1 - s) * 0.95;
      dist = dist + (1 - s) * 6; hgt = hgt + (1 - s) * 2.5;
      this.a.set(-Math.sin(yawI) * dist, hgt, -Math.cos(yawI) * dist);
      C.position.set(t.x, g, t.z).add(this.a);
      C.lookAt(t.x, g + 1.4, t.z);
      this.camX = t.x; this.camY = g; this.off.copy(this.a);
      this.look.set(Math.sin(this.yaw) * lookAhead, lookH, Math.cos(this.yaw) * lookAhead);
      if (this.introT >= 1) this.mode = 'chase';
      this.fov(dt, 56 + (tall ? 12 : 0), true);
      this.snapNext = false;
      return;
    }

    if (snap) this.camX = t.x;
    this.camX += (t.x - this.camX) * k(3);
    if (Math.abs(t.x - this.camX) > 6) this.camX = t.x - Math.sign(t.x - this.camX) * 6;
    const ty = g + Math.max(0, t.y - g) * 0.85;
    if (snap) this.camY = ty;
    this.camY += (ty - this.camY) * k(t.airborne ? 3 : 7);
    this.a.set(-Math.sin(this.yaw) * dist, hgt, -Math.cos(this.yaw) * dist);
    this.b.set(Math.sin(this.yaw) * lookAhead, lookH, Math.cos(this.yaw) * lookAhead);
    if (snap) { this.off.copy(this.a); this.look.copy(this.b); } else { this.off.lerp(this.a, k(4)); this.look.lerp(this.b, k(5)); }
    C.position.set(this.camX, this.camY + this.dip, t.z).add(this.off);
    const floor = T.heightAt(C.position.x, C.position.z) + 1.6;
    if (C.position.y < floor) C.position.y = floor;
    this.shake = Math.max(0, this.shake - dt * 2.2);
    const s = this.shake * this.shake * 0.4, tt = performance.now() * 0.001;
    C.position.x += Math.sin(tt * 53) * s; C.position.y += Math.sin(tt * 61) * s * 0.7;
    // Speed rumble.
    const rum = clamp((v - 30) / 15, 0, 1) * 0.04;
    C.position.y += Math.sin(tt * 37) * rum;
    this.a.set(this.camX + (t.x - this.camX) * 0.4, this.camY + this.dip * 0.5, t.z).add(this.look);
    C.lookAt(this.a);
    this.fov(dt, 58 + (tall ? 12 : 0) + clamp((v - 14) * 0.28, 0, 10) + (t.flow ? 4 : 0));
    this.snapNext = false;
  }

  private fov(dt: number, f: number, instant = false): void {
    const C = this.cam;
    C.fov += (f - C.fov) * (instant ? 1 : Math.min(1, dt * 2));
    C.updateProjectionMatrix();
  }
}
