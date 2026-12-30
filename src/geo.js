// The map. Loads city.json (made from OpenStreetMap by tools/build-data.mjs) and answers questions
// about it: which road is near, what is solid, how to get from A to B.
// Main exports: M (the loaded map), loadMap, loadOuter (the rest of the city), addBuildings, nearRoad, onRoad, collide, ray, route, fromLL, toLL.
//
// Directions: x grows to the east, z grows to the SOUTH, y is up. Everything here is in metres.
// city.json stores decimetres, so loadMap divides by 10.
// Short names:
//   M.b     map edges [x0, z0, x1, z1]        M.o    [lat0, lon0, metres per degree lon, per degree lat]
//   M.bl    buildings { f floors, s style, n name index, p outline, c centre, r radius, h height }
//   M.roads { c class, w width, n name, o one-way (1, -1 or 0), b on Howrah Bridge, nd node numbers }
//   class   0 main road, 1 secondary, 2 tertiary, 3 small street, 4 lane or footway, 5 service road
//   M.nodes street corners as x, z, x, z ...  M.adj  for each node, the edges you may drive out along
//   edge    { a from node, b to node, r road, l length, blk 1 if something solid stands in it }
//   M.rg, M.wg, M.bg  grids for finding roads, walls and buildings quickly
//   M.tiles the 1 km squares of the outer city { i, j, x, z middle, n buildings, roads, green }, see src/outer.js
//   M.zone  edges of the whole city once loadOuter has run, M.metro its metro lines, M.par parapets of bridges
//   ring    a closed outline as a flat list: x, z, x, z ...
/** The loaded map. Empty until loadMap has finished. See the list at the top of this file. */
export const M = {};
/**
 * Undoes the packing in city.json, where each point is stored as the step from the one before.
 * Changes the array and returns it.
 */
const undl = a => {
  for (let i = 2; i < a.length; i++) a[i] += a[i - 2];
  return a;
};
/** A repeatable "random" number from 0 to 1. The same a and b always give the same answer. */
export const hash = (a, b = 0) => {
  const s = Math.sin(a * 127.1 + b * 311.7) * 43758.5453;
  return s - Math.floor(s);
};
/** Is the point x, z inside the ring r? */
export const inside = (x, z, r) => {
  let c = false;
  for (let i = 0, j = r.length - 2; i < r.length; j = i, i += 2)
    if (r[i + 1] > z != r[j + 1] > z && x < ((r[j] - r[i]) * (z - r[i + 1])) / (r[j + 1] - r[i + 1]) + r[i])
      c = !c;
  return c;
};
/** Sorts things into square cells, so a search only looks at the cells nearby. */
class Grid {
  /** s is the cell size in metres. */
  constructor(s) {
    this.s = s;
    this.m = new Map();
  }
  /** One number that stands for the cell in column i, row j. */
  k(i, j) {
    return (i + 2000) * 5000 + j + 2000;
  }
  /** Files v under every cell touched by the box from x0, z0 to x1, z1. */
  add(x0, z0, x1, z1, v) {
    const s = this.s;
    for (let i = Math.floor(Math.min(x0, x1) / s); i <= Math.floor(Math.max(x0, x1) / s); i++)
      for (let j = Math.floor(Math.min(z0, z1) / s); j <= Math.floor(Math.max(z0, z1) / s); j++) {
        const k = this.k(i, j);
        const a = this.m.get(k);
        a ? a.push(v) : this.m.set(k, [v]);
      }
  }
  /**
   * Everything filed in the cells within r metres of x, z. The list is reused if you pass out, and can
   * hold the same thing twice. It is a rough answer: check the real distance yourself.
   */
  near(x, z, r, out = []) {
    const s = this.s;
    out.length = 0;
    for (let i = Math.floor((x - r) / s); i <= Math.floor((x + r) / s); i++)
      for (let j = Math.floor((z - r) / s); j <= Math.floor((z + r) / s); j++) {
        const a = this.m.get(this.k(i, j));
        if (a) for (const v of a) out.push(v);
      }
    return out;
  }
}
/**
 * Howrah Bridge: a and b are its two ends [x, z], w its width in metres.
 * The block below adds len (metres), d (direction from a to b) and c (the middle).
 */
