// node tools/build-outer.mjs [raw] : the city beyond the first map, along the metro and Biswa Bangla Sarani
//
// Run tools/build-data.mjs first: this file reads its public/city.json and joins the new streets on to it.
// Reads metro, roads*, areas* and buildings* .json from raw/outer, which tools/fetch-outer.sh downloads.
//
// Writes public/outer.json, everything that is needed all the time:
//   b edges in metres, nodes (numbered on from those of city.json), names, roads [class, width, name, one way, tile, nodes..],
//   tiles [column, row, how many buildings], land, water, green, pitch, tram, rail, elev as in city.json,
//   wall: solid lines (river banks, sides of bridges, the end of the map), par: parapets of bridges over water,
//   metro: lines from tools/metro-data.mjs with entrances ent [x, z, turn in degrees, station number].
// and public/outer/<column>_<row>.json, the buildings of one tile, loaded when you come near.
//
// The zone is the part you can walk in: cells of 40 m that are close enough to a line, plus the first map.
// Short names: as in tools/build-data.mjs and tools/osm.mjs. T = size of a tile in metres.
import fs from 'fs';
import pc from 'polygon-clipping';
import { P, D, area, inside, polys, simp, DW, CL, samp, segD, settle, dlt } from './osm.mjs';
import { metroLines } from './metro-data.mjs';
const R = (process.argv[2] || 'raw') + '/outer',
  T = 1000,
  // all files that start with f, each thing once
  J = f => {
    const m = new Map();
    for (const n of fs.readdirSync(R).sort())
      if (n.startsWith(f))
        for (const e of JSON.parse(fs.readFileSync(`${R}/${n}`)).elements)
          if (f == 'metro' || e.type != 'node') m.set(e.type + e.id, e);
    return [...m.values()];
  };
const core = JSON.parse(fs.readFileSync('public/city.json')),
  [x0, z0, x1, z1] = core.b,
  inCore = (p, m = 0) => p[0] > x0 - m && p[0] < x1 + m && p[1] > z0 - m && p[1] < z1 + m;
/** A number from 0 to 1 that depends only on the OpenStreetMap id, so a rebuild changes as little as possible. */
const rnd = (id, k) => {
  const s = Math.sin((id % 1000003) * 12.9898 + k * 78.233) * 43758.5453;
  return s - Math.floor(s);
};
// ---- the lines that the zone follows
const lines = metroLines(J('metro')),
  roadsIn = J('roads');
const BBS = roadsIn
  .filter(e => /^Biswa Bangla/.test(e.tags.name || '') && e.tags.highway)
  .map(e => e.geometry.map(P));
const C = 40,
  cell = new Map(),
  ck = (i, j) => i * 4096 + j,
  mark = (p, r) => {
    for (let i = Math.floor((p[0] - r) / C); i <= Math.floor((p[0] + r) / C); i++)
      for (let j = Math.floor((p[1] - r) / C); j <= Math.floor((p[1] + r) / C); j++)
        if (Math.hypot((i + 0.5) * C - p[0], (j + 0.5) * C - p[1]) < r) cell.set(ck(i, j), 1);
  };
for (const l of lines) l.p.forEach((q, i) => i % 3 || mark(q, l.id == 'orange2' && l.st.length ? 270 : 290));
// the road that joins Dakshineshwar and Baranagar to the rest
const BT = roadsIn
  .filter(e => /Barrackpore Trunk|^B\.? ?T\.? Road/.test(e.tags.name || '') && e.geometry[0].lat < 22.6555)
  .map(e => e.geometry.map(P));
BT.push([22.602, 22.6055, 22.61].map((lat, i) => P({ lat, lon: [88.3725, 88.3765, 88.3764][i] }))); // Tala Bridge
// the way east from Sealdah: over the railway and along Beleghata Road
const EAST = roadsIn
  .filter(e => /^(Sealdah Beliaghata|Beleghata (Main )?Road)/.test(e.tags.name || '') && e.tags.highway)
  .map(e => e.geometry.map(P));
