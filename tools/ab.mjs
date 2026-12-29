// two builds, same spots, alternating, median frame time. node tools/ab.mjs low|high urlA urlB
import puppeteer from 'puppeteer-core';
import fs from 'fs';
const exe = [
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
].find(fs.existsSync);
const [, , q = 'low', A = 'http://localhost:4199/', B = 'http://localhost:5178/', gpu] = process.argv;
const b = await puppeteer.launch({
  executablePath: exe,
  headless: 'new',
  args: [
    '--use-angle=d3d11',
    '--enable-gpu',
    '--window-size=1280,720',
    '--mute-audio',
    ...(gpu ? ['--force_high_performance_gpu'] : []),
  ],
});
const open = async u => {
  const p = await b.newPage();
  await p.setViewport({ width: 1280, height: 720 });
  p.on('pageerror', e => console.log('PAGE', e.message));
  const t = Date.now();
  await p.goto(u + '?test&q=' + q, { waitUntil: 'domcontentloaded' });
  await p.waitForFunction(() => window.K?.start, { timeout: 45000, polling: 100 });
  p.ready = Date.now() - t;
  await p.evaluate(() => {
    const g = K.g;
    (g.start || K.start).call(g.start ? g : K);
    window.go = (x, z, h, rain) => {
      K.env.st.hour = h;
      K.U.rain.value = rain;
      K.U.wet.value = rain;
      if (K.env.st.rain !== undefined) K.env.st.rain = rain;
      const r = K.geo.nearRoad(x, z, 2),
        c = g.taxi;
      if (g.p.car !== c) g.p.enter(c);
      c.x = r.x;
      c.z = r.z;
      c.h = Math.atan2(-r.hz, r.hx);
      c.vf = 0;
      for (let i = 0; i < 120; i++) g.update(1 / 60);
      for (let i = 0; i < 25; i++) K.frame(1 / 60);
    };
    window.T = n => {
      const gl = K.renderer.getContext(),
        px = new Uint8Array(4),
        o = [];
      const s = () => gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
      s();
      for (let i = 0; i < n; i++) {
        const t = performance.now();
        K.frame(1 / 60);
        K.frame(1 / 60);
        s();
        o.push((performance.now() - t) / 2);
      }
      return o;
    };
  });
  return p;
};
const a = await open(A),
  c = await open(B);
console.log('gpu', await c.evaluate(() => K.gpu.slice(0, 60)), 'ready ms', a.ready, c.ready);
const med = v => v.sort((x, y) => x - y)[v.length >> 1].toFixed(1);
for (const [n, ...s] of [
  ['park street', 330, 1240, 10, 0],
  ['howrah bridge', -200, -2210, 10, 0],
  ['dalhousie', -200, -920, 10, 0],
  ['north, night rain', 900, -1500, 21, 1],
]) {
  const R = [[], []];
  for (const [i, p] of [a, c].entries()) {
    await p.bringToFront();
    await p.evaluate(s => go(...s), s);
  }
  for (let k = 0; k < 3; k++)
    for (const [i, p] of [a, c].entries()) {
      await p.bringToFront();
      R[i].push(...(await p.evaluate(() => T(10))));
    }
  const st = await Promise.all(
    [a, c].map(p =>
      p.evaluate(() => [
        K.renderer.info.render.calls,
        (K.renderer.info.render.triangles / 1e6) | 0 || +(K.renderer.info.render.triangles / 1e6).toFixed(1),
      ]),
    ),
  );
  console.log(
    n.padEnd(18),
    'old',
    med(R[0]),
    'new',
    med(R[1]),
    'ms  calls',
    st[0][0],
    '->',
    st[1][0],
    ' Mtri',
    st[0][1],
    '->',
    st[1][1],
  );
}
await b.close();
