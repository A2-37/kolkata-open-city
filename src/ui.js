// The paper map, the little round map, and the places to find.
// Main exports: $ (finds an element), PLACES, drawMap, mini (the round map), Map (the full-screen map).
// The map is painted once onto a canvas (base). Both maps then only copy pieces of it.
//
// Short names: x, z metres in the world (z grows to the south); la, lo latitude and longitude;
//   g a canvas drawing context; S map pixels per metre; k zoom; G the Game from game.js
// A mark is { x, z, c colour, r size in pixels, pin 1 to keep it at the edge when it is far away }.
import { M, toLL, nearRoad } from './geo.js';
import { cv } from './textures.js';
/** The first element that matches a CSS selector, for example $('#money'). */
export const $ = s => document.querySelector(s);
// map pixels per metre
const S = 0.5;
// the painted map, once drawMap has run
let base;
/**
 * The places to find: [English name, Bengali name, latitude, longitude, one true sentence].
 * Add new ones at the end: saved games remember a place by its number in this list.
 */
export const PLACES = [
  [
    'Howrah Bridge',
    'হাওড়া ব্রিজ',
    22.58515,
    88.3469,
    'Opened in 1943 without a ceremony, for fear of bombers. Its steel is held together by rivets, not nuts and bolts.',
  ],
  [
    'Howrah Station',
    'হাওড়া স্টেশন',
    22.5838,
    88.3427,
    'The eastern end of the Grand Trunk line. The red brick building by Halsey Ricardo dates from 1905.',
  ],
  [
    'Kumortuli',
    'কুমোরটুলি',
    22.5996,
    88.3613,
    'The potters’ quarter. Nearly every goddess in the city begins here as straw, bamboo and river clay.',
  ],
  [
    'College Square',
    'কলেজ স্কোয়ার',
    22.5745,
    88.3648,
    'A tank, a swimming club, and one of the oldest crowds of Puja week.',
  ],
  [
    'Coffee House',
    'কফি হাউস',
    22.5762,
    88.3637,
    'Albert Hall until 1942. Arguments here have outlasted several governments.',
  ],
  [
    'Nakhoda Mosque',
    'নাখোদা মসজিদ',
    22.5764,
    88.356,
    'Built in red sandstone in 1926 after Akbar’s tomb at Sikandra.',
  ],
  [
    'General Post Office',
    'জিপিও',
    22.5727,
    88.3478,
    'Finished in 1868, where part of the old Fort William once stood.',
  ],
  ['Eden Gardens', 'ইডেন গার্ডেন্স', 22.5646, 88.3433, 'Cricket has been played here since 1864.'],
  [
    'Shaheed Minar',
    'শহীদ মিনার',
    22.5628,
    88.3492,
    '48 metres tall, with an Egyptian foot, a Syrian shaft and a Turkish cap.',
  ],
  ['New Market', 'নিউ মার্কেট', 22.5606, 88.35265, 'Opened in 1874. The clock tower came from Huddersfield.'],
  [
    'Princep Ghat',
    'প্রিন্সেপ ঘাট',
    22.5565,
    88.3312,
    'A Palladian porch for James Prinsep, who learned to read Ashoka’s script.',
  ],
  [
    'Victoria Memorial',
    'ভিক্টোরিয়া মেমোরিয়াল',
    22.5448,
    88.3426,
    'White Makrana marble, the same stone as the Taj Mahal. Finished in 1921.',
  ],
];
/** Paints the whole city onto a canvas. Needs loadMap to have finished. Returns the canvas. */
export function drawMap() {
  const [x0, z0, x1, z1] = M.b,
    W = Math.round((x1 - x0) * S),
    H = Math.round((z1 - z0) * S),
    [c, g] = cv(W, H);
  // X and Z turn metres into pixels
  const X = x => (x - x0) * S,
    Z = z => (z - z0) * S;
  g.fillStyle = '#efe9dc';
  g.fillRect(0, 0, W, H);
  // ---- parks, playing fields and water. poly also leaves holes open
  const poly = (p, f) => {
    g.fillStyle = f;
    g.beginPath();
    for (const r of p) {
      for (let i = 0; i < r.length; i += 2)
        i ? g.lineTo(X(r[i]), Z(r[i + 1])) : g.moveTo(X(r[i]), Z(r[i + 1]));
      g.closePath();
    }
    g.fill('evenodd');
  };
  M.green.forEach(p => poly(p, '#c5dfae'));
  M.pitch.forEach(p => poly(p, '#b1d59a'));
  M.water.forEach(p => poly(p, '#9cc9dc'));
  // ---- buildings, filled in groups of 150 to keep each path small
  g.fillStyle = '#ddd4c3';
  g.beginPath();
  let nb = 0;
  for (const b of M.bl) {
    if (++nb % 150 == 0) {
      g.fill();
      g.beginPath();
    }
    const r = b.p;
    for (let i = 0; i < r.length; i += 2) i ? g.lineTo(X(r[i]), Z(r[i + 1])) : g.moveTo(X(r[i]), Z(r[i + 1]));
    g.closePath();
  }
  g.fill();
  g.lineCap = g.lineJoin = 'round';
  // ---- streets, sorted by class: first a wide dark line, then a narrower light one on top
  // L(paths, width, colour) draws lines
  const L = (p, w, s) => {
    g.lineWidth = w;
    g.strokeStyle = s;
    for (const q of [].concat(p)) g.stroke(q);
  };
  const by = [0, 1, 2, 3, 4, 5].map(() => []),
    nr = [0, 0, 0, 0, 0, 0];
  for (const r of M.roads) {
    if (nr[r.c]++ % 60 == 0) by[r.c].push(new Path2D());
    const p = by[r.c].at(-1);
    r.nd.forEach((n, i) =>
      i
        ? p.lineTo(X(M.nodes[n * 2]), Z(M.nodes[n * 2 + 1]))
        : p.moveTo(X(M.nodes[n * 2]), Z(M.nodes[n * 2 + 1])),
    );
  }
  const w = [8, 6.5, 5, 3, 2, 1.6];
  for (let i = 5; i >= 0; i--) L(by[i], w[i] + 1.6, i < 2 ? '#c08a3a' : '#bfb5a3');
  for (let i = 5; i >= 0; i--) L(by[i], w[i], i == 0 ? '#f7c968' : i == 1 ? '#fbdf98' : '#fff');
  g.setLineDash([4, 3]);
  // ---- tram lines, dashed
  const t = new Path2D();
  for (const q of M.tram)
    for (let i = 0; i < q.length; i += 2) i ? t.lineTo(X(q[i]), Z(q[i + 1])) : t.moveTo(X(q[i]), Z(q[i + 1]));
  L(t, 1.3, '#2467a8');
  g.setLineDash([]);
  // ---- street names, on the longest straight piece, big roads first
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  const used = [];
  for (const r of [...M.roads].sort((a, b) => a.c - b.c || b.nd.length - a.nd.length)) {
    if (r.c > 3 || !r.n) continue;
    let bl = 0,
      bi = 0;
    for (let i = 1; i < r.nd.length; i++) {
      const a = r.nd[i - 1],
        b = r.nd[i],
        l = Math.hypot(M.nodes[a * 2] - M.nodes[b * 2], M.nodes[a * 2 + 1] - M.nodes[b * 2 + 1]);
      if (l > bl) {
        bl = l;
        bi = i;
      }
    }
    const a = r.nd[bi - 1],
      b = r.nd[bi],
      ax = X(M.nodes[a * 2]),
      az = Z(M.nodes[a * 2 + 1]),
      bx = X(M.nodes[b * 2]),
      bz = Z(M.nodes[b * 2 + 1]);
    const f = r.c < 2 ? 10 : 8;
    g.font = `600 ${f}px "Hind Siliguri"`;
    const tw = g.measureText(r.n).width;
    // skip a name that does not fit, or that is too close to another one
    if (bl * S < tw * 0.75 || used.some(u => Math.hypot(u[0] - ax, u[1] - az) < (u[2] == r.n ? 170 : 42)))
      continue;
    used.push([ax, az, r.n]);
    let an = Math.atan2(bz - az, bx - ax);
    // never upside down
    if (Math.abs(an) > Math.PI / 2) an += Math.PI;
    g.save();
    g.translate((ax + bx) / 2, (az + bz) / 2);
    g.rotate(an);
    g.lineWidth = 2.6;
    g.strokeStyle = 'rgba(255,255,255,.9)';
    g.strokeText(r.n, 0, 0);
    g.fillStyle = '#5a4a35';
    g.fillText(r.n, 0, 0);
    g.restore();
  }
  base = c;
  return c;
}
/**
 * Draws the little round map.
 * g: its drawing context. x, z: the middle. yaw: turns the map, in radians.
 * o: { route list of [x, z], marks, head which way the arrow points, in radians }
 */
