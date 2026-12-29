// node tools/film.mjs outDir shots [test] : films scripted shots frame by frame from the dev server
// shots is a list like 0,1,2. With "test" it keeps three stills per shot. tools/score.mjs shares BAR and SHOTS.
import puppeteer from 'puppeteer-core';
import fs from 'fs';
import { BAR, SHOTS } from './shots.mjs';
const [, , out, list, test] = process.argv,
  W = 1920,
  H = 1080,
  FPS = 60;
fs.mkdirSync(out, { recursive: true });
const b = await puppeteer.launch({
  executablePath: process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  headless: 'new',
  args: [
    '--use-angle=d3d11',
    '--force_high_performance_gpu',
    '--ignore-gpu-blocklist',
    `--window-size=${W},${H}`,
  ],
  defaultViewport: { width: W, height: H },
  protocolTimeout: 120000,
});
for (const i of list.split(',').map(Number)) {
  const S = SHOTS[i],
    n = Math.round(BAR * S.bars * FPS) + (i < SHOTS.length - 1 ? 0 : 30),
    p = await b.newPage();
  p.on('pageerror', e => console.log(S.id, 'PAGEERR', e.message));
  await p.goto('http://localhost:5178/?film&q=high', { waitUntil: 'domcontentloaded' });
  await p.waitForFunction('window.K&&document.body.classList.contains("ready")', { timeout: 90000 });
  await p.evaluate(async () => {
    const G = await import('/src/game.js'),
      T = await import('/src/story.js');
    Object.assign(window, { Pilot: G.Pilot, MS: T.MISSIONS });
    const st = document.createElement('style');
    st.textContent =
      '#toasts,#card,#big,#fade,#prompt,#title{display:none!important}.nohud #hud{display:none}#hud,#mapinfo,#mapclose{zoom:1.45}#tt{position:fixed;inset:0;z-index:50;pointer-events:none;color:#fff4df;font-family:"Baloo Da 2"}#tt div{position:absolute;left:96px;bottom:92px;text-shadow:0 3px 18px #0009,0 1px 3px #000a}#tt .h{font:400 210px/1.15 Galada;color:#f6b91a;text-shadow:5px 6px 0 #a3172d,0 6px 30px #0008}#tt .s{font-size:46px;font-weight:700}#tt .c{font:400 150px/1.25 Galada;color:#f6b91a;text-shadow:3px 3px 0 #a3172d,0 3px 18px #0009}#tt .u{font-size:38px;font-weight:700}.hudcap #tt div{left:50%;transform:translateX(-50%);text-align:center;bottom:64px;white-space:nowrap}';
    document.head.append(st);
    const t = document.createElement('div');
    t.id = 'tt';
    t.innerHTML = '<div></div>';
    document.body.append(t);
    window.sim = async (s, f) => {
      for (let k = 0; k < s * 30; k++) {
        K.g.update(1 / 30);
        if (f && f()) return;
        if (k % 8 == 0) await 0;
      }
    };
    window.go = () => {
      K.start('m');
      K.g.beacon.scale.setScalar(0.001);
    };
    window.steer = (x, z, v) => {
      const g = K.g;
      g.goal = { x, z, r: 8 };
      g.reroute();
      const P = new Pilot(g.route, v, { lat: 6 });
      P.off = 1.3;
      g.drive = c => {
        const r = P.step(c, [...g.tr.a, ...g.tr.trams.flatMap(t => t.cars)]);
        if (P.beep) P.beep = 0;
        return r;
      };
    };
    window.clearAhead = d => {
      const g = K.g,
        c = g.p.car;
      for (const a of [...g.tr.a]) {
        const x = a.x - c.x,
          z = a.z - c.z,
          f = x * Math.cos(c.h) - z * Math.sin(c.h),
          l = Math.abs(-x * Math.sin(c.h) - z * Math.cos(c.h));
        if (f > 0 && f < d && l < 3.2) g.tr.drop(a);
      }
    };
    window.look = (p, l, f) => {
      K.g.shot = { p, l: new K.cam.position.constructor(...l), f };
    };
  });
  await p.evaluate(`window.S={};(async()=>{${S.setup}})()`);
  await p.evaluate(
    `window.step=(t,u)=>{const g=K.g,E=k=>k*k*(3-2*k),mix=(a,b,k)=>a.map((v,i)=>v+(b[i]-v)*k);${S.step || ''}};window.cap=(t,d)=>{const e=document.querySelector('#tt div'),a=Math.min(1,Math.max(0,(t-${S.in ?? 0.25})/.45)),z=${i == SHOTS.length - 1 ? 1 : 'Math.min(1,Math.max(0,(d-.25-t)/.35))'};e.style.opacity=Math.min(a,z)};document.querySelector('#tt div').innerHTML=${JSON.stringify(S.cap || '')};document.body.classList.toggle('nohud',${!S.hud});document.body.classList.toggle('hudcap',${!!S.hud})`,
  );
  const keep = new Set([0.12, 0.5, 0.9].map(k => Math.round(n * k)));
  const t0 = Date.now(),
    q = [];
  for (let f = 0; f < n; f++) {
    await p.evaluate(
      (t, u, d) => {
        step(t, u);
        K.frame(1 / 60, { film: true });
        cap(t, d);
      },
      f / FPS,
      f / n,
      n / FPS,
    );
    if (S.tap && f == Math.round(S.tap[0] * FPS)) await p.mouse.click(S.tap[1], S.tap[2]);
    if (!test || keep.has(f))
      await p.screenshot({
        path: `${out}/${S.id}-${String(f).padStart(4, '0')}.jpg`,
        type: 'jpeg',
        quality: test ? 70 : 93,
        optimizeForSpeed: true,
      });
  }
  console.log(
    S.id,
    n,
    'frames',
    Math.round((Date.now() - t0) / 1000) + 's',
    await p.evaluate('JSON.stringify(S.log||0)'),
  );
  await p.close();
}
await b.close();