for (const r of EAST) for (const p of samp({ i: r.map((_, i) => i) }, 30, r)) mark(p, 160);
for (const r of BT) for (const p of samp({ i: r.map((_, i) => i) }, 30, r)) mark(p, 270);
for (const r of BBS) for (const p of samp({ i: r.map((_, i) => i) }, 30, r)) mark(p, 460);
for (let i = Math.floor(x0 / C); i <= Math.floor(x1 / C); i++)
  for (let j = Math.floor(z0 / C); j <= Math.floor(z1 / C); j++) cell.set(ck(i, j), 1);
const cells = [...cell.keys()].map(k => {
  const j = ((((k + 2048) % 4096) + 4096) % 4096) - 2048;
  return [(k - j) / 4096, j];
});
const inZone = p => cell.has(ck(Math.floor(p[0] / C), Math.floor(p[1] / C)));
const B = [1e9, 1e9, -1e9, -1e9];
for (const [i, j] of cells) {
  B[0] = Math.min(B[0], i * C);
  B[1] = Math.min(B[1], j * C);
  B[2] = Math.max(B[2], i * C + C);
  B[3] = Math.max(B[3], j * C + C);
}
// ---- land and water, out to 2.6 km past the zone. The first map keeps its own, up to 40 m past its edge
const box = (a, b, c, d) => [
    [
      [a, b],
      [c, b],
      [c, d],
      [a, d],
      [a, b],
    ],
  ],
  E = 2600,
  big = box(B[0] - E, B[1] - E, B[2] + E, B[3] + E),
  hole = box(x0 - 39.5, z0 - 39.5, x1 + 39.5, z1 + 39.5);
const water = [],
  green = [],
  pitch = [];
for (const e of J('areas')) {
  const t = e.tags || {},
    wet = t.natural == 'water',
    pit = t.leisure == 'pitch' || t.leisure == 'stadium';
  if (/swimming/.test(t.leisure || '')) continue;
  for (const p of polys(e)) {
    let c;
    try {
      c = pc.difference(pc.intersection([p], [big]), [hole]);
    } catch {
      continue;
    }
    for (const q of c)
      if (Math.abs(area(q[0])) > (wet ? 150 : 100))
        (wet ? water : pit ? pitch : green).push(q.map(r => simp(r, 1)));
  }
}
const W = pc.union(...water.map(w => [w])),
  land = pc.difference([big], [hole], W);
const wb = W.map(w => {
  const b = [1e9, 1e9, -1e9, -1e9];
  for (const p of w[0]) {
    b[0] = Math.min(b[0], p[0]);
    b[1] = Math.min(b[1], p[1]);
    b[2] = Math.max(b[2], p[0]);
    b[3] = Math.max(b[3], p[1]);
  }
  return b;
});
const inWater = p =>
  W.some(
    (w, i) =>
      p[0] > wb[i][0] &&
      p[0] < wb[i][2] &&
      p[1] > wb[i][1] &&
      p[1] < wb[i][3] &&
      inside(p, w[0]) &&
      !w.slice(1).some(h => inside(p, h)),
  );
// the water of the first map, for its bridges
const cw = core.water.map(w =>
  w.map(r => {
    const o = [];
    for (let i = 0; i < r.length; i += 2) o.push([r[i] / 10, r[i + 1] / 10]);
    return o;
  }),
);
const wetAny = p =>
  inWater(p) || (inCore(p, 39) && cw.some(w => inside(p, w[0]) && !w.slice(1).some(h => inside(p, h))));
// ---- roads
const nodes = [],
  nid = new Map(),
  names = [],
  nameI = new Map(core.names.map((n, i) => [n, i])),
  N0 = core.nodes.length / 2,
  roads = [],
  tram = [],
  rail = [],
  elev = [];
