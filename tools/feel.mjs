// false kerbs on wide roads, spin after a knock, breakers on a second pass, parked cars settling, walls in carriageways
import puppeteer from 'puppeteer-core';
const b = await puppeteer.launch({
  executablePath: process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  headless: 'new',
  args: ['--use-angle=d3d11', '--enable-gpu', '--force_high_performance_gpu', '--mute-audio'],
});
const p = await b.newPage();
p.on('pageerror', e => console.log('PAGE', e.message));
await p.goto('http://localhost:5178/?test&q=low', { waitUntil: 'domcontentloaded' });
await p.waitForFunction(() => window.K?.start, { timeout: 45000 });
console.log(
  JSON.stringify(
    await p.evaluate(() => {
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
      for (const r of M.roads) {
        if (r.c > 1 || r.b) continue;
        const q = r.nd.map(i => [M.nodes[i * 2], M.nodes[i * 2 + 1]]);
        if (!q) continue;
        let u = (C.off = undefined);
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
            const a = C.off;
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
      const k = [...M.brk.values()][20][0];
      let th = [];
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
          }
          if ((C.x - k.x) * k.dx + (C.z - k.z) * k.dz > 8) break;
        }
      }
      o.breakerThumpsAt = th;
      C.hy = 0.08;
      C.pitch = -0.06;
      C.roll = 0.05;
      C.vf = C.vl = 0;
      const was = g.p.car;
      if (was) g.p.leave();
      for (let i = 0; i < 240; i++) g.update(1 / 60);
      o.parked = [C.hy, C.pitch, C.roll].map(v => +v.toFixed(4));
      return o;
    }),
  ),
);
await b.close();
