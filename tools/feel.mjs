// node tools/feel.mjs : no false kerbs on wide roads, speed breakers thump in the right place, parked cars settle
//
// Part of npm test. In the page: C = the taxi, put() places it, n = kerb kicks counted, km = road driven,
// k = one speed breaker, th = where along the road the car thumped, in metres from the breaker.
// Short names of the car (vf forward speed, hy, pitch, roll and so on) are explained in src/player.js.
import { launch, serve, openGame } from './browser.mjs';
const stop = await serve();
const b = await launch({ defaultViewport: { width: 320, height: 180 } });
const p = await openGame(b);
const r = await p.evaluate(() => {
  const g = K.g,
    M = K.geo.M,
    o = {};
  (g.start || K.start).call(g.start ? g : K);
  const C = g.taxi || g.cars[0];
  const put = (x, z, h, v) => {
    C.x = x;
    C.z = z;
    C.h = h;
    C.vf = v;
    C.vl = C.yr = C.st = C.hy = C.hv = C.roll = C.rv = C.pitch = C.pv = 0;
    C.off = undefined;
    C.lb = null;
  };
  let km = 0,
    n = 0;
  const real = C.kick;
  C.kick = () => {
    n++;
  };
  // ---- drive the main roads in the left lane; the car must not feel a kerb there. M.brk is off, so breakers do not count.
  for (const r of M.roads) {
    if (r.c > 1 || r.b) continue;
    const q = r.nd.map(i => [M.nodes[i * 2], M.nodes[i * 2 + 1]]);
    if (!q) continue;
    C.off = undefined;
    for (let i = 1; i < q.length; i++) {
      const [ax, az] = q[i - 1],
        [bx, bz] = q[i],
        l = Math.hypot(bx - ax, bz - az),
        dx = (bx - ax) / l,
        dz = (bz - az) / l;
      for (let s = 0; s < l; s += 1) {
        C.x = ax + dx * s + dz * r.w * 0.24;
        C.z = az + dz * s - dx * r.w * 0.24;
        C.vf = 0;
        C.vf = 10;
        C.lb = null;
        const B = M.brk;
        M.brk = null;
        C.feel(1 / 60);
        M.brk = B;
      }
      km += l / 1000;
    }
  }
  C.kick = real;
  o.kerbsPerKm = km ? +(n / km).toFixed(2) : 'no points: ' + Object.keys(M.roads[0]);
  // ---- cross one speed breaker twice; the second time with a stale memory of having touched it
  const k = [...M.brk.values()][20][0];
  let th = [];
  const passes = [0, 0];
  for (let pass = 0; pass < 2; pass++) {
    put(k.x - k.dx * 30, k.z - k.dz * 30, Math.atan2(-k.dz, k.dx), 9);
    if (pass) C.lb = { b: k, F: 5, R: 3 };
    for (let i = 0; i < 400; i++) {
      C.vf = 9;
      C.h = Math.atan2(-k.dz, k.dx);
      C.step(1 / 60, 0.1, 0, 0);
      if (C.thump > 1) {
        const u = (C.x - k.x) * k.dx + (C.z - k.z) * k.dz;
        th.push(+u.toFixed(1));
        passes[pass]++;
      }
      if ((C.x - k.x) * k.dx + (C.z - k.z) * k.dz > 8) break;
    }
  }
  o.breakerThumpsAt = th;
  o.thumpsPerPass = passes;
  // ---- let go of a tilted car and see it settle
  C.hy = 0.08;
  C.pitch = -0.06;
  C.roll = 0.05;
  C.vf = C.vl = 0;
  const was = g.p.car;
  if (was) g.p.leave();
  for (let i = 0; i < 240; i++) g.update(1 / 60);
  o.parked = [C.hy, C.pitch, C.roll].map(v => +v.toFixed(4));
  // hit the parked taxi with another car, then use the taxi beside that car
  try {
    const r = K.geo.nearRoad(-100, 900, 1);
    put(r.x, r.z, 0, 0);
    const other = new C.constructor(K.scene, 'car', r.x - 3.5, r.z, 0);
    g.cars.push(other);
    g.p.enter(other);
    other.vf = 9;
    const x = C.x;
    for (let i = 0; i < 90; i++) g.update(1 / 60);
    o.shoved = +(C.x - x).toFixed(2);
    g.p.leave();
    g.p.enter(C);
    for (let i = 0; i < 30; i++) g.update(1 / 60);
    o.afterKnock = 'fine';
  } catch (e) {
    o.afterKnock = e.message;
  }
  return o;
});
const checks = {
  'no kerbs in the middle of wide roads': r.kerbsPerKm < 0.05,
  'the speed breaker is felt on both passes': r.thumpsPerPass.every(n => n >= 2),
  'it is felt at the breaker': r.breakerThumpsAt.every(u => Math.abs(u) < 4),
  'a parked car settles level': r.parked.every(v => Math.abs(v) < 0.005),
  'a parked car is pushed when hit': r.shoved > 0.3,
  'a car that was hit can still be driven': r.afterKnock == 'fine',
  'no errors on the page': !p.errors.length,
};
for (const [name, ok] of Object.entries(checks)) console.log(`${ok ? 'pass' : 'FAIL'}  ${name}`);
console.log(JSON.stringify(r));
await b.close();
await stop();
process.exit(Object.values(checks).every(Boolean) ? 0 : 1);
