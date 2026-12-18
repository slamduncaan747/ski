import type { Theme } from '../world/types';

export interface Mix { master: number; music: number; sfx: number }

/**
 * Procedural audio: continuous snow/wind/grind/rumble beds, one-shot synth effects, and an
 * adaptive chiptune-ish soundtrack keyed to each course's theme. No audio files needed.
 */
export class AudioEngine {
  ctx: AudioContext | null = null;
  private master!: GainNode;
  private sfx!: GainNode;
  private musicBus!: GainNode;
  private noiseBuf!: AudioBuffer;
  private carveG!: GainNode; private carveF!: BiquadFilterNode;
  private windG!: GainNode; private windF!: BiquadFilterNode;
  private grindG!: GainNode; private grindO!: OscillatorNode;
  private rumbleG!: GainNode;
  private scrapeG!: GainNode; private scrapeF!: BiquadFilterNode;
  /** Master low-pass: muffles the world in deep powder and during slow-motion beats. */
  private muffleF!: BiquadFilterNode;
  private muffleUntil = 0;
  mix: Mix = { master: 0.8, music: 0.6, sfx: 0.9 };
  ready = false;
  private live = false;
  // Music state
  private step = 0;
  private next = 0;
  private timer: number | null = null;
  intensity = 0;
  private scale = [0, 2, 4, 7, 9, 12, 14];
  private root = 110;
  private bpm = 120;

  init(): void {
    if (this.ready) { if (this.ctx?.state === 'suspended') void this.ctx.resume(); return; }
    try {
      const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const c = this.ctx = new AC();
      this.muffleF = c.createBiquadFilter(); this.muffleF.type = 'lowpass'; this.muffleF.frequency.value = 18000; this.muffleF.Q.value = 0.5;
      this.muffleF.connect(c.destination);
      this.master = c.createGain(); this.master.connect(this.muffleF);
      this.sfx = c.createGain(); this.sfx.connect(this.master);
      this.musicBus = c.createGain(); this.musicBus.gain.value = 0.0001; this.musicBus.connect(this.master);
      const buf = c.createBuffer(1, c.sampleRate * 2, c.sampleRate), d = buf.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      this.noiseBuf = buf;
      const loop = (f: BiquadFilterNode, g: GainNode) => { const s = c.createBufferSource(); s.buffer = buf; s.loop = true; s.connect(f); f.connect(g); g.connect(this.sfx); s.start(); };
      this.carveF = c.createBiquadFilter(); this.carveF.type = 'bandpass'; this.carveF.frequency.value = 1000; this.carveF.Q.value = 1.2;
      this.carveG = c.createGain(); this.carveG.gain.value = 0; loop(this.carveF, this.carveG);
      this.windF = c.createBiquadFilter(); this.windF.type = 'lowpass'; this.windF.frequency.value = 450;
      this.windG = c.createGain(); this.windG.gain.value = 0; loop(this.windF, this.windG);
      // Ice: a hard, high scrape under the carve.
      this.scrapeF = c.createBiquadFilter(); this.scrapeF.type = 'highpass'; this.scrapeF.frequency.value = 3200; this.scrapeF.Q.value = 2.5;
      this.scrapeG = c.createGain(); this.scrapeG.gain.value = 0; loop(this.scrapeF, this.scrapeG);
      const rf = c.createBiquadFilter(); rf.type = 'lowpass'; rf.frequency.value = 160;
      this.rumbleG = c.createGain(); this.rumbleG.gain.value = 0; loop(rf, this.rumbleG);
      this.grindO = c.createOscillator(); this.grindO.type = 'sawtooth'; this.grindO.frequency.value = 210;
      const gf = c.createBiquadFilter(); gf.type = 'bandpass'; gf.frequency.value = 1800; gf.Q.value = 4;
      this.grindG = c.createGain(); this.grindG.gain.value = 0;
      this.grindO.connect(gf); gf.connect(this.grindG); this.grindG.connect(this.sfx); this.grindO.start();
      this.ready = true;
      this.applyMix();
      this.timer = window.setInterval(() => this.schedule(), 90);
    } catch { /* audio unavailable: play silently */ }
  }

  applyMix(): void {
    if (!this.ready) return;
    const t = this.ctx!.currentTime;
    this.master.gain.setTargetAtTime(this.mix.master, t, 0.05);
    this.sfx.gain.setTargetAtTime(this.mix.sfx, t, 0.05);
  }

