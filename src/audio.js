// LONGSHOT — procedural Web Audio sound design. No external assets.
export class SoundEngine {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.enabled = true;
    this.ambience = null;
    this.noiseBuffer = null;
    this.windGain = null;
    this.windFilter = null;
  }

  init() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
      return;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    try {
      this.ctx = new AC();
      this.master = this.ctx.createGain();
      this.master.gain.value = this.enabled ? 0.72 : 0;
      const comp = this.ctx.createDynamicsCompressor();
      comp.threshold.value = -12; comp.knee.value = 14; comp.ratio.value = 5;
      comp.attack.value = 0.003; comp.release.value = 0.25;
      this.master.connect(comp).connect(this.ctx.destination);
      // 2 s of white noise
      const len = Math.floor(this.ctx.sampleRate * 2);
      const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
      this.noiseBuffer = buf;
      this.startAmbience();
      if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
    } catch (e) { this.ctx = null; }
  }

  setEnabled(on) {
    this.enabled = on;
    if (this.master) this.master.gain.setTargetAtTime(on ? 0.72 : 0, this.ctx.currentTime, 0.05);
  }

  startAmbience() {
    if (!this.ctx || this.ambience) return;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer; src.loop = true;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass'; filter.frequency.value = 340; filter.Q.value = 0.55;
    const gain = this.ctx.createGain(); gain.gain.value = 0.035;
    const lfo = this.ctx.createOscillator(); lfo.frequency.value = 0.13;
    const lfoGain = this.ctx.createGain(); lfoGain.gain.value = 0.018;
    lfo.connect(lfoGain).connect(gain.gain);
    src.connect(filter).connect(gain).connect(this.master);
    src.start(); lfo.start();
    this.ambience = { src, filter, gain, lfo };
    this.windGain = gain; this.windFilter = filter;
  }

  setWind(mph) {
    if (!this.ctx || !this.windGain) return;
    const t = this.ctx.currentTime;
    const target = 0.018 + Math.min(0.075, mph * 0.0055);
    this.windGain.gain.setTargetAtTime(target, t, 0.8);
    this.windFilter.frequency.setTargetAtTime(260 + mph * 26, t, 0.8);
  }

  noiseBurst({ when = 0, dur = 0.25, gain = 0.7, type = 'lowpass', freq = 1800, freqEnd = null, q = 0.7, attack = 0.002 }) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime + when;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    src.loop = true;
    src.playbackRate.value = 0.9 + Math.random() * 0.2;
    const f = this.ctx.createBiquadFilter();
    f.type = type; f.Q.value = q;
    f.frequency.setValueAtTime(freq, t);
    if (freqEnd) f.frequency.exponentialRampToValueAtTime(Math.max(30, freqEnd), t + dur);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, gain), t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f).connect(g).connect(this.master);
    src.start(t, Math.random() * 1.2);
    src.stop(t + dur + 0.05);
  }

  tone({ freq = 440, when = 0, dur = 0.2, gain = 0.3, type = 'sine', freqEnd = null, attack = 0.004, pan = 0 }) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime + when;
    const o = this.ctx.createOscillator();
    o.type = type; o.frequency.setValueAtTime(freq, t);
    if (freqEnd) o.frequency.exponentialRampToValueAtTime(Math.max(20, freqEnd), t + dur);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, gain), t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    let node = g;
    if (this.ctx.createStereoPanner) {
      const p = this.ctx.createStereoPanner(); p.pan.value = pan; g.connect(p); node = p;
    }
    o.connect(g); node.connect(this.master);
    o.start(t); o.stop(t + dur + 0.05);
  }

  ui() { this.tone({ freq: 1250, dur: 0.035, gain: 0.055, type: 'triangle' }); }
  uiBack() { this.tone({ freq: 720, dur: 0.06, gain: 0.06, type: 'triangle' }); }
  dial() { this.tone({ freq: 2100, dur: 0.018, gain: 0.035, type: 'square' }); this.noiseBurst({ dur: 0.025, gain: 0.04, type: 'highpass', freq: 3800 }); }

  shot({ caliber = 0.308, suppressed = false, brake = true } = {}) {
    if (!this.ctx) return;
    const big = Math.min(1.55, 0.68 + Math.pow(caliber / 0.308, 1.1) * 0.34);
    const close = 1 + Math.max(0, Math.exp(-1) - Math.exp(-caliber * 2.2)) * 0.6;
    if (suppressed) {
      this.noiseBurst({ dur: 0.075, gain: 0.55, type: 'lowpass', freq: 1200, freqEnd: 400, q: 0.5 });
      this.tone({ freq: 130, freqEnd: 55, dur: 0.13, gain: 0.65 });
      this.noiseBurst({ when: 0.035, dur: 0.19, gain: 0.18, type: 'bandpass', freq: 650, freqEnd: 240, q: 0.8 });
      this.tone({ freq: 2900, when: 0.008, dur: 0.035, gain: 0.06, type: 'square' });
    } else {
      // supersonic crack & muzzle blast
      this.noiseBurst({ dur: 0.045, gain: 0.9 * big, type: 'highpass', freq: 1900, q: 0.4 });
      this.noiseBurst({ dur: 0.16, gain: 0.95 * big, type: 'lowpass', freq: 4200, freqEnd: 900, q: 0.6 });
      this.noiseBurst({ dur: 0.38, gain: 0.46 * big, type: 'lowpass', freq: 700, freqEnd: 160, q: 0.5 });
      this.tone({ freq: 95, freqEnd: 34, dur: 0.36, gain: 0.95 * big, attack: 0.003 });
      this.tone({ freq: 1800, freqEnd: 600, dur: 0.05, gain: brake ? 0.16 : 0.1, type: 'sawtooth' });
      // valley slap-back echoes
      this.noiseBurst({ when: 0.24, dur: 0.3, gain: 0.12 * big * close, type: 'lowpass', freq: 1100, freqEnd: 260, q: 0.5 });
      this.noiseBurst({ when: 0.47, dur: 0.42, gain: 0.075 * big * close, type: 'lowpass', freq: 800, freqEnd: 180, q: 0.5 });
      this.noiseBurst({ when: 0.82, dur: 0.55, gain: 0.04 * big * close, type: 'lowpass', freq: 520, freqEnd: 140, q: 0.5 });
    }
    // action / mechanical
    this.noiseBurst({ when: 0.035, dur: 0.035, gain: 0.09, type: 'bandpass', freq: 2400, q: 2 });
  }

  dryFire() { this.noiseBurst({ dur: 0.03, gain: 0.14, type: 'bandpass', freq: 2800, q: 3 }); this.tone({ freq: 900, dur: 0.025, gain: 0.08, type: 'square' }); }

  bolt(boltAction = true) {
    if (boltAction) {
      this.tone({ when: 0.03, freq: 620, dur: 0.03, gain: 0.08, type: 'square' });
      this.noiseBurst({ when: 0.03, dur: 0.07, gain: 0.13, type: 'bandpass', freq: 1700, q: 2 });
      this.noiseBurst({ when: 0.34, dur: 0.06, gain: 0.11, type: 'bandpass', freq: 2500, q: 2.5 });
      this.tone({ when: 0.34, freq: 880, dur: 0.025, gain: 0.07, type: 'square' });
      this.noiseBurst({ when: 0.56, dur: 0.065, gain: 0.15, type: 'bandpass', freq: 1500, q: 2 });
      this.tone({ when: 0.56, freq: 520, dur: 0.035, gain: 0.09, type: 'square' });
    } else {
      this.noiseBurst({ when: 0.02, dur: 0.06, gain: 0.16, type: 'bandpass', freq: 1900, q: 2 });
      this.tone({ when: 0.07, freq: 700, dur: 0.03, gain: 0.08, type: 'square' });
    }
  }

  reload() {
    this.noiseBurst({ when: 0.05, dur: 0.08, gain: 0.11, type: 'bandpass', freq: 1200, q: 2 });
    this.tone({ when: 0.45, freq: 480, dur: 0.04, gain: 0.08, type: 'square' });
    this.noiseBurst({ when: 0.95, dur: 0.07, gain: 0.13, type: 'bandpass', freq: 1800, q: 2.5 });
    this.noiseBurst({ when: 1.25, dur: 0.06, gain: 0.12, type: 'bandpass', freq: 2100, q: 2.5 });
  }

  hit({ zone = 'torso', energy = 1500 } = {}) {
    if (zone === 'head') {
      this.tone({ freq: 1480, dur: 0.34, gain: 0.2, type: 'triangle' });
      this.tone({ freq: 2210, dur: 0.2, gain: 0.09, type: 'sine' });
    } else if (zone === 'vital') {
      this.tone({ freq: 980, dur: 0.28, gain: 0.18, type: 'triangle' });
      this.tone({ freq: 1520, dur: 0.16, gain: 0.08, type: 'sine' });
    } else {
      this.tone({ freq: 760, dur: 0.24, gain: 0.16, type: 'triangle' });
      this.tone({ freq: 1180, dur: 0.12, gain: 0.07, type: 'sine' });
    }
    this.tone({ freq: 120 + Math.min(80, energy / 40), freqEnd: 50, dur: 0.17, gain: 0.3, type: 'sine' });
    this.noiseBurst({ dur: 0.09, gain: 0.16, type: 'bandpass', freq: 520, q: 1.1 });
  }

  miss(kind = 'dirt') {
    if (kind === 'dirt') this.noiseBurst({ dur: 0.16, gain: 0.11, type: 'lowpass', freq: 480, freqEnd: 160, q: 0.7 });
    else this.noiseBurst({ dur: 0.08, gain: 0.06, type: 'highpass', freq: 1800 });
  }

  success() {
    [523, 659, 784, 1047].forEach((f, i) => this.tone({ freq: f, when: i * 0.1, dur: 0.35, gain: 0.12, type: 'triangle' }));
  }
  fail() {
    [260, 220, 165].forEach((f, i) => this.tone({ freq: f, when: i * 0.14, dur: 0.4, gain: 0.13, type: 'sawtooth' }));
  }
}
