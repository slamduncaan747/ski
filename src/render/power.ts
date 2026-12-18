import * as THREE from 'three';
import type { Power } from '../game/power';
import type { Skier } from '../sim/skier';
import type { MoverPose, World } from '../world/world';
import type { Puffs } from './fx';
import { disposeTree, toon } from './materials';

const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _p = new THREE.Vector3(), _s = new THREE.Vector3(), _c = new THREE.Color(), _n = new THREE.Vector3(), _up = new THREE.Vector3(0, 1, 0);

function canvasTex(w: number, h: number, draw: (g: CanvasRenderingContext2D) => void): THREE.CanvasTexture {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d')!);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
}

/** Lay a flat mesh on the terrain: tilt it to the slope normal at (x, z). */
function onSlope(o: THREE.Object3D, world: World, x: number, z: number, lift: number, yaw = 0): void {
  const [gx, gz] = world.terrain.grad(x, z);
  _n.set(-gx, 1, -gz).normalize();
  o.quaternion.setFromUnitVectors(_up, _n).multiply(_q.setFromAxisAngle(_up, yaw));
  o.position.set(x, world.heightAt(x, z) + lift, z);
}

/** Boost pads: glowing chevrons pressed into the snow that scroll downhill. */
export class BoostView {
  readonly root = new THREE.Group();
  private tex: THREE.CanvasTexture | null = null;

  constructor(world: World, scene: THREE.Scene) {
    if (!world.boosts.length) return;
    this.tex = canvasTex(128, 256, g => {
      g.fillStyle = 'rgba(40,220,255,0.28)'; g.fillRect(0, 0, 128, 256);
      g.strokeStyle = '#eaffff'; g.lineWidth = 16; g.lineJoin = 'round';
      for (const y of [40, 168]) { g.beginPath(); g.moveTo(14, y); g.lineTo(64, y + 54); g.lineTo(114, y); g.stroke(); }
    });
    this.tex.wrapT = THREE.RepeatWrapping;
    const mat = new THREE.MeshBasicMaterial({ map: this.tex, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, toneMapped: false });
    for (const b of world.boosts) {
      // A grid draped over the snow so it hugs bumps.
      const geo = new THREE.PlaneGeometry(b.w, b.len, 4, 6).rotateX(-Math.PI / 2), p = geo.attributes.position;
      for (let i = 0; i < p.count; i++) {
        const x = b.x + p.getX(i), z = b.z - p.getZ(i);
        p.setXYZ(i, x, world.rideY(x, z) + 0.06, z);
      }
      geo.computeVertexNormals();
      const m = new THREE.Mesh(geo, mat); m.renderOrder = 2; this.root.add(m);
    }
    scene.add(this.root);
  }

  update(t: number): void { if (this.tex) this.tex.offset.y = -(t * 1.6) % 1; }
  dispose(): void { this.root.removeFromParent(); disposeTree(this.root); }
}

/** Snowcats grooming across the run and giant snowballs rolling down from the side. */
export class MoverView {
  readonly root = new THREE.Group();
  private world: World;
  private items: { g: THREE.Group; spin: THREE.Object3D | null; light: THREE.Mesh | null }[] = [];
  private pose: MoverPose = { x: 0, z: 0, vx: 0, vz: 0, heading: 0, on: true, roll: 0 };
  private dust = 0;