  setTheme(th: Theme): void { this.scale = th.music.scale; this.root = th.music.root; this.bpm = th.music.bpm; }
  /** Music and beds only play while `live` (in a run, not paused). */
  setLive(on: boolean): void {
    this.live = on;
    if (!this.ready) return;
    if (!on) { const t = this.ctx!.currentTime; for (const g of [this.carveG, this.windG, this.grindG, this.rumbleG, this.scrapeG]) g.gain.setTargetAtTime(0, t, 0.05); }
  }

  /** Continuous beds, called every frame. `wind` adds a storm on top (whiteouts). */
  bed(speedNorm: number, carve: number, airborne: boolean, surface: string, grinding: boolean, rumble: number, wind = 0): void {
    if (!this.ready || !this.live) return;
    const now = this.ctx!.currentTime, ice = surface === 'ice', powder = surface === 'powder';
    if (airborne || grinding) { this.carveG.gain.setTargetAtTime(0, now, 0.03); this.scrapeG.gain.setTargetAtTime(0, now, 0.03); }
    else {
      const base = ice ? 2100 : powder ? 380 : 950, q = ice ? 3.2 : powder ? 0.6 : 1.4;
      this.carveF.Q.setTargetAtTime(q, now, 0.05);
      this.carveF.frequency.setTargetAtTime(base + speedNorm * (powder ? 260 : 650) + carve * (powder ? 400 : 1150), now, 0.04);
      // Powder: a deep, soft whoosh that swells with speed. Ice: thin hiss plus a sharp scrape on every edge.
      this.carveG.gain.setTargetAtTime(Math.min(0.22, powder ? 0.05 + speedNorm * 0.09 + carve * 0.06 : speedNorm * 0.05 + carve * 0.15), now, 0.04);
      this.scrapeG.gain.setTargetAtTime(ice ? Math.min(0.16, 0.025 + carve * 0.14 + speedNorm * 0.03) : 0, now, 0.03);
      this.scrapeF.frequency.setTargetAtTime(2600 + carve * 2400, now, 0.04);
    }
    if (now > this.muffleUntil) this.muffleF.frequency.setTargetAtTime(powder && !airborne ? 1500 : 18000, now, powder ? 0.25 : 0.12);
    this.windG.gain.setTargetAtTime(Math.min(0.24, (airborne ? 0.09 : 0) + Math.max(0, speedNorm - 0.5) * 0.15 + wind * 0.14), now, 0.06);
    this.windF.frequency.setTargetAtTime(380 + speedNorm * 700 + (airborne ? 260 : 0), now, 0.06);
    this.grindG.gain.setTargetAtTime(grinding ? 0.08 : 0, now, 0.02);
    if (grinding) this.grindO.frequency.setTargetAtTime(190 + speedNorm * 140, now, 0.04);
    this.rumbleG.gain.setTargetAtTime(rumble * 0.9, now, 0.1);
  }

  private tone(f1: number, f2: number, dur: number, type: OscillatorType = 'triangle', vol = 0.14, delay = 0): void {
    if (!this.ready) return;
    const c = this.ctx!, now = c.currentTime + delay, o = c.createOscillator(), g = c.createGain();
    o.type = type; o.frequency.setValueAtTime(f1, now); o.frequency.exponentialRampToValueAtTime(Math.max(40, f2), now + dur);
    g.gain.setValueAtTime(vol, now); g.gain.exponentialRampToValueAtTime(0.001, now + dur);
    o.connect(g); g.connect(this.sfx); o.start(now); o.stop(now + dur + 0.02);
  }
  private noise(dur: number, f1: number, f2: number, vol: number, q = 1.2, delay = 0): void {
    if (!this.ready) return;
    const c = this.ctx!, t = c.currentTime + delay, src = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
    src.buffer = this.noiseBuf; f.type = 'bandpass'; f.Q.value = q;
    f.frequency.setValueAtTime(f1, t); f.frequency.exponentialRampToValueAtTime(f2, t + dur);
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    src.connect(f); f.connect(g); g.connect(this.sfx); src.start(t); src.stop(t + dur);
  }