const nm = s => {
  s = s || '';
  if (!nameI.has(s)) {
    nameI.set(s, core.names.length + names.length);
    names.push(s);
  }
  return nameI.get(s);
};
// nodes of the first map by their place. Both maps come from the same data, so a shared node has the same place.
const at = new Map();
{
  const n = [...core.nodes];
  for (let i = 2; i < n.length; i++) n[i] += n[i - 2];
  for (let i = 0; i < n.length; i += 2) {
    nodes.push([n[i] / 10, n[i + 1] / 10]);
    at.set(n[i] + ',' + n[i + 1], i / 2);
  }
}
const node = (id, p) => {
  if (!nid.has(id)) {
    const k = inCore(p) ? at.get(D(p[0]) + ',' + D(p[1])) : undefined;
    nid.set(id, k ?? nodes.length);
    if (k === undefined) nodes.push(p);
  }
  return nid.get(id);
};
const tileOf = p => Math.floor(p[0] / T) + '_' + Math.floor(p[1] / T);
for (const e of roadsIn) {
  const t = e.tags,
    pts = e.geometry.map(P);
  if (t.railway) {
    if (!/^(tram|rail)$/.test(t.railway) || t.tunnel || +t.layer < 0 || t.bridge) continue;
    let run = [];
    const flush = () => {
      if (run.length > 1) (t.railway == 'tram' ? tram : rail).push(simp(run, 0.3));
      run = [];
    };
    for (const p of pts) !inCore(p, 30) && inZone(p) ? run.push(p) : flush();
    flush();
    continue;
  }
  const k = (t.highway || '').replace('_link', '');
  if (!(k in DW) || t.area == 'yes') continue;
  const under = (t.tunnel && t.tunnel != 'no') || +t.layer < 0;
  if (under && CL[k] > 3) continue;
  if (k == 'service' && /parking_aisle|driveway/.test(t.service || '')) continue;
  // a bridge over a canal is an ordinary street here; a bridge over a street is a flyover, which is only looked at
  // so is an underpass, but only if there is no other way (see joinUp)
  let over = under;
  if (t.bridge && t.bridge != 'no') {
    let wet = 0,
      len = 0;
    for (let i = 1; i < pts.length; i++)
      len += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
    for (const p of samp({ i: pts.map((_, i) => i) }, 4, pts)) wet += wetAny(p);
    if (!wet && len > 45 && CL[k] <= 3) over = true;
  }
  // the one way east from Sealdah over the railway. joinUp would not see that, as there is a long way round
  const need = /^Sealdah Beliaghata/.test(t.name || '');
  // old: a bridge inside the first map, which left it out. It may be needed to get across
  const old = (over && !under) || need;
  if (need) over = false;
  let w = DW[k];
  if (t.oneway == 'yes' && CL[k] < 2) w = Math.max(8, w - 3);
  if (+t.lanes >= 4) w = Math.max(w, +t.lanes * 3.2);
  if (+t.lanes >= 6) w = 20;
  if (/^Biswa Bangla Sarani/.test(t.name || '') && t.oneway == 'yes') w = Math.max(w, 11);
  w = Math.min(w, 22);
  let run = [],
    tl = '';
  const flush = () => {
    if (run.length > 1)
      roads.push({
        c: CL[k],
        w,
        n: nm(t['name:en'] || t.name),
        o: t.oneway == 'yes' ? 1 : t.oneway == '-1' ? -1 : 0,
        t: tl,
        i: run,
        over,
        under,
        way: e.id,
      });
    run = [];
  };
  // cut at the end of the zone, at the first map, and where another tile starts
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1],
      b = pts[i];
    if (!inZone(a) || !inZone(b) || (!old && inCore(a) && inCore(b))) {
      flush();
      continue;
    }
    const m = tileOf([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]);
    if (m != tl) flush();
    tl = m;
    if (!run.length) run.push(node(e.nodes[i - 1], a));
    run.push(node(e.nodes[i], b));
  }
  flush();
}
// ---- join up: flyovers and underpasses are only looked at, unless they are the one way to the other side of a railway
const up = nodes.map((_, i) => i),
  find = i => {
    while (up[i] != i) i = up[i] = up[up[i]];
    return i;
  },
  tie = r => {
    for (let i = 1; i < r.length; i++) up[find(r[i])] = find(r[i - 1]);
  };
{
  for (const r of core.roads) tie(r.slice(5));
  for (const r of roads) if (!r.over) tie(r.i);
  // pieces that hang together are one crossing
  const g = new Map(),
    f = roads.filter(r => r.over),
    at = new Map();
  f.forEach((r, k) => g.set(k, k));
  const top = k => {
    while (g.get(k) != k) k = g.get(k);
    return k;
  };
  f.forEach((r, k) => r.i.forEach(n => (at.has(n) ? g.set(top(k), top(at.get(n))) : at.set(n, k))));
  const sets = new Map();
  f.forEach((r, k) => (sets.get(top(k)) || sets.set(top(k), []).get(top(k))).push(r));
  const len = r => {
      let l = 0;
      for (let i = 1; i < r.i.length; i++) {
        const a = nodes[r.i[i - 1]],
          b = nodes[r.i[i]];
        l += Math.hypot(b[0] - a[0], b[1] - a[1]);
      }
      return l;
    },
    all = [...sets.values()]
      .map(a => ({ a, l: a.reduce((s, r) => s + len(r), 0) }))
      .sort((p, q) => p.l - q.l);
  for (const { a } of all) {
    const size = new Map();
    nodes.forEach((_, i) => size.set(find(i), (size.get(find(i)) || 0) + 1));
    const ends = new Set(a.flatMap(r => r.i.map(find)).filter(c => size.get(c) >= 25));
    if (ends.size < 2) continue;
    for (const r of a) ((r.over = false), tie(r.i));
  }
  for (const r of roads)
    if (r.over && !r.under && !r.i.every(i => inCore(nodes[i])))
      elev.push({ w: r.w, p: r.i.map(i => nodes[i]), n: [...core.names, ...names][r.n] });
}
// ---- a big group of streets that ends a few metres short of the rest gets a short lane across
{
  const size = new Map();
  nodes.forEach((_, i) => size.set(find(i), (size.get(find(i)) || 0) + 1));
  const [[main], ...rest] = [...size].sort((p, q) => q[1] - p[1]);
  for (const [c, n] of rest) {
    if (n < 200) break;
    let m = [30];
    nodes.forEach((p, i) => {
      if (find(i) != c) return;
      nodes.forEach((q, j) => {
        const d = Math.hypot(p[0] - q[0], p[1] - q[1]);
        if (d < m[0] && find(j) == main) m = [d, i, j];
      });
    });
    if (m.length < 2) continue;
    const i = m.slice(1);
    roads.push({ c: 4, w: 4.5, n: 0, o: 0, t: tileOf(nodes[i[0]]), i });
    tie(i);
  }
}
// ---- streets that cannot be reached from the rest are left out, or you could be sent there
{
  const n = new Map();
  nodes.forEach((_, i) => n.set(find(i), (n.get(find(i)) || 0) + 1));
  const main = [...n].sort((a, b) => b[1] - a[1])[0][0],
    all = roads.length,
    keep = roads.filter(r => !r.over && find(r.i[0]) == main);
  console.log('streets', all, 'cut off', all - keep.length);
  roads.splice(0, all, ...keep);
}
// ---- buildings
const STOPS = lines.flatMap(l => l.st);
/** Metres from p to a line on a viaduct, no further than 60. */
const track = p => {
  let b = 60;
  for (const l of lines)
    for (let i = 4; i < l.p.length; i += 4) {
      const a = l.p[i - 4],
        c = l.p[i];
      if (c[2] < -7 || Math.abs(a[0] - p[0]) > 120 || Math.abs(a[1] - p[1]) > 120) continue;
      b = Math.min(b, segD(p, a, c));
    }
  return b;
};
const bl = [];
for (const e of J('buildings'))
  for (const p of polys(e)) {
    const t = e.tags || {};
    if (e.id == 17304258) continue; // Biswa Bangla Gate is modelled in src/newtown.js
    let r = simp(p[0], 0.45);
    r.pop();
    if (r.length < 3) continue;
    const a = area(r);
    if (Math.abs(a) < 12) continue;
    if (a < 0) r.reverse();
    const c = [0, 0];
    r.forEach(q => ((c[0] += q[0] / r.length), (c[1] += q[1] / r.length)));
    if (inCore(c, 20) || !inZone(c)) continue;
    // stations are built by src/metro.js
    if (
      /station|transportation|construction/.test(t.building || '') &&
      STOPS.some(s => Math.hypot(s.x - c[0], s.z - c[1]) < 260)
    )
      continue;
    const near = STOPS.some(s => s.y > 0 && Math.hypot(s.x - c[0], s.z - c[1]) < 160) ? 15 : 8;
    if (track(c) < 60 && (Math.min(...r.map(track)) < near || track(c) < near)) continue;
    bl.push({ r, c, a: Math.abs(a), t, id: e.id });
  }
