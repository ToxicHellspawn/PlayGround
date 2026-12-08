// Fully procedural audio: no external samples. Everything is synthesized with WebAudio.
export class AudioEngine {
  constructor() {
    this.ctx = null;
    this.ready = false;
    this.muted = false;
    this.musicOn = true;
    this.master = null;
    this.musicBus = null;
    this.sfxBus = null;
    this.noiseBuffer = null;
    this.musicStep = 0;
    this.nextNote = 0;
    this.timer = null;
    this.bpm = 146;
    this.stepDur = 60 / this.bpm / 4;
    this.drone = null;
    this.lastStepSound = 0;
  }

  init() {
    if (this.ctx) { this.ctx.resume(); return; }
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return;
    const ctx = this.ctx = new Ctx();
    this.master = ctx.createGain();
    this.master.gain.value = 0.8;
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -16;
    comp.knee.value = 18;
    comp.ratio.value = 5;
    comp.attack.value = 0.004;
    comp.release.value = 0.22;
    this.master.connect(comp);
    comp.connect(ctx.destination);
    this.musicBus = ctx.createGain();
    this.musicBus.gain.value = 0.13;
    this.musicBus.connect(this.master);
    this.sfxBus = ctx.createGain();
    this.sfxBus.gain.value = 0.62;
    this.sfxBus.connect(this.master);
    this.buildNoise();
    this.ready = true;
    this.startDrone();
    this.nextNote = ctx.currentTime + 0.1;
    this.timer = setInterval(() => this.scheduleMusic(), 30);
  }

  buildNoise() {
    const ctx = this.ctx;
    const len = Math.floor(ctx.sampleRate * 1.2);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    this.noiseBuffer = buf;
  }

  setMuted(v) {
    this.muted = v;
    if (this.master) this.master.gain.setTargetAtTime(v ? 0 : 0.8, this.ctx.currentTime, 0.05);
  }

  toggleMuted() {
    this.setMuted(!this.muted);
    return this.muted;
  }

  startDrone() {
    const ctx = this.ctx;
    const g = ctx.createGain();
    g.gain.value = 0.045;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 170;
    lp.Q.value = 1.2;
    g.connect(lp).connect(this.musicBus);
    const oscs = [];
    for (const [freq, det] of [[41.2, -3], [41.9, 4], [61.7, 0]]) {
      const o = ctx.createOscillator();
      o.type = 'sawtooth';
      o.frequency.value = freq;
      o.detune.value = det;
      const og = ctx.createGain();
      og.gain.value = 0.34;
      o.connect(og).connect(g);
      o.start();
      oscs.push(o);
    }
    this.drone = { g, oscs };
  }

