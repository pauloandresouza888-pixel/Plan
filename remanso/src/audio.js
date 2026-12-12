/* audio.js — trilha e sons gerados na hora (nenhum arquivo externo) */
import { clamp, rand, pick } from './util.js';

const CHORDS = [
  [146.83, 185.0, 220.0, 329.63],   // Dmaj9
  [123.47, 146.83, 185.0, 277.18],  // Bm9
  [98.0, 123.47, 146.83, 220.0],    // Gmaj9
  [110.0, 146.83, 164.81, 246.94],  // A9sus
];
const PENTA = [440, 493.88, 554.37, 659.25, 739.99, 880];

export class AudioEngine {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.reverbIn = null;
    this.noiseBuf = null;
    this.muted = false;
    this.started = false;
    this.chordI = 0;
    this.tChord = 0;
    this.tPluck = 2.5;
    this.tBird = 1.5;
    this.tCricket = 1;
    this.lastReel = 0;
    this.hullGain = null;
    this.hullFilter = null;
    this.hullLevel = 0;
    this.env = { dayness: 1, nightness: 0 };
    this.waterGain = null;
  }

  init() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume();
      return true;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return false;
    try {
      const ctx = new AC();
      this.ctx = ctx;
      const master = ctx.createGain();
      master.gain.value = this.muted ? 0 : 0.72;
      const comp = ctx.createDynamicsCompressor();
      comp.threshold.value = -16;
      comp.knee.value = 18;
      comp.ratio.value = 3.2;
      comp.attack.value = 0.008;
      comp.release.value = 0.3;
      master.connect(comp);
      comp.connect(ctx.destination);
      this.master = master;

      const conv = ctx.createConvolver();
      conv.buffer = this.makeIR(2.6);
      const wet = ctx.createGain();
      wet.gain.value = 0.5;
      wet.connect(conv);
      conv.connect(master);
      this.reverbIn = wet;

      this.noiseBuf = this.makeNoise(2.2);
      this.buildWater();
      this.buildHull();
      this.tChord = ctx.currentTime + 0.05;
      this.started = true;
      return true;
    } catch (e) {
      this.ctx = null;
      return false;
    }
  }

  makeNoise(seconds) {
    const ctx = this.ctx;
    const len = Math.floor(ctx.sampleRate * seconds);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = buf.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) {
      const w = Math.random() * 2 - 1;
      last = last * 0.35 + w * 0.65;
      d[i] = last;
    }
    return buf;
  }

  makeIR(seconds) {
    const ctx = this.ctx;
    const len = Math.floor(ctx.sampleRate * seconds);
    const buf = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const d = buf.getChannelData(ch);
      for (let i = 0; i < len; i++) {
        const t = i / len;
        d[i] = (Math.random() * 2 - 1) * Math.pow(1 - t, 2.8) * (1 - t * 0.2);
      }
      // reflexões iniciais
      for (let r = 0; r < 4; r++) {
        const at = Math.floor(len * (0.04 + r * 0.07));
        if (at < len) d[at] += (Math.random() * 0.5 + 0.5) * (0.5 - r * 0.1);
      }
    }
    return buf;
  }

  buildWater() {
    const ctx = this.ctx;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    src.loop = true;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 460;
    bp.Q.value = 0.55;
    const g = ctx.createGain();
    g.gain.value = 0.05;
    const lfo = ctx.createOscillator();
    lfo.frequency.value = 0.08;
    const lfoG = ctx.createGain();
    lfoG.gain.value = 0.028;
    lfo.connect(lfoG);
    lfoG.connect(g.gain);
    src.connect(bp);
    bp.connect(g);
    g.connect(this.master);
    src.start();
    lfo.start();
    this.waterGain = g;
  }

  /* água batendo no casco: uma camada contínua que cresce com a velocidade */
  buildHull() {
    const ctx = this.ctx;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    src.loop = true;
    src.playbackRate.value = 0.85;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 340;
    lp.Q.value = 0.8;
    const g = ctx.createGain();
    g.gain.value = 0;
    src.connect(lp);
    lp.connect(g);
    g.connect(this.master);
    src.start();
    this.hullGain = g;
    this.hullFilter = lp;
  }

  /* 0..1 conforme o barco acelera */
  setHull(level, speed = 0) {
    if (!this.ok || !this.hullGain) return;
    const t = this.ctx.currentTime;
    this.hullLevel = clamp(level, 0, 1);
    this.hullGain.gain.setTargetAtTime(this.hullLevel * 0.1, t, 0.18);
    if (this.hullFilter) {
      this.hullFilter.frequency.setTargetAtTime(260 + this.hullLevel * 520 + speed * 40, t, 0.2);
    }
  }

  setMuted(m) {
    this.muted = m;
    if (!this.master || !this.ctx) return;
    const t = this.ctx.currentTime;
    this.master.gain.cancelScheduledValues(t);
    this.master.gain.setTargetAtTime(m ? 0 : 0.72, t, 0.08);
  }

  get ok() { return !!this.ctx && this.ctx.state !== 'closed'; }

  /* ---------- vozes ---------- */
  tone({ freq, to = null, type = 'sine', dur = 0.25, gain = 0.1, attack = 0.006, pan = 0, verb = 0.15, detune = 0, filter = 0 }) {
    if (!this.ok) return;
    const ctx = this.ctx;
    const t0 = ctx.currentTime;
    const osc = ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(Math.max(20, freq), t0);
    if (detune) osc.detune.value = detune;
    if (to) osc.frequency.exponentialRampToValueAtTime(Math.max(20, to), t0 + dur);
    const g = ctx.createGain();
    const aEnd = t0 + Math.min(attack, dur * 0.5);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, gain), aEnd);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    let node = osc;
    if (filter) {
      const f = ctx.createBiquadFilter();
      f.type = 'lowpass';
      f.frequency.value = filter;
      node.connect(f);
      node = f;
    }
    const p = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
    node.connect(g);
    if (p) {
      p.pan.value = clamp(pan, -1, 1);
      g.connect(p);
      p.connect(this.master);
    } else {
      g.connect(this.master);
    }
    if (verb > 0) {
      const s = ctx.createGain();
      s.gain.value = verb;
      g.connect(s);
      s.connect(this.reverbIn);
    }
    osc.start(t0);
    osc.stop(t0 + dur + 0.05);
    osc.onended = () => { try { osc.disconnect(); g.disconnect(); } catch (e) {} };
  }

  noise({ dur = 0.3, gain = 0.15, type = 'lowpass', freq = 1200, q = 1, to = null, attack = 0.004, pan = 0, verb = 0.1 }) {
    if (!this.ok) return;
    const ctx = this.ctx;
    const t0 = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    src.playbackRate.value = rand(0.85, 1.15);
    const f = ctx.createBiquadFilter();
    f.type = type;
    f.frequency.setValueAtTime(freq, t0);
    if (to) f.frequency.exponentialRampToValueAtTime(Math.max(40, to), t0 + dur);
    f.Q.value = q;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, gain), t0 + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    const p = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
    src.connect(f);
    f.connect(g);
    if (p) {
      p.pan.value = clamp(pan, -1, 1);
      g.connect(p);
      p.connect(this.master);
      if (verb > 0) {
        const s = ctx.createGain();
        s.gain.value = verb;
        p.connect(s);
        s.connect(this.reverbIn);
      }
    } else {
      g.connect(this.master);
    }
    src.start(t0);
    src.stop(t0 + dur + 0.05);
    src.onended = () => { try { src.disconnect(); g.disconnect(); } catch (e) {} };
  }

  /* ---------- música ---------- */
  playChord(i) {
    if (!this.ok) return;
    const ctx = this.ctx;
    const notes = CHORDS[i % CHORDS.length];
    const t0 = ctx.currentTime;
    const night = this.env.nightness || 0;
    const dur = 13;
    const bus = ctx.createGain();
    bus.gain.value = 0;
    bus.gain.setValueAtTime(0.0001, t0);
    bus.gain.linearRampToValueAtTime(0.055 * (1 - night * 0.25), t0 + 3.2);
    bus.gain.linearRampToValueAtTime(0.0001, t0 + dur);
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 760;
    lp.Q.value = 0.4;
    bus.connect(lp);
    lp.connect(this.master);
    const send = ctx.createGain();
    send.gain.value = 0.6;
    lp.connect(send);
    send.connect(this.reverbIn);
    for (const f of notes) {
      for (const det of [-5, 5]) {
        const o = ctx.createOscillator();
        o.type = 'triangle';
        o.frequency.value = f;
        o.detune.value = det + rand(-2, 2);
        const g = ctx.createGain();
        g.gain.value = 0.5;
        o.connect(g);
        g.connect(bus);
        o.start(t0);
        o.stop(t0 + dur + 0.2);
        o.onended = () => { try { o.disconnect(); g.disconnect(); } catch (e) {} };
      }
    }
    setTimeout(() => { try { bus.disconnect(); lp.disconnect(); } catch (e) {} }, (dur + 1) * 1000);
  }

  playPluck() {
    if (!this.ok) return;
    const night = this.env.nightness || 0;
    const f = pick(PENTA) * (Math.random() < 0.35 ? 2 : 1);
    this.tone({
      freq: f, type: 'triangle', dur: rand(1.6, 2.8), gain: 0.032 * (1 - night * 0.35),
      attack: 0.01, pan: rand(-0.6, 0.6), verb: 0.7, filter: 2600,
    });
    if (Math.random() < 0.4) {
      this.tone({ freq: f * 2, type: 'sine', dur: 1.2, gain: 0.012, pan: rand(-0.5, 0.5), verb: 0.8 });
    }
  }

  playBird() {
    if (!this.ok) return;
    const n = 2 + Math.floor(Math.random() * 3);
    const base = rand(2100, 3100);
    for (let i = 0; i < n; i++) {
      setTimeout(() => {
        if (!this.ok) return;
        this.tone({ freq: base + rand(-200, 300), to: base * rand(0.8, 1.2), type: 'sine', dur: 0.07, gain: 0.018, pan: rand(-0.8, 0.8), verb: 0.2 });
      }, i * rand(70, 140));
    }
  }

  playCricket() {
    if (!this.ok) return;
    const n = 3 + Math.floor(Math.random() * 3);
    for (let i = 0; i < n; i++) {
      setTimeout(() => {
        if (!this.ok) return;
        this.tone({ freq: rand(3900, 4500), type: 'sine', dur: 0.035, gain: 0.012, pan: rand(-0.9, 0.9), verb: 0.1 });
      }, i * 55);
    }
  }

  update(dt, env) {
    this.env = env;
    if (!this.ok) return;
    const now = this.ctx.currentTime;
    if (now >= this.tChord) {
      this.playChord(this.chordI++);
      this.tChord = now + rand(11, 14.5);
    }
    if (now >= this.tPluck) {
      this.playPluck();
      this.tPluck = now + rand(2.2, 5.6);
    }
    if (env.dayness > 0.35 && now >= this.tBird) {
      this.playBird();
      this.tBird = now + rand(2.4, 7);
    }
    if (env.nightness > 0.45 && now >= this.tCricket) {
      this.playCricket();
      this.tCricket = now + rand(0.8, 2.4);
    }
  }

  /* ---------- efeitos ---------- */
  reelTick(strength = 1) {
    if (!this.ok) return;
    const now = this.ctx.currentTime;
    if (now - this.lastReel < 0.085) return;
    this.lastReel = now;
    this.noise({ dur: 0.035, gain: 0.03 * strength, type: 'bandpass', freq: rand(1700, 2300), q: 2, verb: 0.05 });
  }

  sfx(name) {
    if (!this.ok) return;
    switch (name) {
      case 'tap':
        this.tone({ freq: 620, to: 460, type: 'sine', dur: 0.08, gain: 0.05, verb: 0.05 });
        break;
      case 'charge':
        this.tone({ freq: 160, to: 260, type: 'sine', dur: 0.5, gain: 0.02, attack: 0.1, verb: 0.2 });
        break;
      case 'cast':
        this.noise({ dur: 0.4, gain: 0.1, type: 'bandpass', freq: 700, to: 2400, q: 1.2, verb: 0.3 });
        this.tone({ freq: 300, to: 900, type: 'sine', dur: 0.22, gain: 0.02, verb: 0.2 });
        break;
      case 'splashSmall':
        this.noise({ dur: 0.28, gain: 0.09, type: 'lowpass', freq: 1500, to: 500, verb: 0.3 });
        this.tone({ freq: 220, to: 90, type: 'sine', dur: 0.18, gain: 0.06, verb: 0.2 });
        break;
      case 'splash':
        this.noise({ dur: 0.45, gain: 0.17, type: 'lowpass', freq: 2200, to: 380, verb: 0.35 });
        this.tone({ freq: 180, to: 70, type: 'sine', dur: 0.3, gain: 0.12, verb: 0.3 });
        break;
      case 'nibble':
        this.tone({ freq: 300, to: 200, type: 'sine', dur: 0.09, gain: 0.05, verb: 0.25 });
        break;
      case 'bite':
        this.tone({ freq: 880, type: 'sine', dur: 0.12, gain: 0.07, verb: 0.5 });
        this.tone({ freq: 1320, type: 'sine', dur: 0.16, gain: 0.05, verb: 0.6 });
        this.noise({ dur: 0.25, gain: 0.1, type: 'lowpass', freq: 1200, to: 300, verb: 0.2 });
        break;
      case 'hook':
        this.tone({ freq: 320, to: 760, type: 'triangle', dur: 0.16, gain: 0.08, verb: 0.5 });
        this.noise({ dur: 0.2, gain: 0.08, type: 'bandpass', freq: 1400, q: 1.4, verb: 0.2 });
        break;
      case 'creak':
        this.noise({ dur: 0.22, gain: 0.05, type: 'bandpass', freq: 900, to: 1600, q: 3, verb: 0.2 });
        this.tone({ freq: 140, to: 120, type: 'triangle', dur: 0.18, gain: 0.03, verb: 0.1 });
        break;
      case 'snap':
        this.noise({ dur: 0.2, gain: 0.14, type: 'highpass', freq: 1800, verb: 0.3 });
        this.tone({ freq: 420, to: 70, type: 'sawtooth', dur: 0.32, gain: 0.06, verb: 0.2 });
        break;
      case 'catch':
        [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => {
          setTimeout(() => this.tone({ freq: f, type: 'triangle', dur: 0.5, gain: 0.07, verb: 0.8, pan: (i - 1.5) * 0.2 }), i * 95);
        });
        break;
      case 'coin':
        this.tone({ freq: 1046.5, type: 'sine', dur: 0.09, gain: 0.05, verb: 0.3 });
        setTimeout(() => this.tone({ freq: 1568, type: 'sine', dur: 0.14, gain: 0.04, verb: 0.4 }), 60);
        break;
      case 'buy':
        this.tone({ freq: 523, type: 'triangle', dur: 0.12, gain: 0.05, verb: 0.4 });
        setTimeout(() => this.tone({ freq: 784, type: 'triangle', dur: 0.22, gain: 0.05, verb: 0.5 }), 90);
        break;
      case 'release':
        this.tone({ freq: 659, type: 'sine', dur: 0.4, gain: 0.04, verb: 0.8 });
        setTimeout(() => this.tone({ freq: 987.77, type: 'sine', dur: 0.6, gain: 0.03, verb: 0.9 }), 120);
        break;
      case 'error':
        this.tone({ freq: 220, to: 150, type: 'square', dur: 0.16, gain: 0.035, verb: 0.1 });
        break;
      case 'row': {
        // remo entrando na água + madeira do barco
        this.noise({ dur: 0.36, gain: 0.07, type: 'lowpass', freq: 900, to: 320, verb: 0.28 });
        this.tone({ freq: 118, to: 92, type: 'triangle', dur: 0.22, gain: 0.035, verb: 0.2 });
        break;
      }
      case 'dip': {
        this.noise({ dur: 0.22, gain: 0.045, type: 'bandpass', freq: rand(900, 1400), to: 480, q: 1.1, verb: 0.3 });
        break;
      }
      case 'ui':
        this.tone({ freq: 760, type: 'sine', dur: 0.06, gain: 0.035, verb: 0.15 });
        break;
      default:
        break;
    }
  }
}
