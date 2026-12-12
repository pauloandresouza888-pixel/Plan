// Áudio 100% procedural via WebAudio — nenhum arquivo de som externo.
export class AudioEngine {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.noiseBuffer = null;
  }

  init() {
    if (this.ctx) return;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();
    this.master = this.ctx.createGain();
    this.master.gain.value = 0.55;
    this.master.connect(this.ctx.destination);

    // buffer de ruído branco (1s) reaproveitado por todos os efeitos
    const len = this.ctx.sampleRate;
    this.noiseBuffer = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = this.noiseBuffer.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
  }

  resume() {
    if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume();
  }

  _noise({ duration = 0.15, freq = 1200, q = 1, gain = 0.5, type = 'lowpass', pan = 0, when = 0 }) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime + when;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    src.playbackRate.value = 0.8 + Math.random() * 0.4;

    const filter = this.ctx.createBiquadFilter();
    filter.type = type;
    filter.frequency.value = freq;
    filter.Q.value = q;

    const g = this.ctx.createGain();
    g.gain.setValueAtTime(gain, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + duration);

    const p = this.ctx.createStereoPanner ? this.ctx.createStereoPanner() : null;
    src.connect(filter).connect(g);
    if (p) { p.pan.value = Math.max(-1, Math.min(1, pan)); g.connect(p).connect(this.master); }
    else g.connect(this.master);

    src.start(t);
    src.stop(t + duration + 0.05);
  }

  _thump({ freq0 = 140, freq1 = 45, duration = 0.12, gain = 0.5, pan = 0, when = 0 }) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime + when;
    const osc = this.ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq0, t);
    osc.frequency.exponentialRampToValueAtTime(freq1, t + duration);

    const g = this.ctx.createGain();
    g.gain.setValueAtTime(gain, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + duration);

    const p = this.ctx.createStereoPanner ? this.ctx.createStereoPanner() : null;
    osc.connect(g);
    if (p) { p.pan.value = Math.max(-1, Math.min(1, pan)); g.connect(p).connect(this.master); }
    else g.connect(this.master);

    osc.start(t);
    osc.stop(t + duration + 0.05);
  }

  _tone({ freq = 880, duration = 0.08, gain = 0.18, type = 'square', pan = 0, when = 0, slide = 0 }) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime + when;
    const osc = this.ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t);
    if (slide) osc.frequency.exponentialRampToValueAtTime(Math.max(30, freq + slide), t + duration);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(gain, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + duration);
    const p = this.ctx.createStereoPanner ? this.ctx.createStereoPanner() : null;
    osc.connect(g);
    if (p) { p.pan.value = Math.max(-1, Math.min(1, pan)); g.connect(p).connect(this.master); }
    else g.connect(this.master);
    osc.start(t);
    osc.stop(t + duration + 0.05);
  }

  shot(kind = 'rifle', pan = 0) {
    this.init();
    if (!this.ctx) return;
    switch (kind) {
      case 'sniper':
        this._noise({ duration: 0.34, freq: 2600, q: 0.6, gain: 0.75, type: 'bandpass', pan });
        this._thump({ freq0: 170, freq1: 38, duration: 0.30, gain: 0.85, pan });
        this._noise({ duration: 0.5, freq: 420, q: 0.4, gain: 0.28, pan, when: 0.03 });
        break;
      case 'pistol':
        this._noise({ duration: 0.11, freq: 2400, q: 0.8, gain: 0.5, type: 'bandpass', pan });
        this._thump({ freq0: 190, freq1: 55, duration: 0.10, gain: 0.55, pan });
        break;
      case 'enemy':
        this._noise({ duration: 0.12, freq: 1300, q: 0.7, gain: 0.32, type: 'bandpass', pan });
        this._thump({ freq0: 150, freq1: 55, duration: 0.11, gain: 0.30, pan });
        break;
      case 'rifle':
      default:
        this._noise({ duration: 0.16, freq: 1900, q: 0.7, gain: 0.62, type: 'bandpass', pan });
        this._thump({ freq0: 165, freq1: 48, duration: 0.15, gain: 0.68, pan });
        this._noise({ duration: 0.22, freq: 500, q: 0.5, gain: 0.18, pan, when: 0.015 });
        break;
    }
  }

  reload() {
    this.init();
    this._tone({ freq: 420, duration: 0.05, gain: 0.22, type: 'square' });
    this._tone({ freq: 300, duration: 0.05, gain: 0.2, type: 'square', when: 0.16 });
    this._noise({ duration: 0.06, freq: 2200, gain: 0.12, type: 'highpass', when: 0.16 });
    this._tone({ freq: 520, duration: 0.06, gain: 0.24, type: 'square', when: 0.42 });
    this._noise({ duration: 0.08, freq: 1600, gain: 0.18, type: 'bandpass', when: 0.42 });
  }

  emptyClick() {
    this.init();
    this._tone({ freq: 950, duration: 0.035, gain: 0.16, type: 'square' });
    this._noise({ duration: 0.03, freq: 3200, gain: 0.1, type: 'highpass' });
  }

  hitmarker() {
    this.init();
    this._tone({ freq: 1250, duration: 0.055, gain: 0.16, type: 'square' });
    this._tone({ freq: 1650, duration: 0.05, gain: 0.12, type: 'square', when: 0.045 });
  }

  kill() {
    this.init();
    this._tone({ freq: 720, duration: 0.09, gain: 0.2, type: 'triangle' });
    this._tone({ freq: 980, duration: 0.12, gain: 0.2, type: 'triangle', when: 0.08 });
    this._tone({ freq: 1320, duration: 0.16, gain: 0.18, type: 'triangle', when: 0.17 });
  }

  hurt() {
    this.init();
    this._noise({ duration: 0.18, freq: 620, q: 0.8, gain: 0.3, type: 'bandpass' });
    this._thump({ freq0: 110, freq1: 42, duration: 0.16, gain: 0.3 });
  }

  death() {
    this.init();
    this._thump({ freq0: 190, freq1: 34, duration: 0.65, gain: 0.62 });
    this._noise({ duration: 0.5, freq: 320, q: 0.5, gain: 0.3, type: 'lowpass' });
    this._tone({ freq: 240, duration: 0.7, gain: 0.16, type: 'sawtooth', slide: -180 });
  }

  waveStart() {
    this.init();
    const seq = [392, 494, 587, 784];
    seq.forEach((f, i) => this._tone({ freq: f, duration: 0.16, gain: 0.16, type: 'triangle', when: i * 0.13 }));
  }

  waveClear() {
    this.init();
    const seq = [523, 659, 784, 1046];
    seq.forEach((f, i) => this._tone({ freq: f, duration: 0.18, gain: 0.16, type: 'triangle', when: i * 0.14 }));
  }

  footstep(pan = 0) {
    this.init();
    this._noise({ duration: 0.05, freq: 500, q: 0.8, gain: 0.055, type: 'bandpass', pan });
  }
}
