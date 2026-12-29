// Turns the metro in OpenStreetMap into centre lines with heights. Used by tools/build-outer.mjs.
//
// Main export: metroLines(elements) -> list of lines, each
//   { id, n name, bn Bengali name, col colour, cars coaches in a train, open 1 if trains run,
//     p points [x, z, y] every STEP metres, y = height of the rails, st stations }
//   station { n, bn, s metres from the start of the line, x, z, y }
//
// OpenStreetMap has one track for each direction. We follow the middle of the two. It says which parts are in a
// tunnel and which on a viaduct, but not how high, so the heights are ours: rails at UP on a viaduct and at the
// depth given in LINES below ground, level at stations, and one steady slope in between.
//
// Short names: el = elements of the raw file, s = metres along a line, g = steepest slope, T = tunnel or not per point.
import { P, segD } from './osm.mjs';
/** Metres between two points of a line. */
export const STEP = 10;
const UP = 10,
  g = 0.042;
// way: relation of one direction, back: of the other. halves: level metres on each side of a station
const LINES = [
  {
    id: 'blue',
    n: 'Blue Line',
    bn: 'নীল লাইন',
    col: '#1f4fd1',
    way: 8033916,
    back: 8034180,
    deep: -11,
    cars: 8,
  },
  {
    id: 'green',
    n: 'Green Line',
    bn: 'সবুজ লাইন',
    col: '#1d9a4b',
    way: 11720071,
    back: 11720072,
    deep: -20,
    cars: 6,
  },
  {
    id: 'purple',
    n: 'Purple Line',
    bn: 'বেগুনি লাইন',
    col: '#8a3aa8',
    way: 15068962,
    back: 15068961,
    deep: -11,
    cars: 8,
  },
  {
    id: 'orange',
    n: 'Orange Line',
    bn: 'কমলা লাইন',
    col: '#ee7421',
    way: 17320238,
    back: 17320237,
    deep: -11,
    cars: 8,
  },
  {
    id: 'yellow',
    n: 'Yellow Line',
    bn: 'হলুদ লাইন',
    col: '#e8b90c',
    way: 19508978,
    // comes up a little early, or the slope would stand on Jessore Road
    exit: 870,
    back: 19508983,
    deep: -11,
    cars: 8,
  },
];
// Parts still being built, so no trains. st: [name, Bengali name, metres from Beleghata along the track], from the
// distances that Metro Railway publishes. under: metres from the start where the track goes below ground for good.
const FUTURE = [
  {
    id: 'orange2',
    of: 'orange',
    n: 'Orange Line, not open yet',
    bn: 'কমলা লাইন',
    col: '#ee7421',
    ways: [535333494],
    rev: 1,
    deep: -11,
    cars: 8,
    under: 17900,
    st: [
      ['Gour Kishore Ghosh', 'গৌর কিশোর ঘোষ', 1670],
      ['Nalban', 'নলবন', 3170],
      ['IT Centre', 'আই টি সেন্টার', 4460],
      ['Nabadiganta', 'নবদিগন্ত', 5590],
      ['Nazrul Tirtha', 'নজরুল তীর্থ', 6990],
      ['Swapnabhor', 'স্বপ্ন ভোর', 7980],
      ['Biswa Bangla Convention Centre', 'বিশ্ব বাংলা কনভেনশন সেন্টার', 9250],
      ['Shiksha Tirtha', 'শিক্ষা তীর্থ', 10200],
      ["Mother's Wax Museum", 'মাদার্স ওয়াক্স মিউজিয়াম', 11550],
      ['Eco Park', 'ইকো পার্ক', 12570],
      ['Mangaldeep', 'মঙ্গলদীপ', 13910],
      ['City Centre 2', 'সিটি সেন্টার ২', 14670],
      ['Chinar Park', 'চিনার পার্ক', 15580],
      ['VIP Road', 'ভি আই পি রোড', 17240],
    ],
  },
  {
    id: 'purple2',
    of: 'purple',
    n: 'Purple Line, not open yet',
    bn: 'বেগুনি লাইন',
    col: '#8a3aa8',
    ways: [1364908634, 535333461],
    deep: -11,
    cars: 8,
    st: [],
  },
];
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
/** Points every STEP metres along a line of [x, z, ...rest]; rest is taken from the segment. */
const resample = p => {
  const L = [0];
  for (let i = 1; i < p.length; i++) L.push(L.at(-1) + dist(p[i - 1], p[i]));
  const n = Math.round(L.at(-1) / STEP),
    out = [];
  for (let k = 0, i = 1; k <= n; k++) {
    const s = (k / n) * L.at(-1);
    while (i < p.length - 1 && L[i] < s) i++;
    const t = (s - L[i - 1]) / (L[i] - L[i - 1] || 1);
    out.push([
      p[i - 1][0] + (p[i][0] - p[i - 1][0]) * t,
      p[i - 1][1] + (p[i][1] - p[i - 1][1]) * t,
      p[i - 1][2],
    ]);
  }
  return out;
};
/** Joins ways end to end, turning them round where needed. Returns points [x, z, tunnel 1 or 0]. */
const join = ways => {
  let out = [],
    joined = 0;
  for (const w of ways) {
    const tu = w.tags?.tunnel && w.tags.tunnel != 'no' ? 1 : 0;
    let q = w.geometry.map(v => [...P(v), tu]);
    if (!out.length) {
      out = q;
      continue;
    }
    // the first way may be the wrong way round too
    if (
      !joined++ &&
      Math.min(dist(out[0], q[0]), dist(out[0], q.at(-1))) <
        Math.min(dist(out.at(-1), q[0]), dist(out.at(-1), q.at(-1)))
    )
      out.reverse();
    if (dist(out.at(-1), q.at(-1)) < dist(out.at(-1), q[0])) q = q.reverse();
    out = out.concat(q);
  }
  return out;
};
/** Point of line p nearest to q: [metres off, x, z, index]. */
const nearest = (q, p) => {
  let b = [1e9];
  for (let i = 1; i < p.length; i++) {
    const d = segD(q, p[i - 1], p[i]);
    if (d < b[0]) {
      const dx = p[i][0] - p[i - 1][0],
        dz = p[i][1] - p[i - 1][1],
        t = Math.max(
          0,
          Math.min(1, ((q[0] - p[i - 1][0]) * dx + (q[1] - p[i - 1][1]) * dz) / (dx * dx + dz * dz || 1)),
        );
      b = [d, p[i - 1][0] + dx * t, p[i - 1][1] + dz * t, i - 1 + t];
    }
  }
  return b;
};
/** Takes the kinks out: every point moves to the middle of its neighbours. */
const smooth = p => {
  for (let k = 0; k < 6; k++)
    p = p.map((q, i) => {
      const w = Math.min(4, i, p.length - 1 - i);
      let x = 0,
        z = 0;
      for (let j = -w; j <= w; j++) ((x += p[i + j][0]), (z += p[i + j][1]));
      return [x / (2 * w + 1), z / (2 * w + 1), q[2]];
    });
  return p;
};
/** All lines. el: elements of metro.json as Overpass gives them. */
export function metroLines(el) {
  const way = new Map(el.filter(e => e.type == 'way').map(e => [e.id, e])),
    rel = new Map(el.filter(e => e.type == 'relation').map(e => [e.id, e]));
  // names of stations, from anything on the map that is a station
  const names = [];
  for (const e of el) {
    const t = e.tags || {};
    if (
      !/station|halt/.test(t.railway || t.public_transport || t.construction || '') ||
      !(t['name:en'] || t.name)
    )
      continue;
    const q = e.type == 'node' ? e : e.geometry?.[0];
    if (q)
      names.push({
        p: P(q),
        n: (t['name:en'] || t.name).replace(/ Metro Station$/i, ''),
        bn: t['name:bn'] || '',
      });
  }
  const nameAt = q => names.map(n => [dist(n.p, q), n]).sort((a, b) => a[0] - b[0] || (b[1].bn ? 1 : -1));
  const track = id =>
    join(
      rel
        .get(id)
        .members.filter(m => m.type == 'way' && !/platform/.test(m.role))
        .map(m => way.get(m.ref) || m),
    );
  const out = [];
  for (const L of [...LINES, ...FUTURE]) {
    let p, stops;
    if (L.way) {
      const a = resample(track(L.way)),
        b = track(L.back);
      p = a.map(q => {
        const n = nearest(q, b);
        return n[0] < 45 ? [(q[0] + n[1]) / 2, (q[1] + n[2]) / 2, q[2]] : q;
      });
      stops = rel
        .get(L.way)
        .members.filter(m => /stop/.test(m.role) && m.lat)
        .map(m => P(m));
    } else {
      p = join(L.ways.map(i => way.get(i)));
      if (L.rev) p.reverse();
      p = resample(p);
      stops = null;
    }
    p = smooth(p);
    // room for a whole train beyond the last station
    const need = L.cars * 10 + 50,
      far = (a, b) => {
        const l = dist(a, b) || 1;
        return k => [a[0] + ((a[0] - b[0]) / l) * k * STEP, a[1] + ((a[1] - b[1]) / l) * k * STEP, a[2]];
      };
    if (L.way) {
      const at = q => nearest(q, p)[3] * STEP,
        s = stops.map(at);
      const a = need - Math.min(...s),
        b = need - ((p.length - 1) * STEP - Math.max(...s));
      const f = far(p[0], p[4]),
        e = far(p.at(-1), p.at(-5));
      for (let k = 1; k * STEP < a + STEP; k++) p.unshift(f(k));
      for (let k = 1; k * STEP < b + STEP; k++) p.push(e(k));
    }
    // and no more than that. A part being built starts where the open one ends
    if (L.way) {
      const s = stops.map(q => nearest(q, p)[3]);
      p = p.slice(
        Math.max(0, Math.round(Math.min(...s) - need / STEP)),
        Math.round(Math.max(...s) + need / STEP) + 1,
      );
    }
    // two raised stations side by side need room for both platforms
    if (L.id == 'yellow') {
      const o = out.find(q => q.id == 'blue').p;
      p = p.map(q => {
        const n = nearest(q, o),
          k = n[0] < 21 ? 21 / n[0] : 1;
        return [n[1] + (q[0] - n[1]) * k, n[2] + (q[1] - n[2]) * k, q[2]];
      });
      p = smooth(p);
    }
    p = resample(p);
    if (!L.way) L.cut = need / STEP;
    let st = (stops || []).map(q => {
      const d = nearest(q, p),
        c = nameAt(q).filter(n => n[0] < 260),
        // prefer the entry with a Bengali name
        nm = (c.find(n => n[1].bn && n[0] < c[0][0] + 120) || c[0])?.[1];
      return { n: (nm?.n || 'Station').replace(/ \(Line \d\)/, ''), bn: nm?.bn || '', s: d[3] * STEP };
    });
    st.sort((a, b) => a.s - b.s);
    st = st.filter((q, i) => !i || q.s - st[i - 1].s > 200);
    if (L.st) st = L.st.map(([n, bn, s]) => ({ n, bn, s }));
    // ---- short tunnels under a railway or a road are ignored: the track could not get down and up again
    const T = p.map((q, i) => (i * STEP > L.under ? 1 : q[2]));
    for (let i = 0; i < T.length;) {
      let j = i;
      while (j < T.length && T[j] == T[i]) j++;
      if (T[i] && (j - i) * STEP < 600 && i && j < T.length) T.fill(0, i, j);
      i = j;
    }
    // ---- heights: level at stations, one slope where the tunnel ends
    const H = t => (t ? L.deep : UP),
      half = L.cars * 10 + 20;
    const y = T.map(H);
    for (const q of st) {
      q.y = H(T[Math.round(q.s / STEP)]);
      const a = Math.max(0, Math.round((q.s - half) / STEP)),
        b = Math.min(p.length - 1, Math.round((q.s + half) / STEP));
      for (let i = a; i <= b; i++) y[i] = q.y;
    }
    for (let i = 0; i <= st.length; i++) {
      const a = st[i - 1],
        b = st[i],
        i0 = a ? Math.ceil((a.s + half) / STEP) : 0,
        i1 = b ? Math.floor((b.s - half) / STEP) : p.length - 1,
        ya = a ? a.y : y[i0],
        yb = b ? b.y : y[i1];
      if (ya == yb) {
        for (let k = i0; k <= i1; k++) y[k] = ya;
        continue;
      }
      // where the map says the tunnel ends
      let m = i0;
      while (m < i1 && T[m] == T[i0]) m++;
      if (L.exit) m = L.exit / STEP;
      const n = Math.ceil(Math.abs(yb - ya) / g / STEP);
      if (n > i1 - i0)
        console.warn('steep', L.id, a?.n, b?.n, (Math.abs(yb - ya) / ((i1 - i0) * STEP)).toFixed(3));
      const c = Math.max(i0, Math.min(i1 - n, Math.round(m - n / 2))),
        e = Math.min(i1, c + n);
      for (let k = i0; k <= i1; k++) {
        const t = Math.max(0, Math.min(1, (k - c) / (e - c)));
        y[k] = ya + (yb - ya) * (t + (t * t * (3 - 2 * t) - t) * 0.35);
      }
    }
    // the slope starts and ends gently
    const ys = y.map((v, i) => {
      const w = Math.min(4, i, y.length - 1 - i);
      let q = 0;
      for (let j = -w; j <= w; j++) q += y[i + j];
      return q / (2 * w + 1);
    });
    p = p.map((q, i) => [q[0], q[1], ys[i]]);
    if (L.cut) {
      p = p.slice(L.cut);
      for (const q of st) q.s -= L.cut * STEP;
    }
    for (const q of st) {
      const i = Math.floor(q.s / STEP),
        t = q.s / STEP - i,
        a = p[i],
        b = p[i + 1] || a;
      q.x = a[0] + (b[0] - a[0]) * t;
      q.z = a[1] + (b[1] - a[1]) * t;
    }
    out.push({
      id: L.id,
      of: L.of || '',
      n: L.n,
      bn: L.bn,
      col: L.col,
      cars: L.cars,
      open: L.way ? 1 : 0,
      p,
      st,
    });
  }
  return out;
}