const shr = settle(roads, nodes, bl);
const NT = P({ lat: 22.6, lon: 88.4445 }),
  SV = P({ lat: 22.5765, lon: 88.4325 });
const tiles = new Map();
let nb = 0;
for (const b of bl) {
  if (b.dead) continue;
  const t = b.t,
    A = b.a,
    u = rnd(b.id, 1),
    v = rnd(b.id, 2),
    // nt: New Town, sv: the offices of Salt Lake's Sector V
    nt = b.c[0] > NT[0],
    sv = !nt && Math.hypot(b.c[0] - SV[0], b.c[1] - SV[1]) < 950;
  let f;
  if (+t['building:levels']) f = Math.min(70, +t['building:levels']);
  else if (parseFloat(t.height)) f = Math.max(1, Math.round(parseFloat(t.height) / 3.4));
  else if (/roof|shed|garage|hut/.test(t.building || '')) f = 1;
  else if (/church|temple|mosque/.test(t.building || '')) f = 3;
  else if (nt && A > 260 && A < 2500)
    f = t.building == 'apartments' || u > 0.35 ? 9 + Math.floor(u * 12) : 4 + Math.floor(v * 4);
  else if (sv && A > 350) f = 5 + Math.floor(u * 10);
  else
    f =
      A < 35
        ? 1 + (u > 0.7)
        : A < 90
          ? 1 + (u > 0.35) + (u > 0.85)
          : A < 300
            ? 2 + (u > 0.35) + (u > 0.75)
            : A < 900
              ? 3 + (u > 0.4) + 2 * (u > 0.8)
              : 2 + (u > 0.4) + (u > 0.8);
  let s;
  if (sv && f > 4) s = v < 0.6 ? 4 : 3;
  else if (f >= 14) s = nt ? (v < 0.3 ? 4 : 3) : 4;
  else if (f >= 8) s = v < 0.25 ? 4 : 3;
  else if (A < 45) s = v < 0.55 ? 7 : 5;
  else s = v < 0.06 ? 0 : v < 0.12 ? 1 : v < 0.66 ? 2 : v < 0.9 ? 3 : 5;
  const k = tileOf(b.c);
  (tiles.get(k) || tiles.set(k, []).get(k)).push([
    f,
    s,
    t.name && A > 150 ? nm(t['name:en'] || t.name) : 0,
    ...dlt(b.r.flatMap(p => [D(p[0]), D(p[1])])),
  ]);
  nb++;
}
// ---- walls: river banks left open where a street crosses, the sides of those crossings, and the end of the zone
const wall = [],
  par = [];
