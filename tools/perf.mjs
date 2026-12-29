// where the frame goes: GPU-synchronised cost of each part, at one spot
import puppeteer from 'puppeteer-core';
import fs from 'fs';
const exe = [
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
].find(fs.existsSync);
const b = await puppeteer.launch({
  executablePath: exe,
  headless: 'new',
  args: ['--use-angle=d3d11', '--enable-gpu', '--window-size=1280,720', '--mute-audio'],
});
const p = await b.newPage();
await p.setViewport({ width: 1280, height: 720 });
p.on('pageerror', e => console.log('PAGE', e.message));
const t0 = Date.now();
await p.goto((process.argv[3] || 'http://localhost:5178/') + '?test&q=' + (process.argv[2] || 'high'), {
  waitUntil: 'domcontentloaded',
});
await p.waitForFunction(() => window.K?.start, { timeout: 45000 });
console.log(
  'ready',
  Date.now() - t0,
  await p.evaluate(() => {
    const g = K.renderer.getContext(),
      e = g.getExtension('WEBGL_debug_renderer_info');
    return g.getParameter(e.UNMASKED_RENDERER_WEBGL);
  }),
);
console.log(
  JSON.stringify(
    await p.evaluate(async () => {
      const g = K.g,
        gl = K.renderer.getContext(),
        px = new Uint8Array(4);
      (g.start || K.start).call(g.start ? g : K);
      const out = {};
      const T = (n = 24) => {
        for (let i = 0; i < 4; i++) K.frame(1 / 60);
        gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
        const t = performance.now();
        for (let i = 0; i < n; i++) K.frame(1 / 60);
        gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
        return +((performance.now() - t) / n).toFixed(2);
      };
      const st = () => ({ calls: K.renderer.info.render.calls, tri: K.renderer.info.render.triangles });
      for (const [n, x, z, h] of [
        ['park street', 330, 1240, 10],
        ['howrah bridge', -200, -2210, 10],
        ['dalhousie', -200, -920, 10],
        ['north', 900, -1500, 10],
      ]) {
        g.shot = null;
        K.env.st.hour = h;
        const r = K.geo.nearRoad(x, z, 2);
        const c = g.taxi;
        if (g.p.car !== c) g.p.enter(c);
        c.x = r.x;
        c.z = r.z;
        c.h = Math.atan2(-r.hz, r.hx);
        c.vf = 0;
        for (let i = 0; i < 160; i++) g.update(1 / 60);
        for (let i = 0; i < 30; i++) K.frame(1 / 60);
        const o = { all: T(), ...st() };
        const up = g.update;
        g.update = () => {};
        o.noUpdate = T();
        g.update = up;
        const vis = new Map();
        const tst = f => {
          K.scene.traverse(m => {
            if (m.isMesh || m.isPoints || m.isLine)
              if (f(m) && m.visible) {
                vis.set(m, 1);
                m.visible = false;
              }
          });
        };
        const grp = {};
        K.scene.traverse(m => {
          if (m.isMesh && m.visible && m.geometry) {
            const t =
              ((m.geometry.index ? m.geometry.index.count : m.geometry.attributes.position.count) / 3) *
              (m.isInstancedMesh ? m.count : 1);
            const k =
              (m.isInstancedMesh ? 'inst ' : '') +
              (m.material.map?.name || m.material.type || '') +
              (m.material.customProgramCacheKey?.() || '').slice(0, 8);
            grp[k] ||= [0, 0];
            grp[k][0]++;
            grp[k][1] += t;
          }
        });
        o.top = Object.entries(grp)
          .sort((a, b) => b[1][1] - a[1][1])
          .slice(0, 7)
          .map(([k, v]) => k + ' x' + v[0] + ' ' + ((v[1] / 1e3) | 0) + 'k');
        const sm = K.renderer.shadowMap;
        const en = K.renderer.shadowMap.enabled;
        let sun = null;
        K.scene.traverse(l => {
          if (l.isDirectionalLight && l.castShadow) sun = l;
        });
        if (sun) {
          sun.castShadow = false;
          o.noShadow = T();
          sun.castShadow = true;
        }
        out[n] = o;
      }
      return out;
    }),
    null,
    1,
  ),
);
await b.close();
