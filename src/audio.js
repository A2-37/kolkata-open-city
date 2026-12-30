// Sound, all made in code with the Web Audio API: engine, horn, rain, tram bell, and a dhak that knows
// it is Puja. No sound files.
// Main export: Sound. The game calls start once, frame on every frame, and the small effects when needed.
// Short names:
//   c    the AudioContext          m    main volume, everything goes through it
//   nb   two seconds of noise      rv   echo
//   mus  volume of the drums       eng  the engine { g volume, F filter, o oscillators }
//   rain, city, skid, wind  noises that never stop { g volume, F filter }
//   nextB, beat  when the next drum pulse is due, and its number
// In the small effects: t is the start time in AudioContext seconds, f a pitch in Hz, d a length in
// seconds, v a volume, and out the node to play into.
/** Every sound in the game. */
export class Sound {
  constructor() {
    this.on = false;
    this.mv = 0.8;
  }
  /** Turns the sound on. Browsers only allow this after a click or a key press. */
  start() {
    if (this.c) {
      this.c.resume();
      this.on = true;
      return;
    }
    const c = (this.c = new (window.AudioContext || window.webkitAudioContext)());
    this.build(c, c.destination);
    this.on = true;
    this.nextB = c.currentTime + 0.2;
    this.beat = 0;
  }
  /** Makes everything that plays all the time. c is the AudioContext, dest the node to play into. */
  build(c, dest) {
    this.c = c;
    const m = (this.m = c.createGain());
    m.gain.value = 0.75;
    // ---- main volume, with a compressor so that loud moments do not crackle
    const k = c.createDynamicsCompressor();
    k.threshold.value = -15;
    k.ratio.value = 5;
    m.connect(k).connect(dest);
    // ---- noise: white, mixed with a softer rumble
    const len = c.sampleRate * 2,
      b = (this.nb = c.createBuffer(1, len, c.sampleRate)),
      d = b.getChannelData(0);
    let l = 0;
    for (let i = 0; i < len; i++) {
      const w = Math.random() * 2 - 1;
      l = l * 0.97 + w * 0.03;
      d[i] = w * 0.35 + l * 2.2;
    }
    // ---- echo: noise that fades out over 1.8 seconds
    const imp = c.createBuffer(2, c.sampleRate * 1.8, c.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const q = imp.getChannelData(ch);
      for (let i = 0; i < q.length; i++) q[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / q.length, 3.2);
    }
    this.rv = c.createConvolver();
    this.rv.buffer = imp;
    const rg = c.createGain();
    rg.gain.value = 0.26;
    this.rv.connect(rg).connect(m);
    // ---- endless noises. nz(filter type, frequency in Hz, sharpness) returns one, silent
    const nz = (type, f, q) => {
      const s = c.createBufferSource();
      s.buffer = b;
      s.loop = true;
      const F = c.createBiquadFilter();
      F.type = type;
      F.frequency.value = f;
      F.Q.value = q;
      const g = c.createGain();
      g.gain.value = 0;
      s.connect(F).connect(g).connect(m);
      s.start();
      return { g, F };
    };
    this.rain = nz('highpass', 1500, 0.3);
    this.city = nz('bandpass', 360, 0.4);
    this.city.g.gain.value = 0.05;
    this.skid = nz('bandpass', 1050, 2.5);
    this.wind = nz('lowpass', 500, 0.3);
    // ---- engine: four tones. r multiplies the engine pitch, t the wave shape, v the volume
    const e = (this.eng = { g: c.createGain(), F: c.createBiquadFilter(), o: [] });
    e.F.type = 'lowpass';
    e.F.frequency.value = 400;
    e.g.gain.value = 0;
    for (const [r, t, v] of [
      [1, 'sawtooth', 0.4],
      [0.5, 'square', 0.26],
      [1.5, 'triangle', 0.26],
      [2.01, 'sawtooth', 0.09],
    ]) {
      const o = c.createOscillator();
      o.type = t;
      const g = c.createGain();
      g.gain.value = v;
      o.connect(g).connect(e.F);
      o.start();
      e.o.push([o, r]);
    }
    e.F.connect(e.g).connect(m);
    // ---- the drums get their own volume, and some echo
    this.mus = c.createGain();
    this.mus.gain.value = 0.5;
    this.mus.connect(m);
    this.mus.connect(this.rv);
  }
  /**
   * Called on every frame to follow the game.
   * o: { car driving or not, v speed in m/s, thr throttle, big a long vehicle, skid 0..1, rain 0..1,
   * puja 0..1, how close the pandal is }
   */
  frame(o) {
    if (!this.on) return;
    const c = this.c,
      t = c.currentTime,
      // s moves a setting smoothly, so there are no clicks
      s = (p, v, k = 0.08) => p.setTargetAtTime(v, t, k);
    const v = Math.abs(o.v || 0);
    if (o.car) {
      // g: engine revs. It drops at 7, 15 and 24 m/s, like a gear change
      const g =
        v < 7
          ? v / 7
          : v < 15
            ? ((v - 7) / 8) * 0.75 + 0.25
            : v < 24
              ? ((v - 15) / 9) * 0.7 + 0.3
              : ((v - 24) / 12) * 0.6 + 0.4;
      const f = (o.big ? 26 : 36) + g * (o.big ? 40 : 74) + (o.thr > 0 ? 7 : 0);
      for (const [q, r] of this.eng.o) s(q.frequency, f * r, 0.06);
      s(this.eng.F.frequency, 260 + g * 900 + (o.thr > 0 ? 500 : 0));
      s(this.eng.g.gain, 0.085 + (o.thr > 0 ? 0.075 : 0));
    } else s(this.eng.g.gain, 0);
    s(this.skid.g.gain, o.skid * 0.22);
    s(this.rain.g.gain, o.rain * 0.2);
    s(this.wind.g.gain, Math.max(Math.min(0.2, v * 0.005), (o.rail || 0) * 0.014));
    s(this.city.g.gain, o.under ? 0.014 : 0.05 + 0.02 * (1 - o.rain));
    const near = o.puja;
    this.mus.gain.setTargetAtTime(o.under ? 0 : 0.14 + near * 0.62, t, 0.5);
    // ---- line up the drum pulses a little before they are due
    while (this.nextB < t + 0.15) {
      this.dhak(this.nextB, this.beat++);
      this.nextB += 0.1429;
    }
  }
  /** A drum hit: a tone that falls from f0 to f1 Hz. */
  hit(t, f0, f1, d, v, out = this.mus) {
    const c = this.c,
      o = c.createOscillator(),
      g = c.createGain();
    o.frequency.setValueAtTime(f0, t);
    o.frequency.exponentialRampToValueAtTime(f1, t + d * 0.6);
    g.gain.setValueAtTime(v, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + d);
    o.connect(g).connect(out);
    o.start(t);
    o.stop(t + d + 0.02);
  }
  /** A short burst of noise around f Hz. q: how narrow the sound is. */
  tick(t, f, q, d, v, out = this.mus) {
    const c = this.c,
      s = c.createBufferSource();
    s.buffer = this.nb;
    const F = c.createBiquadFilter();
    F.type = 'bandpass';
    F.frequency.value = f;
    F.Q.value = q;
    const g = c.createGain();
    g.gain.setValueAtTime(v, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + d);
    s.connect(F).connect(g).connect(out);
    s.start(t, Math.random());
    s.stop(t + d + 0.02);
  }
  /** A bell: one tone and three higher ones that fade sooner. */
  bell(t, f, d, v, out = this.mus) {
    for (const [r, a] of [
      [1, 1],
      [2.76, 0.5],
      [5.4, 0.25],
      [8.9, 0.12],
    ]) {
      const c = this.c,
        o = c.createOscillator(),
        g = c.createGain();
      o.frequency.value = f * r;
      g.gain.setValueAtTime(v * a, t);
      g.gain.exponentialRampToValueAtTime(0.0005, t + d / r ** 0.4);
      o.connect(g).connect(out);
      o.start(t);
      o.stop(t + d);
    }
  }
  /** One pulse of the dhak rhythm at time t. i counts pulses: twelve make a bar, eight bars a round. */
  dhak(t, i) {
    const p = i % 12,
      bar = Math.floor(i / 12) % 8,
      // D: how hard the deep side is hit on each pulse, S: the same for the stick side
      D = [1, 0, 0, 0.5, 0, 0.7, 1, 0, 0.5, 0, 0.8, 0.4],
      S = [0.4, 0.8, 0.7, 1, 0.6, 0.8, 0.4, 0.8, 0.7, 1, 0.7, 0.9];
    if (D[p]) this.hit(t, 130, 52, 0.34, 0.62 * D[p]);
    this.tick(t, 2300, 1.4, 0.055, 0.5 * S[p]);
    // a roll at the end of the last bar
    if (bar == 7 && p > 5) this.tick(t + 0.071, 2700, 1.4, 0.045, 0.4);
    if (p % 3 == 0) this.bell(t, 1870, 0.24, 0.055);
    if (p == 0 && bar % 4 == 0) this.bell(t, 620, 1.5, 0.05);
  }
  /** One musical note. type 'reed' is like a harmonium; anything else is plucked. */
  note(t, f, d, v, type = 'reed', out = this.mus) {
    const c = this.c,
      g = c.createGain(),
      F = c.createBiquadFilter();
    F.type = 'lowpass';
    F.frequency.value = type == 'reed' ? 1500 : 3200;
    if (type == 'reed') {
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(v, t + 0.09);
      g.gain.setValueAtTime(v, t + Math.max(0.1, d - 0.12));
      g.gain.linearRampToValueAtTime(0, t + d);
    } else {
      g.gain.setValueAtTime(v, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + d);
    }
    // two reeds slightly out of tune, as in a real one
    for (const x of type == 'reed' ? [-4, 3] : [0]) {
      const o = c.createOscillator();
      o.type = type == 'reed' ? 'sawtooth' : 'triangle';
      o.frequency.value = f;
      o.detune.value = x;
      o.connect(F);
      o.start(t);
      o.stop(t + d + 0.05);
    }
    F.connect(g).connect(out);
  }
  /** A horn. k is the kind of vehicle; a tram rings its bell instead. t: when, or now if left out. */
  horn(k = 'taxi', t) {
    if (!this.c || (!this.on && !t)) return;
    const c = this.c;
    t = t ?? c.currentTime;
    const f =
      k == 'bus' || k == 'truck' ? [196, 247] : k == 'auto' ? [620, 640] : k == 'tram' ? 0 : [415, 523];
    if (!f) {
      this.bell(t, 980, 0.5, 0.25, this.m);
      this.bell(t + 0.22, 980, 0.7, 0.25, this.m);
      return;
    }
    for (const q of f) {
      const o = c.createOscillator(),
        g = c.createGain(),
        F = c.createBiquadFilter();
      o.type = 'sawtooth';
      F.type = 'bandpass';
      F.frequency.value = q * 2.4;
      F.Q.value = 0.7;
      o.frequency.value = q;
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(0.2, t + 0.015);
      g.gain.setValueAtTime(0.2, t + 0.24);
      g.gain.linearRampToValueAtTime(0, t + 0.31);
      o.connect(F).connect(g).connect(this.m);
      o.start(t);
      o.stop(t + 0.35);
    }
  }
  /** Metro wheels over a rail joint, twice. v: speed in m/s. */
  clack(v) {
    if (!this.on) return;
    const t = this.c.currentTime;
    for (const d of [0, 0.11]) this.hit(t + d, 110, 55, 0.07, 0.05 + v * 0.006, this.m);
  }
  /** Two notes before a metro station. */
  chime() {
    if (!this.on) return;
    const t = this.c.currentTime;
    this.bell(t, 988, 0.7, 0.12, this.m);
    this.bell(t + 0.28, 784, 1, 0.12, this.m);
  }
  /** Wheels over a kerb or a speed breaker. v: how hard, m/s. */
  thump(v) {
    if (!this.on) return;
    const t = this.c.currentTime;
    this.hit(t, 95, 38, 0.16, Math.min(0.5, v * 0.2), this.m);
  }
  /** A collision. v: speed of the knock, m/s. */
  crash(v) {
    if (!this.on) return;
    const t = this.c.currentTime;
    this.hit(t, 150, 40, 0.25, Math.min(0.7, v * 0.05), this.m);
    this.tick(t, 900, 0.6, 0.22, Math.min(0.8, v * 0.07), this.m);
  }
  /** Thunder: seven rumbles, each softer than the last. Starts in 0.6 seconds unless t is given. */
  thunder(t) {
    if (!this.c) return;
    t = t ?? this.c.currentTime + 0.6;
    for (let i = 0; i < 7; i++)
      this.tick(
        t + i * 0.16 + Math.random() * 0.1,
        90 + Math.random() * 90,
        0.5,
        1.1,
        1.4 / (1 + i * 0.5),
        this.m,
      );
  }
  /** Four rising notes: something went well. */
  good() {
    if (!this.on) return;
    const t = this.c.currentTime;
    [523, 659, 784, 1047].forEach((f, i) => this.note(t + i * 0.09, f, 0.6, 0.2, 'pluck', this.m));
  }
  /** Three falling notes: a job failed. */
  bad() {
    if (!this.on) return;
    const t = this.c.currentTime;
    [330, 262, 196].forEach((f, i) => this.note(t + i * 0.15, f, 0.5, 0.2, 'pluck', this.m));
  }
  /** A short blip, for a line of dialogue or a goal reached. */
  blip() {
    if (this.on) this.note(this.c.currentTime, 880, 0.12, 0.09, 'pluck', this.m);
  }
}
