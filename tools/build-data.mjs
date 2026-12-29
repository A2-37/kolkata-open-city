// node tools/build-data.mjs [raw] : turns OpenStreetMap files into public/city.json, the map of the game
//
// Reads roads, areas, buildings and places .json, which tools/fetch-osm.sh downloads.
// Works in metres (x east, z south of LAT0, LON0) and stores decimetre integers. src/geo.js reads the result.
//
// What city.json holds: o origin and scale, b edges of the map in metres, nodes and bl as differences to save space,
// roads [class, width, name, one way, on Howrah Bridge, nodes..], bl buildings [floors, style, name, outline..],
// land, water, green, pitch as polygons, tram, rail, elev (flyovers) as lines, places, hist outlines for src/historic.js.
//
// Short names (more in tools/osm.mjs): J = read a raw file, t = OSM tags, nid = OSM node id to our node number,
// W = all water, wd or w = width, f = floors, s = building style (see F in src/textures.js), A = floor area in m2.
import fs from 'fs';
import pc from 'polygon-clipping';
import { LAT0, LON0, MX, MZ, P, D, area, inside, polys, simp, DW, CL, samp, settle, dlt } from './osm.mjs';
const R = process.argv[2] || 'raw',
  J = f => JSON.parse(fs.readFileSync(`${R}/${f}.json`)).elements;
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
const inWater = p => W.some(w => inside(p, w[0]) && !w.slice(1).some(h => inside(p, h)));
// ---- roads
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
const shr = settle(roads, nodes, bl);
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
  for (const R of roads) if (R.c <= 4) for (const p of samp(R, 3, nodes)) if (inside(p, r)) n++;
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
      for (const q of samp(r, 6, nodes)) {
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
