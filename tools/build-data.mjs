// node tools/build-data.mjs [../raw] : turns OpenStreetMap files into public/city.json, the map of the game
//
// Reads roads, areas, buildings and places .json, which tools/fetch-osm.sh downloads.
// Works in metres (x east, z south of LAT0, LON0) and stores decimetre integers. src/geo.js reads the result.
//
// What city.json holds: o origin and scale, b edges of the map in metres, nodes and bl as differences to save space,
// roads [class, width, name, one way, on Howrah Bridge, nodes..], bl buildings [floors, style, name, outline..],
// land, water, green, pitch as polygons, tram, rail, elev (flyovers) as lines, places, hist outlines for src/historic.js.
//
// Short names: P = longitude and latitude to metres, D = metres to decimetres, J = read a raw file, t = OSM tags,
// DW = usual width of each kind of road, CL = its class, 0 the largest, nid = OSM node id to our node number,
// W = all water, wd or w = width, f = floors, s = building style (see F in src/textures.js), A = floor area in m2.
import fs from 'fs';
import pc from 'polygon-clipping';
const R = process.argv[2] || '../raw',
  J = f => JSON.parse(fs.readFileSync(`${R}/${f}.json`)).elements;
export const LAT0 = 22.5646,
  LON0 = 88.351,
  MX = 111320 * Math.cos((LAT0 * Math.PI) / 180),
  MZ = 110750;
// lat and lon to [x, z] in metres
const P = g => [(g.lon - LON0) * MX, -(g.lat - LAT0) * MZ],
  D = v => Math.round(v * 10);
// the part of the city that is used
const [x0, z1] = P({ lat: 22.538, lon: 88.325 }),
  [x1, z0] = P({ lat: 22.603, lon: 88.373 });
const inB = (p, m = 0) => p[0] > x0 - m && p[0] < x1 + m && p[1] > z0 - m && p[1] < z1 + m;
// the same with 40 m to spare, as a polygon
const rect = [
  [
    [x0 - 40, z0 - 40],
    [x1 + 40, z0 - 40],
    [x1 + 40, z1 + 40],
    [x0 - 40, z1 + 40],
    [x0 - 40, z0 - 40],
  ],
];
/** Area of a ring in m2. The sign tells which way round it is listed. */
const area = r => {
  let a = 0;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) a += (r[j][0] - r[i][0]) * (r[j][1] + r[i][1]);
  return a / 2;
};
const inside = (p, r) => {
  let c = false;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++)
    if (
      r[i][1] > p[1] != r[j][1] > p[1] &&
      p[0] < ((r[j][0] - r[i][0]) * (p[1] - r[i][1])) / (r[j][1] - r[i][1]) + r[i][0]
    )
      c = !c;
  return c;
};
/** Joins the ways of a relation end to end into closed rings. */
function rings(ms) {
  const open = ms.filter(m => m.geometry).map(m => m.geometry.map(P)),
    out = [];
  const eq = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]) < 0.05;
  while (open.length) {
    let r = open.pop(),
      go = true;
    while (go && !eq(r[0], r.at(-1))) {
      go = false;
      for (let i = 0; i < open.length; i++) {
        const s = open[i];
        if (eq(r.at(-1), s[0])) r = r.concat(s.slice(1));
        else if (eq(r.at(-1), s.at(-1))) r = r.concat([...s].reverse().slice(1));
        else continue;
        open.splice(i, 1);
        go = true;
        break;
      }
    }
    if (r.length > 3) {
      if (!eq(r[0], r.at(-1))) r.push(r[0]);
      out.push(r);
    }
  }
  return out;
}
/** Polygons of an OSM way or relation, each as [outline, ...holes]. */
const polys = e =>
  e.type == 'way'
    ? e.geometry?.length > 3
      ? [[e.geometry.map(P)]]
      : []
    : (() => {
        const o = rings(e.members.filter(m => m.role != 'inner')),
          i = rings(e.members.filter(m => m.role == 'inner'));
        return o.map(r => [r, ...i.filter(h => inside(h[0], r))]);
      })();