  makeDistortion(amount = 60) {
    const ctx = this.ctx;
    const shaper = ctx.createWaveShaper();
    const n = 1024;
    const curve = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const x = (i * 2) / n - 1;
      curve[i] = ((3 + amount) * x * 20 * Math.PI / 180) / (Math.PI + amount * Math.abs(x));
    }
    shaper.curve = curve;
    shaper.oversample = '2x';
    return shaper;
  }

  scheduleMusic() {
    if (!this.ctx || !this.musicOn) return;
    const ctx = this.ctx;
    while (this.nextNote < ctx.currentTime + 0.12) {
      this.playStep(this.musicStep, this.nextNote);
      this.nextNote += this.stepDur;
      this.musicStep = (this.musicStep + 1) % 32;
    }
  }

  playStep(step, when) {
    const ctx = this.ctx;
    const bus = this.musicBus;
    const kickPattern = [0, 3, 6, 8, 11, 14];
    const snarePattern = [4, 12];
    const bassPattern = [0, 0, 0, 0, 0, 0, 3, 0, 0, 0, 0, 0, 7, 0, 6, 5, 0, 0, 0, 0, 0, 0, 3, 0, 0, 0, 0, 0, 10, 8, 7, 5];
    const root = 41.2;
    const note = bassPattern[step];
    if (kickPattern.includes(step)) {
      const o = ctx.createOscillator();
      o.type = 'sine';
      o.frequency.setValueAtTime(120, when);
      o.frequency.exponentialRampToValueAtTime(38, when + 0.12);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.5, when);
      g.gain.exponentialRampToValueAtTime(0.001, when + 0.2);
      o.connect(g).connect(bus);
      o.start(when); o.stop(when + 0.22);
    }
    if (snarePattern.includes(step)) {
      const src = ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const hp = ctx.createBiquadFilter();
      hp.type = 'highpass'; hp.frequency.value = 1300;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.26, when);
      g.gain.exponentialRampToValueAtTime(0.001, when + 0.16);
      src.connect(hp).connect(g).connect(bus);
      src.start(when, Math.random() * 0.5, 0.18);
      const o = ctx.createOscillator();
      o.type = 'triangle'; o.frequency.setValueAtTime(190, when);
      const og = ctx.createGain(); og.gain.setValueAtTime(0.16, when); og.gain.exponentialRampToValueAtTime(0.001, when + 0.1);
      o.connect(og).connect(bus); o.start(when); o.stop(when + 0.12);
    }
    if (step % 2 === 0) {
      const src = ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 7200;
      const g = ctx.createGain();
      g.gain.setValueAtTime(step % 4 === 0 ? 0.055 : 0.03, when);
      g.gain.exponentialRampToValueAtTime(0.001, when + 0.035);
      src.connect(hp).connect(g).connect(bus);
      src.start(when, Math.random() * 0.4, 0.05);
    }
    // palm-muted distorted bass riff
    if (note !== null && step % 1 === 0 && note >= 0) {
      const chug = step % 4 === 0 || step === 3 || step === 11 || step === 23;
      const o = ctx.createOscillator();
      o.type = 'sawtooth';
      const f = root * Math.pow(2, note / 12);
      o.frequency.setValueAtTime(f, when);
      o.detune.value = (Math.random() - 0.5) * 10;
      const dist = this.makeDistortion(chug ? 120 : 70);
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(chug ? 340 : 700, when);
      lp.Q.value = 5;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, when);
      g.gain.exponentialRampToValueAtTime(chug ? 0.55 : 0.3, when + 0.008);
      g.gain.exponentialRampToValueAtTime(0.001, when + (chug ? 0.1 : 0.2));
      o.connect(dist).connect(lp).connect(g).connect(bus);
      o.start(when); o.stop(when + 0.22);
      // octave
      if (chug) {
        const o2 = ctx.createOscillator(); o2.type = 'square'; o2.frequency.value = f * 2;
        const g2 = ctx.createGain(); g2.gain.setValueAtTime(0.08, when); g2.gain.exponentialRampToValueAtTime(0.001, when + 0.09);
        o2.connect(g2).connect(bus); o2.start(when); o2.stop(when + 0.1);
      }
    }
    if (step === 0 || step === 16) {
      const src = ctx.createBufferSource(); src.buffer = this.noiseBuffer;
      const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 1800; bp.Q.value = 0.8;
      const g = ctx.createGain(); g.gain.setValueAtTime(0.03, when); g.gain.exponentialRampToValueAtTime(0.001, when + 0.8);
      src.connect(bp).connect(g).connect(bus); src.start(when, Math.random() * 0.2, 0.9);
    }
  }

  noise(duration, gain, filterType, freq, q = 1, when = 0) {
    const ctx = this.ctx;
    if (!ctx) return;
    const t = ctx.currentTime + when;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const f = ctx.createBiquadFilter(); f.type = filterType; f.frequency.value = freq; f.Q.value = q;
    const g = ctx.createGain();
    g.gain.setValueAtTime(gain, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + duration);
    src.connect(f).connect(g).connect(this.sfxBus);
    src.start(t, Math.random() * 0.3, Math.min(duration + 0.05, 1));
  }

  tone(freq, endFreq, duration, gain, type = 'sine', when = 0, pan = 0) {
    const ctx = this.ctx;
    if (!ctx) return;
    const t = ctx.currentTime + when;
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    if (endFreq !== null) o.frequency.exponentialRampToValueAtTime(Math.max(1, endFreq), t + duration);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(gain, t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t + duration);
    const p = ctx.createStereoPanner(); p.pan.value = Math.max(-1, Math.min(1, pan));
    o.connect(g).connect(p).connect(this.sfxBus);
    o.start(t); o.stop(t + duration + 0.02);
  }

  shoot(kind = 'pistol') {
    if (!this.ready) return;
    if (kind === 'shotgun') {
      this.noise(0.34, 0.85, 'lowpass', 1100, 0.8);
      this.noise(0.16, 0.5, 'highpass', 1700, 0.7);
      this.tone(105, 38, 0.35, 0.5, 'sine');
      this.tone(260, 80, 0.18, 0.18, 'square');
    } else if (kind === 'chaingun') {
      this.noise(0.09, 0.35, 'bandpass', 2300, 0.9);
      this.noise(0.05, 0.22, 'highpass', 3400);
      this.tone(190, 80, 0.08, 0.2, 'square');
    } else {
      this.noise(0.12, 0.32, 'bandpass', 1800, 1.2);
      this.noise(0.05, 0.18, 'highpass', 3200);
      this.tone(220, 90, 0.08, 0.16, 'square');
    }
  }

  hitmarker() { if (this.ready) this.tone(1400, 1000, 0.035, 0.08, 'square'); }
  empty() { if (this.ready) { this.noise(0.04, 0.1, 'highpass', 3000); this.tone(300, 240, 0.03, 0.05, 'square'); } }

  impact() {
    if (!this.ready) return;
    this.noise(0.06, 0.13, 'bandpass', 2400, 1.2);
  }

  bloodHit() {
    if (!this.ready) return;
    this.noise(0.12, 0.2, 'lowpass', 700, 1.5);
    this.tone(150, 60, 0.08, 0.1, 'triangle');
  }

  enemyPain(kind = 'imp', pan = 0) {
    if (!this.ready) return;
    const base = kind === 'pinky' ? 92 : kind === 'zombie' ? 130 : 110;
    this.tone(base, base * 0.45, 0.28, 0.2, 'sawtooth', 0, pan);
    this.noise(0.2, 0.13, 'bandpass', 480, 1.1);
  }

  enemyAttack(kind = 'imp', pan = 0) {
    if (!this.ready) return;
    if (kind === 'zombie') { this.noise(0.08, 0.22, 'bandpass', 2100, 1); this.tone(160, 70, 0.07, 0.12, 'square', 0, pan); }
    else if (kind === 'pinky') { this.tone(150, 60, 0.32, 0.3, 'sawtooth', 0, pan); this.noise(0.25, 0.2, 'lowpass', 800); }
    else { this.tone(420, 120, 0.3, 0.16, 'sawtooth', 0, pan); this.noise(0.35, 0.12, 'bandpass', 900, 2); }
  }

  fireball() {
    if (!this.ready) return;
    this.tone(520, 130, 0.4, 0.15, 'sawtooth');
    this.noise(0.4, 0.18, 'lowpass', 1200, 0.8);
  }

  explosion() {
    if (!this.ready) return;
    this.noise(0.9, 0.95, 'lowpass', 700, 0.7);
    this.noise(0.4, 0.5, 'highpass', 1800);
    this.tone(80, 26, 0.8, 0.55, 'sine');
    this.tone(55, 20, 1.0, 0.35, 'triangle');
  }

  hurt() {
    if (!this.ready) return;
    this.tone(90, 40, 0.28, 0.38, 'sawtooth');
    this.noise(0.25, 0.25, 'lowpass', 900);
  }

  death() {
    if (!this.ready) return;
    this.tone(220, 30, 1.9, 0.35, 'sawtooth');
    this.noise(1.4, 0.2, 'lowpass', 500);
  }

  pickup(kind = 'health') {
    if (!this.ready) return;
    const base = kind === 'key' ? 520 : kind === 'weapon' ? 330 : 620;
    const notes = kind === 'key' ? [1, 1.25, 1.5, 2] : [1, 1.5];
    notes.forEach((n, i) => this.tone(base * n, base * n * 1.01, 0.13, 0.13, 'square', i * 0.07));
  }

  keycard() {
    if (!this.ready) return;
    [523, 659, 784, 1046].forEach((f, i) => this.tone(f, f, 0.18, 0.13, 'triangle', i * 0.09));
  }

  door() {
    if (!this.ready) return;
    this.noise(0.9, 0.4, 'lowpass', 320, 0.8);
    this.tone(46, 32, 0.9, 0.3, 'sine');
  }

  step(pan = 0) {
    if (!this.ready) return;
    const now = this.ctx.currentTime;
    if (now - this.lastStepSound < 0.22) return;
    this.lastStepSound = now;
    this.noise(0.09, 0.06, 'lowpass', 300, 1, 0, pan);
  }

  victory() {
    if (!this.ready) return;
    [220, 277, 330, 440, 554, 660].forEach((f, i) => this.tone(f, f, 0.5, 0.14, 'sawtooth', i * 0.1));
    this.tone(55, 55, 1.8, 0.2, 'sine', 0);
  }

  lightning() {
    if (!this.ready) return;
    this.noise(1.2, 0.4, 'lowpass', 380, 0.6);
    this.noise(0.15, 0.3, 'highpass', 2500);
  }
}