export const BR = { a: [-177, -2204], b: [-653, -2330], w: 24 };
{
  const dx = BR.b[0] - BR.a[0],
    dz = BR.b[1] - BR.a[1];
  BR.len = Math.hypot(dx, dz);
  BR.d = [dx / BR.len, dz / BR.len];
  BR.c = [(BR.a[0] + BR.b[0]) / 2, (BR.a[1] + BR.b[1]) / 2];
}
/** Is x, z on Howrah Bridge? Allows 60 m past each end, and m extra metres at each side. */
export const onBridge = (x, z, m = 0) => {
  const px = x - BR.a[0],
    pz = z - BR.a[1],
    // s runs along the bridge, t across it
    s = px * BR.d[0] + pz * BR.d[1],
    t = px * -BR.d[1] + pz * BR.d[0];
  return s > -60 && s < BR.len + 60 && Math.abs(t) < BR.w / 2 + m;
};
/**
 * Fetches city.json, unpacks it into M and builds the search grids.
 * Returns M. Must finish before anything else here is used.
 */
export async function loadMap(url = 'city.json') {
  const c = await (await fetch(url)).json();
  const n = undl(c.nodes);
  M.nodes = new Float32Array(n.length);
  for (let i = 0; i < n.length; i++) M.nodes[i] = n[i] / 10;
  M.b = c.b;
  M.zone = c.b;
  M.hist = c.hist && Object.fromEntries(Object.entries(c.hist).map(([k, a]) => [k, a.map(v => v / 10)]));
  M.o = c.o;
  M.names = c.names;
  // dm: decimetres to metres
  const dm = r => Float32Array.from(r, v => v / 10);
  const polys = a => a.map(p => p.map(dm));
  M.land = polys(c.land);
  M.water = polys(c.water);
  M.green = polys(c.green);
  M.pitch = polys(c.pitch);
  M.tram = c.tram.map(dm);
  M.rail = c.rail.map(dm);
  M.elev = c.elev.map(e => ({ w: e[0], n: e[1], p: dm(e.slice(2)) }));
  M.places = c.places.map(p => ({ x: p[0] / 10, z: p[1] / 10, k: p[2], n: p[3] }));
  // ---- buildings and roads
  M.bl = c.bl.map((b, i) => ({ f: b[0], s: b[1], n: b[2], p: dm(undl(b.slice(3))), i }));
  M.roads = c.roads.map((r, i) => ({
    i,
    c: r[0],
    w: r[4] ? 21 : r[1] / 10,
    n: M.names[r[2]],
    o: r[3],
    b: r[4],
    nd: r.slice(5),
  }));
  // ---- street graph: M.adj holds one edge for each direction you may drive
  const N = n.length / 2;
  M.adj = Array.from({ length: N }, () => []);
  M.deg = new Uint8Array(N);
  M.rg = new Grid(30);
  for (const r of M.roads) addRoad(r);
  // ---- walls: every solid line that people, cars and the camera stop at
  M.wg = new Grid(16);
  M.bg = new Grid(40);
  /** Adds a solid line from ax, az to bx, bz. Landmarks use it too, as M.wall. */
  const wall = (ax, az, bx, bz) => {
    const w = { ax, az, bx, bz };
    M.wg.add(ax, az, bx, bz, w);
    return w;
  };
  M.wall = wall;
  M.bl.forEach(addWalls);
  // river banks and ponds, in short pieces so that the bridge can be left open
  for (const w of M.water)
    for (const r of w)
      for (let i = 0, j = r.length - 2; i < r.length; j = i, i += 2) {
        if (cutEdge(r[i], r[i + 1], r[j], r[j + 1])) continue;
        const l = Math.hypot(r[i] - r[j], r[i + 1] - r[j + 1]),
          n = Math.ceil(l / 12);
        for (let k = 0; k < n; k++) {
          const ax = r[j] + ((r[i] - r[j]) * k) / n,
            az = r[j + 1] + ((r[i + 1] - r[j + 1]) * k) / n,
            bx = r[j] + ((r[i] - r[j]) * (k + 1)) / n,
            bz = r[j + 1] + ((r[i + 1] - r[j + 1]) * (k + 1)) / n;
          if (!onBridge((ax + bx) / 2, (az + bz) / 2, 1)) wall(ax, az, bx, bz).wet = 1;
        }
      }
  // the two sides of the bridge
  {
    const o = BR.w / 2,
      px = -BR.d[1] * o,
      pz = BR.d[0] * o;
    for (const s of [-1, 1]) wall(BR.a[0] + px * s, BR.a[1] + pz * s, BR.b[0] + px * s, BR.b[1] + pz * s);
  }
  // the edge of the map
  const [x0, z0, x1, z1] = M.b;
  for (const w of [wall(x0, z0, x1, z0), wall(x1, z0, x1, z1), wall(x1, z1, x0, z1), wall(x0, z1, x0, z0)])
    w.edge = 1;
  return M;
}
/** Water is cut off 40 m outside the first map. Is this side of an outline such a cut? Then it is no bank. */
export const cutEdge = (ax, az, bx, bz) => {
  const [x0, z0, x1, z1] = M.b,
    on = (a, b, v) => Math.abs(a - v) < 1.2 && Math.abs(b - v) < 1.2;
  return on(ax, bx, x0 - 40) || on(ax, bx, x1 + 40) || on(az, bz, z0 - 40) || on(az, bz, z1 + 40);
};
/** Puts road r into the street graph and the road grid. */
function addRoad(r) {
  for (let i = 1; i < r.nd.length; i++) {
    const a = r.nd[i - 1],
      b = r.nd[i],
      ax = M.nodes[a * 2],
      az = M.nodes[a * 2 + 1],
      bx = M.nodes[b * 2],
      bz = M.nodes[b * 2 + 1],
      l = Math.hypot(bx - ax, bz - az);
    // skip segments too short to have a direction
    if (l < 0.05) continue;
    if (r.o >= 0) M.adj[a].push({ a, b, r, l });
    if (r.o <= 0) M.adj[b].push({ a: b, b: a, r, l });
    M.deg[a]++;
    M.deg[b]++;
    M.rg.add(ax, az, bx, bz, { ax, az, bx, bz, a, b, r, l });
  }
}
/** Makes building b solid and works out its centre c, radius r and height h. */
function addWalls(b) {
  const p = b.p;
  let x0 = 1e9,
    z0 = 1e9,
    x1 = -1e9,
    z1 = -1e9;
  for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2) {
    M.wall(p[j], p[j + 1], p[i], p[i + 1]);
    x0 = Math.min(x0, p[i]);
    x1 = Math.max(x1, p[i]);
    z0 = Math.min(z0, p[i + 1]);
    z1 = Math.max(z1, p[i + 1]);
  }
  // A floor is 3.3 m, plus a parapet
  b.c = [(x0 + x1) / 2, (z0 + z1) / 2];
  b.r = Math.hypot(x1 - x0, z1 - z0) / 2;
  b.h = b.f * 3.3 + 0.9;
  M.bg.add(x0, z0, x1, z1, b);
}
/**
 * The rest of the city: streets, water, walls and the metro lines, but not the buildings, which addBuildings
 * brings in tile by tile. Joins it all on to M and opens the edge of the first map. Run it after loadMap.
 * Made by tools/build-outer.mjs. Returns what is needed to draw the ground: { land, water, green, pitch, tram, rail }.
 */
