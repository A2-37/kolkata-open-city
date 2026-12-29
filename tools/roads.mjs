// node tools/roads.mjs : lists every spot where a wall stands in a drivable road
import puppeteer from 'puppeteer-core';
const b = await puppeteer.launch({
  executablePath: process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  headless: 'new',
  args: ['--use-angle=d3d11', '--force_high_performance_gpu'],
  defaultViewport: { width: 320, height: 180 },
  protocolTimeout: 90000,
});
const p = await b.newPage();
await p.goto('http://localhost:5178/?test&q=low');
await p.waitForFunction('window.K&&document.body.classList.contains("ready")', { timeout: 60000 });
console.log(
  await p.evaluate(() => {
    const G = K.geo,
      M = G.M,
      N = M.nodes,
      by = {},
      seen = new Set();
    let len = 0,
      bad = 0,
      flag = 0;
    for (const L of M.adj)
      for (const E of L) {
        const k = Math.min(E.a, E.b) + '_' + Math.max(E.a, E.b);
        if (seen.has(k) || E.r.c > 2 || E.r.w < 5.8) continue;
        seen.add(k);
        const ax = N[E.a * 2],
          az = N[E.a * 2 + 1],
          dx = (N[E.b * 2] - ax) / E.l,
          dz = (N[E.b * 2 + 1] - az) / E.l;
        for (let s = 0; s < E.l; s += 2) {
          len += 2;
          const q = { x: ax + dx * s, z: az + dz * s };
          if (G.collide(q, 1.3)) {
            bad++;
            if (E.blk) flag++;
            const n = (E.r.n || '?') + ' c' + E.r.c + ' w' + E.r.w;
            (by[n] = by[n] || []).push([Math.round(ax + dx * s), Math.round(az + dz * s)]);
          }
        }
      }
    const rt = G.route(1066, -3890, 1402, -1093),
      on = [];
    for (let i = 0; i < rt.length - 1; i++) {
      const [a, c] = [rt[i], rt[i + 1]],
        l = Math.hypot(c[0] - a[0], c[1] - a[1]);
      for (let d = 0; d < l; d += 2) {
        const q = { x: a[0] + ((c[0] - a[0]) * d) / l, z: a[1] + ((c[1] - a[1]) * d) / l };
        const o = [q.x | 0, q.z | 0];
        if (G.collide(q, 1.3)) on.push(o.join());
      }
    }
    return JSON.stringify({
      km: len / 1000,
      bad,
      flag,
      m4: on,
      m4near: rt.filter(p => p[1] > -2420 && p[1] < -2250).map(p => p.map(Math.round)),
      by: Object.entries(by)
        .sort((a, b) => b[1].length - a[1].length)
        .slice(0, 30)
        .map(([n, v]) => [n, v.length, v[0]]),
    });
  }),
);
await b.close();
