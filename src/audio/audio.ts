export interface Mix { music: number; sfx: number }

/**
 * Procedural audio, no files: a snow-carve and wind bed driven by speed, one-shot synth effects for
 * every race event, and a looping chiptune per track (root note and tempo from the track).
 */
export class AudioEngine {
  ctx: AudioContext | null = null;
  private master!: GainNode;
  private sfx!: GainNode;
  private musicBus!: GainNode;
  private noiseBuf!: AudioBuffer;
  private carveG!: GainNode; private carveF!: BiquadFilterNode;
  private windG!: GainNode; private windF!: BiquadFilterNode;
  private scrapeG!: GainNode; private scrapeF!: BiquadFilterNode;
  mix: Mix = { music: 0.6, sfx: 0.9 };
  ready = false;
  private live = false;
  private step = 0;
  private next = 0;
  private timer: number | null = null;
  /** 0..1: more layers as the race heats up. */
  intensity = 0;
  private scale = [0, 3, 5, 7, 10, 12, 15];
  private root = 130.8;
  private bpm = 132;

  /** Must run inside a user gesture (browsers start audio suspended). */
  init(): void {
    if (this.ready) { if (this.ctx?.state === 'suspended') void this.ctx.resume(); return; }
    try {
      const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const c = this.ctx = new AC();
      this.master = c.createGain(); this.master.gain.value = 0.85; this.master.connect(c.destination);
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
      this.scrapeF = c.createBiquadFilter(); this.scrapeF.type = 'highpass'; this.scrapeF.frequency.value = 3200; this.scrapeF.Q.value = 2.5;
      this.scrapeG = c.createGain(); this.scrapeG.gain.value = 0; loop(this.scrapeF, this.scrapeG);
      this.ready = true;
      this.applyMix();
      this.timer = window.setInterval(() => this.schedule(), 90);
    } catch { /* no audio: play silently */ }
  }

  applyMix(): void {
    if (!this.ready) return;
    this.sfx.gain.setTargetAtTime(this.mix.sfx, this.ctx!.currentTime, 0.05);
  }

  setSong(root: number, bpm: number): void { this.root = root; this.bpm = bpm; this.step = 0; }

  /** Beds and music only play while live (racing, not paused). */
  setLive(on: boolean): void {
    this.live = on;
    if (!this.ready) return;
    if (!on) { const t = this.ctx!.currentTime; for (const g of [this.carveG, this.windG, this.scrapeG]) g.gain.setTargetAtTime(0, t, 0.05); }
  }