export async function loadOuter(url = 'outer.json', tries = 1) {
  let c;
  while (!c)
    try {
      c = await (await fetch(url)).json();
    } catch (e) {
      // a phone may lose its connection for a moment: try again in 5 seconds
      if (--tries < 1) throw e;
      await new Promise(r => setTimeout(r, 5000));
    }
  const dm = r => Float32Array.from(undl(r), v => v / 10),
    polys = a => a.map(p => p.map(dm));
  // ---- nodes and roads carry on counting where the first map stopped
  const n0 = (M.n0 = M.nodes.length),
    n = dm(c.nodes),
    N = new Float32Array(n0 + n.length);
  N.set(M.nodes);
  N.set(n, n0);
  M.nodes = N;
  for (let i = n.length / 2; i--;) M.adj.push([]);
  const deg = new Uint8Array(N.length / 2);
  deg.set(M.deg);
  M.deg = deg;
  M.back = null;
  M.names = M.names.concat(c.names);
  M.tiles = c.tiles.map(([i, j, n]) => ({
    i,
    j,
    n,
    x: (i + 0.5) * c.t,
    z: (j + 0.5) * c.t,
    roads: [],
    green: [],
  }));
  M.tileSize = c.t;
  const old = [];
  for (const q of c.roads) {
    const nd = q.slice(5);
    for (let i = 1; i < nd.length; i++) nd[i] += nd[i - 1];
    const r = { i: M.roads.length, c: q[0], w: q[1] / 10, n: M.names[q[2]], o: q[3], b: 0, nd };
    M.roads.push(r);
    M.tiles[q[4]].roads.push(r);
    addRoad(r);
    if (nd.some(k => k * 2 < n0)) old.push(r);
  }
  // ---- open the edge of the first map, and its river banks where a new street crosses them
  const drop = new Set();
  for (const a of M.wg.m.values()) for (const w of a) if (w.edge) drop.add(w);
  for (const r of old)
    for (let i = 1; i < r.nd.length; i++) {
      const [ax, az, bx, bz] = [r.nd[i - 1], r.nd[i]].flatMap(k => [N[k * 2], N[k * 2 + 1]]),
        l = Math.hypot(bx - ax, bz - az);
      for (let s = 0; s <= l; s += 2)
        for (const w of M.wg.near(ax + ((bx - ax) * s) / l, az + ((bz - az) * s) / l, 8, []))
          if (w.wet && segDist((w.ax + w.bx) / 2, (w.az + w.bz) / 2, ax, az, bx, bz) < r.w / 2 + 4)
            drop.add(w);
    }
  for (const [k, a] of M.wg.m)
    if (a.some(w => drop.has(w)))
      M.wg.m.set(
        k,
        a.filter(w => !drop.has(w)),
      );
  for (const w of c.wall) M.wall(w[0] / 10, w[1] / 10, (w[0] + w[2]) / 10, (w[1] + w[3]) / 10);
  // the walls that are gone no longer block a street
  const blk = new Set();
  for (const E of M.adj.flat())
    if (E.blk) {
      E.blk = 0;
      blk.add(E.a);
    }
  markBlocked([...blk]);
  M.par = c.par.map(w => [w[0] / 10, w[1] / 10, (w[0] + w[2]) / 10, (w[1] + w[3]) / 10]);
  M.elev2 = c.elev.map(e => ({ w: e[0], n: e[1], p: dm(e.slice(2)) }));
  const o = { roads: [], bl: [] };
  for (const k of ['land', 'water', 'green', 'pitch']) o[k] = polys(c[k]);
  for (const k of ['tram', 'rail']) o[k] = c[k].map(dm);
  M.water = M.water.concat(o.water);
  // parks belong to the tile of their first corner, which plants their trees
  for (const g of o.green) {
    const t = tileAt(g[0][0], g[0][1]);
    if (t) t.green.push(g);
  }
  M.metro = c.metro.map(l => {
    const xz = dm(l.xz),
      y = l.y;
    for (let i = 1; i < y.length; i++) y[i] += y[i - 1];
    // the place of each station, which is given in metres from the start of the line; points are 10 m apart
    const st = l.st.map(s => {
      const i = Math.min(y.length - 2, Math.floor(s.s / 10)),
        f = s.s / 10 - i,
        at = k => xz[i * 2 + k] + (xz[i * 2 + 2 + k] - xz[i * 2 + k]) * f;
      return { ...s, x: at(0), z: at(1) };
    });
    return { ...l, xz, st, y: Float32Array.from(y, v => v / 10) };
  });
  M.zone = c.b;
  return o;
}
/** The tile of the outer city that x, z lies in, if there is one. */
export const tileAt = (x, z) => {
  const i = Math.floor(x / M.tileSize),
    j = Math.floor(z / M.tileSize);
  return M.tiles?.find(t => t.i == i && t.j == j);
};
/** Adds the buildings of a tile, as they come out of its file, to the map. Returns them. */
export function addBuildings(list) {
  return list.map(q => {
    const b = {
      f: q[0],
      s: q[1],
      n: q[2],
      p: Float32Array.from(undl(q.slice(3)), v => v / 10),
      i: M.bl.length,
    };
    M.bl.push(b);
    addWalls(b);
    return b;
  });
}
/** Metres from x, z to the line from ax, az to bx, bz. */
export const segDist = (x, z, ax, az, bx, bz) => {
  const dx = bx - ax,
    dz = bz - az,
    t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)));
  return Math.hypot(x - ax - dx * t, z - az - dz * t);
};
/** Is x, z in the river or a pond? Islands do not count as water. */
export const inWater = (x, z) =>
  M.water.some(w => {
    if (!w.box) {
      const b = (w.box = [1e9, 1e9, -1e9, -1e9]);
      for (let i = 0; i < w[0].length; i += 2) {
        b[0] = Math.min(b[0], w[0][i]);
        b[1] = Math.min(b[1], w[0][i + 1]);
        b[2] = Math.max(b[2], w[0][i]);
        b[3] = Math.max(b[3], w[0][i + 1]);
      }
    }
    if (x < w.box[0] || x > w.box[2] || z < w.box[1] || z > w.box[3]) return false;
    return inside(x, z, w[0]) && !w.slice(1).some(h => inside(x, z, h));
  });
