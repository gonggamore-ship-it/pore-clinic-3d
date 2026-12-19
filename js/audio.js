// WebAudio 합성 효과음 (외부 파일 없음)
export class Sfx {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.squishNode = null;
  }

  unlock() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();
    this.master = this.ctx.createGain();
    this.master.gain.value = 0.55;
    this.master.connect(this.ctx.destination);
    const len = this.ctx.sampleRate * 1.5;
    this.noise = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const d = this.noise.getChannelData(0);
    let b = 0;
    for (let i = 0; i < len; i++) { b = 0.97 * b + 0.03 * (Math.random() * 2 - 1); d[i] = b * 6; }
  }

  _noise(dur, freq, q, gain, type = 'bandpass', t0 = 0) {
    if (!this.ctx) return null;
    const c = this.ctx, now = c.currentTime + t0;
    const src = c.createBufferSource();
    src.buffer = this.noise;
    const f = c.createBiquadFilter();
    f.type = type; f.frequency.value = freq; f.Q.value = q;
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, now);
    g.gain.exponentialRampToValueAtTime(gain, now + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, now + dur);
    src.connect(f); f.connect(g); g.connect(this.master);
    src.start(now, Math.random() * 0.5); src.stop(now + dur + 0.05);
    return { f, g, now };
  }

  // 누르는 동안 이어지는 찌걱 소리 (강도 0..1)
  squish(level) {
    if (!this.ctx) return;
    const c = this.ctx;
    if (!this.squishNode) {
      const src = c.createBufferSource();
      src.buffer = this.noise; src.loop = true;
      const f = c.createBiquadFilter(); f.type = 'bandpass'; f.Q.value = 6;
      const g = c.createGain(); g.gain.value = 0;
      src.connect(f); f.connect(g); g.connect(this.master);
      src.start();
      this.squishNode = { src, f, g };
    }
    const n = this.squishNode, t = c.currentTime;
    n.g.gain.setTargetAtTime(level * 0.5, t, 0.05);
    n.f.frequency.setTargetAtTime(260 + level * 520 + Math.random() * 80, t, 0.04);
  }

  pop(big = 1) {
    if (!this.ctx) return;
    const c = this.ctx, now = c.currentTime;
    const o = c.createOscillator(), g = c.createGain();
    o.type = 'sine';
    o.frequency.setValueAtTime(420 * big, now);
    o.frequency.exponentialRampToValueAtTime(120, now + 0.12);
    g.gain.setValueAtTime(0.0001, now);
    g.gain.exponentialRampToValueAtTime(0.45, now + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.16);
    o.connect(g); g.connect(this.master);
    o.start(now); o.stop(now + 0.2);
    this._noise(0.09, 1800, 1.2, 0.25);
  }

  slurp() { this._noise(0.35, 700, 3, 0.25); }
  tick() { this._noise(0.05, 4200, 3, 0.2, 'highpass'); }
  wipe() { this._noise(0.22, 2600, 0.8, 0.18); }
  towel() { this._noise(0.6, 900, 0.6, 0.3, 'lowpass'); }
  snap() { this._noise(0.07, 1500, 2, 0.4); }
  ding() {
    if (!this.ctx) return;
    const c = this.ctx, now = c.currentTime;
    [880, 1318.5].forEach((fr, i) => {
      const o = c.createOscillator(), g = c.createGain();
      o.frequency.value = fr; o.type = 'triangle';
      g.gain.setValueAtTime(0.0001, now + i * 0.09);
      g.gain.exponentialRampToValueAtTime(0.2, now + i * 0.09 + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0001, now + i * 0.09 + 0.5);
      o.connect(g); g.connect(this.master); o.start(now + i * 0.09); o.stop(now + i * 0.09 + 0.6);
    });
  }
}
