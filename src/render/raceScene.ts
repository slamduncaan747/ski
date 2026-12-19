import * as THREE from 'three';
import { charById } from '../game/chars';
import type { Race, RaceEvent, Racer } from '../sim/race';
import type { Skier } from '../sim/skier';
import type { Library } from './assets';
import { ChaseCam } from './camera';
import { Particles } from './fx';
import { MATS } from './instancer';
import { Land } from './land';
import { SkierView } from './skierView';
import { Sky } from './sky';
import { LOOKS, type Look } from './themes';
import { rainbow } from './textures';
import { TrackView } from './trackView';

const TIER_COL = [0xffffff, 0x4db8ff, 0xffa22e, 0xd05bff].map(c => new THREE.Color(c));
const tmpC = new THREE.Color();

/** Everything drawn for one race: world, skiers, items, effects, lights and the chase camera. */
export class RaceScene {
  readonly scene = new THREE.Scene();
  readonly chase: ChaseCam;
  readonly look: Look;
  private sky: Sky;
  private trackView: TrackView;
  private views: SkierView[] = [];
  private sun: THREE.DirectionalLight;
  private spray = new Particles(1400, false);
  private sparks = new Particles(1200, true);
  private snow: THREE.Points | null = null;
  private boxes: THREE.InstancedMesh; private cores: THREE.InstancedMesh | null = null;
  private balls: THREE.InstancedMesh; private ice: THREE.InstancedMesh;
  private sprayCol: THREE.Color;
  private dummy = new THREE.Object3D();
  /** Who the camera follows (the player unless attract mode picks the leader). */
  focus: Racer | null = null;
  /** When set, the camera circles the start grid instead of chasing (track intro). */
  orbitT: number | null = null;
  /** Title-screen broadcast camera: a high three-quarter view beside the focus racer. */
  tv = false;
  private tvPos = new THREE.Vector3();
  private tvLook = new THREE.Vector3();
  private tvFirst = true;