  /** Continuous beds, every frame. */
  bed(speedNorm: number, carve: number, airborne: boolean, ice: boolean): void {
    if (!this.ready || !this.live) return;
    const now = this.ctx!.currentTime;
    if (airborne) { this.carveG.gain.setTargetAtTime(0, now, 0.03); this.scrapeG.gain.setTargetAtTime(0, now, 0.03); }
    else {
      this.carveF.Q.setTargetAtTime(ice ? 3.2 : 1.4, now, 0.05);
      this.carveF.frequency.setTargetAtTime((ice ? 2100 : 950) + speedNorm * 650 + carve * 1150, now, 0.04);
      this.carveG.gain.setTargetAtTime(Math.min(0.22, 0.02 + speedNorm * 0.06 + carve * 0.14), now, 0.04);
      this.scrapeG.gain.setTargetAtTime(ice ? Math.min(0.16, 0.025 + carve * 0.14 + speedNorm * 0.03) : 0, now, 0.03);
      this.scrapeF.frequency.setTargetAtTime(2600 + carve * 2400, now, 0.04);
    }
    this.windG.gain.setTargetAtTime(Math.min(0.24, (airborne ? 0.09 : 0) + Math.max(0, speedNorm - 0.45) * 0.18), now, 0.06);
    this.windF.frequency.setTargetAtTime(380 + speedNorm * 700 + (airborne ? 260 : 0), now, 0.06);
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

  ui(): void { this.tone(700, 900, 0.06, 'sine', 0.06); }
  back(): void { this.tone(600, 420, 0.08, 'sine', 0.06); }
  count(go: boolean): void { this.tone(go ? 880 : 440, go ? 880 : 440, go ? 0.5 : 0.18, 'square', 0.08); }
  rocketStart(ok: boolean): void { if (ok) { this.tone(330, 1320, 0.4, 'sawtooth', 0.07); this.noise(0.6, 600, 3600, 0.12, 0.7); } else { this.tone(200, 70, 0.4, 'sawtooth', 0.09); this.noise(0.3, 400, 120, 0.12); } }
  hop(): void { this.tone(300, 520, 0.09, 'triangle', 0.07); }
  land(hard: boolean): void { this.noise(0.18, 600, 200, hard ? 0.2 : 0.12, 0.8); if (hard) this.tone(110, 55, 0.16, 'sine', 0.18); }
  trick(): void { [784, 988, 1175].forEach((n, i) => this.tone(n, n * 1.02, 0.1, 'square', 0.04, i * 0.04)); }
  tierUp(tier: number): void { const f = [0, 880, 1175, 1568][tier] ?? 880; this.tone(f, f * 1.01, 0.08, 'square', 0.035); }
  turbo(tier: number): void {
    const big = tier >= 2;
    this.tone(big ? 392 : 330, big ? 1568 : 880, big ? 0.32 : 0.2, 'sawtooth', big ? 0.065 : 0.045);
    this.noise(big ? 0.45 : 0.3, 900, big ? 4200 : 3000, big ? 0.09 : 0.06, 0.8);
  }
  pad(): void { this.tone(523, 1046, 0.25, 'square', 0.05); this.noise(0.35, 1200, 4200, 0.08, 0.7); }
  wall(v: number): void { this.tone(160, 70, 0.14, 'square', Math.min(0.12, 0.03 + v * 0.008)); this.noise(0.2, 900, 300, Math.min(0.18, v * 0.015), 0.7); }
  fall(): void { this.tone(600, 90, 0.9, 'sine', 0.12); this.noise(1.0, 2000, 200, 0.08, 0.6); }
  respawn(): void { [523, 784].forEach((n, i) => this.tone(n, n, 0.12, 'triangle', 0.07, i * 0.06)); }
  pickup(): void { this.noise(0.12, 4000, 2400, 0.06, 2); this.tone(1046, 1568, 0.1, 'square', 0.035); }
  roulette(): void { this.tone(1320, 1320, 0.03, 'square', 0.025); }
  got(): void { [880, 1175, 1568].forEach((n, i) => this.tone(n, n, 0.09, 'square', 0.05, i * 0.05)); }
  throwIt(): void { this.tone(520, 180, 0.22, 'triangle', 0.12); this.noise(0.25, 2400, 600, 0.12, 0.9); }
  rocket(): void { this.noise(1.2, 300, 1800, 0.22, 0.5); this.tone(110, 330, 0.6, 'sawtooth', 0.06); }
  drop(): void { this.noise(0.35, 5200, 2600, 0.09, 6); }
  hit(): void { this.noise(0.3, 1600, 300, 0.22, 0.8); this.tone(400, 120, 0.3, 'square', 0.08); }
  bump(): void { this.tone(180, 90, 0.1, 'square', 0.06); }
  zone(): void { this.tone(392, 392, 0.5, 'triangle', 0.06); this.tone(587, 587, 0.6, 'triangle', 0.05, 0.1); }
  cheer(): void { for (let i = 0; i < 8; i++) this.noise(0.7, 1400 + Math.random() * 900, 900, 0.05, 0.6, i * 0.07); }
  finish(place: number): void {
    const up = place <= 3;
    (up ? [523, 659, 784, 1046, 1318] : [392, 349, 330, 294]).forEach((n, i) => this.tone(n, n * 1.01, 0.28, up ? 'square' : 'triangle', 0.07, i * 0.11));
    if (up) this.cheer();
  }
  points(): void { this.tone(1568, 1568, 0.05, 'square', 0.03); }
  fanfare(): void { [523, 523, 523, 659, 784, 659, 784, 1046].forEach((n, i) => this.tone(n, n, i === 7 ? 0.8 : 0.16, 'square', 0.06, [0, 0.14, 0.28, 0.42, 0.62, 0.82, 0.96, 1.16][i])); this.cheer(); }

  private note(f: number, t: number, dur: number, type: OscillatorType, vol: number): void {
    const c = this.ctx!, o = c.createOscillator(), g = c.createGain();
    o.type = type; o.frequency.value = f;
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + 0.012); g.gain.exponentialRampToValueAtTime(0.0008, t + dur);
    o.connect(g); g.connect(this.musicBus); o.start(t); o.stop(t + dur + 0.05);
  }
  private drum(t: number, kick: boolean, vol: number): void {
    const c = this.ctx!;
    if (kick) {
      const o = c.createOscillator(), g = c.createGain();
      o.frequency.setValueAtTime(150, t); o.frequency.exponentialRampToValueAtTime(45, t + 0.12);
      g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.16);
      o.connect(g); g.connect(this.musicBus); o.start(t); o.stop(t + 0.18);
    } else {
      const src = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
      src.buffer = this.noiseBuf; f.type = 'highpass'; f.frequency.value = 6500;
      g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.05);
      src.connect(f); f.connect(g); g.connect(this.musicBus); src.start(t, Math.random()); src.stop(t + 0.06);
    }
  }

  /** Lookahead scheduler: bass, arpeggio, lead hook and drums; layers come in with intensity. */
  private schedule(): void {
    const c = this.ctx!;
    const on = this.live && this.mix.music > 0.001;
    this.musicBus.gain.setTargetAtTime(on ? (0.55 + this.intensity * 0.45) * this.mix.music : 0.0001, c.currentTime, 0.3);
    if (!on) { this.next = c.currentTime + 0.1; return; }
    const beat = 60 / this.bpm / 4, S = this.scale;
    const prog = [0, -4, -2, -7];
    const hook = [0, 2, 4, 2, 5, 4, 2, 1];
    while (this.next < c.currentTime + 0.25) {
      const s = this.step, bar = Math.floor(s / 16) % 4, root = this.root * Math.pow(2, prog[bar] / 12), t = this.next;
      if (s % 4 === 0 || s % 16 === 10) this.note(root / 2, t, beat * 2.2, 'triangle', 0.13);
      if (s % 4 === 2) this.note(root, t, beat * 1.2, 'triangle', 0.05);
      const deg = S[(s * 2 + bar) % S.length];
      this.note(root * 2 * Math.pow(2, deg / 12), t, beat * 1.1, 'square', 0.012 + this.intensity * 0.008);
      if (s % 4 === 0) this.drum(t, true, 0.22);
      if (s % 2 === 1) this.drum(t, false, 0.025 + this.intensity * 0.02);
      if (this.intensity > 0.35 && s % 4 === 0) {
        const h = hook[(s / 4 + bar * 2) % hook.length];
        this.note(root * 4 * Math.pow(2, S[h % S.length] / 12), t, beat * 3.5, 'square', 0.022);
      }
      this.next += beat; this.step++;
    }
  }

  dispose(): void { if (this.timer) clearInterval(this.timer); void this.ctx?.close(); }
}
