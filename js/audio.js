// WebAudio 합성 효과음 (외부 파일 없음)
export class Sfx {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.squishNode = null;
  }

  unlock() {
    if (this.ctx && this.ctx.state !== 'closed') { this.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();
    this.squishNode = this.scrapeNode = this.motorNode = null;
    this.nextCrack = this.nextSlurp = this.nextPop = this.nextPat = 0;
    this.resume();
    this.master = this.ctx.createGain();
    this.master.gain.value = 0.55;
    this.master.connect(this.ctx.destination);
    const len = this.ctx.sampleRate * 1.5;
    this.noise = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const d = this.noise.getChannelData(0);
    let b = 0;
    for (let i = 0; i < len; i++) { b = 0.97 * b + 0.03 * (Math.random() * 2 - 1); d[i] = b * 6; }
  }

  resume() {
    if (this.ctx && ['suspended', 'interrupted'].includes(this.ctx.state)) {
      this.ctx.resume().catch(() => {}); // iOS가 막으면 다음 터치에서 재시도
    }
  }

  motor(on, power = 0, seal = 0) {
    if (!this.ctx || (!on && !this.motorNode)) return;
    const c = this.ctx, t = c.currentTime;
    if (!this.motorNode) {
      const o = c.createOscillator(), g = c.createGain();
      o.type = 'triangle';
      o.frequency.value = 119;
      g.gain.value = 0;
      o.connect(g); g.connect(this.master);
      o.start();
      this.motorNode = { o, g };
    }
    const { o, g } = this.motorNode;
    o.frequency.setTargetAtTime(119 + 17 * power - 16 * seal, t, 0.065);
    g.gain.setTargetAtTime(on ? 0.064 + 0.013 * power : 0, t, 0.038);
  }

  crack() {
    if (!this.ctx || this.ctx.currentTime < (this.nextCrack || 0)) return;
    this.nextCrack = this.ctx.currentTime + 0.18;
    this._noise(0.095, 840, 2.2, 0.26);
    this._noise(0.075, 465, 1.4, 0.18, 'bandpass', 0.023);
  }

  pinch() {
    if (!this.ctx) return;
    const c = this.ctx, t = c.currentTime;
    for (const hz of [1860, 3070]) {
      const o = c.createOscillator(), g = c.createGain();
      o.frequency.value = hz;
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.032, t + 0.004);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.083);
      o.connect(g); g.connect(this.master);
      o.start(t); o.stop(t + 0.09);
    }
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

  scrape(speed, pressure) {
    if (!this.ctx || (!speed && !this.scrapeNode)) return;
    const c = this.ctx;
    if (!this.scrapeNode) {
      const src = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
      src.buffer = this.noise; src.loop = true;
      f.type = 'bandpass'; f.Q.value = 0.72;
      g.gain.value = 0;
      src.connect(f); f.connect(g); g.connect(this.master);
      src.start();
      this.scrapeNode = { f, g };
    }
    const { f, g } = this.scrapeNode, v = Math.min(1, speed / 2.2);
    f.frequency.setTargetAtTime(510 + v * 1050 + pressure * 150, c.currentTime, 0.036);
    g.gain.setTargetAtTime(0.22 * Math.sqrt(v) * pressure, c.currentTime, 0.04);
  }

  // 한 프레임에 수십 개가 올라와도 종류별로 짧은 소리 하나만 재생한다.
  micro(starts, pops) {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    if (starts && now >= (this.nextSlurp || 0)) {
      this.slurp(Math.min(0.48, 0.23 + starts * 0.025));
      this.nextSlurp = now + 0.15;
    }
    if (pops && now >= (this.nextPop || 0)) {
      this.pop(1.3 + Math.random() * 0.45, Math.min(0.42, 0.19 + pops * 0.035));
      this.nextPop = now + 0.082;
    }
  }

  pop(big = 1, volume = 1) {
    if (!this.ctx) return;
    const c = this.ctx, now = c.currentTime;
    const o = c.createOscillator(), g = c.createGain();
    o.type = 'sine';
    o.frequency.setValueAtTime(420 * big, now);
    o.frequency.exponentialRampToValueAtTime(120, now + 0.12);
    g.gain.setValueAtTime(0.0001, now);
    g.gain.exponentialRampToValueAtTime(0.45 * volume, now + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.16);
    o.connect(g); g.connect(this.master);
    o.start(now); o.stop(now + 0.2);
    this._noise(0.09, 1800, 1.2, 0.25 * volume);
  }

  slurp(volume = 1) { this._noise(0.35, 700, 3, 0.25 * volume); }
  tick() { this._noise(0.05, 4200, 3, 0.2, 'highpass'); }
  wipe() { this._noise(0.22, 2600, 0.8, 0.18); }
  toner() {
    if (!this.ctx || this.ctx.currentTime < this.nextPat) return;
    this.nextPat = this.ctx.currentTime + 0.135;
    this._noise(0.09, 1060, 1.8, 0.26);
    this._noise(0.077, 1910, 2.4, 0.16, 'bandpass', 0.042);
  }
  cold() { this._noise(0.44, 570, 0.68, 0.2, 'lowpass'); }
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
