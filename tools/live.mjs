// node tools/live.mjs out url : plays the built game with real key presses on desktop, then touch on a phone
import puppeteer from 'puppeteer-core';
const [, , out, url] = process.argv;
const b = await puppeteer.launch({
  executablePath: process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  headless: 'new',
  args: [
    '--use-angle=d3d11',
    '--enable-gpu',
    '--force_high_performance_gpu',
    '--force_high_performance_gpu',
    '--ignore-gpu-blocklist',
    '--autoplay-policy=no-user-gesture-required',
  ],
  protocolTimeout: 120000,
});
const go = async (name, vp) => {
  const p = await b.newPage();
  await p.setViewport(vp);
  p.on('pageerror', e => console.log(name, 'PAGEERR', e.message));
  p.on('requestfailed', r => console.log(name, 'FAILED', r.url()));
  p.on('response', r => r.status() >= 400 && console.log(name, r.status(), r.url()));
  p.on('console', m => m.type() == 'error' && console.log(name, m.text().slice(0, 200)));
  const t = Date.now();
  await p.goto(url);
  await p.waitForFunction('document.body.classList.contains("ready")', { timeout: 100000 });
  console.log(name, 'load s', (Date.now() - t) / 1000, await p.evaluate('K.lv+" "+K.gpu'));
  const w = s => new Promise(r => setTimeout(r, s * 1000));
  const fps = () =>
    p.evaluate(
      () =>
        new Promise(r => {
          let n = 0;
          const a = performance.now();
          const f = () => {
            n++;
            const d = performance.now() - a;
            d > 3000 ? r(+((n / d) * 1000).toFixed(1)) : requestAnimationFrame(f);
          };
          requestAnimationFrame(f);
        }),
    );
  await p.screenshot({ path: `${out}-${name}0.jpg`, quality: 82 });
  if (vp.hasTouch) {
    await p.tap('[data-who=f]');
    await w(6);
    const s = await (await p.$('#stick')).boundingBox();
    const c = await p.touchscreen.touchStart(s.x + s.width / 2, s.y + 8);
    await w(2);
    console.log(name, 'moved', await p.evaluate('+K.g.p.v.toFixed(2)'));
    await c.end();
  } else {
    await p.click('[data-who=m]');
    await w(5);
    await p.evaluate(() => {
      const t = K.g.taxi,
        p = K.g.p;
      p.x = t.x + 2;
      p.z = t.z + 1;
    });
    await p.keyboard.press('KeyF');
    await w(1);
    await p.keyboard.down('KeyW');
    await w(3);
    await p.keyboard.down('KeyA');
    await w(0.4);
    await p.keyboard.up('KeyA');
    console.log(name, 'in car', await p.evaluate('!!K.g.p.car+" "+(K.g.p.car?.vf*3.6).toFixed(0)+"km/h"'));
    await p.keyboard.up('KeyW');
    await p.evaluate(() => K.g.warp(154, 1285));
    await p.keyboard.press('KeyM');
    await w(0.5);
    await p.screenshot({ path: `${out}-map.jpg`, quality: 82 });
    const bb = await (await p.$('#mapc')).boundingBox();
    await p.mouse.click(bb.width / 2 + 120, bb.height / 2 - 60);
    await w(0.3);
    console.log(name, 'links', await p.$$eval('#mapinfo a', a => a.map(x => x.href)));
    await p.keyboard.press('KeyM');
    await w(4);
  }
  console.log(name, 'fps', await fps());
  await p.screenshot({ path: `${out}-${name}1.jpg`, quality: 82 });
  await p.close();
};
await go('desk', { width: 1280, height: 720 });
await go('phone', { width: 844, height: 390, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });
await b.close();