  constructor(world: World, scene: THREE.Scene) {
    this.world = world;
    const red = toon(0xe8473c), ink = toon(0x2b2f4a), glass = toon(0x9fd0f0), yel = toon(0xffc23d), snow = toon(0xf4f8ff);
    const lightMat = new THREE.MeshBasicMaterial({ color: 0xff9a3d, toneMapped: false });
    for (const m of world.movers) {
      const g = new THREE.Group();
      let spin: THREE.Object3D | null = null, light: THREE.Mesh | null = null;
      if (m.kind === 'snowcat') {
        const add = (geo: THREE.BufferGeometry, mat: THREE.Material, x: number, y: number, z: number) => { const o = new THREE.Mesh(geo, mat); o.position.set(x, y, z); o.castShadow = true; g.add(o); return o; };
        add(new THREE.BoxGeometry(2.8, 1.3, 4.2), red, 0, 1.45, 0);
        add(new THREE.BoxGeometry(2.4, 1.2, 1.9), red, 0, 2.6, -0.5);
        add(new THREE.BoxGeometry(2.45, 0.75, 1.5), glass, 0, 2.65, -0.45);
        for (const s of [-1, 1]) add(new THREE.BoxGeometry(0.8, 1, 4.8), ink, s * 1.6, 0.55, 0);
        add(new THREE.BoxGeometry(4.6, 1, 0.35), yel, 0, 0.6, 2.7);
        add(new THREE.BoxGeometry(3, 0.35, 1.2), ink, 0, 0.35, -2.9);
        light = add(new THREE.SphereGeometry(0.22, 8, 6), lightMat, 0, 3.35, -0.5);
      } else if (m.kind === 'ghost') {
        // A sheet ghost: glowing body, wavy hem, big black eyes. It bobs as it drifts.
        const body = new THREE.Group(), sheet = new THREE.MeshToonMaterial({ color: 0xeef0ff, emissive: 0x8a7ad8, emissiveIntensity: 0.55, transparent: true, opacity: 0.88 });
        const head = new THREE.Mesh(new THREE.SphereGeometry(0.95, 16, 12, 0, Math.PI * 2, 0, Math.PI / 2), sheet); head.position.y = 1.1;
        const hem = new THREE.CylinderGeometry(0.95, 1.2, 1.3, 16, 2, true), hp = hem.attributes.position;
        for (let k = 0; k < hp.count; k++) if (hp.getY(k) < 0) hp.setY(k, hp.getY(k) + Math.sin(Math.atan2(hp.getZ(k), hp.getX(k)) * 6) * 0.18);
        const skirt = new THREE.Mesh(hem, sheet); skirt.position.y = 0.45; (skirt.material as THREE.Material).side = THREE.DoubleSide;
        const eye = new THREE.MeshBasicMaterial({ color: 0x1b1030 });
        for (const s of [-1, 1]) { const e = new THREE.Mesh(new THREE.SphereGeometry(0.17, 10, 8), eye); e.scale.set(1, 1.5, 0.5); e.position.set(s * 0.32, 1.35, 0.85); body.add(e); }
        const mouth = new THREE.Mesh(new THREE.SphereGeometry(0.16, 10, 8), eye); mouth.scale.set(1, 1.3, 0.4); mouth.position.set(0, 0.95, 0.9); body.add(mouth);
        body.add(head, skirt); g.add(body); spin = body;
      } else {
        const lava = world.def.theme.biome === 'lava';
        const rockMat = lava ? toon(0x2a2228) : snow, emb = new THREE.MeshBasicMaterial({ color: 0xff6a1a });
        const ball = new THREE.Mesh(new THREE.IcosahedronGeometry(m.r, lava ? 1 : 2), rockMat);
        ball.castShadow = true; ball.position.y = m.r * 0.92;
        // Lumps so the roll reads.
        for (let i = 0; i < 7; i++) {
          const lump = new THREE.Mesh(new THREE.IcosahedronGeometry(m.r * 0.32, 1), lava && i % 2 ? emb : rockMat);
          const a = i * 2.4, b = i * 1.3;
          lump.position.set(Math.cos(a) * Math.cos(b) * m.r * 0.85, Math.sin(b) * m.r * 0.85, Math.sin(a) * Math.cos(b) * m.r * 0.85);
          ball.add(lump);
        }
        g.add(ball); spin = ball;
      }
      this.root.add(g);
      this.items.push({ g, spin, light });
    }
    scene.add(this.root);
  }

  /** `time` is the run clock (or menu time), the same clock the rules use. */
  update(time: number, dt: number, puffs: Puffs, snowCol: number): void {
    const W = this.world;
    this.dust += dt * 30;
    const emit = this.dust >= 1;
    if (emit) this.dust = 0;
    W.movers.forEach((m, i) => {
      const it = this.items[i], q = W.moverAt(m, time, this.pose);
      it.g.visible = q.on;
      if (!q.on) return;
      it.g.position.set(q.x, W.heightAt(q.x, q.z), q.z);
      it.g.rotation.y = q.heading;
      if (m.kind === 'ghost') {
        // Floats and sways; faces the way it drifts.
        it.g.position.y += 1.1 + Math.sin(time * 2.4 + i) * 0.35;
        if (it.spin) it.spin.rotation.z = Math.sin(time * 3 + i) * 0.15;
        it.g.rotation.y = Math.PI + Math.sin(time * 0.9 + i) * 0.5; // it peers back up the hill at you
        return;
      }
      if (it.spin) it.spin.rotation.x = q.roll;
      if (it.light) it.light.visible = Math.sin(time * 9) > 0;
      const v = Math.hypot(q.vx, q.vz);
      if (emit && v > 0.5 && dt > 0) puffs.emit(q.x - q.vx * 0.15, it.g.position.y + 0.2, q.z - q.vz * 0.15, -q.vx * 0.2, 1.5, -q.vz * 0.2, m.kind === 'boulder' ? 2 : 1, m.kind === 'boulder' ? 1.6 : 0.9, snowCol, 0.8, 4);
    });
  }