const tmp = [];
/**
 * The road closest to x, z. Looks further and further out until it finds one.
 * maxC: the smallest road allowed, as a class number (3 leaves out lanes and service roads).
 * rad: how far to look first, in metres.
 * Returns { d distance, x, z the point on its centre line, t 0..1 along the segment, s segment, r road,
 * hx, hz direction of the segment }, or null.
 */
export function nearRoad(x, z, maxC = 5, rad = 45) {
  let best = null,
    bd = 1e9;
  for (const s of M.rg.near(x, z, rad, tmp)) {
    if (s.r.c > maxC) continue;
    const dx = s.bx - s.ax,
      dz = s.bz - s.az;
    let t = ((x - s.ax) * dx + (z - s.az) * dz) / (dx * dx + dz * dz);
    t = Math.max(0, Math.min(1, t));
    const px = s.ax + dx * t,
      pz = s.az + dz * t,
      d = Math.hypot(x - px, z - pz);
    if (d < bd) {
      bd = d;
      best = { d, x: px, z: pz, t, s, r: s.r, hx: dx / s.l, hz: dz / s.l };
    }
  }
  return best || (rad < 400 ? nearRoad(x, z, maxC, rad * 2.5) : null);
}
/**
 * Is x, z on the tarmac of any road other than r? Pass null for r to count every road.
 * m adds a margin in metres.
 */