  pop(perfect: boolean): void { if (perfect) this.tone(360, 880, 0.22, 'triangle', 0.17); else this.tone(260, 620, 0.18, 'sine', 0.15); this.noise(0.25, 900, 2400, 0.06); }
  grab(): void { this.tone(520, 780, 0.1, 'triangle', 0.12); }
  land(quality: string): void {
    this.noise(0.18, 600, 200, 0.16, 0.8);
    if (quality === 'perfect') { this.tone(440, 880, 0.18, 'triangle', 0.15); this.tone(660, 1180, 0.22, 'triangle', 0.14, 0.075); this.tone(990, 1320, 0.2, 'sine', 0.08, 0.15); }
    else if (quality === 'clean') { this.tone(440, 880, 0.18, 'triangle', 0.13); this.tone(660, 1180, 0.2, 'triangle', 0.11, 0.075); }
    else this.tone(330, 300, 0.2, 'square', 0.06);
  }
  thud(): void { this.tone(110, 55, 0.16, 'sine', 0.2); }
  crash(): void { this.tone(140, 48, 0.25, 'sawtooth', 0.15); this.noise(0.5, 1200, 200, 0.2, 0.7); }
  bonk(): void { this.tone(180, 90, 0.12, 'square', 0.08); }
  gate(): void { this.tone(660, 990, 0.14, 'sine', 0.14); }
  miss(): void { this.tone(300, 160, 0.25, 'square', 0.07); }
  cash(): void { [988, 1319].forEach((f, i) => this.tone(f, f, 0.14, 'square', 0.05, i * 0.07)); }
  flake(n: number): void { const f = 1046 * Math.pow(2, (Math.min(n, 12) * 2) / 12); this.tone(f, f * 1.01, 0.12, 'sine', 0.08); }
  token(n: number): void { const f = 784 * Math.pow(2, (Math.min(n, 10) * 2) / 12); this.tone(f, f * 1.5, 0.16, 'triangle', 0.12); this.tone(f * 2, f * 2, 0.1, 'sine', 0.05, 0.05); }
  /** Near miss: a pass-by whoosh and a crisp bell that climbs with the chain. Razor passes ring brighter. */
  near(chain: number, razor: boolean): void {
    const f = 1318 * Math.pow(2, (Math.min(chain - 1, 7) * 2) / 12);
    this.noise(0.28, 3200, 500, 0.1, 2);
    this.tone(f, f, 0.5, 'sine', razor ? 0.13 : 0.09);
    this.tone(f * 2.01, f * 2, 0.3, 'sine', razor ? 0.06 : 0.035, 0.005);
    if (razor) { this.tone(f * 1.5, f * 1.5, 0.45, 'triangle', 0.05, 0.06); this.tone(90, 45, 0.25, 'sine', 0.18); }
  }
  /** Edge change: a swish, brighter for a well-timed turn. */
  carve(q: number): void { this.noise(0.2, 2200 + q * 1400, 700, 0.04 + q * 0.04); if (q > 0.8) this.tone(1760, 1760, 0.06, 'sine', 0.025, 0.03); }
  coin(n: number): void { const f = 1568 * Math.pow(2, (Math.min(n, 8) * 2) / 12); this.tone(f, f, 0.08, 'square', 0.04); this.tone(f * 1.5, f * 1.5, 0.12, 'square', 0.035, 0.05); }
  chest(): void { [784, 988, 1175, 1568, 1976].forEach((n, i) => this.tone(n, n, 0.22, 'square', 0.05, i * 0.06)); this.cheer(); }
  /** Entering a new zone of the mountain: a low horn swell. */
  zone(): void { this.tone(196, 196, 0.9, 'triangle', 0.08); this.tone(294, 294, 0.9, 'triangle', 0.06, 0.12); }
  /** An avalanche lets go: a crack and a roar. */
  slide(): void { this.noise(0.12, 4000, 1500, 0.2, 1); this.noise(1.6, 300, 60, 0.3, 0.5, 0.05); this.tone(70, 40, 1.2, 'sawtooth', 0.1, 0.05); }
  ice(): void { this.noise(0.35, 5200, 2600, 0.09, 6); }
  powder(): void { this.noise(0.45, 520, 180, 0.12, 0.6); }
  /** Pull the whole mix under water for a moment (slow-motion beats). */
  muffle(seconds: number): void {
    if (!this.ready) return;
    const now = this.ctx!.currentTime;
    this.muffleUntil = now + seconds;
    this.muffleF.frequency.cancelScheduledValues(now);
    this.muffleF.frequency.setTargetAtTime(700, now, 0.01);
    this.muffleF.frequency.setTargetAtTime(18000, now + seconds, 0.08);
  }
  count(go: boolean): void { this.tone(go ? 880 : 440, go ? 880 : 440, go ? 0.45 : 0.16, 'square', 0.07); }
  flow(): void { [523, 659, 784, 1046, 1318].forEach((n, i) => this.tone(n, n * 1.01, 0.3, 'triangle', 0.08, i * 0.05)); }
  finish(): void { [523, 659, 784, 1046].forEach((n, i) => this.tone(n, n * 1.02, 0.25, 'triangle', 0.14, i * 0.1)); this.cheer(); }
  star(i: number): void { this.tone(880 * Math.pow(1.26, i), 1760 * Math.pow(1.26, i), 0.25, 'triangle', 0.12); }
  cheer(): void { for (let i = 0; i < 6; i++) this.noise(0.6, 1400 + Math.random() * 800, 900, 0.05, 0.6, i * 0.08); }
  fail(): void { [392, 330, 262].forEach((n, i) => this.tone(n, n * 0.98, 0.3, 'triangle', 0.12, i * 0.15)); }
  ui(): void { this.tone(700, 900, 0.06, 'sine', 0.06); }
  boost(): void { this.tone(330, 990, 0.28, 'sawtooth', 0.07); this.noise(0.4, 800, 3200, 0.1, 0.8); }
  /** A fired carve turbo: a rising whoosh, higher and longer for the big orange one. */
  turbo(tier: number): void {
    const big = tier >= 2;
    this.tone(big ? 392 : 330, big ? 1568 : 880, big ? 0.32 : 0.2, 'sawtooth', big ? 0.065 : 0.045);
    this.noise(big ? 0.45 : 0.3, 900, big ? 4200 : 3000, big ? 0.09 : 0.06, 0.8);
  }
  item(): void { [659, 880, 1175].forEach((n, i) => this.tone(n, n, 0.09, 'square', 0.05, i * 0.05)); }
  fire(): void { this.tone(520, 180, 0.22, 'triangle', 0.12); this.noise(0.25, 2400, 600, 0.12, 0.9); }
  rocket(): void { this.noise(1.2, 300, 1800, 0.22, 0.5); this.tone(110, 330, 0.6, 'sawtooth', 0.06); }
  boom(): void { this.tone(90, 35, 0.8, 'sawtooth', 0.2); this.noise(1.4, 900, 90, 0.35, 0.5); }
  shield(): void { this.tone(880, 1760, 0.3, 'sine', 0.1); this.tone(1320, 2640, 0.3, 'sine', 0.06, 0.06); }
  hit(): void { this.noise(0.3, 1600, 300, 0.22, 0.8); this.tone(400, 120, 0.2, 'square', 0.07); }
  hurdle(): void { [523, 784, 1046, 1568].forEach((n, i) => this.tone(n, n, 0.18, 'triangle', 0.09, i * 0.05)); }

