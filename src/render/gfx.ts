import * as THREE from 'three';
import { lerp } from '../core/math';
import type { Theme } from '../world/types';

export type Quality = 'low' | 'medium' | 'high';

const SH = 52, SHADOW_RES = 2048;

/** Renderer, scene, camera, lights and the painted sky dome. */
export class Gfx {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(60, 1, 0.4, 7000);
  readonly hemi = new THREE.HemisphereLight(0xffffff, 0x888888, 1);
  readonly sun = new THREE.DirectionalLight(0xffffff, 2);
  readonly sunDir = new THREE.Vector3(-0.5, 0.6, 0.6).normalize();
  private sky: THREE.Mesh;
  private skyMat: THREE.ShaderMaterial;
  private theme: Theme | null = null;
  private sR = new THREE.Vector3();
  private sU = new THREE.Vector3();
  private tmp = new THREE.Vector3();
  quality: Quality = 'high';

  constructor(container: HTMLElement) {
    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    container.appendChild(this.renderer.domElement);
    const s = this.sun;
    s.castShadow = true;
    s.shadow.mapSize.set(SHADOW_RES, SHADOW_RES);
    Object.assign(s.shadow.camera, { left: -SH, right: SH, top: SH, bottom: -SH, near: 1, far: 420 });
    s.shadow.bias = -0.0005; s.shadow.normalBias = 0.03; s.shadow.radius = 2;
    this.scene.add(this.hemi, s, s.target);

    this.skyMat = new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, fog: false,
      uniforms: {
        top: { value: new THREE.Color() }, mid: { value: new THREE.Color() }, hor: { value: new THREE.Color() },
        sunC: { value: new THREE.Color() }, sunDir: { value: this.sunDir },
        cloud: { value: new THREE.Color(0xe9eef5) }, cloudK: { value: 0 }, stars: { value: 0 },
      },
      vertexShader: 'varying vec3 vD; void main(){ vD = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }',
      fragmentShader: `uniform vec3 top, mid, hor, sunC, sunDir, cloud; uniform float cloudK, stars; varying vec3 vD;
        void main(){ float h = vD.y; vec3 c = mix(hor, mid, smoothstep(-.02, .2, h)); c = mix(c, top, smoothstep(.2, .78, h));
          float s = max(dot(normalize(vD), sunDir), 0.); c += sunC * (pow(s, 900.) * 2.4 + pow(s, 26.) * .38 + pow(s, 4.) * .14) * (1. - cloudK * .85);
          if (stars > 0.) { vec3 q = floor(normalize(vD) * 420.); float r = fract(sin(dot(q, vec3(12.9898, 78.233, 45.164))) * 43758.5453);
            c += vec3(step(.9965, r) * (.55 + .45 * fract(r * 913.)) * smoothstep(-.02, .25, h) * stars); }
          c = mix(c, cloud, cloudK);
          gl_FragColor = vec4(c, 1.);
          #include <colorspace_fragment>
        }`,
    });
    this.sky = new THREE.Mesh(new THREE.SphereGeometry(5000, 32, 16), this.skyMat);
    this.sky.renderOrder = -20; this.sky.frustumCulled = false;
    this.scene.add(this.sky);
    this.scene.fog = new THREE.Fog(0xd6e2ee, 200, 2400);
    this.resize();
    addEventListener('resize', () => this.resize());
  }

  resize(): void {
    const w = innerWidth, h = innerHeight;
    const pr = Math.min(devicePixelRatio || 1, this.quality === 'high' ? 2 : this.quality === 'medium' ? 1.5 : 1);
    this.renderer.setPixelRatio(pr);
    this.renderer.setSize(w, h);
    this.camera.aspect = w / h; this.camera.updateProjectionMatrix();
  }

  setQuality(q: Quality): void {
    this.quality = q;
    this.renderer.shadowMap.enabled = q !== 'low';
    this.sun.castShadow = q !== 'low';
    this.sun.shadow.mapSize.set(q === 'high' ? 2048 : 1024, q === 'high' ? 2048 : 1024);
    this.sun.shadow.map?.dispose(); this.sun.shadow.map = null;
    this.scene.traverse(o => { const m = (o as THREE.Mesh).material as THREE.Material | undefined; if (m) m.needsUpdate = true; });
    this.resize();
  }

  /** Whiteout 0..1: the sky closes in to flat cloud and the light goes flat. Fog is set by the caller. */
  setCloud(k: number, color: THREE.Color): void {
    this.skyMat.uniforms.cloudK.value = k;
    (this.skyMat.uniforms.cloud.value as THREE.Color).copy(color);
    this.cloudK = k;
    this.relight();
  }

  /** Inside a cave 0..1: the sun goes, and the light turns cold blue (ice) or dim and warm (rock). */
  setCave(k: number, ice: boolean): void {
    if (Math.abs(k - this.caveK) < 0.002 && ice === this.caveIce) return;
    this.caveK = k; this.caveIce = ice;
    this.relight();
  }

  private cloudK = 0; private caveK = 0; private caveIce = true;
  private relight(): void {
    const t = this.theme;
    if (!t) return;
    const k = this.cloudK, c = this.caveK;
    this.sun.intensity = lerp(t.sunIntensity, t.sunIntensity * 0.35, k) * (1 - c * 0.92);
    this.hemi.intensity = lerp(t.hemiIntensity, t.hemiIntensity * 1.35, k) * lerp(1, this.caveIce ? 0.95 : 0.6, c);
    this.hemi.color.setHex(t.hemiSky).lerp(this.caveCol.setHex(this.caveIce ? 0x6fc6ff : 0xffb070), c * 0.8);
    this.hemi.groundColor.setHex(t.hemiGround).lerp(this.caveCol.setHex(this.caveIce ? 0x1d4e9e : 0x5a3a2a), c * 0.8);
  }
  private caveCol = new THREE.Color();

  applyTheme(t: Theme): void {
    this.theme = t;
    const u = this.skyMat.uniforms;
    u.cloudK.value = 0; u.stars.value = t.stars ?? 0;
    u.top.value.setHex(t.skyTop); u.mid.value.setHex(t.skyMid); u.hor.value.setHex(t.skyHorizon); u.sunC.value.setHex(t.sunColor);
    this.sunDir.set(...t.sunDir).normalize();
    const fog = this.scene.fog as THREE.Fog;
    fog.color.setHex(t.fog); fog.near = t.fogNear; fog.far = t.fogFar;
    this.scene.background = new THREE.Color(t.skyMid);
    this.hemi.color.setHex(t.hemiSky); this.hemi.groundColor.setHex(t.hemiGround); this.hemi.intensity = t.hemiIntensity;
    this.sun.color.setHex(t.sunColor); this.sun.intensity = t.sunIntensity;
    this.cloudK = 0; this.caveK = 0;
    // Sun-space axes for texel-snapped shadow following.
    this.sR.crossVectors(this.sunDir, new THREE.Vector3(0, 1, 0)).normalize();
    this.sU.crossVectors(this.sR, this.sunDir).normalize();
  }

  /** Centre the shadow camera on a point, snapped to shadow texels so shadows don't shimmer. */
  placeSun(x: number, y: number, z: number): void {
    const tx = (SH * 2) / this.sun.shadow.mapSize.x, c = this.tmp.set(x, y, z);
    const u = Math.round(c.dot(this.sR) / tx) * tx, v = Math.round(c.dot(this.sU) / tx) * tx, w = c.dot(this.sunDir);
    c.copy(this.sR).multiplyScalar(u).addScaledVector(this.sU, v).addScaledVector(this.sunDir, w);
    this.sun.target.position.copy(c);
    this.sun.position.copy(c).addScaledVector(this.sunDir, 220);
  }

  render(): void {
    this.sky.position.copy(this.camera.position);
    this.renderer.render(this.scene, this.camera);
  }
}