export function onRoad(x, z, r, m = 0) {
  for (const s of M.rg.near(x, z, 12, tmp)) {
    if (s.r === r) continue;
    const dx = s.bx - s.ax,
      dz = s.bz - s.az;
    let t = ((x - s.ax) * dx + (z - s.az) * dz) / (dx * dx + dz * dz);
    t = Math.max(0, Math.min(1, t));
    if (Math.hypot(x - s.ax - dx * t, z - s.az - dz * t) < s.r.w / 2 + m) return true;
  }
  return false;
}
const wl = [];
/**
 * Pushes a circle out of the walls. p is { x, z } and is changed; rad is its radius in metres.
 * Returns the direction it was pushed as [x, z], or null if it touched nothing.
 */
export function collide(p, rad) {
  let nx = 0,
    nz = 0,
    hit = false;
  // twice, because leaving one wall can push into another
  for (let it = 0; it < 2; it++)
    for (const s of M.wg.near(p.x, p.z, rad, wl)) {
      const dx = s.bx - s.ax,
        dz = s.bz - s.az,
        L = dx * dx + dz * dz;
      if (L < 1e-6) continue;
      let t = ((p.x - s.ax) * dx + (p.z - s.az) * dz) / L;
      t = Math.max(0, Math.min(1, t));
      const ex = p.x - s.ax - dx * t,
        ez = p.z - s.az - dz * t,
        d = Math.hypot(ex, ez);
      if (d < rad && d > 1e-5) {
        const k = (rad - d) / d;
        p.x += ex * k;
        p.z += ez * k;
        nx += ex / d;
        nz += ez / d;
        hit = true;
      }
    }
  if (!hit) return null;
  const l = Math.hypot(nx, nz) || 1;
  return [nx / l, nz / l];
}
/**
 * Distance in metres to the first wall from x, z in the direction dx, dz (length 1), up to max.
 * The camera uses it to stay out of buildings.
 */