/** Drops points of a line that are less than e metres off the straight one (Douglas-Peucker). */
const simp = (r, e) => {
  const keep = new Uint8Array(r.length);
  keep[0] = keep[r.length - 1] = 1;
  const st = [[0, r.length - 1]];
  while (st.length) {
    const [a, b] = st.pop();
    let m = 0,
      k = -1;
    const dx = r[b][0] - r[a][0],
      dz = r[b][1] - r[a][1],
      l = Math.hypot(dx, dz);
    for (let i = a + 1; i < b; i++) {
      const d =
        l < 0.01
          ? Math.hypot(r[i][0] - r[a][0], r[i][1] - r[a][1])
          : Math.abs((r[i][0] - r[a][0]) * dz - (r[i][1] - r[a][1]) * dx) / l;
      if (d > m) {
        m = d;
        k = i;
      }
    }
    if (m > e) {
      keep[k] = 1;
      st.push([a, k], [k, b]);
    }
  }
  return r.filter((_, i) => keep[i]);
};
// ---- areas
const water = [],
  green = [],
  pitch = [];
for (const e of J('areas')) {
  const t = e.tags || {};
  for (const p of polys(e)) {
    let c;
    try {
      c = pc.intersection([p], [rect]);
    } catch {
      continue;
    }
    for (const q of c) {
      const a = Math.abs(area(q[0]));
      if (a < 60) continue;
      (t.natural == 'water' ? water : t.leisure == 'pitch' || t.leisure == 'stadium' ? pitch : green).push(
        q.map(r => simp(r, 0.6)),
      );
    }
  }
}
let land;
const W = pc.union(...water.map(w => [w]));
land = pc.difference([rect], W);
const river = W.filter(w => Math.abs(area(w[0])) > 3e5);
console.log('water', W.length, 'river pieces', river.length, 'land', land.length);
/** Metres from point p to the nearest side of ring r. */
const edge = (p, r) => {
  let b = 1e9;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
    const dx = r[i][0] - r[j][0],
      dz = r[i][1] - r[j][1],
      t = Math.max(
        0,
        Math.min(1, ((p[0] - r[j][0]) * dx + (p[1] - r[j][1]) * dz) / (dx * dx + dz * dz || 1)),
      );
    b = Math.min(b, Math.hypot(p[0] - r[j][0] - dx * t, p[1] - r[j][1] - dz * t));
  }
  return b;
};
const inWater = p => W.some(w => inside(p, w[0]) && !w.slice(1).some(h => inside(p, h)));
// ---- roads
const DW = {
  motorway: 14,
  trunk: 14,
  primary: 13,
  secondary: 11,
  tertiary: 9,
  unclassified: 7,
  residential: 6.5,
  living_street: 4.5,
  service: 4.5,
  pedestrian: 6,
  busway: 7,
};
const CL = {
  motorway: 0,
  trunk: 0,
  primary: 0,
  secondary: 1,
  tertiary: 2,
  unclassified: 3,
  residential: 3,
  living_street: 4,
  pedestrian: 4,
  service: 5,
  busway: 3,
};
const nodes = [],
  nid = new Map(),
  names = [''],
  nameI = new Map([['', 0]]),
  roads = [],
  tram = [],
  rail = [],
  elev = [];
