// Full run through the real game: fake clock, drawing skipped except for snapshots, keyboard autopilot.
// Start `npm run dev -- --port 5198` first. Needs a global Playwright: NODE_PATH=$(npm root -g) npm run playtest
// Args: [url]. Env: K = chunks of 10 s to ride, P = screenshot prefix in /tmp, SAVE = localStorage
// entries to start with, as JSON. Exits 1 on an error or if the run never reaches its results.
const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const p = await b.newPage({ viewport: { width: 1280, height: 720 } });
  const errs = [];
  p.on('pageerror', (e) => errs.push(e.message));
  p.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
  p.on('requestfailed', (r) => errs.push('failed ' + r.url()));
  await p.route(/\/src\/engine\.js(\?.*)?$/, async (r) => {
    const res = await r.fetch(); let body = await res.text();
    body = body.replace(/return \{(\s*)length,/, 'return window.__engine = {$1length,');
    await r.fulfill({ response: res, body });
  });
  // open every stage, so any ?stage=N URL can be ridden
  await p.route(/\/src\/game\/career\.js(\?.*)?$/, async (r) => {
    const res = await r.fetch();
    await r.fulfill({ response: res, body: (await res.text()).replace(/const unlocked = [^;]+;/, 'const unlocked = () => true;') });
  });
  await p.addInitScript(() => {
    let cbs = [], t = performance.now();
    window.requestAnimationFrame = (f) => cbs.push(f);
    window.__draw = false; window.__gl = { calls: 0, tris: 0 }; window.__peak = { calls: 0, tris: 0 };
    const P = WebGL2RenderingContext.prototype;
    for (const [n, ci, ii] of [['drawArrays', 2], ['drawElements', 1], ['drawArraysInstanced', 2, 3], ['drawElementsInstanced', 1, 4]]) {
      const f = P[n];
      // counted even when not drawn, so every ridden frame is checked against the budget
      P[n] = function (...a) { __gl.calls++; __gl.tris += a[ci] / 3 * (ii ? a[ii] : 1); if (window.__draw) return f.apply(this, a); };
    }
    window.__tick = (n) => { for (let i = 0; i < n; i++) { t += 1000 / 30; const q = cbs; cbs = []; q.forEach((f) => f(t)); } };
    const key = (type, code) => window.dispatchEvent(new KeyboardEvent(type, { code }));
    let held = {};
    const set = (code, on) => { if (!!held[code] !== on) { held[code] = on; key(on ? 'keydown' : 'keyup', code); } };
    window.__pilot = (frames) => {
      for (let i = 0; i < frames; i++) {
        const e = window.__engine, s = e.state();
        const [tx, , tz] = e.trackPoint(s.progress + 10 / e.length);
        let err = Math.atan2(-(tx - s.pos[0]), -(tz - s.pos[2])) - 2 * Math.atan2(s.quat[1], s.quat[3]);
        err = Math.atan2(Math.sin(err), Math.cos(err));
        set('KeyD', !s.airborne && err < -0.08); set('KeyA', !s.airborne && err > 0.08);
        set('KeyW', s.speed < 15); set('KeyS', s.speed > 17);
        __gl.calls = 0; __gl.tris = 0;
        __tick(1);
        __peak.calls = Math.max(__peak.calls, __gl.calls); __peak.tris = Math.max(__peak.tris, Math.round(__gl.tris));
        if (e.state().finished) break;
      }
      const s = window.__engine.state();
      return { progress: +s.progress.toFixed(3), speed: +s.speed.toFixed(1), finished: s.finished, hud: document.getElementById('hud').innerText.replace(/\n/g, ' | ').slice(0, 300) };
    };
  });
  await p.addInitScript((save) => { for (const [k, v] of Object.entries(save)) localStorage.setItem(k, v); }, JSON.parse(process.env.SAVE || '{}'));
  await p.goto(process.argv[2] || 'http://localhost:5198/', { waitUntil: 'load' });
  await p.waitForFunction(() => document.querySelector('#hud button'), null, { timeout: 60000 });
  await p.waitForTimeout(4000); // asset loads
  const snap = async (name) => {
    await p.evaluate(() => { __gl.calls = 0; __gl.tris = 0; __draw = true; __tick(1); __draw = false; });
    console.log(name, 'gl', await p.evaluate(() => ({ calls: __gl.calls, tris: Math.round(__gl.tris) })));
    await p.evaluate(() => { __draw = true; __tick(1); __draw = false; });
    await p.screenshot({ path: `/tmp/${process.env.P || ""}${name}.png` });
  };
  await p.evaluate(() => { __draw = true; __tick(2); __draw = false; });
  await p.click('#hud button');
  await p.evaluate(() => __tick(120));
  for (let k = 0; k < +(process.env.K || 14); k++) {
    const r = await p.evaluate(() => __pilot(300));
    console.log(k, JSON.stringify(r));
    if (k === 1 || k === 5) await snap('mid' + k);
    if (r.finished) break;
  }
  await p.evaluate(() => __tick(90)); // the beat at the line, then the results
  const results = await p.evaluate(() => document.querySelector('#hud .menu:not([hidden]) h1')?.textContent);
  console.log('results', results);
  if (!results || results === 'Run over') errs.push('run did not finish');
  await snap('end');
  const peak = await p.evaluate(() => __peak);
  console.log('peak gl', peak);
  if (peak.calls > 400 || peak.tris > 1e6) errs.push('over frame budget (400 draws, 1M triangles)');
  console.log('errors:', errs.slice(0, 8));
  process.exitCode = errs.length ? 1 : 0;
  await b.close();
})();