export function ray(x, z, dx, dz, max) {
  let best = max;
  const n = Math.ceil(max / 8);
  const seen = new Set();
  for (let i = 0; i <= n; i++)
    for (const s of M.wg.near(x + dx * i * 8, z + dz * i * 8, 5, wl)) {
      if (seen.has(s)) continue;
      seen.add(s);
      const ex = s.bx - s.ax,
        ez = s.bz - s.az,
        // where two lines cross: t along the ray, u along the wall
        den = dx * ez - dz * ex;
      if (Math.abs(den) < 1e-6) continue;
      const t = ((s.ax - x) * ez - (s.az - z) * ex) / den,
        u = ((s.ax - x) * dz - (s.az - z) * dx) / den;
      if (t > 0 && t < best && u >= 0 && u <= 1) best = t;
    }
  return best;
}
/**
 * Walks along every street and sets blk on edges that something solid stands in, so that routes and
 * traffic go round. Run it after the landmarks have added their walls. nodes: only the streets that leave these.
 * Returns how many were marked.
 */
export function markBlocked(nodes) {
  const N = M.nodes;
  let n = 0;
  for (const L of nodes ? nodes.map(i => M.adj[i]) : M.adj)
    for (const E of L) {
      if (E.r.c > 3 || E.r.b) continue;
      const ax = N[E.a * 2],
        az = N[E.a * 2 + 1],
        dx = (N[E.b * 2] - ax) / E.l,
        dz = (N[E.b * 2 + 1] - az) / E.l;
      for (let s = 0; s <= E.l; s += 2)
        if (collide({ x: ax + dx * s, z: az + dz * s }, 1.15)) {
          E.blk = 1;
          n++;
          break;
        }
    }
  return n;
}
/**
 * Finds a way through the streets from x0, z0 to x1, z1, using the A* search.
 * any: may go the wrong way down one-way streets. It is tried by itself when there is no legal way.
 * Returns a list of points [[x, z], ...], or an empty list if there is no way at all.
 */