// number of a name in the names list
const nm = s => {
  s = s || '';
  if (!nameI.has(s)) {
    nameI.set(s, names.length);
    names.push(s);
  }
  return nameI.get(s);
};
for (const e of J('roads')) {
  const t = e.tags,
    pts = e.geometry.map(P);
  if (t.railway) {
    if (t.tunnel || +t.layer < 0) continue;
    (t.railway == 'tram' ? tram : rail).push(
      simp(
        pts.filter(p => inB(p, 30)),
        0.3,
      ),
    );
    continue;
  }
  const k = t.highway.replace('_link', '');
  if (!(k in DW) || t.tunnel == 'yes' || t.area == 'yes' || +t.layer < 0) continue;
  // how: this is Howrah Bridge. Other bridges become flyovers, except near its two ends.
  const how = /Rabindra Setu|Howrah Bridge/i.test(
    (t.name || '') + (t['name:en'] || '') + (t['bridge:name'] || ''),
  );
  if (
    t.bridge &&
    t.bridge != 'no' &&
    !how &&
    (+t.layer || 1) >= 1 &&
    CL[k] <= 3 &&
    !pts.some(p => Math.hypot(p[0] + 177, p[1] + 2204) < 130 || Math.hypot(p[0] + 653, p[1] + 2330) < 130)
  ) {
    elev.push({ w: DW[k], p: pts.filter(p => inB(p, 200)), n: t.name });
    continue;
  }
  if (k == 'service' && /parking_aisle|driveway/.test(t.service || '')) continue;
  let w = DW[k];
  if (t.oneway == 'yes' && CL[k] < 2) w = Math.max(8, w - 3);
  if (+t.lanes >= 4) w = Math.max(w, +t.lanes * 3.2);
  if (+t.lanes >= 6) w = 20;
  w = Math.min(w, 22);
  // cut the road where it leaves the map
  let run = [];
  const flush = () => {
    if (run.length > 1) {
      roads.push({
        c: CL[k],
        w,
        n: nm(t['name:en'] || t.name),
        o: t.oneway == 'yes' ? 1 : t.oneway == '-1' ? -1 : 0,
        b: how ? 1 : 0,
        i: run,
      });
    }
    run = [];
  };
  e.nodes.forEach((id, i) => {
    if (!inB(pts[i])) {
      flush();
      return;
    }
    if (!nid.has(id)) {
      nid.set(id, nodes.length);
      nodes.push(pts[i]);
    }
    run.push(nid.get(id));
  });
  flush();
  if (how)
    console.log('BRIDGE', t.name, t.lanes, t.oneway, JSON.stringify([e.geometry[0], e.geometry.at(-1)]));
}
// ---- buildings
// circles [lat, lon, metres] around landmarks that src/landmarks.js models: no ordinary buildings there
const SKIP = [
  [22.5448, 88.3426, 75],
  [22.5628, 88.3492, 14],
  [22.5646, 88.3433, 125],
  [22.5565, 88.3312, 22],
].map(([a, b, r]) => [...P({ lat: a, lon: b }), r]);
// random numbers that are the same on every run
let seed = 7;
const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
// the famous ones keep their outline and are modelled by hand in src/historic.js
const HIST = {
    359469613: 'gpo',
    5408972: 'writers',
    22011726: 'highcourt',
    363261615: 'rajbhavan',
    359469611: 'townhall',
    2900062: 'museum',
    6259909: 'oberoi',
    52153075: 'station',
    213852696: 'newmarket',
    325837615: 'nakhoda',
    363681621: 'andrew',
    360228092: 'john',
    360234442: 'royal',
    363258661: 'mansions',
    359359522: 'presidency',
    359469797: 'rbi',
    359065507: 'tata',
  },
  // buildings to leave out: St Paul's Cathedral, the planetarium and the Victoria Memorial are placed by hand
  DROP = new Set([112025097, 112025100, 36165294]),
  hist = {};
const bl = [];
for (const e of J('buildings'))
  for (const p of polys(e)) {
    if (DROP.has(e.id)) continue;
    if (HIST[e.id]) {
      const r = simp(p[0], 0.3);
      r.pop();
      if (!hist[HIST[e.id]] || Math.abs(area(r)) > Math.abs(area(hist[HIST[e.id]]))) hist[HIST[e.id]] = r;
      continue;
    }
    let r = simp(p[0], 0.35);
    r.pop();
    if (r.length < 3) continue;
    const a = area(r);
    if (Math.abs(a) < 9) continue;
    if (a < 0) r.reverse();
    const c = [0, 0];
    r.forEach(q => {
      c[0] += q[0] / r.length;
      c[1] += q[1] / r.length;
    });
    if (!inB(c, 20)) continue;
    if (SKIP.some(s => Math.hypot(c[0] - s[0], c[1] - s[1]) < s[2])) continue;
    bl.push({ r, c, a: Math.abs(a), t: e.tags || {}, id: e.id });
  }
// grid of buildings by 20 m square, for near()
const G = 20,
  bg = new Map();
bl.forEach((b, i) => {
  let a = [1e9, 1e9, -1e9, -1e9];
  b.r.forEach(p => {
    a = [Math.min(a[0], p[0]), Math.min(a[1], p[1]), Math.max(a[2], p[0]), Math.max(a[3], p[1])];
  });
  for (let x = Math.floor(a[0] / G); x <= Math.floor(a[2] / G); x++)
    for (let z = Math.floor(a[1] / G); z <= Math.floor(a[3] / G); z++) {
      const k = x * 100003 + z;
      (bg.get(k) || bg.set(k, []).get(k)).push(i);
    }
});
/** Metres from point p to the segment a, b. */
const segD = (p, a, b) => {
  const dx = b[0] - a[0],
    dz = b[1] - a[1],
    l = dx * dx + dz * dz;
  let t = l ? ((p[0] - a[0]) * dx + (p[1] - a[1]) * dz) / l : 0;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(p[0] - a[0] - dx * t, p[1] - a[1] - dz * t);
};
/** Numbers of the buildings in the squares around p. */
const near = p => {
  const s = new Set();
  for (let x = -1; x < 2; x++)
    for (let z = -1; z < 2; z++)
      (bg.get((Math.floor(p[0] / G) + x) * 100003 + Math.floor(p[1] / G) + z) || []).forEach(i => s.add(i));
  return s;
};
/** Points along road rd, at most st metres apart. */
const samp = function* (rd, st) {
  for (let i = 1; i < rd.i.length; i++) {
    const a = nodes[rd.i[i - 1]],
      b = nodes[rd.i[i]],
      n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / st));
    for (let k = 0; k < n; k++) yield [a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n];
  }
  yield nodes[rd.i.at(-1)];
};
// ---- buildings that stand in a road are dropped
for (const r of roads)
  if (r.c <= 4)
    for (const p of samp(r, 3))
      for (const i of near(p))
        if (
          !bl[i].dead &&
          (inside(p, bl[i].r) || (r.c <= 2 && r.w >= 5.8 && edge(p, bl[i].r) < Math.min(2.6, r.w * 0.36)))
        )
          bl[i].dead = 1;
