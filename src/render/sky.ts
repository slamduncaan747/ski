import * as THREE from 'three';
import type { Look } from './themes';

/** Gradient sky with a sun glow, optional twinkling stars and an aurora curtain. */
export class Sky {
  readonly mesh: THREE.Mesh;
  private mat: THREE.ShaderMaterial;

  constructor(look: Look) {
    const s = look.sky;
    const d = new THREE.Vector3(...look.sun.dir).normalize();
    this.mat = new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, fog: false,
      uniforms: {
        top: { value: new THREE.Color(s.top) }, mid: { value: new THREE.Color(s.mid) }, low: { value: new THREE.Color(s.low) },
        sunCol: { value: new THREE.Color(s.sun) }, sunDir: { value: d },
        stars: { value: s.stars }, aurora: { value: s.aurora }, time: { value: 0 },
      },
      vertexShader: `varying vec3 vDir; void main(){ vDir = normalize((modelMatrix * vec4(position,1.0)).xyz - cameraPosition); gl_Position = projectionMatrix * viewMatrix * modelMatrix * vec4(position,1.0); gl_Position.z = gl_Position.w; }`,
      fragmentShader: `
        uniform vec3 top, mid, low, sunCol, sunDir; uniform float stars, aurora, time; varying vec3 vDir;
        float hash(vec3 p){ p = fract(p*0.3183099+0.1); p *= 17.0; return fract(p.x*p.y*p.z*(p.x+p.y+p.z)); }
        void main(){
          vec3 d = normalize(vDir); float h = d.y;
          vec3 c = mix(low, mid, smoothstep(-0.08, 0.22, h));
          c = mix(c, top, smoothstep(0.22, 0.85, h));
          float sd = max(dot(d, sunDir), 0.0);
          c += sunCol * (pow(sd, 900.0) * 4.0 + pow(sd, 18.0) * 0.28 + pow(sd, 3.0) * 0.08);
          if (stars > 0.0) {
            vec3 q = floor(d * 420.0); float r = hash(q);
            float tw = 0.6 + 0.4 * sin(time * 2.0 + r * 50.0);
            c += vec3(step(0.9975, r) * tw * stars * smoothstep(0.02, 0.3, h));
          }
          if (aurora > 0.0) {
            float a = sin(d.x * 3.0 + time * 0.07 + sin(d.z * 5.0 + time * 0.11) * 1.4) * 0.5 + 0.5;
            float band = smoothstep(0.12, 0.3, h) * (1.0 - smoothstep(0.42, 0.7, h));
            float rays = 0.6 + 0.4 * sin(d.x * 60.0 + d.z * 40.0 + time * 0.5);
            vec3 ac = mix(vec3(0.1, 1.0, 0.6), vec3(0.6, 0.3, 1.0), smoothstep(0.25, 0.55, h));
            c += ac * a * band * rays * 0.55 * aurora;
          }
          gl_FragColor = vec4(c, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    });
    this.mesh = new THREE.Mesh(new THREE.SphereGeometry(4000, 32, 16), this.mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = -10;
  }

  update(t: number, cam: THREE.Vector3): void { this.mat.uniforms.time.value = t; this.mesh.position.copy(cam); }
}