const RG = new Map();
for (const r of roads)
  for (let i = 1; i < r.i.length; i++) {
    const a = nodes[r.i[i - 1]],
      b = nodes[r.i[i]];
    for (
      let i = Math.floor((Math.min(a[0], b[0]) - 14) / 50);
      i <= Math.floor((Math.max(a[0], b[0]) + 14) / 50);
      i++
    )
      for (
        let j = Math.floor((Math.min(a[1], b[1]) - 14) / 50);
        j <= Math.floor((Math.max(a[1], b[1]) + 14) / 50);
        j++
      ) {
        const k = ck(i, j);
        (RG.get(k) || RG.set(k, []).get(k)).push([a, b, r]);
      }
  }
/** Metres from p to the edge of the nearest street, below 0 when on it. o: a street to leave out. */
const toRoad = (p, o) => {
  let m = 99;
  for (const [a, b, r] of RG.get(ck(Math.floor(p[0] / 50), Math.floor(p[1] / 50))) || [])
    if (r !== o) m = Math.min(m, segD(p, a, b) - r.w / 2);
  return m;
};
const lerp = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
const edgeOf = p =>
  [B[0] - E, B[2] + E, x0 - 39.5, x1 + 39.5].some(v => Math.abs(p[0] - v) < 0.2) ||
  [B[1] - E, B[3] + E, z0 - 39.5, z1 + 39.5].some(v => Math.abs(p[1] - v) < 0.2);