// ---- roads narrower than the gap between the buildings beside them. The narrowest eighth of the points decides.
let shr = 0;
for (const r of roads) {
  const ds = [];
  for (const p of samp(r, 5)) {
    let m = 99;
    for (const i of near(p))
      if (!bl[i].dead) {
        const q = bl[i].r;
        for (let a = 0, b = q.length - 1; a < q.length; b = a++) m = Math.min(m, segD(p, q[a], q[b]));
      }
    ds.push(m);
  }
  ds.sort((a, b) => a - b);
  const m = 2 * ds[Math.floor(ds.length * 0.12)] - 1;
  if (m < r.w) {
    shr++;
    r.w = Math.max(3.2, m);
  }
}
// ---- height and style of each building
const Z = (la, lo) => P({ lat: la, lon: lo });
const near2 = (c, p, r) => Math.hypot(c[0] - p[0], c[1] - p[1]) < r;
const park = Z(22.5525, 88.352);
const out = [];
for (const b of bl) {
  if (b.dead) continue;
  const t = b.t,
    A = b.a;
  let f;
  // cen: around Park Street, dal: around Dalhousie Square
  const cen = near2(b.c, park, 900),
    dal = near2(b.c, Z(22.5715, 88.349), 650);
  if (+t['building:levels']) f = Math.min(70, +t['building:levels']);
  else if (parseFloat(t.height)) f = Math.round(parseFloat(t.height) / 3.4);
  else {
    // no height on the map: guess from the size and the area
    const u = rnd();
    f =
      A < 35
        ? 1 + (u > 0.7)
        : A < 90
          ? 2 + (u > 0.55) + (u > 0.9)
          : A < 300
            ? 3 + (u > 0.4) + (u > 0.8)
            : A < 900
              ? 3 + (u > 0.3) + 2 * (u > 0.75)
              : 3 + (u > 0.5) + (u > 0.8);
    if (cen && A > 200 && u > 0.55) f += Math.floor(u * 7);
    if (dal && A > 250) f += u > 0.6 ? 3 : 1;
    if (t.building == 'roof' || t.building == 'shed') f = 1;
    if (/church|temple|mosque/.test(t.building || '')) f = 3;
  }
  let s;
  const u = rnd(),
    nor = b.c[1] < Z(22.578, 88.35)[1]; // style
  if (/Writers|Railway Museum/.test(t.name || '')) ((s = 6), (f = 4));
  else if (/Howrah Junction/.test(t.name || '')) ((s = 6), (f = 3));
  else if (/Indian Museum|Town Hall|Marble Palace/.test(t.name || '')) ((s = 1), (f = 3));
  else if (f >= 14) s = 4;
  else if (f >= 8) s = u < 0.45 ? 4 : 3;
  else if (A < 45) s = u < 0.55 ? 7 : 5;
  else if (dal) s = u < 0.4 ? 0 : u < 0.65 ? 6 : u < 0.8 ? 1 : 3;
  else if (nor) s = u < 0.38 ? 0 : u < 0.66 ? 1 : u < 0.86 ? 2 : u < 0.95 ? 5 : 3;
  else s = u < 0.2 ? 0 : u < 0.36 ? 1 : u < 0.74 ? 2 : u < 0.9 ? 3 : 5;
  out.push([
    f,
    s,
    t.name && A > 150 ? nm(t['name:en'] || t.name) : 0,
    ...b.r.flatMap(p => [D(p[0]), D(p[1])]),
  ]);
}
// polygon to flat decimetre lists, without the repeated last point
const flatR = q => q.map(r => r.slice(0, -1).flatMap(p => [D(p[0]), D(p[1])]));
const pl = [];
for (const e of J('places')) {
  const t = e.tags,
    g = e.type == 'node' ? e : e.geometry?.[0];
  if (!g) continue;
  const k = t.tourism || t.historic || t.amenity || t.railway || t.shop;
  if (
    !/attraction|museum|station|ferry_terminal|place_of_worship|theatre|cinema|university|college|library|marketplace|cafe|restaurant|tram_stop|hospital|memorial|monument/.test(
      k,
    )
  )
    continue;
  const p = P(g);
  if (inB(p)) pl.push([D(p[0]), D(p[1]), k, t['name:en'] || t.name]);
}
// first point as it is, then only differences
const dlt = a => {
  const o = [a[0], a[1]];
  for (let i = 2; i < a.length; i++) o.push(a[i] - a[i - 2]);
  return o;
};
const city = {
  o: [LAT0, LON0, MX, MZ],
  b: [x0, z0, x1, z1].map(Math.round),
  nodes: dlt(nodes.flatMap(p => [D(p[0]), D(p[1])])),
  names,
  roads: roads.map(r => [r.c, Math.round(r.w * 10), r.n, r.o, r.b, ...r.i]),
  bl: out.map(b => [b[0], b[1], b[2], ...dlt(b.slice(3))]),
  land: land.map(flatR),
  water: W.map(flatR),
  green: green.map(flatR),
  pitch: pitch.map(flatR),
  tram: tram.filter(t => t.length > 1).map(t => t.flatMap(p => [D(p[0]), D(p[1])])),
  rail: rail.filter(t => t.length > 1).map(t => t.flatMap(p => [D(p[0]), D(p[1])])),
  elev: elev.filter(e => e.p.length > 1).map(e => [e.w, e.n || '', ...e.p.flatMap(p => [D(p[0]), D(p[1])])]),
  places: pl,
};
city.hist = Object.fromEntries(Object.entries(hist).map(([k, r]) => [k, r.flatMap(p => [D(p[0]), D(p[1])])]));
// ---- report: roads through the famous buildings, totals, and what lies near some known places
for (const [k, r] of Object.entries(hist)) {
  let n = 0;
  for (const R of roads) if (R.c <= 4) for (const p of samp(R, 3)) if (inside(p, r)) n++;
  if (n) console.log('road through', k, n);
}
fs.writeFileSync('public/city.json', JSON.stringify(city));
console.log({
  b: city.b,
  nodes: nodes.length,
  roads: roads.length,
  shr,
  bld: out.length,
  dead: bl.filter(b => b.dead).length,
  verts: out.reduce((a, b) => a + (b.length - 3) / 2, 0),
  tram: tram.length,
  elev: elev.length,
  green: green.length,
  places: pl.length,
  bytes: fs.statSync('public/city.json').size,
});
const show = (n, la, lo) => {
  const p = Z(la, lo);
  let m = 1e9,
    rn = '';
  for (const r of roads)
    if (r.c < 4)
      for (const q of samp(r, 6)) {
        const d = Math.hypot(q[0] - p[0], q[1] - p[1]);
        if (d < m) {
          m = d;
          rn = names[r.n] + ' w' + r.w.toFixed(1);
        }
      }
  console.log(
    n.padEnd(14),
    p.map(v => v.toFixed(0)).join(','),
    'road',
    m.toFixed(0),
    rn,
    inWater(p) ? 'WATER' : '',
  );
};
for (const [n, a, o] of [
  ['victoria', 22.5448, 88.3426],
  ['howrahW', 22.5861, 88.3445],
  ['howrahE', 22.5843, 88.3492],
  ['minar', 22.5628, 88.3492],
  ['gpo', 22.5717, 88.348],
  ['eden', 22.5646, 88.3433],
  ['station', 22.583, 88.3425],
  ['newmkt', 22.5609, 88.3524],
  ['collegesq', 22.5745, 88.3648],
  ['kumortuli', 22.5996, 88.3613],
  ['babughat', 22.5683, 88.3385],
  ['princep', 22.5565, 88.3312],
  ['setu', 22.557, 88.328],
  ['parkst', 22.553, 88.3525],
  ['coffee', 22.5762, 88.3637],
  ['sealdah', 22.5675, 88.3705],
  ['nakhoda', 22.5764, 88.356],
])
  show(n, a, o);
