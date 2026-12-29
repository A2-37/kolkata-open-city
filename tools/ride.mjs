// npm test -- metro : rides every open metro line from end to end, changes trains, and drives Biswa Bangla Sarani.
// Time is stepped by hand, so half an hour on the rails takes seconds.
import { launch, serve, openGame } from './browser.mjs';
const stop = await serve(),
  // several games run at once, and Chrome slows down tabs that are not in front
  browser = await launch({
    args: [
      '--disable-background-timer-throttling',
      '--disable-renderer-backgrounding',
      '--disable-backgrounding-occluded-windows',
    ],
  });
/** Runs f(helpers, ...a) in a game of its own. f returns lines for the report; those with FAIL count as failed. */
async function game(f, ...a) {
  const page = await openGame(browser);
  await page.evaluate(() => {
    const g = K.g,
      mt = g.metro,
      T = {
        g,
        mt,
        // lets time pass until f() is true, at most max seconds of it. Returns whether it became true
        async until(f, max = 400) {
          for (let t = 0; t < max; t += 0.05) {
            if (f()) return true;
            g.update(0.05);
            // give loading files and the fade a chance
            if (Math.round(t * 20) % 40 == 0) await new Promise(r => setTimeout(r));
          }
          return f();
        },
        key: c => dispatchEvent(new KeyboardEvent('keydown', { code: c })),
        // walks up to an entrance of a station and goes in
        async enter(id, name) {
          const d = mt.doors.find(d => d.l.id == id && d.st.n == name);
          g.p.leave();
          Object.assign(g.p, { x: d.x, z: d.z, r: d.r });
          this.key('KeyE');
          // streets around the station load in real time, while the game's own time runs much faster here
          return this.until(() => g.p.metro?.st && !mt.busy, 3000);
        },
      };
    K.start('m');
    window.T = T;
  });
  const out = await page.evaluate(`(${f})(window.T, ...${JSON.stringify(a)})`);
  if (page.errors.length) out.push('FAIL ' + page.errors[0]);
  await page.close();
  return out;
}
/** Rides a line to its other end, station by station. */
async function line(T, id) {
  const { g, mt } = T,
    l = mt.lines.find(l => l.id == id),
    last = l.st.length - 1,
    out = [],
    fail = t => out.push(`FAIL ${l.n}: ${t}`);
  if (!(await T.until(() => mt.on, 5))) return ['FAIL the metro did not start'];
  const cash = g.money;
  if (!(await T.enter(id, l.st[0].n))) return ['FAIL ' + l.n + ': could not enter ' + l.st[0].n];
  if (g.money != cash - 20) fail('the ticket cost ₹' + (cash - g.money));
  if (!(await T.until(() => mt.boards() >= 0, 60))) return ['FAIL ' + l.n + ': no train came'];
  T.key('KeyF');
  if (!g.p.metro.l || g.p.metro.st) return ['FAIL ' + l.n + ': could not board'];
  let top = 0;
  for (let i = 1; i <= last; i++) {
    // wait for the train to leave, skip most of the way, and arrive
    await T.until(() => mt.now.v > 5, 120);
    top = Math.max(top, mt.now.v);
    T.key('Space');
    if (!(await T.until(() => !mt.busy && mt.now.door > 0.9, 200))) {
      fail('never got to ' + l.st[i].n);
      break;
    }
    const at = l.st[mt.now.leg.a];
    if (at != l.st[i]) fail(`expected ${l.st[i].n}, came to ${at.n}`);
    const d = Math.hypot(g.p.x - at.x, g.p.z - at.z);
    if (!(d < l.cars * 10 + 15)) fail(`${Math.round(d)} m away from ${at.n}`);
  }
  T.key('KeyF');
  if (!g.p.metro.st) fail('could not get off');
  T.key('KeyE');
  if (!(await T.until(() => !g.p.metro && !mt.busy, 3000))) fail('could not leave');
  const q = K.geo.nearRoad(g.p.x, g.p.z, 5);
  if (!(q.d < 120)) fail('came out far from any street');
  if (g.p.y || !g.p.b.vis) fail('not standing in the street');
  // ---- you must be able to walk away from the entrance
  const a = [g.p.x, g.p.z];
  g.p.yaw = g.p.r;
  g.touch.y = -1;
  await T.until(() => false, 2);
  g.touch.y = 0;
  const w = Math.hypot(g.p.x - a[0], g.p.z - a[1]);
  if (!(w > 1.5)) fail('stuck at the way out');
  if (!out.length) out.push(`ok   ${l.n}: ${last + 1} stations, came out at ${l.st[last].n}`);
  return out;
}
/** Changes from the Blue to the Green Line. */
async function change(T) {
  const { g, mt } = T;
  await T.until(() => mt.on, 5);
  await T.enter('blue', 'Esplanade');
  T.key('Space');
  const ok = await T.until(() => g.p.metro?.l.id == 'green' && !mt.busy, 20);
  g.unstick();
  await T.until(() => !g.p.metro && !mt.busy, 20);
  return [ok && !g.p.metro ? 'ok   change at Esplanade, Blue to Green' : 'FAIL change at Esplanade'];
}
/** Drives along Biswa Bangla Sarani, and checks that streets lead from the first map to all lines. */
async function drive(T) {
  const { g } = T,
    out = [],
    { M, geo } = K,
    [ax, az] = geo.fromLL(22.5815, 88.4517),
    [bx, bz] = geo.fromLL(22.6045, 88.4699);
  const home = L => geo.route(g.taxi.x, g.taxi.z, L.x, L.z),
    lost = M.metro.flatMap(l => l.st.filter(s => home(s).length < 5).map(s => s.n));
  out.push(lost.length ? 'FAIL no way to ' + lost.join(', ') : 'ok   streets lead to every station');
  let there = false;
  g.travel(ax, az).then(() => (there = true));
  await T.until(() => there, 3000);
  const R = geo.route(g.p.car.x, g.p.car.z, bx, bz),
    { Pilot } = await import('/src/game.js'),
    P = new Pilot(R, 17, { off: -2 }),
    names = new Set();
  let t = 0,
    hits = 0;
  g.drive = c => P.step(c, g.tr.a);
  await T.until(() => {
    t += 0.05;
    const c = g.p.car;
    names.add(geo.nearRoad(c.x, c.z, 3)?.r.n);
    if (c.hit > 4) hits++;
    if (Math.round(t * 20) % 10 == 0) K.outer.updateOuter(c.x, c.z);
    return Math.hypot(c.x - R.at(-1)[0], c.z - R.at(-1)[1]) < 25;
  }, 700);
  const c = g.p.car,
    d = Math.round(Math.hypot(c.x - R.at(-1)[0], c.z - R.at(-1)[1])),
    ok = d < 30 && names.has('Biswa Bangla Sarani');
  out.push(
    `${ok ? 'ok  ' : 'FAIL'} Biswa Bangla Sarani: ${Math.round(t)} s, ${d} m from the end, ${hits} knocks`,
  );
  return out;
}
const jobs = [
    [drive],
    [line, 'blue'],
    [line, 'green'],
    [line, 'purple'],
    [line, 'orange'],
    [line, 'yellow'],
    [change],
  ],
  report = [],
  // node tools/ride.mjs green change : only these
  only = process.argv.slice(2),
  want = ([f, id]) => !only.length || only.includes(id || f.name);
// three games at a time: more would fight over the processor
await Promise.all(
  [0, 1, 2].map(async () => {
    while (jobs.length) {
      const job = jobs.shift();
      if (!want(job)) continue;
      const lines = await game(...job).catch(e => [
        'FAIL ' + (job[1] || job[0].name) + ' ' + e.message.slice(0, 300),
      ]);
      console.log(lines.join('\n'));
      report.push(...lines);
    }
  }),
);
await browser.close();
await stop();
process.exit(report.some(r => r.startsWith('FAIL')) ? 1 : 0);