for (const w of W)
  for (const r of w)
    for (let i = 1; i < r.length; i++) {
      const a = r[i - 1],
        b = r[i],
        l = Math.hypot(b[0] - a[0], b[1] - a[1]),
        n = Math.ceil(l / 10);
      // where the water was cut off there is no bank
      if (edgeOf(a) && edgeOf(b)) continue;
      let from = null;
      for (let k = 0; k <= n; k++) {
        const ok = k < n && toRoad(lerp(a, b, (k + 0.5) / n)) > 0.6 && inZone(lerp(a, b, (k + 0.5) / n));
        if (ok && from === null) from = k;
        if (!ok && from !== null) {
          wall.push([lerp(a, b, from / n), lerp(a, b, k / n)]);
          from = null;
        }
      }
    }
for (const r of roads) {
  if (r.c > 4) continue;
  for (let i = 1; i < r.i.length; i++) {
    const a = nodes[r.i[i - 1]],
      b = nodes[r.i[i]],
      l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1,
      n = Math.ceil(l / 6),
      o = r.w / 2 + (r.c >= 4 ? 0.2 : 1.6),
      nx = (-(b[1] - a[1]) / l) * o,
      nz = ((b[0] - a[0]) / l) * o;
    for (let k = 0; k < n; k++)
      for (const s of [-1, 1]) {
        const p = lerp(a, b, k / n),
          q = lerp(a, b, (k + 1) / n),
          m = lerp(p, q, 0.5),
          e = [m[0] + nx * s, m[1] + nz * s];
        if (!wetAny(e) || toRoad(e, r) < 0.5) continue;
        const g = [
          [p[0] + nx * s, p[1] + nz * s],
          [q[0] + nx * s, q[1] + nz * s],
        ];
        wall.push(g);
        par.push(g);
      }
  }
}
{
  // the outline of the zone, long straight pieces in one
  const H = new Map(),
    V = new Map();
  for (const [i, j] of cells) {
    for (const d of [0, 1]) {
      if (!cell.has(ck(i, j + (d ? 1 : -1)))) (H.get(j + d) || H.set(j + d, []).get(j + d)).push(i);
      if (!cell.has(ck(i + (d ? 1 : -1), j))) (V.get(i + d) || V.set(i + d, []).get(i + d)).push(j);
    }
  }
  const runs = (m, f) => {
    for (const [k, a] of m) {
      a.sort((p, q) => p - q);
      for (let i = 0; i < a.length;) {
        let j = i;
        while (j + 1 < a.length && a[j + 1] <= a[j] + 1) j++;
        wall.push(f(k * C, a[i] * C, (a[j] + 1) * C));
        i = j + 1;
      }
    }
  };
  runs(H, (z, a, b) => [
    [a, z],
    [b, z],
  ]);
  runs(V, (x, a, b) => [
    [x, a],
    [x, b],
  ]);
}
// ---- metro entrances: near where they really are, but on free ground
{
  // buildings and streets of both maps
  const BG = new Map(),
    put = r => {
      let a = [1e9, 1e9, -1e9, -1e9];
      for (const p of r)
        a = [Math.min(a[0], p[0]), Math.min(a[1], p[1]), Math.max(a[2], p[0]), Math.max(a[3], p[1])];
      for (let i = Math.floor(a[0] / 50); i <= Math.floor(a[2] / 50); i++)
        for (let j = Math.floor(a[1] / 50); j <= Math.floor(a[3] / 50); j++)
          (BG.get(ck(i, j)) || BG.set(ck(i, j), []).get(ck(i, j))).push(r);
    };
  for (const b of bl) if (!b.dead) put(b.r);
  for (const b of core.bl) {
    const q = b.slice(3);
    for (let i = 2; i < q.length; i++) q[i] += q[i - 2];
    const r = [];
    for (let i = 0; i < q.length; i += 2) r.push([q[i] / 10, q[i + 1] / 10]);
    put(r);
  }
  for (const h of Object.values(core.hist)) {
    const r = [];
    for (let i = 0; i < h.length; i += 2) r.push([h[i] / 10, h[i + 1] / 10]);
    put(r);
  }
  for (const q of core.roads) {
    const r = { w: q[1] / 10, c: q[0] };
    for (let i = 6; i < q.length; i++) {
      const a = nodes[q[i - 1]],
        b = nodes[q[i]];
      for (
        let i = Math.floor((Math.min(a[0], b[0]) - 14) / 50);
        i <= Math.floor((Math.max(a[0], b[0]) + 14) / 50);
        i++
      )
        for (
          let j = Math.floor((Math.min(a[1], b[1]) - 14) / 50);
          j <= Math.floor((Math.max(a[1], b[1]) + 14) / 50);
          j++
        )
          (RG.get(ck(i, j)) || RG.set(ck(i, j), []).get(ck(i, j))).push([a, b, r]);
    }
  }
  const taken = [],
    free = p => {
      if (toRoad(p) < 0.25 || wetAny(p)) return false;
      for (const r of BG.get(ck(Math.floor(p[0] / 50), Math.floor(p[1] / 50))) || []) {
        if (inside(p, r)) return false;
        for (let i = 0, j = r.length - 1; i < r.length; j = i++) if (segD(p, r[i], r[j]) < 0.5) return false;
      }
      return true;
    };
  // corners and middles of a box 2.8 by 6.4 m that is turned by a
  const spot = (x, z, a) => {
    const c = Math.cos(a),
      s = Math.sin(a);
    for (const u of [-3.4, -1.7, 0, 1.7, 3.4, 5])
      for (const v of [-1.5, 0, 1.5]) if (!free([x + c * u + s * v, z - s * u + c * v])) return false;
    return !taken.some(t => Math.hypot(t[0] - x, t[1] - z) < 14);
  };
  const doors = J('metro')
    .filter(e => e.tags?.railway == 'subway_entrance')
    .map(e => ({ p: P(e), n: e.tags.name || '' }));
  for (const l of lines) {
    l.ent = [];
    if (!l.open) continue;
    l.st.forEach((s, si) => {
      const key = s.n.toLowerCase().slice(0, 7),
        own = doors.filter(
          d => Math.hypot(d.p[0] - s.x, d.p[1] - s.z) < 330 && (d.n.toLowerCase().includes(key) || !d.n),
        );
      const want = own.map(d => d.p);
      // without doors on the map: four places round the platform
      const i = Math.round(s.s / 10),
        a = l.p[Math.max(0, i - 5)],
        b = l.p[Math.min(l.p.length - 1, i + 5)],
        d = Math.hypot(b[0] - a[0], b[1] - a[1]),
        hx = (b[0] - a[0]) / d,
        hz = (b[1] - a[1]) / d;
      for (const [u, v] of [
        [60, 16],
        [-60, -16],
        [60, -16],
        [-60, 16],
        [0, 22],
        [0, -22],
      ])
        want.push([s.x + hx * u - hz * v, s.z + hz * u + hx * v]);
      let n = 0;
      for (const w of want) {
        if (n >= 4) break;
        if (l.ent.some(e => e[3] == si && Math.hypot(e[0] - w[0], e[1] - w[1]) < 40)) continue;
        search: for (let r = 0; r < 170; r += 2.5)
          for (let k = 0; k < Math.max(1, r * 1.6); k++) {
            const t = (k / Math.max(1, r * 1.6)) * 6.283,
              x = w[0] + Math.cos(t) * r,
              z = w[1] + Math.sin(t) * r;
            // beside a street, along it, with its mouth open
            let h = null,
              m = 99;
            for (const [a, b, rd] of RG.get(ck(Math.floor(x / 50), Math.floor(z / 50))) || []) {
              if (rd.c > 4) continue;
              const q = segD([x, z], a, b) - rd.w / 2;
              if (q < m) ((m = q), (h = Math.atan2(-(b[1] - a[1]), b[0] - a[0])));
            }
            if (h === null || m > 14 || m < 1.8) continue;
            for (const f of [0, Math.PI])
              if (spot(x, z, h + f)) {
                l.ent.push([+x.toFixed(1), +z.toFixed(1), Math.round(((h + f) * 180) / Math.PI), si]);
                taken.push([x, z]);
                n++;
                break search;
              }
          }
      }
      const far = Math.max(...l.ent.filter(e => e[3] == si).map(e => Math.hypot(e[0] - s.x, e[1] - s.z)));
      if (!n || far > 330) console.warn('check entrances', l.id, s.n, n, Math.round(far));
    });
  }
}
// ---- write
const flat = q => q.map(r => dlt(r.slice(0, -1).flatMap(p => [D(p[0]), D(p[1])]))),
  line = p => dlt(p.flatMap(p => [D(p[0]), D(p[1])]));
