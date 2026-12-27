// Everything that can interrupt a run: pause, settings, photo mode, restart, quit and replay.
// The renderer is stubbed and the finish is forced, so this is quick. Same needs as playtest.cjs.
// Args: [base url], default http://localhost:5198/
const { chromium } = require('playwright');
const assert = require('assert');

(async () => {
  const b = await chromium.launch();
  const context = await b.newContext({ viewport: { width: 960, height: 540 } });
  const p = await context.newPage();
  const errs = [];
  p.on('pageerror', (e) => errs.push(e.message));
  p.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
  await context.route(/\/src\/render\/index\.js(\?.*)?$/, (r) => r.fulfill({ contentType: 'text/javascript', body: 'export function createRenderer() { return { draw() {}, setLook() {}, setQuality() {}, setCamera() {}, setShake() {}, setBike(id) { window.__look = id; } }; }' }));
  await context.route(/\/src\/engine\.js(\?.*)?$/, async (r) => {
    const res = await r.fetch();
    const body = (await res.text()).replace(/return \{(\s*)length,/, 'return window.__engine = {$1length,');
    await r.fulfill({ response: res, body });
  });
  await p.addInitScript(() => {
    const pad = { mapping: 'standard', axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, () => ({ value: 0 })) };
    window.__pad = { pad, on: false };
    navigator.getGamepads = () => [window.__pad.on ? pad : null];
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
    // the same again with a gamepad alone: standard mapping, A 0, B 1, Back 8, Start 9, d-pad 12-15
    const set = (i, v) => p.evaluate(([i, v]) => { __pad.pad.buttons[i].value = v; }, [i, v]);
    const tap = async (i) => { await set(i, 1); await tick(1); await set(i, 0); await tick(1); };
    const [A, B, BACK, START, DOWN, LEFT] = [0, 1, 8, 9, 13, 14];
    const focused = () => p.evaluate(() => { const e = document.activeElement; return (e.closest('label') ?? e).textContent; });
    const pick = async (name) => { // d-pad down until the focus is on it
      for (let i = 0; i < 60; i++) {
        const at = await focused();
        if (typeof name === 'string' ? at === name : name.test(at)) return;
        await tap(DOWN);
      }
      throw new Error(`gamepad cannot reach ${name} on ${await title()}`);
    };
    const choose = async (name) => { await pick(name); await tap(A); };
    const at = async (name) => assert.equal(await title(), name);
    const visit = async (button, name, inside = async () => {}) => {
      const from = await title();
      await choose(button); await at(name); await inside(); await tap(B); await at(from);
    };
    await step('pad: the highlight shows after the mouse was used', async () => {
      await p.mouse.click(2, 2);
      await p.evaluate(() => { __pad.on = true; });
      await tap(13);
      await p.waitForTimeout(300); // the background fades in
      assert.equal(await p.evaluate(() => getComputedStyle(document.activeElement).backgroundColor), 'rgb(255, 176, 32)');
    });
    await step('pad: every menu', async () => {
      await p.evaluate(() => { __pad.on = true; });
      await at('Ridgefall');
      await visit(/^Career/, 'Career');
      await visit('More tracks', 'More tracks', () => visit('Free ride', 'Free ride', () => choose('Random number')));
      await visit('Rider', 'Rider', async () => { await visit(/^Loadout/, 'Loadout', () => choose('Ironroot')); await visit(/^Jersey/, 'Rider style'); await visit(/^Achievements/, 'Achievements'); });
      await visit('How to ride', 'How to ride', () => visit('Trick book', 'Trick book'));
    });
    await step('pad: every setting', () => visit('Settings', 'Settings', async () => {
      for (const name of ['Music volume', 'Effects volume']) {
        await pick(name);
        const value = () => p.evaluate(() => Number(document.activeElement.value));
        const before = await value();
        await tap(LEFT);
        assert((await value()) < before, `${name} did not move`);
      }
      for (const name of ['mph', 'riding hints', 'Landing help', 'Large text', 'Camera shake', 'rumble', 'Low graphics']) {
        await pick(new RegExp(name));
        const on = () => p.evaluate(() => document.activeElement.checked);
        const before = await on();
        await tap(A); assert.notEqual(await on(), before, `${name} did not flip`);
        await tap(A);
      }
      await visit('Keyboard controls', 'Keys');
      await visit('Credits', 'Credits', async () => { // taller than a small window: the right stick scrolls it
        await p.setViewportSize({ width: 800, height: 450 });
        const top = () => p.evaluate(() => document.querySelector('#hud .menu').scrollTop);
        const stick = async (v) => { await p.evaluate((v) => { __pad.pad.axes[3] = v; }, v); await tick(30); await p.evaluate(() => { __pad.pad.axes[3] = 0; }); };
        await stick(-1); assert.equal(await top(), 0, 'right stick did not scroll up');
        await stick(1); assert((await top()) > 50, 'right stick did not scroll down');
        await p.setViewportSize({ width: 960, height: 540 });
      });
    }));
    await step('pad: drop in and pause', async () => {
      await choose(/^Drop in/); await tick(150); await riding('pad drop in');
      await tap(START); await at('Paused'); await frozen('pad pause');
      await tap(START); await riding('Start resumes');
      await tap(START); await visit('Controls', 'Controls'); await visit('Settings', 'Settings');
      await tap(B); await riding('B resumes');
    });
    await step('pad: photo mode', async () => {
      await tap(START); await choose('Photo mode'); await frozen('pad photo');
      const saved = p.waitForEvent('download', { timeout: 10000 });
      await tap(A); await saved;
      await tap(B); await at('Paused'); await choose('Resume'); await riding('after pad photo');
    });
    await step('pad: unplug and plug back in', async () => {
      await p.evaluate(() => { __pad.on = false; dispatchEvent(new Event('gamepaddisconnected')); });
      await tick(2); await at('Paused'); await frozen('unplugged');
      await p.evaluate(() => { __pad.on = true; });
      await tick(2); await tap(A); await riding('plugged back in');
    });
    await step('pad: hold Back restarts', async () => {
      await set(BACK, 1); await tick(1); await p.waitForTimeout(800); await tick(1); await set(BACK, 0);
      await restarted('hold Back');
    });
    await step('pad: restart and quit from pause', async () => {
      await tap(START); await choose('Restart run'); await restarted('pad restart');
      await tap(START); await choose('Quit to menu'); await at('Ridgefall');
    });
    await step('pad: results, replay and career', async () => {
      await choose(/^Drop in/); await tick(150); await finish();
      await choose('Watch replay'); await at(''); await tick(10); await tap(A); await tap(B);
      assert.match(await title(), /Finished|New best/);
      await choose('Ride again'); await tick(150); await finish();
      await choose('Career'); await at('Career'); await tap(B); await at('Ridgefall');
    });
    const load = async (go) => { // picking a track loads it: a new page
      await Promise.all([p.waitForEvent('load'), go()]);
      await p.waitForSelector('#hud .menu button', { timeout: 60000 });
      await tick(2);
    };
    const offer = (i) => p.locator('#hud .menu').getByRole('button', { name: /pays ×/ }).nth(i);
    const lives = async () => (await hud('lives')).length;
    const dropIn = async () => { await click('Drop in'); await tick(150); await riding('tour leg'); };
    await step('tour: a whole one, mouse and keys', async () => {
      await click('Tour'); await click('Start tour'); await at('Tour · leg 1 of 5');
      await load(() => offer(0).click());
      await dropIn(); assert.equal(await lives(), 5);
      await press('Backspace'); assert.equal(await lives(), 5, 'one stray press costs nothing'); await riding('after one press');
      await press('Backspace'); assert.equal(await lives(), 4, 'restart costs a life'); await tick(120);
      await press('Escape'); await click('Quit to menu'); await click('Continue tour'); await dropIn();
      assert.equal(await lives(), 3, 'quitting does not give the leg back');
      for (let leg = 1; leg <= 5; leg++) {
        await finish(); await at(leg < 5 ? 'Leg clear' : 'Tour complete');
        await press('Backspace'); assert.match(await title(), /Leg clear|Tour complete/, 'no restart after the line');
        if (leg === 5) break;
        await click('Continue tour'); await at('Camp');
        if (leg === 1) { // this camp and pick with the gamepad
          await p.evaluate(() => { __pad.on = true; });
          await choose('+1 life'); await at('Tour · leg 2 of 5');
          await pick(/lives back/);
          await load(async () => { await set(A, 1); await tick(1); });
        } else {
          await click(/^Armour/);
          await load(() => offer(leg < 4 ? 1 : 0).click());
        }
        await dropIn();
        if (leg === 1) { // photo mode inside a leg, and the replay of the next finish
          await press('Escape'); await click('Photo mode'); await press('Escape'); await click('Resume'); await riding('photo inside a leg');
        }
        if (leg === 2) {
          await finish(); await click('Watch replay'); await press('Backspace'); await at('');
          await press('Escape'); await at('Leg clear'); await click('Continue tour'); await at('Camp');
          await click(/^Armour/); await load(() => offer(0).click()); await dropIn(); leg++;
        }
      }
      await click('Tour screen'); await at('Tour');
      assert.match(await p.locator('#hud .menu').textContent(), /Best tour: \d+ pts, completed/);
    });
    await step('tour: running out of lives ends it', async () => {
      await click('Start tour'); await load(() => offer(0).click()); await dropIn();
      for (let i = 0; i < 4; i++) { await press('Backspace'); await press('Backspace'); await tick(120); }
      assert.equal(await lives(), 1);
      await press('Backspace'); await press('Backspace'); await at('Tour');
      assert.match(await p.locator('#hud .menu').textContent(), /Out of lives/);
      await click('Back'); await at('Ridgefall');
    });
    await step('bike: picked, kept and ridden', async () => {
      await click('Rider'); await click(/^Loadout/); await click('Downhill');
      assert.equal(await p.evaluate(() => window.__look), 'downhill', 'the renderer shows the new bike');
      await load(() => p.evaluate(() => location.reload())); // the tour's page, so it opens the tour screen
      await click('Back'); await click('Rider'); await click(/^Loadout: Downhill/); await click('Back'); await click('Back');
      await p.evaluate(() => { const set = __engine.setBike; __engine.setBike = (id) => { window.__bike = id; set(id); }; });
      await click(/^Drop in/); await tick(2);
      assert.equal(await p.evaluate(() => window.__bike), 'downhill');
      await press('Escape'); await click('Quit to menu');
    });
    await step('crew: picked, counted and rewarded', async () => {
      await click('Rider'); await click(/^Loadout/); await click('Ironroot'); await click('Back'); await click('Back');
      await p.evaluate(() => localStorage.setItem('ridgefall.crews', '{"ironroot":1}'));
      await click(/^Drop in/); await tick(150); await finish();
      assert.match(await p.locator('#hud .menu').textContent(), /Ironroot: \+1 \(2\/12\) · New jersey colour: Ironroot/);
      await click('Main menu'); await click('Rider'); await click('Jersey and frame');
      await p.locator('#hud .row button').filter({ hasText: /^Ironroot$/ }).first().click(); await tick(2);
      await click('Back'); await click('Back'); await at('Ridgefall');
    });
    const saved = () => p.evaluate(() => JSON.parse(localStorage.getItem('ridgefall.tour')));
    await step('tour: back button and a second tab change nothing', async () => {
      await click('Tour'); await click('Start tour'); await load(() => offer(0).click());
      await Promise.all([p.waitForEvent('load'), p.goBack()]);
      await p.waitForSelector('#hud .menu button', { timeout: 60000 }); await tick(2);
      assert.equal((await saved()).pick, 0);
      assert.equal(await offer(0).count(), 0, 'no second pick after going back');
      await click('Back'); await click('Back'); await at('Ridgefall'); // back lands on the page before the tour: its stage briefing
      await click('Continue tour'); await load(() => p.locator('#hud .menu').getByRole('button', { name: /^Ride / }).click());
      await dropIn(); await finish(); await click('Continue tour'); await at('Camp');
      // the same camp open twice: only the first pick counts
      const other = await context.newPage(); // stubbed like the first
      await other.goto(p.url()); await other.waitForSelector('#hud .menu button', { timeout: 60000 });
      await click(/^Armour/);
      await other.getByRole('button', { name: /^Grip tyres/ }).click();
      assert.equal((await saved()).perk, 'armour');
      await other.close();
      await click('Abandon tour'); await click('Abandon'); await at('Tour');
    });
    await step('tour: a broken save is just no tour', async () => {
      await p.evaluate(() => { localStorage.setItem('ridgefall.tour', '{"phase":"ride","lives":1e9}'); localStorage.setItem('ridgefall.bestTour', '[1'); });
      await load(() => p.evaluate(() => location.reload()));
      await at('Tour'); await click('Start tour'); await at('Tour · leg 1 of 5');
    });
    await step('weekly: briefing, ride, copy result, loadout and back', async () => {
      await load(() => p.goto(new URL('?stage=weekly', p.url()).href));
      await at('Weekly challenge'); await click(/^Loadout/); await click('Back'); await at('Weekly challenge');
      await dropIn(); assert.equal(await lives(), 5); await finish();
      await p.locator('#hud .menu').getByRole('button', { name: 'Copy result' }).waitFor();
    });
  } catch (error) {
    errs.push(error.message);
  }
  console.log('errors:', errs.slice(0, 8));
  process.exitCode = errs.length ? 1 : 0;
  await b.close();
})();