export function mini(g, x, z, yaw, o) {
  // R: radius in pixels, sc: zoom
  const R = 110,
    sc = 1.05;
  g.save();
  g.clearRect(0, 0, R * 2, R * 2);
  g.beginPath();
  g.arc(R, R, R - 9, 0, 7);
  g.clip();
  g.fillStyle = '#efe9dc';
  g.fillRect(0, 0, R * 2, R * 2);
  g.translate(R, R);
  g.rotate(yaw);
  g.scale(sc, sc);
  const px = (x - M.b[0]) * S,
    pz = (z - M.b[1]) * S,
    q = R * 1.45;
  g.drawImage(
    base,
    Math.max(0, px - q),
    Math.max(0, pz - q),
    q * 2,
    q * 2,
    Math.max(0, px - q) - px,
    Math.max(0, pz - q) - pz,
    q * 2,
    q * 2,
  );
  if (o.route?.length) {
    g.strokeStyle = '#c2185b';
    g.lineWidth = 4.2;
    g.lineJoin = 'round';
    g.beginPath();
    o.route.forEach((p, i) => {
      const a = (p[0] - x) * S,
        b = (p[1] - z) * S;
      i ? g.lineTo(a, b) : g.moveTo(a, b);
    });
    g.stroke();
  }
  // ---- marks. Pinned ones slide along the rim when they are too far away
  for (const m of o.marks || []) {
    let a = (m.x - x) * S,
      b = (m.z - z) * S;
    const d = Math.hypot(a, b),
      mx = (R - 20) / sc;
    if (d > mx) {
      if (!m.pin) continue;
      a *= mx / d;
      b *= mx / d;
    }
    g.fillStyle = m.c;
    g.strokeStyle = '#fff';
    g.lineWidth = 2;
    g.beginPath();
    g.arc(a, b, m.r || 5, 0, 7);
    g.fill();
    g.stroke();
  }
  g.restore();
  // ---- you
  g.save();
  g.translate(R, R);
  g.rotate(o.head ?? 0);
  g.fillStyle = '#1d3f8f';
  g.strokeStyle = '#fff';
  g.lineWidth = 2.5;
  g.beginPath();
  g.moveTo(0, -11);
  g.lineTo(8, 9);
  g.lineTo(0, 5);
  g.lineTo(-8, 9);
  g.closePath();
  g.stroke();
  g.fill();
  g.restore();
  // ---- the rim, dotted like alpona, and the N for north
  g.save();
  g.translate(R, R);
  g.lineWidth = 9;
  g.strokeStyle = '#8f1328';
  g.beginPath();
  g.arc(0, 0, R - 6, 0, 7);
  g.stroke();
  for (let i = 0; i < 36; i++) {
    g.save();
    g.rotate((i * Math.PI) / 18);
    g.fillStyle = i % 2 ? '#fff4df' : '#f2b410';
    g.beginPath();
    g.ellipse(0, -R + 6, 2.1, 3.4, 0, 0, 7);
    g.fill();
    g.restore();
  }
  g.rotate(yaw);
  g.fillStyle = '#8f1328';
  g.beginPath();
  g.arc(0, -R + 15, 8, 0, 7);
  g.fill();
  g.fillStyle = '#fff';
  g.font = '700 11px "Hind Siliguri"';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.translate(0, -R + 15);
  g.rotate(-yaw);
  g.fillText('N', 0, 1);
  g.restore();
}
/** A link to a spot in Google Maps. */
export const gmaps = (la, lo) =>
  `https://www.google.com/maps/search/?api=1&query=${la.toFixed(6)}%2C${lo.toFixed(6)}`;
