// node tools/play.mjs m1 m2 ... : an autopilot plays the named missions without drawing
import puppeteer from 'puppeteer-core';
const b = await puppeteer.launch({
  executablePath: process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  headless: 'new',
  args: ['--use-angle=d3d11', '--force_high_performance_gpu'],
  defaultViewport: { width: 320, height: 180 },
  protocolTimeout: 170000,
});
await Promise.all(
  process.argv.slice(2).map(async id => {
    const p = await b.newPage();
    p.on('pageerror', e => console.log(id, 'PAGEERR', e.stack?.slice(0, 500)));
    await p.goto('http://localhost:5178/?test&q=low');
    await p.waitForFunction('window.K&&document.body.classList.contains("ready")', { timeout: 120000 });
    const r = await p.evaluate(async id => {
      const { Pilot } = await import('/src/game.js'),
        { MISSIONS } = await import('/src/story.js');
      const g = K.g;
      K.start('m');
      const n = +id[1] - 1;
      g.done = n;
      g.setNext();
      g.auto = 0.1;
      g.cast.Mini.vis = true;
      let toasts = [];
      const T = g.toast.bind(g);
      g.toast = (a, b) => {
        toasts.push(Math.round(g.t) + ': ' + a + (b ? ' / ' + b : ''));
        T(a, b);
      };
      g.clear(g.taxi.x, g.taxi.z, 10);
      const near = nearC => {
        g.warp(nearC.x, nearC.z);
      };
      near(g.cast[MISSIONS[n].who]);
      if (id == 'm4') g.p.leave();
      else g.p.enter(g.taxi);
      g.mission(MISSIONS[n]);
      let pl = null,
        key = '',
        hits = 0,
        log = [],
        stuck = 0;
      g.drive = c => {
        if (!c || !g.goal || !g.route?.length) return [0, 0, false];
        const k = g.goal.x + ',' + g.goal.z + c.kind;
        if (k != key) {
          key = k;
          const wt = id == 'm6' ? 7.5 : id == 'm3' ? 33 : id == 'm4' ? 10.5 : id == 'm2' ? 13 : 19;
          pl = new Pilot(g.route, wt, { lat: id == 'm2' || id == 'm4' ? 3 : 6 });
          pl.off = 1.2;
          log.push([
            Math.round(g.t),
            g.goal.x | 0,
            g.goal.z | 0,
            document.querySelector('#objt').textContent,
          ]);
        }
        if (pl.i < pl.p.length - 2 || Math.hypot(g.goal.x - c.x, g.goal.z - c.z) > g.goal.r * 0.7) {
          const o = pl.step(c, [...g.tr.a, ...g.tr.trams.flatMap(t => t.cars)]);
          if (pl.beep) {
            pl.beep = 0;
            g.beep();
          }
          return o;
        }
        return [c.vf > 0.5 ? -1 : 0, 0, false];
      };
      const t0 = performance.now();
      let i = 0;
      for (; i < 30 * 900 && performance.now() - t0 < 50000; i++) {
        g.update(1 / 30);
        if (g.p.car?.hit > 2.2 && g.goal) {
          hits++;
          (window.H = window.H || []).push([g.p.car.x | 0, g.p.car.z | 0, +g.p.car.hit.toFixed(1)].join());
        }
        if (g.goal && !g.p.car) {
          const c = g.cars.find(c => Math.hypot(c.x - g.goal.x, c.z - g.goal.z) < 4);
          if (c) g.p.enter(c);
        }
        if (i % 8 == 0) await 0;
        if (g.done > n || (!g.m && i > 90)) break;
      }
      const m = g.me();
      return {
        id,
        done: g.done > n,
        sec: Math.round(g.t),
        hits,
        money: g.money,
        at: [m.x | 0, m.z | 0],
        v: g.p.car?.vf.toFixed(1),
        log,
        H: (window.H || []).slice(-12),
        toasts: toasts.slice(-4),
      };
    }, id);
    console.log(JSON.stringify(r));
  }),
);
await b.close();