  private note(f: number, t: number, dur: number, type: OscillatorType, vol: number): void {
    const c = this.ctx!, o = c.createOscillator(), g = c.createGain();
    o.type = type; o.frequency.value = f;
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + 0.015); g.gain.exponentialRampToValueAtTime(0.0008, t + dur);
    o.connect(g); g.connect(this.musicBus); o.start(t); o.stop(t + dur + 0.05);
  }

  /** Lookahead scheduler: bass pulse, pentatonic arpeggio and hats; layers come in with intensity. */
  private schedule(): void {
    const c = this.ctx!;
    const on = this.live && this.mix.music > 0.001;
    this.musicBus.gain.setTargetAtTime(on ? (0.5 + this.intensity * 0.5) * this.mix.music : 0.0001, c.currentTime, 0.3);
    if (!on) { this.next = c.currentTime + 0.1; return; }
    const beat = 60 / (this.bpm + this.intensity * 10) / 2, S = this.scale;
    const prog = [0, 0, -4, -2];
    while (this.next < c.currentTime + 0.25) {
      const s = this.step, bar = Math.floor(s / 16) % 4, root = this.root * Math.pow(2, prog[bar] / 12), t = this.next;
      if (s % 4 === 0) this.note(root, t, beat * 1.8, 'triangle', 0.1);
      if (s % 8 === 4) this.note(root * 2, t, beat * 0.9, 'triangle', 0.04);
      if (s % 2 === 0 || this.intensity > 0.5) {
        const deg = S[(s * 3 + bar * 2) % S.length];
        this.note(root * 4 * Math.pow(2, deg / 12), t, beat * 1.4, 'square', 0.012 + this.intensity * 0.01);
      }
      if (this.intensity > 0.3 && s % 2 === 1) this.hat(t, 0.02 + this.intensity * 0.02);
      if (this.intensity > 0.7 && s % 16 === 0) this.note(root * 8 * Math.pow(2, S[bar % S.length] / 12), t, beat * 6, 'sine', 0.025);
      this.next += beat; this.step++;
    }
  }
  private hat(t: number, vol: number): void {
    const c = this.ctx!, src = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
    src.buffer = this.noiseBuf; f.type = 'highpass'; f.frequency.value = 7000;
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.05);
    src.connect(f); f.connect(g); g.connect(this.musicBus); src.start(t, Math.random()); src.stop(t + 0.06);
  }

  dispose(): void { if (this.timer) clearInterval(this.timer); void this.ctx?.close(); }
}
