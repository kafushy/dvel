// @dvel file=src/audio.js rev=0.7.0 contract=audio-v0.7 requires=none
// Synthesized Web Audio sound effects (zero external assets)

export const MODULE_META = Object.freeze({
  file: 'src/audio.js',
  rev: '0.7.0',
  contract: 'audio-v0.7'
});

export class SoundFX {
  constructor(isEnabled) {
    this.ctx = null;
    this.isEnabled = typeof isEnabled === 'function' ? isEnabled : () => true;
  }

  unlock() {
    try {
      if (!this.ctx) {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (AC) this.ctx = new AC();
      }
      if (this.ctx && this.ctx.state === 'suspended') {
        this.ctx.resume();
      }
    } catch (_) {
      // Ignore Web Audio restrictions if unavailable
    }
  }

  ok() {
    return this.isEnabled() && this.ctx && this.ctx.state === 'running';
  }

  tick() {
    if (!this.ok()) return;
    const t = this.ctx.currentTime;
    const o = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    o.type = 'triangle';
    o.frequency.setValueAtTime(980, t);
    o.frequency.exponentialRampToValueAtTime(520, t + 0.028);
    g.gain.setValueAtTime(0.045, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.032);
    o.connect(g);
    g.connect(this.ctx.destination);
    o.start(t);
    o.stop(t + 0.036);
  }

  // Soft footwork cue at 200ms stance midpoint flip
  moveStep() {
    if (!this.ok()) return;
    const t = this.ctx.currentTime;
    const o = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    o.type = 'sine';
    o.frequency.setValueAtTime(140, t);
    o.frequency.exponentialRampToValueAtTime(72, t + 0.06);
    g.gain.setValueAtTime(0.04, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.065);
    o.connect(g);
    g.connect(this.ctx.destination);
    o.start(t);
    o.stop(t + 0.07);
  }

  // Light blade shift cue at 100ms guard midpoint flip
  drawStep(kind = 'draw') {
    if (!this.ok()) return;
    const t = this.ctx.currentTime;
    const o = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    o.type = 'triangle';
    const f0 = kind === 'lower' ? 540 : kind === 'raise' ? 680 : 780;
    const f1 = kind === 'lower' ? 320 : 940;
    o.frequency.setValueAtTime(f0, t);
    o.frequency.exponentialRampToValueAtTime(f1, t + 0.03);
    g.gain.setValueAtTime(0.026, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.036);
    o.connect(g);
    g.connect(this.ctx.destination);
    o.start(t);
    o.stop(t + 0.04);
  }

  discard() {
    if (!this.ok()) return;
    const t = this.ctx.currentTime;
    const o = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    o.type = 'sine';
    o.frequency.setValueAtTime(420, t);
    o.frequency.exponentialRampToValueAtTime(240, t + 0.045);
    g.gain.setValueAtTime(0.03, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.05);
    o.connect(g);
    g.connect(this.ctx.destination);
    o.start(t);
    o.stop(t + 0.055);
  }

  whoosh(q = 1) {
    if (!this.ok()) return;
    const dur = 0.14 + q * 0.04;
    const len = Math.floor(this.ctx.sampleRate * dur);
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.sin((Math.PI * i) / len);
    }
    const s = this.ctx.createBufferSource();
    s.buffer = buf;
    const f = this.ctx.createBiquadFilter();
    f.type = 'bandpass';
    const t = this.ctx.currentTime;
    f.frequency.setValueAtTime(1450 - q * 150, t);
    f.frequency.exponentialRampToValueAtTime(300, t + dur);
    f.Q.value = 1.5;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.11 + q * 0.015, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    s.connect(f);
    f.connect(g);
    g.connect(this.ctx.destination);
    s.start(t);
  }

  clang() {
    if (!this.ok()) return;
    const t = this.ctx.currentTime;
    [980, 1520, 2120].forEach((fr, i) => {
      const o = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      o.type = i === 0 ? 'triangle' : 'sine';
      o.frequency.setValueAtTime(fr, t);
      o.frequency.exponentialRampToValueAtTime(fr * 0.96, t + 0.22);
      g.gain.setValueAtTime(0.09 / (i + 1), t);
      g.gain.exponentialRampToValueAtTime(0.0008, t + 0.24);
      o.connect(g);
      g.connect(this.ctx.destination);
      o.start(t);
      o.stop(t + 0.25);
    });
  }

  perfectParryChime() {
    if (!this.ok()) return;
    const t = this.ctx.currentTime;
    [1318, 1975, 2637, 3520].forEach((fr, i) => {
      const o = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      o.type = 'sine';
      o.frequency.setValueAtTime(fr, t);
      o.frequency.exponentialRampToValueAtTime(fr * 0.985, t + 0.65);
      g.gain.setValueAtTime(0.14 / (i * 0.7 + 1), t);
      g.gain.exponentialRampToValueAtTime(0.0008, t + 0.68);
      o.connect(g);
      g.connect(this.ctx.destination);
      o.start(t);
      o.stop(t + 0.7);
    });
  }

  thud(q = 1) {
    if (!this.ok()) return;
    const t = this.ctx.currentTime;
    const o = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    o.type = 'sawtooth';
    o.frequency.setValueAtTime(155 - q * 12, t);
    o.frequency.exponentialRampToValueAtTime(36, t + 0.17);
    g.gain.setValueAtTime(Math.min(0.28, 0.14 + q * 0.025), t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.18);
    o.connect(g);
    g.connect(this.ctx.destination);
    o.start(t);
    o.stop(t + 0.2);
  }

  buzz() {
    if (!this.ok()) return;
    const t = this.ctx.currentTime;
    const o = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    o.type = 'square';
    o.frequency.setValueAtTime(118, t);
    o.frequency.linearRampToValueAtTime(84, t + 0.09);
    g.gain.setValueAtTime(0.05, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.1);
    o.connect(g);
    g.connect(this.ctx.destination);
    o.start(t);
    o.stop(t + 0.11);
  }

  gong() {
    if (!this.ok()) return;
    const t = this.ctx.currentTime;
    [110, 165, 220, 330].forEach((fr, i) => {
      const o = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      o.type = i === 0 ? 'sawtooth' : 'triangle';
      o.frequency.setValueAtTime(fr, t);
      o.frequency.exponentialRampToValueAtTime(fr * 0.96, t + 1.4);
      g.gain.setValueAtTime(0.08 / (i + 1), t);
      g.gain.exponentialRampToValueAtTime(0.0008, t + 1.5);
      o.connect(g);
      g.connect(this.ctx.destination);
      o.start(t);
      o.stop(t + 1.55);
    });
  }
}
