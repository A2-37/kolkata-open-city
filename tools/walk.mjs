// real keys and real touches: does right go right? then how the car behaves
import puppeteer from 'puppeteer-core';
import fs from 'fs';
const exe = [
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
].find(fs.existsSync);
const b = await puppeteer.launch({
  executablePath: exe,
  headless: 'new',
  args: [
    '--use-angle=d3d11',
    '--enable-gpu',
    '--force_high_performance_gpu',
    '--window-size=960,600',
    '--mute-audio',
  ],
});
for (const touch of [0, 1]) {
  const p = await b.newPage();
  {
    const seen = new Set();
    p.on('pageerror', e => {
      if (!seen.has(e.message)) {
        seen.add(e.message);
        console.log('PAGE', e.message);
      }
    });
  }
  await p.setViewport({
    width: touch ? 844 : 960,
    height: touch ? 390 : 600,
    hasTouch: !!touch,
    isMobile: !!touch,
  });
  await p.goto('http://localhost:5178/?q=low', { waitUntil: 'domcontentloaded' });
  await p.waitForFunction(() => window.K?.start, { timeout: 45000 });
  await p.evaluate(() => {
    const g = K.g;
    (g.start || K.start).call(g.start ? g : K);
  });
  await new Promise(r => setTimeout(r, 600));
  const put = () =>
    p.evaluate(() => {
      const g = K.g;
      g.talkP?.();
      g.p.car && g.p.leave();
      const s = K.geo.fromLL(22.556, 88.3465);
      g.p.x = s[0];
      g.p.z = s[1];
      g.p.yaw = 0.7;
      g.p.r = 0.7;
      g.p.v = 0;
    });
  // screen-space: project the walker's movement on the camera's right-hand vector
  const probe = async (name, on, off) => {
    await put();
    await new Promise(r => setTimeout(r, 250));
    const a = await p.evaluate(() => {
      const e = K.cam.matrixWorld.elements;
      return [K.g.p.x, K.g.p.z, e[0], e[2], -e[8], -e[10]];
    });
    await on();
    await new Promise(r => setTimeout(r, 380));
    await off();
    const c = await p.evaluate(() => [K.g.p.x, K.g.p.z]);
    const dx = c[0] - a[0],
      dz = c[1] - a[1];
    console.log(
      (touch ? 'touch ' : 'keys  ') + name.padEnd(8),
      'right',
      (dx * a[2] + dz * a[3]).toFixed(2),
      'forward',
      (dx * a[4] + dz * a[5]).toFixed(2),
    );
  };
  if (!touch)
    for (const [n, k] of [
      ['D', 'KeyD'],
      ['A', 'KeyA'],
      ['W', 'KeyW'],
      ['S', 'KeyS'],
      ['right', 'ArrowRight'],
      ['left', 'ArrowLeft'],
    ])
      await probe(
        n,
        () => p.keyboard.down(k),
        () => p.keyboard.up(k),
      );
  else {
    const s = await p.evaluate(() => {
      const e = document.querySelector('#stick,.stick,#joy');
      if (!e) return null;
      const r = e.getBoundingClientRect();
      return [r.x + r.width / 2, r.y + r.height / 2, r.width];
    });
    if (!s)
      console.log(
        'no stick',
        await p.evaluate(() => [...document.querySelectorAll('[id]')].map(e => e.id).join()),
      );
    else
      for (const [n, x, y] of [
        ['right', 1, 0],
        ['left', -1, 0],
        ['up', 0, -1],
      ])
        await probe(
          n,
          async () => {
            await p.touchscreen.touchStart(s[0], s[1]);
            await p.touchscreen.touchMove(s[0] + x * s[2] * 0.4, s[1] + y * s[2] * 0.4);
          },
          () => p.touchscreen.touchEnd(),
        );
  }
  if (!touch)
    console.log(
      JSON.stringify(
        await p.evaluate(() => {
          const g = K.g,
            C = g.taxi || g.cars[0],
            r = K.geo.nearRoad(-100, 900, 1);
          const reset = v => {
            C.x = r.x;
            C.z = r.z;
            C.h = Math.atan2(-r.hz, r.hx);
            C.vf = v;
            C.vl = C.yr = C.st = 0;
            C.roll = C.pitch = 0;
          };
          const o = {};
          g.paused = true;
          reset(0);
          let t = 0;
          while (C.vf < 16.7 && t < 20) {
            C.step(1 / 60, 1, 0, 0);
            t += 1 / 60;
          }
          o.to60 = +t.toFixed(1);
          while (t < 40) {
            C.step(1 / 60, 1, 0, 0);
            t += 1 / 60;
            if (t > 25) break;
          }
          o.top = +(C.vf * 3.6).toFixed(0);
          reset(16.7);
          let d = 0;
          while (C.vf > 0.3 && d < 200) {
            const x = C.x,
              z = C.z;
            C.step(1 / 60, -1, 0, 0);
            d += Math.hypot(C.x - x, C.z - z);
            if (C.vf <= 0.5) break;
          }
          o.brake60 = +d.toFixed(1);
          reset(16.7);
          let ml = 0,
            mr = 0;
          for (let i = 0; i < 60; i++) {
            C.step(1 / 60, 0.3, 1, 0);
            ml = Math.max(ml, Math.abs(C.yr * C.vf));
            mr = Math.max(mr, Math.abs(C.roll));
          }
          o.latG = +(ml / 9.81).toFixed(2);
          o.roll = +(mr * 57.3).toFixed(1);
          o.steerRight = C.yr < 0;
          const k = [...K.geo.M.brk.values()][20][0];
          C.x = k.x - k.dx * 8;
          C.z = k.z - k.dz * 8;
          C.h = Math.atan2(-k.dz, k.dx);
          C.vf = 11;
          C.vl = C.yr = C.st = 0;
          let hy = 0;
          const v0 = C.vf;
          for (let i = 0; i < 90; i++) {
            C.step(1 / 60, 0.2, 0, 0);
            hy = Math.max(hy, C.hy);
          }
          o.breaker = { lift: +hy.toFixed(3), v0, v1: +C.vf.toFixed(1) };
          o.nan = !isFinite(C.x + C.hy + C.roll);
          g.paused = false;
          return o;
        }),
      ),
    );
  await p.close();
}
await b.close();