export function route(x0, z0, x1, z1, any = false) {
  const s = nearRoad(x0, z0, 4),
    e = nearRoad(x1, z1, 4);
  if (!s || !e) return [];
  const N = M.nodes,
    // G and H are the two ends of the street we are going to
    G = e.s.a,
    H = e.s.b,
    gx = N[G * 2],
    gz = N[G * 2 + 1],
    g = new Map(),
    from = new Map(),
    heap = [];
  // ---- a small heap: push adds [score, node], pop takes the lowest score
  const push = (f, n) => {
    let i = heap.push([f, n]) - 1;
    while (i) {
      const p = (i - 1) >> 1;
      if (heap[p][0] <= heap[i][0]) break;
      [heap[p], heap[i]] = [heap[i], heap[p]];
      i = p;
    }
  };
  const pop = () => {
    const t = heap[0],
      l = heap.pop();
    if (heap.length) {
      heap[0] = l;
      let i = 0;
      for (;;) {
        let a = 2 * i + 1;
        if (a >= heap.length) break;
        if (a + 1 < heap.length && heap[a + 1][0] < heap[a][0]) a++;
        if (heap[i][0] <= heap[a][0]) break;
        [heap[a], heap[i]] = [heap[i], heap[a]];
        i = a;
      }
    }
    return t;
  };
  // a guess of what is left: the straight line
  const h = n => Math.hypot(N[n * 2] - gx, N[n * 2 + 1] - gz);
  for (const n of [s.s.a, s.s.b]) {
    const d = Math.hypot(N[n * 2] - s.x, N[n * 2 + 1] - s.z);
    g.set(n, d);
    push(d + h(n), n);
  }
  // smaller roads, narrow streets and blocked edges cost more, so routes prefer the big ones
  const C = [1, 1.03, 1.1, 1.4, 2.2, 3.4],
    cost = E => E.l * C[E.r.c] * (E.r.w < 5 ? 1.9 : 1) * (E.blk ? 14 : 1);
  // ---- the search
  let end = -1;
  const done = new Set();
  while (heap.length) {
    const [, n] = pop();
    if (done.has(n)) continue;
    done.add(n);
    if (n === G || n === H) {
      end = n;
      break;
    }
    const gn = g.get(n);
    const list = M.adj[n];
    for (const E of list) {
      const d = gn + cost(E);
      if (d < (g.get(E.b) ?? 1e9)) {
        g.set(E.b, d);
        from.set(E.b, n);
        push(d + h(E.b), E.b);
      }
    }
    if (any)
      for (const o of M.back?.[n] || []) {
        const d = gn + cost(o) * 1.6;
        if (d < (g.get(o.a) ?? 1e9)) {
          g.set(o.a, d);
          from.set(o.a, n);
          push(d + h(o.a), o.a);
        }
      }
  }
  // ---- no legal way: build the list of reversed edges once, then try again
  if (end < 0) {
    if (any) return [];
    if (!M.back) {
      M.back = M.nodes ? Array.from({ length: M.nodes.length / 2 }, () => []) : [];
      for (const l of M.adj) for (const E of l) M.back[E.b].push(E);
    }
    return route(x0, z0, x1, z1, true);
  }
  // ---- walk back from the end to the start
  const out = [[e.x, e.z]];
  for (let n = end; n !== undefined; n = from.get(n)) out.push([N[n * 2], N[n * 2 + 1]]);
  out.push([s.x, s.z]);
  return out.reverse();
}
/** Metres on the map to [latitude, longitude]. */
export const toLL = (x, z) => [M.o[0] - z / M.o[3], M.o[1] + x / M.o[2]];
/** Latitude and longitude to [x, z] in metres on the map. */
export const fromLL = (la, lo) => [(lo - M.o[1]) * M.o[2], -(la - M.o[0]) * M.o[3]];
