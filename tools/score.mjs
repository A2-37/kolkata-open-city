// node tools/score.mjs out.wav : renders the film's soundtrack with the game's own synth
import puppeteer from 'puppeteer-core';
import fs from 'fs';
import { BAR, SHOTS } from './shots.mjs';
const b = await puppeteer.launch({
    executablePath: process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe',
    headless: 'new',
    protocolTimeout: 120000,
  }),
  p = await b.newPage();
await p.goto('http://localhost:5178/src/story.js');
let at = 0;
const T = {};
for (const s of SHOTS) {
  T[s.id[0]] = [at * BAR, (at + s.bars) * BAR];
  at += s.bars;
}
const out = await p.evaluate(
  async (BAR, T, bars) => {
    const { Sound } = await import('/src/audio.js');
    const R = 48000,
      len = bars * BAR + 2.6,
      c = new OfflineAudioContext(2, Math.ceil(len * R), R),
      s = new Sound();
    s.build(c, c.destination);
    s.on = true;
    const P = BAR / 12,
      sa = 293.66,
      hz = n => sa * 2 ** (n / 12);
    const mel = c.createGain();
    mel.gain.value = 1;
    mel.connect(s.m);
    mel.connect(s.rv);
    const set = (p, t, v, k = 0.12) => p.setTargetAtTime(v, Math.max(0, t), k);
    const [a, B, C, D, E, F, G, H, I, J, Q, L] = [
      'a',
      'b',
      'c',
      'd',
      'e',
      'f',
      'g',
      'h',
      'i',
      'j',
      'k',
      'l',
    ].map(k => T[k]);
    // drum level by shot
    s.mus.gain.value = 0.0;
    for (const [t, v] of [
      [a[0] + BAR * 2, 0.42],
      [B[0], 0.13],
      [C[0], 0.5],
      [E[0], 0.34],
      [G[0], 0.62],
      [H[0], 0.36],
      [I[0], 0.42],
      [J[0], 0.78],
      [Q[0], 0.7],
      [L[0] + BAR, 0.5],
    ])
      set(s.mus.gain, t, v, 0.09);
    for (let i = 0; i < bars * 12 - 12; i++) if (i >= 24) s.dhak(i * P + 0.01, i);
    s.hit((bars - 1) * BAR + 0.01, 130, 48, 0.6, 0.9);
    s.bell((bars - 1) * BAR + 0.01, 620, 2.4, 0.12);
    // the tune, on harmonium, with a plucked octave
    const A = [
        [7, 3],
        [9, 1.5],
        [7, 1.5],
        [5, 3],
        [4, 3],
        [2, 3],
        [4, 1.5],
        [5, 1.5],
        [4, 6],
        [7, 3],
        [9, 3],
        [10, 1.5],
        [9, 1.5],
        [7, 3],
        [5, 1.5],
        [4, 1.5],
        [2, 3],
        [0, 6],
      ],
      K = [
        [12, 3],
        [11, 1.5],
        [12, 1.5],
        [14, 3],
        [12, 3],
        [10, 3],
        [9, 1.5],
        [7, 1.5],
        [9, 6],
        [7, 1.5],
        [9, 1.5],
        [7, 3],
        [5, 3],
        [4, 3],
        [2, 1.5],
        [4, 1.5],
        [2, 3],
        [0, 6],
      ];
    const play = (ph, bar, v, pl) => {
      let t = bar * BAR + 0.01;
      for (const [n, d] of ph) {
        s.note(t, hz(n), d * P * 0.96, v, 'reed', mel);
        if (pl) s.note(t, hz(n + 12), 0.5, pl, 'pluck', mel);
        t += d * P;
      }
    };
    play(A, 0, 0.055, 0);
    play(A, 8, 0.075, 0.05);
    play(K, 12, 0.08, 0.06);
    play(A, 18, 0.05, 0.07);
    play(K, 24, 0.085, 0.06);
    play(A, 28, 0.07, 0.04);
    play(K, 35, 0.09, 0.07);
    play(A, 39, 0.085, 0.07);
    play(K, 43, 0.075, 0.05);
    for (let k = 0; k < bars - 1; k++) {
      const q = k >= 4 && k < 8 ? 0.02 : 0.032;
      s.note(k * BAR, hz(-12), BAR + 0.1, q, 'reed', mel);
      s.note(k * BAR, hz(-5), BAR + 0.1, q * 0.7, 'reed', mel);
      if (k >= 8)
        for (const [i, n] of [
          [0, -24],
          [6, -17],
          [9, -24],
        ])
          s.note(k * BAR + i * P + 0.01, hz(n), 0.55, 0.17, 'pluck', mel);
    }
    s.note((bars - 1) * BAR, hz(0), 2.4, 0.07, 'reed', mel);
    s.note((bars - 1) * BAR, hz(-12), 2.6, 0.07, 'reed', mel);
    s.note((bars - 1) * BAR, hz(7), 2.4, 0.05, 'reed', mel);
    // the taxi
    const eng = ([t0, t1], f0, f1, g) => {
      for (const [o, r] of s.eng.o) {
        o.frequency.setValueAtTime(f0 * r, t0);
        o.frequency.linearRampToValueAtTime(f1 * r, t1);
      }
      set(s.eng.F.frequency, t0, 850);
      set(s.eng.g.gain, t0, g, 0.05);
      set(s.eng.g.gain, t1 - 0.05, 0, 0.05);
    };
    eng(C, 78, 86, 0.075);
    eng(D, 80, 88, 0.07);
    eng(G, 92, 112, 0.1);
    eng(I, 72, 80, 0.065);
    eng(Q, 44, 48, 0.05);
    set(s.wind.g.gain, G[0], 0.12);
    set(s.wind.g.gain, G[1], 0);
    set(s.rain.g.gain, I[0] - 0.1, 0.17);
    set(s.rain.g.gain, I[1], 0);
    s.horn('taxi', C[0] + BAR * 1.5);
    s.horn('bus', C[0] + BAR * 2.5);
    s.horn('auto', C[0] + BAR * 3.75);
    s.horn('taxi', D[0] + BAR * 3);
    s.horn('tram', F[0] + 0.5);
    s.horn('tram', F[0] + BAR * 2);
    s.horn('auto', G[0] + BAR);
    s.thunder(I[0] + 0.35);
    s.thunder(I[0] + BAR * 2.4);
    s.horn('truck', Q[0] + BAR * 2);
    s.note(E[0] + 1.3, 880, 0.14, 0.14, 'pluck', s.m);
    const r = await c.startRendering(),
      l = r.getChannelData(0),
      q = r.getChannelData(1),
      o = new Int16Array(l.length * 2);
    let pk = 0;
    for (let i = 0; i < l.length; i++) pk = Math.max(pk, Math.abs(l[i]), Math.abs(q[i]));
    const k = 0.89 / pk;
    for (let i = 0; i < l.length; i++) {
      o[i * 2] = l[i] * k * 32767;
      o[i * 2 + 1] = q[i] * k * 32767;
    }
    const u = new Uint8Array(o.buffer);
    let x = '';
    for (let i = 0; i < u.length; i += 32768) x += String.fromCharCode(...u.subarray(i, i + 32768));
    return btoa(x);
  },
  BAR,
  T,
  at,
);
await b.close();
const d = Buffer.from(out, 'base64'),
  h = Buffer.alloc(44);
h.write('RIFF', 0);
h.writeUInt32LE(36 + d.length, 4);
h.write('WAVEfmt ', 8);
h.writeUInt32LE(16, 16);
h.writeUInt16LE(1, 20);
h.writeUInt16LE(2, 22);
h.writeUInt32LE(48000, 24);
h.writeUInt32LE(192000, 28);
h.writeUInt16LE(4, 32);
h.writeUInt16LE(16, 34);
h.write('data', 36);
h.writeUInt32LE(d.length, 40);
fs.writeFileSync(process.argv[2], Buffer.concat([h, d]));
console.log(at, 'bars', (d.length / 192000).toFixed(2) + 's');
