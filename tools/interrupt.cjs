// Everything that can interrupt a run: pause, settings, photo mode, restart, quit and replay.
// The renderer is stubbed and the finish is forced, so this is quick. Same needs as playtest.cjs.
// Args: [base url], default http://localhost:5198/
const { chromium } = require('playwright');
const assert = require('assert');

(async () => {
  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: 960, height: 540 } });
  const errs = [];
  p.on('pageerror', (e) => errs.push(e.message));
  p.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
  await p.route(/\/src\/render\/index\.js(\?.*)?$/, (r) => r.fulfill({ contentType: 'text/javascript', body: 'export function createRenderer() { return { draw() {}, setLook() {}, setQuality() {}, setCamera() {}, setShake() {} }; }' }));
  await p.route(/\/src\/engine\.js(\?.*)?$/, async (r) => {
    const res = await r.fetch();
    const body = (await res.text()).replace(/return \{(\s*)length,/, 'return window.__engine = {$1length,');
    await r.fulfill({ response: res, body });
  });
  await p.addInitScript(() => {
    let cbs = [], t = performance.now();
    window.requestAnimationFrame = (f) => cbs.push(f);
    window.__tick = (n) => { for (let i = 0; i < n; i++) { t += 1000 / 30; const q = cbs; cbs = []; q.forEach((f) => f(t)); } };
  });
  await p.goto(new URL('?stage=1', process.argv[2] || 'http://localhost:5198/').href);
  await p.waitForSelector('#hud button', { timeout: 60000 });

  const tick = (n) => p.evaluate((n) => __tick(n), n);
  const press = async (key) => { await p.keyboard.press(key); await tick(2); };
  const click = async (name) => { await p.locator('#hud .menu').getByRole('button', { name, exact: typeof name === 'string' }).click(); await tick(2); };
  const flip = async (name) => { await p.getByLabel(name).click(); await tick(1); };
  const title = () => p.evaluate(() => document.querySelector('#hud .menu:not([hidden]) h1')?.textContent ?? '');
  const clock = () => p.evaluate(() => { const [m, s] = document.querySelector('#hud [data-k=time]').textContent.split(':'); return m * 60 + +s; });
  const hud = (key) => p.locator(`#hud [data-k=${key}]`).textContent();
  const finish = async () => {
    await p.evaluate(() => { const e = __engine, state = e.state, reset = e.reset; e.state = () => ({ ...state(), finished: true, progress: 1 }); window.__undo = () => { e.state = state; e.reset = reset; }; });
    await tick(90);
    await p.evaluate(() => __undo());
  };
  const riding = async (what) => {
    const before = await clock();
    await tick(30);
    assert((await title()) === '' && (await clock()) > before, `${what}: not riding`);
  };
  const frozen = async (what) => {
    const before = await clock();
    await tick(30);
    assert((await clock()) === before, `${what}: the clock kept running`);
  };
  const restarted = async (what) => {
    assert((await title()) === '' && (await clock()) < 0.5, `${what}: did not start over`);
    await tick(120);
    await riding(what);
  };

  const step = async (what, run) => { await run(); console.log('ok', what); };
  try {
    await step('drop in', async () => { await click('Drop in'); await tick(150); await riding('drop in'); });
    await step('pause and resume', async () => {
      await press('Escape'); assert.equal(await title(), 'Paused'); await frozen('pause');
      await click('Resume'); await riding('resume');
    });
    await step('controls sheet', async () => { await press('Escape'); await click('Controls'); await click('Back'); assert.equal(await title(), 'Paused'); });
    await step('settings mid-run', async () => {
      await click('Settings');
      for (const name of ['Show speed in mph', /^Landing help/, 'Large text', 'Show riding hints']) await flip(name);
      await click('Back'); assert.equal(await title(), 'Paused'); await frozen('settings');
      await click('Resume'); await riding('after settings');
      assert.equal(await hud('unit'), 'mph');
    });
    await step('photo mode', async () => {
      await press('Escape'); await click('Photo mode');
      assert.equal(await title(), ''); await frozen('photo mode');
      await press('Escape'); assert.equal(await title(), 'Paused');
      await click('Resume'); await riding('after photo mode');
    });
    await step('restart key', async () => { await press('Backspace'); await restarted('restart key'); });
    await step('restart from pause', async () => { await press('Escape'); await click('Restart run'); await restarted('restart from pause'); });
    await step('quit to menu', async () => {
      await press('Escape'); await click('Quit to menu'); assert.equal(await title(), 'Ridgefall');
      await press('Backspace'); assert.equal(await title(), 'Ridgefall', 'restart does nothing on the menu');
      await click(/^Drop in/); await tick(120); await riding('after quit');
    });
    await step('results', async () => { await finish(); assert.match(await title(), /Finished|New best/); });
    await step('replay and back', async () => {
      await click('Watch replay'); assert.equal(await title(), ''); await tick(30);
      await press('Enter'); await press('Escape'); assert.match(await title(), /Finished|New best/);
    });
    await step('restart during replay', async () => { await click('Watch replay'); await press('Backspace'); await restarted('restart during replay'); });
    await step('career from results', async () => {
      await finish(); await click('Career'); await click('Back'); assert.equal(await title(), 'Ridgefall');
      await press('Backspace'); assert.equal(await title(), 'Ridgefall', 'the finished run stays finished');
    });
  } catch (error) {
    errs.push(error.message);
  }
  console.log('errors:', errs.slice(0, 8));
  process.exitCode = errs.length ? 1 : 0;
  await b.close();
})();