  constructor(readonly race: Race, lib: Library, readonly phone: boolean, aspect: number) {
    const t = race.track;
    this.look = LOOKS[t.def.theme];
    const L = this.look;
    this.scene.fog = new THREE.Fog(L.fog.color, L.fog.near, L.fog.far);
    this.scene.background = new THREE.Color(L.fog.color);
    this.sky = new Sky(L);
    this.scene.add(this.sky.mesh);
    this.scene.add(new THREE.HemisphereLight(L.hemi.sky, L.hemi.ground, L.hemi.i));
    const sun = this.sun = new THREE.DirectionalLight(L.sun.color, L.sun.i);
    sun.castShadow = true;
    sun.shadow.mapSize.set(phone ? 1024 : 2048, phone ? 1024 : 2048);
    const sc = sun.shadow.camera;
    sc.left = -40; sc.right = 40; sc.top = 40; sc.bottom = -40; sc.near = 1; sc.far = 260;
    sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.04;
    this.scene.add(sun, sun.target);

    this.trackView = new TrackView(t, L, lib);
    this.scene.add(this.trackView.group);
    this.scene.add(new Land(t, L, lib, phone).group);

    for (const r of race.racers) {
      const v = new SkierView(lib, charById(r.info.id));
      this.views.push(v);
      this.scene.add(v.root);
    }

    // Item boxes: rainbow glass with a glowing "?" inside.
    const nb = Math.max(1, race.boxes.length);
    this.boxes = new THREE.InstancedMesh(new THREE.BoxGeometry(1.3, 1.3, 1.3),
      new THREE.MeshStandardMaterial({ map: rainbow(), transparent: true, opacity: 0.85, emissive: 0xffffff, emissiveIntensity: 0.25, roughness: 0.2 }), nb);
    const q = lib.get('itembox_q').glow;
    if (q) this.cores = new THREE.InstancedMesh(q, MATS.glow, nb);
    this.scene.add(this.boxes);
    if (this.cores) this.scene.add(this.cores);
    this.balls = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.42, 1), new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.6, flatShading: true }), 24);
    this.ice = new THREE.InstancedMesh(new THREE.CircleGeometry(1.2, 10).rotateX(-Math.PI / 2),
      new THREE.MeshStandardMaterial({ color: 0x9fe2ff, roughness: 0.05, metalness: 0.3, transparent: true, opacity: 0.85, polygonOffset: true, polygonOffsetFactor: -3 }), 24);
    this.balls.count = 0; this.ice.count = 0;
    this.scene.add(this.balls, this.ice);

    this.scene.add(this.spray.points, this.sparks.points);
    this.sprayCol = new THREE.Color(L.spray);
    if (L.snowfall > 0) this.snow = this.makeSnow(L.snowfall);
    this.chase = new ChaseCam(aspect);
  }

  private makeSnow(amount: number): THREE.Points {
    const n = Math.round(1800 * amount), pos = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { pos[i * 3] = (Math.random() - 0.5) * 80; pos[i * 3 + 1] = Math.random() * 40; pos[i * 3 + 2] = (Math.random() - 0.5) * 80; }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const p = new THREE.Points(g, new THREE.PointsMaterial({ color: 0xffffff, size: 0.16, transparent: true, opacity: 0.85, depthWrite: false }));
    p.frustumCulled = false;
    this.scene.add(p);
    return p;
  }

  setViewport(h: number): void { this.spray.setScale(h); this.sparks.setScale(h); }

  /** Effects for what just happened in the race. */
  react(ev: RaceEvent[], skierEvents: { who: number; e: Skier['events'][number] }[]): void {
    for (const { who, e } of skierEvents) {
      const sk = this.race.racers[who].sk;
      if (e.k === 'wall') { this.burst(sk, this.sprayCol, 14, 5); if (who === this.playerIdx) this.chase.shake = Math.min(1, e.v / 10); }
      else if (e.k === 'land') { this.burst(sk, this.sprayCol, e.hard ? 26 : 12, e.hard ? 6 : 3.5); if (e.hard && who === this.playerIdx) this.chase.shake = 0.6; }
      else if (e.k === 'turbo') this.burst(sk, TIER_COL[e.tier], 24, 6, true);
      else if (e.k === 'pad') this.burst(sk, new THREE.Color(0xffd23f), 18, 5, true);
      else if (e.k === 'stun') this.burst(sk, new THREE.Color(0xffffff), 30, 6);
    }
    for (const e of ev) {
      if (e.k === 'hit' && e.who === this.race.player) this.chase.shake = 0.8;
      if (e.k === 'finish' && e.who === this.race.player) {
        for (let i = 0; i < 160; i++) {
          const sk = e.who.sk;
          tmpC.setHSL(Math.random(), 0.9, 0.6);
          this.sparks.emit(sk.x, sk.y + 3, sk.z, (Math.random() - 0.5) * 14, 6 + Math.random() * 10, (Math.random() - 0.5) * 14, tmpC, 0.35, 2.5, 9);
        }
      }
    }
  }

  private get playerIdx(): number { return this.race.racers.indexOf(this.race.player); }

  private burst(sk: Skier, c: THREE.Color, n: number, sp: number, add = false): void {
    const P = add ? this.sparks : this.spray;
    for (let i = 0; i < n; i++) P.emit(sk.x, sk.y + 0.4, sk.z, sk.vx * 0.3 + (Math.random() - 0.5) * sp, Math.random() * sp * 0.8, sk.vz * 0.3 + (Math.random() - 0.5) * sp, c, add ? 0.25 : 0.4, 0.6 + Math.random() * 0.4, add ? 4 : 7, add ? 1 : 0.75);
  }

  update(dt: number, time: number): void {
    const race = this.race, t = race.track;
    race.racers.forEach((r, i) => {
      const sk = r.sk;
      this.views[i].update(sk, dt, time);
      if (sk.respawnT > 0) return;
      const near = Math.abs(sk.s - (this.focus ?? race.player).sk.s) < 90;
      if (!near) return;
      const bx = -Math.sin(sk.yaw), bz = -Math.cos(sk.yaw), lx = Math.cos(sk.yaw), lz = -Math.sin(sk.yaw);
      // Snow spray off the edges in carves and skids.
      if (sk.grounded && sk.speed > 6) {
        const amt = (Math.abs(sk.steerNow) * 0.7 + sk.slip * 2) * Math.min(1, sk.speed / 20);
        const n = Math.random() < amt * dt * 60 ? 1 + (amt > 0.8 ? 1 : 0) : 0;
        for (let k = 0; k < n; k++) {
          const side = -Math.sign(sk.steerNow || 1);
          this.spray.emit(sk.x + bx * 0.6 + lx * side * 0.3, sk.y + 0.1, sk.z + bz * 0.6 + lz * side * 0.3,
            lx * side * (2 + Math.random() * 3) + sk.vx * 0.2, 1.5 + Math.random() * 2.5, lz * side * (2 + Math.random() * 3) + sk.vz * 0.2,
            this.sprayCol, 0.3 + Math.random() * 0.25, 0.45 + Math.random() * 0.3, 7, 0.7);
        }
      }
      // Carve-charge sparks in the tier colour.
      if (sk.tier > 0 && sk.grounded && Math.random() < dt * 70) {
        for (const s of [-1, 1]) {
          this.sparks.emit(sk.x + bx * 0.8 + lx * s * 0.13, sk.y + 0.08, sk.z + bz * 0.8 + lz * s * 0.13,
            (Math.random() - 0.5) * 3 + bx * 2, Math.random() * 2.5, (Math.random() - 0.5) * 3 + bz * 2, TIER_COL[sk.tier], 0.2 + sk.tier * 0.05, 0.35, 5);
        }
      }
      // Turbo flame.
      if (sk.boostT > 0 && Math.random() < dt * 80) {
        tmpC.setHSL(0.08 + Math.random() * 0.06, 1, 0.55);
        this.sparks.emit(sk.x + bx * 0.5, sk.y + 0.7, sk.z + bz * 0.5, bx * 6 + sk.vx * 0.6, 0.5, bz * 6 + sk.vz * 0.6, tmpC, 0.45, 0.3, 0);
      }
    });
    this.spray.update(dt); this.sparks.update(dt);

    // Item boxes spin and bob; taken ones shrink away and grow back.
    race.boxes.forEach((b, i) => {
      const p = t.point(b.s, b.d, 1.15 + Math.sin(time * 2 + i) * 0.12);
      const sc = b.respawn > 0 ? Math.max(0, 1 - b.respawn / 0.25) * 0 + (b.respawn < 0.4 ? 1 - b.respawn / 0.4 : 0) : 1;
      this.dummy.position.set(p.x, p.y, p.z);
      this.dummy.rotation.set(0.5, time * 1.4 + i, 0.3);
      this.dummy.scale.setScalar(sc);
      this.dummy.updateMatrix();
      this.boxes.setMatrixAt(i, this.dummy.matrix);
      tmpC.setHSL((time * 0.25 + i * 0.13) % 1, 0.8, 0.75);
      this.boxes.setColorAt(i, tmpC);
      if (this.cores) {
        this.dummy.rotation.set(0, -time * 2 + i, 0);
        this.dummy.scale.setScalar(sc * 0.6);
        this.dummy.updateMatrix();
        this.cores.setMatrixAt(i, this.dummy.matrix);
      }
    });
    this.boxes.instanceMatrix.needsUpdate = true;
    if (this.boxes.instanceColor) this.boxes.instanceColor.needsUpdate = true;
    if (this.cores) this.cores.instanceMatrix.needsUpdate = true;
    this.balls.count = Math.min(24, race.shots.length);
    race.shots.slice(0, 24).forEach((b, i) => {
      const p = t.point(b.s, b.d, 0.5);
      this.dummy.position.set(p.x, p.y, p.z); this.dummy.rotation.set(time * 9, 0, 0); this.dummy.scale.setScalar(1);
      this.dummy.updateMatrix(); this.balls.setMatrixAt(i, this.dummy.matrix);
      this.balls.setColorAt(i, tmpC.set(b.kind === 'homing' ? 0xff5a7a : 0xffffff));
    });
    this.balls.instanceMatrix.needsUpdate = true;
    if (this.balls.instanceColor) this.balls.instanceColor.needsUpdate = true;
    this.ice.count = Math.min(24, race.patches.length);
    race.patches.slice(0, 24).forEach((pt, i) => {
      const p = t.point(pt.s, pt.d, 0.03);
      this.dummy.position.set(p.x, p.y, p.z); this.dummy.rotation.set(0, 0, 0); this.dummy.scale.setScalar(1);
      this.dummy.updateMatrix(); this.ice.setMatrixAt(i, this.dummy.matrix);
    });
    this.ice.instanceMatrix.needsUpdate = true;

    this.trackView.update(dt);
    const me = (this.focus ?? race.player).sk;
    if (this.orbitT !== null) {
      this.orbitT += dt;
      const c = t.point(12, 0, 0), a = 2.2 + this.orbitT * 0.22, cam0 = this.chase.cam;
      cam0.position.set(c.x + Math.sin(a) * 17, c.y + 6 + Math.sin(this.orbitT * 0.4) * 1.5, c.z + Math.cos(a) * 17);
      cam0.lookAt(c.x, c.y + 1.2, c.z);
      cam0.fov = 62; cam0.updateProjectionMatrix();
      this.chase.snap();
    } else if (this.tv) {
      const i = t.idx(me.s), side = Math.sin(time * 0.05) > 0 ? 1 : -1, c0 = this.chase.cam;
      const want = new THREE.Vector3(me.x + t.rx[i] * 7 * side - t.tx[i] * 7, me.y + 4.2, me.z + t.rz[i] * 7 * side - t.tz[i] * 7);
      const look = new THREE.Vector3(me.x + t.tx[i] * 5, me.y + 0.8, me.z + t.tz[i] * 5);
      if (this.tvFirst) { this.tvPos.copy(want); this.tvLook.copy(look); this.tvFirst = false; }
      this.tvPos.lerp(want, Math.min(1, dt * 1.8)); this.tvLook.lerp(look, Math.min(1, dt * 4));
      c0.position.copy(this.tvPos); c0.lookAt(this.tvLook);
      c0.fov = 55; c0.updateProjectionMatrix();
    } else this.chase.update(me, dt);
    const cam = this.chase.cam.position;
    this.sky.update(time, cam);
    const d = this.look.sun.dir;
    this.sun.position.set(me.x + d[0] * 120, me.y + d[1] * 120, me.z + d[2] * 120);
    this.sun.target.position.set(me.x, me.y, me.z);
    if (this.snow) {
      const a = this.snow.geometry.attributes.position as THREE.BufferAttribute, arr = a.array as Float32Array;
      for (let i = 0; i < a.count; i++) {
        arr[i * 3 + 1] -= dt * 3;
        arr[i * 3] += Math.sin(time + i) * dt * 0.5;
        if (arr[i * 3 + 1] < -8) arr[i * 3 + 1] += 40;
      }
      a.needsUpdate = true;
      this.snow.position.set(Math.round(cam.x / 80) * 80 * 0 + cam.x, cam.y - 15, cam.z);
    }
  }

  /** Free GPU memory for everything this race created; library models and shared materials stay. */
  dispose(): void {
    const mats = new Set<THREE.Material>();
    this.scene.traverse(o => {
      const m = o as THREE.Mesh;
      if (m.geometry && !m.geometry.userData.keep) m.geometry.dispose();
      if ((o as THREE.InstancedMesh).isInstancedMesh) (o as THREE.InstancedMesh).dispose();
      const mm = m.material;
      if (mm) for (const x of Array.isArray(mm) ? mm : [mm]) if (!x.userData.keep) mats.add(x);
    });
    for (const m of mats) {
      for (const v of Object.values(m)) if (v instanceof THREE.Texture) v.dispose();
      m.dispose();
    }
  }
}
