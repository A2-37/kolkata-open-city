// What tools/build-data.mjs and tools/build-outer.mjs share: the origin of the map, polygon helpers, and the rules
// that turn OpenStreetMap roads and buildings into ours. Works in metres, x east and z south of LAT0, LON0.
//
// Short names: P = longitude and latitude to metres, D = metres to decimetres, DW = usual width of each kind
// of road, CL = its class, 0 the largest.
export const LAT0 = 22.5646,
  LON0 = 88.351,
  MX = 111320 * Math.cos((LAT0 * Math.PI) / 180),
  MZ = 110750;
// lat and lon to [x, z] in metres
export const P = g => [(g.lon - LON0) * MX, -(g.lat - LAT0) * MZ],
  D = v => Math.round(v * 10);
/** Area of a ring in m2. The sign tells which way round it is listed. */
export const area = r => {
  let a = 0;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) a += (r[j][0] - r[i][0]) * (r[j][1] + r[i][1]);
  return a / 2;
};
export const inside = (p, r) => {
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
export function rings(ms) {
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
export const polys = e =>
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
export const simp = (r, e) => {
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
/** Metres from point p to the nearest side of ring r. */
export const edge = (p, r) => {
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
export const DW = {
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
export const CL = {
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
/** Points along road rd, at most st metres apart. nodes: list of [x, z]. */
export const samp = function* (rd, st, nodes) {
  for (let i = 1; i < rd.i.length; i++) {
    const a = nodes[rd.i[i - 1]],
      b = nodes[rd.i[i]],
      n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / st));
    for (let k = 0; k < n; k++) yield [a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n];
  }
  yield nodes[rd.i.at(-1)];
};
/** Metres from point p to the segment a, b. */
export const segD = (p, a, b) => {
  const dx = b[0] - a[0],
    dz = b[1] - a[1],
    l = dx * dx + dz * dz;
  let t = l ? ((p[0] - a[0]) * dx + (p[1] - a[1]) * dz) / l : 0;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(p[0] - a[0] - dx * t, p[1] - a[1] - dz * t);
};
/**
 * Fits roads and buildings together: buildings that stand in a road get dead = 1, and roads that are wider
 * than the gap between the buildings beside them are made narrower. Returns how many roads were narrowed.
 */
export function settle(roads, nodes, bl) {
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
  /** Numbers of the buildings in the squares around p. */
  const near = p => {
    const s = new Set();
    for (let x = -1; x < 2; x++)
      for (let z = -1; z < 2; z++)
        (bg.get((Math.floor(p[0] / G) + x) * 100003 + Math.floor(p[1] / G) + z) || []).forEach(i => s.add(i));
    return s;
  };
  // ---- buildings that stand in a road are dropped
  for (const r of roads)
    if (r.c <= 4)
      for (const p of samp(r, 3, nodes))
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
    for (const p of samp(r, 5, nodes)) {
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
  return shr;
}
// first point as it is, then only differences
export const dlt = a => {
  const o = [a[0], a[1]];
  for (let i = 2; i < a.length; i++) o.push(a[i] - a[i - 2]);
  return o;
};