  dispose(): void { this.root.removeFromParent(); disposeTree(this.root); }
}

/**
 * Everything a power race puts on screen: ? boxes, snowballs and bombs in flight (with a target ring
 * where a bomb will land), ice slicks, and per-racer shields and rocket flames.
 */
export class PowerView {
  readonly root = new THREE.Group();
  private power: Power;
  private world: World;
  private boxes: THREE.InstancedMesh;
  private cores: THREE.InstancedMesh;
  private balls: THREE.Mesh[] = [];
  private bombs: THREE.Mesh[] = [];
  private rings: THREE.Mesh[] = [];
  private slicks: THREE.Mesh[] = [];
  private bubbles: THREE.Mesh[] = [];
  private flames: THREE.Mesh[] = [];
  private flameAcc = 0;

  constructor(power: Power, world: World, racers: number, scene: THREE.Scene) {
    this.power = power; this.world = world;
    // Item boxes: a self-lit rainbow glass shell (bright in any world's light) around a white "?" core.
    const shellTex = canvasTex(128, 128, g => {
      const gr = g.createRadialGradient(64, 64, 10, 64, 64, 90);
      gr.addColorStop(0, 'rgba(255,255,255,0.18)'); gr.addColorStop(1, 'rgba(255,255,255,0.55)');
      g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
      g.strokeStyle = 'rgba(255,255,255,1)'; g.lineWidth = 12; g.strokeRect(6, 6, 116, 116);
    });
    const qTex = canvasTex(128, 128, g => {
      g.fillStyle = '#ffffff'; g.fillRect(0, 0, 128, 128);
      g.fillStyle = '#ffffff'; g.strokeStyle = '#1b2440'; g.lineWidth = 9; g.font = '104px Anton, Impact, Arial Black, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillStyle = '#ff4fa0'; g.strokeText('?', 64, 70); g.fillText('?', 64, 70);
    });
    const n = Math.max(1, power.boxes.length);
    this.boxes = new THREE.InstancedMesh(new THREE.BoxGeometry(1.6, 1.6, 1.6), new THREE.MeshBasicMaterial({ map: shellTex, transparent: true, depthWrite: false, side: THREE.DoubleSide, toneMapped: false }), n);
    this.cores = new THREE.InstancedMesh(new THREE.BoxGeometry(0.78, 0.78, 0.78), new THREE.MeshBasicMaterial({ map: qTex, toneMapped: false }), n);
    for (const im of [this.boxes, this.cores]) { im.frustumCulled = false; this.root.add(im); }
    this.boxes.renderOrder = 2;
    for (let i = 0; i < power.boxes.length; i++) this.boxes.setColorAt(i, _c.setHex(0xffffff));
    const ballGeo = new THREE.IcosahedronGeometry(0.6, 1), ballMat = toon(0xf4f8ff);
    for (let i = 0; i < 10; i++) { const b = new THREE.Mesh(ballGeo, ballMat); b.visible = false; b.castShadow = true; this.root.add(b); this.balls.push(b); }
    const bombGeo = new THREE.SphereGeometry(0.75, 12, 10), bombMat = toon(0x2b2f4a, { emissive: 0xe8473c, emissiveIntensity: 0.35 }, true);
    const ringGeo = new THREE.RingGeometry(4.2, 5.5, 32).rotateX(-Math.PI / 2), ringMat = new THREE.MeshBasicMaterial({ color: 0xff4a3d, transparent: true, opacity: 0.55, depthWrite: false, toneMapped: false });
    for (let i = 0; i < 6; i++) {
      const b = new THREE.Mesh(bombGeo, bombMat); b.visible = false; this.root.add(b); this.bombs.push(b);
      const r = new THREE.Mesh(ringGeo, ringMat); r.visible = false; r.renderOrder = 3; this.root.add(r); this.rings.push(r);
    }
    const slickGeo = new THREE.CircleGeometry(1, 24).rotateX(-Math.PI / 2);
    const slickMat = new THREE.MeshBasicMaterial({ color: 0x7fe6ff, transparent: true, opacity: 0.6, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, toneMapped: false });
    for (let i = 0; i < 16; i++) { const s = new THREE.Mesh(slickGeo, slickMat); s.visible = false; s.renderOrder = 2; this.root.add(s); this.slicks.push(s); }
    const bubGeo = new THREE.SphereGeometry(1.45, 20, 14), bubMat = new THREE.MeshBasicMaterial({ color: 0x8fe8ff, transparent: true, opacity: 0.28, depthWrite: false, toneMapped: false });
    const flameGeo = new THREE.ConeGeometry(0.34, 1.3, 10).rotateX(-Math.PI / 2), flameMat = new THREE.MeshBasicMaterial({ color: 0xffb03a, transparent: true, opacity: 0.75, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
    for (let i = 0; i < racers; i++) {
      const b = new THREE.Mesh(bubGeo, bubMat); b.visible = false; this.root.add(b); this.bubbles.push(b);
      const f = new THREE.Mesh(flameGeo, flameMat); f.visible = false; this.root.add(f); this.flames.push(f);
    }
    scene.add(this.root);
  }

  /** `at` gives each racer's drawn (interpolated) position. */
  update(t: number, dt: number, skiers: Skier[], at: { x: number; y: number; z: number; heading: number }[], puffs: Puffs): void {
    const P = this.power, W = this.world;
    P.boxes.forEach((b, i) => {
      if (b.cool > 0) { this.boxes.setMatrixAt(i, _m.makeScale(0, 0, 0)); this.cores.setMatrixAt(i, _m); return; }
      const pop = Math.min(1, (2.5 - Math.max(0, b.cool)) * 2);
      _q.setFromEuler(new THREE.Euler(0.35, t * 1.8 + i, 0.2));
      _p.set(b.x, b.y + 0.25 + Math.sin(t * 2.4 + i) * 0.22, b.z);
      this.boxes.setMatrixAt(i, _m.compose(_p, _q, _s.setScalar(pop)));
      this.boxes.setColorAt(i, _c.setHSL((t * 0.3 + i * 0.13) % 1, 1, 0.6));
      _q.setFromEuler(new THREE.Euler(0.35, -t * 2.6 + i, 0.2));
      this.cores.setMatrixAt(i, _m.compose(_p, _q, _s.setScalar(pop)));
    });
    this.boxes.instanceMatrix.needsUpdate = true; this.cores.instanceMatrix.needsUpdate = true;
    if (this.boxes.instanceColor) this.boxes.instanceColor.needsUpdate = true;

    let nb = 0, nm = 0;
    for (const q of P.shots) {
      if (q.dead) continue;
      if (q.kind === 'snowball' && nb < this.balls.length) {
        const b = this.balls[nb++]; b.visible = true; b.position.set(q.x, q.y, q.z); b.rotation.x += dt * 14;
      } else if (q.kind === 'bomb' && nm < this.bombs.length) {
        const b = this.bombs[nm], r = this.rings[nm++];
        b.visible = true; b.position.set(q.x, q.y, q.z);
        r.visible = true; r.position.set(q.ex, W.heightAt(q.ex, q.ez) + 0.15, q.ez); r.scale.setScalar(1 + Math.sin(t * 12) * 0.06);
        if (dt > 0) puffs.emit(q.x, q.y, q.z, 0, 0.5, 0, 1, 0.5, 0xff8a3d, 0.4, -1);
      }
    }
    for (let i = nb; i < this.balls.length; i++) this.balls[i].visible = false;
    for (let i = nm; i < this.bombs.length; i++) { this.bombs[i].visible = false; this.rings[i].visible = false; }

    let ns = 0;
    for (const s of P.slicks) {
      if (s.dead || ns >= this.slicks.length) continue;
      const m = this.slicks[ns++];
      m.visible = true; onSlope(m, W, s.x, s.z, 0.07); m.scale.setScalar(s.r * Math.min(1, s.t * 4));
    }
    for (let i = ns; i < this.slicks.length; i++) this.slicks[i].visible = false;

    this.flameAcc += dt * 40;
    const puff = this.flameAcc >= 1;
    if (puff) this.flameAcc = 0;
    skiers.forEach((s, i) => {
      const a = at[i], b = this.bubbles[i], f = this.flames[i];
      if (!a || !b || !f) return;
      b.visible = s.shieldT > 0 && (s.shieldT > 2 || Math.sin(t * 20) > 0);
      if (b.visible) { b.position.set(a.x, a.y + 1, a.z); b.scale.setScalar(1 + Math.sin(t * 6) * 0.04); }
      f.visible = s.rocketT > 0;
      if (f.visible) {
        const fx = Math.sin(a.heading), fz = Math.cos(a.heading);
        f.position.set(a.x - fx * 1.0, a.y + 0.75, a.z - fz * 1.0); f.rotation.set(0, a.heading, 0);
        f.scale.set(1, 1, 0.6 + Math.random() * 0.5);
        if (puff && dt > 0) puffs.emit(a.x - fx * 2.4, a.y + 0.9, a.z - fz * 2.4, -fx * 6, 0.6, -fz * 6, 1, 0.7, Math.random() < 0.5 ? 0xffb03a : 0xff6a2a, 0.35, -1);
      }
    });
  }

  dispose(): void { this.root.removeFromParent(); disposeTree(this.root); }
}
