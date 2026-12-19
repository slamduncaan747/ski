import * as THREE from 'three';
import { clamp, damp, lerp, wrapAngle } from '../core/math';
import type { Skier } from '../sim/skier';
import { Hit } from '../track/track';

/** Chase camera: behind the direction of travel, kept inside the track walls, widening with speed. */
export class ChaseCam {
  readonly cam: THREE.PerspectiveCamera;
  private yaw = 0;
  private pos = new THREE.Vector3();
  private look = new THREE.Vector3();
  private fov = 70;
  private hit = new Hit();
  private hint = 0;
  shake = 0;
  private first = true;

  constructor(aspect: number) { this.cam = new THREE.PerspectiveCamera(70, aspect, 0.2, 6000); }

  snap(): void { this.first = true; }

  update(sk: Skier, dt: number): void {
    const t = sk.track;
    const moving = Math.hypot(sk.vx, sk.vz) > 3;
    const travel = moving ? Math.atan2(sk.vx, sk.vz) : sk.yaw;
    const want = sk.grounded ? travel + wrapAngle(sk.yaw - travel) * 0.35 : travel;
    if (this.first) this.yaw = want;
    this.yaw += wrapAngle(want - this.yaw) * damp(sk.grounded ? 5 : 2.5, dt);
    const tall = this.cam.aspect < 1 ? 1 : 0;
    const dist = 5.3 + clamp(sk.speed - 15, 0, 20) * 0.06 + tall * 0.8, hgt = 2.1 + tall * 0.6;
    const fx = Math.sin(this.yaw), fz = Math.cos(this.yaw);
    const tx = sk.x - fx * dist, tz = sk.z - fz * dist;
    // Keep the camera between the walls.
    t.query(tx, sk.y + hgt, tz, this.hint || sk.hint, this.hit);
    this.hint = this.hit.i;
    const h = this.hit;
    let px = tx, pz = tz, py = sk.y + hgt;
    const lim = h.hw + 1.2;
    if (Math.abs(h.d) > lim) { const k = h.d - Math.sign(h.d) * lim; px -= h.rx * k; pz -= h.rz * k; }
    py = Math.max(py, h.py + 1.6);
    const target = new THREE.Vector3(px, py, pz);
    if (this.first) { this.pos.copy(target); }
    else {
      this.pos.x = lerp(this.pos.x, target.x, damp(9, dt));
      this.pos.z = lerp(this.pos.z, target.z, damp(9, dt));
      this.pos.y = lerp(this.pos.y, target.y, damp(sk.grounded ? 7 : 3.5, dt));
    }
    const lk = new THREE.Vector3(sk.x + fx * 4, sk.y + 1.15, sk.z + fz * 4);
    if (this.first) this.look.copy(lk); else this.look.lerp(lk, damp(12, dt));
    this.first = false;
    this.cam.position.copy(this.pos);
    if (this.shake > 0) {
      this.shake = Math.max(0, this.shake - dt * 2.5);
      this.cam.position.x += (Math.random() - 0.5) * this.shake * 0.5;
      this.cam.position.y += (Math.random() - 0.5) * this.shake * 0.5;
    }
    this.cam.lookAt(this.look);
    // Portrait screens get a taller view so the track ahead still fits across.
    const portrait = clamp(1 - this.cam.aspect, 0, 0.6) * 0.42;
    const f = (68 + clamp(sk.speed - 18, 0, 18) * 0.45 + (sk.boostT > 0 ? 7 : 0)) * (1 + portrait);
    this.fov = lerp(this.fov, f, damp(4, dt));
    this.cam.fov = this.fov;
    this.cam.updateProjectionMatrix();
  }
}