const keys = [...new Set([...tiles.keys(), ...roads.map(r => r.t)])].sort(),
  ki = new Map(keys.map((k, i) => [k, i]));
const out = {
  b: B.map(Math.round),
  t: T,
  nodes: dlt(nodes.slice(N0).flatMap(p => [D(p[0]), D(p[1])])),
  names,
  roads: roads.map(r => [r.c, Math.round(r.w * 10), r.n, r.o, ki.get(r.t), ...dlt1(r.i)]),
  tiles: keys.map(k => [...k.split('_').map(Number), tiles.get(k)?.length || 0]),
  land: land.map(flat),
  water: W.map(flat),
  green: green.map(flat),
  pitch: pitch.map(flat),
  tram: tram.map(line),
  rail: rail.map(line),
  elev: elev.filter(e => e.p.length > 1).map(e => [e.w, e.n || '', ...line(e.p)]),
  wall: wall.map(([a, b]) => [D(a[0]), D(a[1]), D(b[0]) - D(a[0]), D(b[1]) - D(a[1])]),
  par: par.map(([a, b]) => [D(a[0]), D(a[1]), D(b[0]) - D(a[0]), D(b[1]) - D(a[1])]),
  metro: lines.map(l => ({
    ...l,
    p: undefined,
    xz: dlt(l.p.flatMap(p => [D(p[0]), D(p[1])])),
    y: l.p.map((p, i) => D(p[2]) - (i ? D(l.p[i - 1][2]) : 0)),
    st: l.st.map(s => ({ n: s.n, bn: s.bn, s: +s.s.toFixed(1) })),
  })),
};
/** Node numbers as steps from the one before: shorter, because neighbours have close numbers. */
function dlt1(a) {
  return a.map((v, i) => (i ? v - a[i - 1] : v));
}
fs.writeFileSync('public/outer.json', JSON.stringify(out));
fs.rmSync('public/outer', { recursive: true, force: true });
fs.mkdirSync('public/outer', { recursive: true });
let bytes = 0;
for (const [k, a] of tiles) {
  const s = JSON.stringify(a);
  bytes += s.length;
  fs.writeFileSync(`public/outer/${k}.json`, s);
}
console.log({
  b: out.b,
  km2: +((cells.length * C * C) / 1e6).toFixed(1),
  nodes: nodes.length - N0,
  roads: roads.length,
  shr,
  buildings: nb,
  dropped: bl.length - nb,
  tiles: keys.length,
  water: W.length,
  green: green.length,
  elev: elev.length,
  wall: wall.length,
  par: par.length,
  entrances: lines.map(l => l.ent.length).join(' '),
  outer: fs.statSync('public/outer.json').size,
  tileBytes: bytes,
  biggest: Math.max(...[...tiles.values()].map(a => JSON.stringify(a).length)),
});
for (const k of ['nodes', 'roads', 'land', 'water', 'green', 'wall', 'metro'])
  console.log(k, JSON.stringify(out[k]).length);