/** A link to Google Street View at a spot. h: which way to look, in degrees from north. */
export const gview = (la, lo, h = 0) =>
  `https://www.google.com/maps/@?api=1&map_action=pano&viewpoint=${la.toFixed(6)}%2C${lo.toFixed(6)}&heading=${Math.round(((h % 360) + 360) % 360)}`;
/**
 * The full-screen paper map. It shares its name with the built-in Map, so game.js imports it as PaperMap
 * and this file writes globalThis.Map for the built-in one.
 * x, z: the middle of the view in metres. k: zoom. sel: the spot that was tapped.
 */
export class Map {
  /** Sets up dragging, pinching, the wheel and tapping. G is the Game. */
  constructor(G) {
    this.G = G;
    this.c = $('#mapc');
    this.g = this.c.getContext('2d');
    this.k = 1;
    this.x = 0;
    this.z = 0;
    const c = this.c;
    // d: last pointer position. moved: how far it went, to tell a tap from a drag. pts: fingers down
    let d = null,
      moved = 0;
    const pts = new globalThis.Map();
    c.addEventListener('pointerdown', e => {
      c.setPointerCapture(e.pointerId);
      pts.set(e.pointerId, [e.clientX, e.clientY]);
      d = [e.clientX, e.clientY];
      moved = 0;
    });
    c.addEventListener('pointermove', e => {
      if (!d || !pts.has(e.pointerId)) return;
      // two fingers: zoom by how much further apart they are
      if (pts.size == 2) {
        const o = [...pts.entries()].find(p => p[0] != e.pointerId)[1],
          p = pts.get(e.pointerId),
          a = Math.hypot(p[0] - o[0], p[1] - o[1]),
          b = Math.hypot(e.clientX - o[0], e.clientY - o[1]);
        this.k = Math.max(0.3, Math.min(6, (this.k * b) / a));
        moved = 9;
      } else {
        const r = devicePixelRatio;
        this.x -= ((e.clientX - d[0]) * r) / this.k / S;
        this.z -= ((e.clientY - d[1]) * r) / this.k / S;
        moved += Math.abs(e.clientX - d[0]) + Math.abs(e.clientY - d[1]);
      }
      d = [e.clientX, e.clientY];
      pts.set(e.pointerId, d);
      this.draw();
    });
    const up = e => {
      pts.delete(e.pointerId);
      if (d && moved < 6) this.click(e);
      d = null;
    };
    c.addEventListener('pointerup', up);
    c.addEventListener('pointercancel', e => {
      pts.delete(e.pointerId);
      d = null;
    });
    c.addEventListener(
      'wheel',
      e => {
        e.preventDefault();
        // keep the spot under the mouse where it is
        const [a, b] = this.un(e),
          k = Math.exp(-e.deltaY * 0.0014);
        this.k = Math.max(0.3, Math.min(6, this.k * k));
        const [p, q] = this.un(e);
        this.x += a - p;
        this.z += b - q;
        this.draw();
      },
      { passive: false },
    );
  }
  /** The spot on the map under a mouse or touch event, as [x, z] in metres. */
  un(e) {
    const r = this.c.getBoundingClientRect(),
      q = this.c.width / r.width;
    return [
      ((e.clientX - r.left) * q - this.c.width / 2) / this.k / S + this.x,
      ((e.clientY - r.top) * q - this.c.height / 2) / this.k / S + this.z,
    ];
  }
  /** Shows the map with you in the middle. */
  open() {
    const p = this.G.me();
    this.x = p.x;
    this.z = p.z;
    this.k = 1.5 * devicePixelRatio;
    $('#map').hidden = false;
    this.size();
    this.info(null);
  }
  /** Fits the canvas to the window. */
  size() {
    const r = this.c.getBoundingClientRect();
    this.c.width = r.width * devicePixelRatio;
    this.c.height = r.height * devicePixelRatio;
    this.draw();
  }
  /** A tap: picks a famous place within 22 pixels, or else the street there. */
  click(e) {
    const [x, z] = this.un(e);
    let best = null,
      bd = (22 * devicePixelRatio) / this.k / S;
    for (const p of this.G.places) {
      const d = Math.hypot(p.x - x, p.z - z);
      if (d < bd) {
        bd = d;
        best = p;
      }
    }
    const r = nearRoad(x, z, 5);
    this.info(best || { x, z, t: r?.r.n || 'An unnamed lane', f: '', any: 1 });
  }
  /**
   * Fills the panel beside the map. p is a place, or { x, z, t title, f text, any 1 }; null shows the intro.
   */
  info(p) {
    this.sel = p;
    const b = $('#mapinfo');
    if (!p) {
      b.innerHTML =
        '<h3>Kolkata</h3><p>Real streets and buildings from OpenStreetMap. Tap anywhere to set a route, or to see the same spot in Google Maps.</p>';
      this.draw();
      return;
    }
    const [la, lo] = toLL(p.x, p.z);
    b.innerHTML = '';
    // el(tag, text, class) adds an element
    const el = (t, x, c) => {
      const e = document.createElement(t);
      e.textContent = x;
      if (c) e.className = c;
      b.append(e);
      return e;
    };
    el('h3', p.t);
    if (p.b) el('p', p.b, 'bn');
    if (p.f) el('p', p.f);
    const row = document.createElement('div');
    row.className = 'row';
    b.append(row);
    const bt = document.createElement('button');
    bt.textContent = 'Route here';
    bt.onclick = () => {
      this.G.setPin(p.x, p.z);
      this.G.closeMap();
    };
    row.append(bt);
    // when no job or fare is on, you may jump to places you have found or to any ordinary spot
    if (p.seen || (p.any && this.G.free())) {
      const f = document.createElement('button');
      f.textContent = 'Go there now';
      f.onclick = () => {
        this.G.warp(p.x, p.z);
        this.G.closeMap();
      };
      if (this.G.free()) row.append(f);
    }
    for (const [t, u] of [
      ['Google Maps', gmaps(la, lo)],
      ['Street View', gview(la, lo)],
    ]) {
      const a = document.createElement('a');
      a.textContent = t;
      a.href = u;
      a.target = '_blank';
      a.rel = 'noopener';
      row.append(a);
    }
    this.draw();
  }
  /** Draws the map as it is now: city, route, places, marks and you. */
  draw() {
    const { g, c, k } = this,
      w = c.width,
      h = c.height,
      D = devicePixelRatio;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.fillStyle = '#e4dccb';
    g.fillRect(0, 0, w, h);
    // P turns metres into canvas pixels
    const P = (x, z) => [(x - this.x) * S * k + w / 2, (z - this.z) * S * k + h / 2];
    const [a, b] = P(M.b[0], M.b[1]);
    g.imageSmoothingQuality = 'high';
    g.drawImage(base, a, b, base.width * k, base.height * k);
    const rt = this.G.route;
    if (rt?.length) {
      g.strokeStyle = '#c2185b';
      g.lineWidth = 5 * D;
      g.lineJoin = 'round';
      g.beginPath();
      rt.forEach((p, i) => {
        const q = P(...p);
        i ? g.lineTo(...q) : g.moveTo(...q);
      });
      g.stroke();
    }
    g.textAlign = 'center';
    for (const p of this.G.places) {
      const [x, y] = P(p.x, p.z);
      g.fillStyle = p.seen ? '#8f1328' : '#7a6c57';
      g.strokeStyle = '#fff';
      g.lineWidth = 2.5 * D;
      g.beginPath();
      g.arc(x, y, 7 * D, 0, 7);
      g.fill();
      g.stroke();
      if (k > 0.7 * D) {
        g.font = `700 ${13 * D}px "Hind Siliguri"`;
        g.lineWidth = 4 * D;
        g.strokeText(p.t, x, y - 13 * D);
        g.fillText(p.t, x, y - 13 * D);
      }
    }
    for (const m of this.G.marks()) {
      const [x, y] = P(m.x, m.z);
      g.fillStyle = m.c;
      g.strokeStyle = '#fff';
      g.lineWidth = 3 * D;
      g.beginPath();
      g.arc(x, y, 9 * D, 0, 7);
      g.fill();
      g.stroke();
    }
    if (this.sel) {
      const [x, y] = P(this.sel.x, this.sel.z);
      g.strokeStyle = '#c2185b';
      g.lineWidth = 3 * D;
      g.beginPath();
      g.arc(x, y, 13 * D, 0, 7);
      g.stroke();
    }
    const m = this.G.me(),
      [x, y] = P(m.x, m.z);
    g.save();
    g.translate(x, y);
    g.rotate(this.G.heading());
    g.scale(D, D);
    g.fillStyle = '#1d3f8f';
    g.strokeStyle = '#fff';
    g.lineWidth = 3;
    g.beginPath();
    g.moveTo(0, -14);
    g.lineTo(10, 11);
    g.lineTo(0, 6);
    g.lineTo(-10, 11);
    g.closePath();
    g.stroke();
    g.fill();
    g.restore();
  }
}
