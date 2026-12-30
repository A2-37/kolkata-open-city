// node tools/shot.mjs out "js to run" ... : renders the running dev server in GPU Chrome
import { launch, serve, openGame } from './browser.mjs';
const [, , out, ...js] = process.argv;
const stop = await serve();
const b = await launch({
  args: ['--window-size=1280,720'],
  defaultViewport: { width: +(process.env.W || 1280), height: +(process.env.H || 720) },
});
const seen = new Set();
const p = await b.newPage();
p.on('console', m => {
  const t = m.text();
  if (/error|warn/i.test(m.type()) && !/GPU stall|willReadFrequently|useProgram/.test(t)) {
    const e = t.match(/ERROR:[^\n]*/g);
    const k = (e ? e.join(' | ') : t).slice(0, 500);
    if (!seen.has(k)) {
      seen.add(k);
      console.log(m.type(), k, (t.match(/> \d+:.*/g) || []).join(' ').slice(0, 300));
    }
  }
});
const t0 = Date.now();
await openGame(b, 'test&q=' + (process.env.Q || 'high'), { page: p });
console.log('boot', Date.now() - t0, await p.evaluate('K.gpu+" "+K.lv'));
await p.evaluate(() => {
  window.run = (n, dt = 1 / 30) => {
    for (let i = 0; i < n; i++) K.frame(dt);
  };
  window.fly = (x, y, z, a, b, c, f = 55) => {
    K.g.shot = { p: [x, y, z], l: new K.cam.position.constructor(a, b, c), f };
  };
  window.play = () => {
    K.start('m');
    document.querySelector('#title').hidden = true;
    document.querySelector('#toasts').innerHTML = '';
    document.querySelector('#card').hidden = true;
  };
});
for (let i = 0; i < js.length; i++) {
  try {
    const r = await p.evaluate(js[i]);
    if (r !== undefined) console.log(i, JSON.stringify(r));
  } catch (e) {
    console.log(i, 'ERR', e.message.slice(0, 600));
  }
  await new Promise(r => setTimeout(r, 150));
  await p.screenshot({ path: `${out}-${i}.jpg`, type: 'jpeg', quality: 82 });
}
console.log(
  await p.evaluate(() => ({
    calls: K.renderer.info.render.calls,
    tri: K.renderer.info.render.triangles,
    geo: K.renderer.info.memory.geometries,
  })),
);
await b.close();
await stop();
process.exit(0);
