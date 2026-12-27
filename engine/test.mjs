// Self-check: node engine/test.mjs
import assert from 'node:assert/strict';
import { createEngine } from '../src/engine.js';

// autopilot: chase a point ahead on the trail
function drive(e, seconds, speedCap = 16, tuck = 0) {
  const r = { crashes: 0, crashAt: [], jumps: 0, maxSpeed: 0, air: [], finishedAt: null };
  let was = e.state();
  for (let i = 0; i < seconds * 60; i++) {
    const s = e.state();
    const [tx, , tz] = e.trackPoint(s.progress + 10 / e.length);
    const [, qy, , qw] = s.quat;
    const yaw = 2 * Math.atan2(qy, qw);
    let err = Math.atan2(-(tx - s.pos[0]), -(tz - s.pos[2])) - yaw;
    err = Math.atan2(Math.sin(err), Math.cos(err));
    e.step(1 / 60, {
      steer: s.airborne ? 0 : Math.max(-1, Math.min(1, -err * 3)),
      throttle: s.speed < speedCap ? 1 : 0,
      brake: s.speed > speedCap + 1 ? 0.5 : 0,
      lean: tuck,
    });
    const n = e.state();
    assert.ok(n.pos.every(Number.isFinite) && n.quat.every(Number.isFinite), 'finite state');
    if (n.crashed && !was.crashed) { r.crashes++; r.crashAt.push(Math.round(n.progress * e.length)); }
    if (was.airborne && !n.airborne) r.air.push([Math.round(n.progress * e.length), +was.airTime.toFixed(2)]);
    if (n.airTime > 0.3 && was.airTime <= 0.3) r.jumps++;
    r.maxSpeed = Math.max(r.maxSpeed, n.speed);
    if (n.finished) { r.finishedAt = i / 60; break; }
    was = n;
  }
  return r;
}

for (const seed of [1, 2, 3, 4, 5, 6, 42, 1000]) {
  const e = await createEngine(seed);
  const r = drive(e, 240);
  console.log(seed, r);
  assert.ok(r.finishedAt, 'autopilot reaches the finish');
  assert.ok(r.jumps >= 8, 'course has air');
  assert.ok(r.crashes <= 3, 'trail is rideable');
  assert.ok(r.maxSpeed > 12 && r.maxSpeed < 35, 'plausible speed');
}

const a = await createEngine(7), b = await createEngine(7);
drive(a, 10); drive(b, 10);
assert.deepEqual(a.state(), b.state(), 'deterministic');
a.step(NaN, { steer: NaN });
assert.ok(a.state().pos.every(Number.isFinite), 'bad input ignored');
console.log('engine ok');

const c = await createEngine(1);
for (let i = 0; i < 60; i++) c.step(1 / 60, { brake: 1, steer: 1 });
assert.ok(c.state().speed < 1 && Math.abs(c.state().quat[1]) > 0.2, 'a stopped bike can still pivot');
console.log('pivot ok');

// air spin is fast enough for a 360, and a turn held over the lip does not spin
for (const [holdFromStart, spins] of [[false, true], [true, false]]) {
  const e = await createEngine(1);
  let s = e.state();
  while (!s.airborne) { e.step(1 / 120, { throttle: 1, jump: s.progress * e.length < 30, steer: holdFromStart && s.progress * e.length >= 30 ? 0.05 : 0 }); s = e.state(); }
  let t = 0;
  while (s.airborne && t < 0.5) { e.step(1 / 120, { steer: holdFromStart ? 0.05 : 1 }); s = e.state(); t += 1 / 120; }
  assert.equal(Math.abs(s.spin) / t > 5, spins, `spin ${s.spin.toFixed(2)} after ${t.toFixed(2)} s`);
}
console.log('spin ok');

// releasing hop just after leaving a lip still adds the hop
const lipRise = async (release) => {
  const e = await createEngine(1);
  let s = e.state();
  while (s.progress * e.length < 60 || !s.airborne) { e.step(1 / 120, { throttle: 1, jump: s.progress * e.length >= 60 }); s = e.state(); }
  for (let i = 0; i < 4; i++) e.step(1 / 120, { jump: true });
  e.step(1 / 120, { jump: !release });
  return e.state().vel[1];
};
assert.ok((await lipRise(true)) - (await lipRise(false)) > 1.5, 'late hop counts');
console.log('late hop ok');

// crawling riders can always climb out of the ditches
for (const seed of [1, 2, 3]) assert.ok(drive(await createEngine(seed), 900, 3).finishedAt, 'no traps');
console.log('no traps ok');

const r = await createEngine(1);
drive(r, 20);
r.respawn();
assert.ok(r.state().speed > 4 && !r.state().airborne, 'respawn rolls');
r.step(1 / 60);
assert.ok(!r.state().crashed && !r.state().airborne, 'respawn is stable');
console.log('respawn ok');

// tucking is faster, braking turns tighter, and a tuck held over lips never flips
const ride = async (input, seconds) => {
  const e = await createEngine(1);
  for (let i = 0; i < seconds * 120; i++) e.step(1 / 120, input(e.state(), i / 120));
  return e.state();
};
const straight = (lean) => () => ({ throttle: 1, lean });
assert.ok((await ride(straight(1), 3)).speed > (await ride(straight(0), 3)).speed + 0.2, 'tuck is faster');
const yaw = (s) => Math.abs(2 * Math.atan2(s.quat[1], s.quat[3]));
const corner = (brake) => (s, t) => (t < 3 ? { throttle: 1 } : { steer: 1, brake });
assert.ok(yaw(await ride(corner(0.6), 3.5)) > yaw(await ride(corner(0), 3.5)) * 1.1, 'brake turns tighter');
const tucked = await createEngine(1);
const t = drive(tucked, 240, 40, 1);
assert.ok(t.finishedAt && t.crashes <= 4, `tucked run ${JSON.stringify(t)}`);
console.log('tuck ok', t);

// pump: a jump tapped just before touchdown adds speed
const pumpRun = async (tapAt) => {
  const e = await createEngine(1);
  let s = e.state();
  while (!(s.airborne && s.progress * e.length > 60)) { e.step(1 / 120, { throttle: 1 }); s = e.state(); }
  let air = 0;
  while (s.airborne) { const prev = s.airTime; e.step(1 / 120, { jump: tapAt !== null && prev > tapAt }); s = e.state(); if (s.airborne) air = s.airTime; }
  return { air, pumps: s.pumps, speed: s.speed };
};
const plain = await pumpRun(null), pumped = await pumpRun(plain.air - 0.1);
assert.ok(pumped.pumps === 1 && plain.pumps === 0 && pumped.speed > plain.speed + 1.5, JSON.stringify({ plain, pumped }));
console.log('pump ok');
// sketchy: tipped well off the slope at touchdown, but not far enough to fall
const tipped = async (hold, assist) => {
  const e = await createEngine(1);
  e.setAssist(assist);
  let s = e.state();
  while (!(s.airborne && s.progress * e.length > 60)) { e.step(1 / 120, { throttle: 1 }); s = e.state(); }
  for (let t = 0; e.state().airborne; t += 1 / 120) e.step(1 / 120, { throttle: 1, lean: t < hold ? 1 : 0 });
  return e.state();
};
const tips = [];
for (let hold = 0; hold < 0.6; hold += 0.02) tips.push(await tipped(hold));
assert.ok(tips[0].sketchy === 0 && !tips[0].crashed, 'straight landing is clean');
assert.ok(tips.some((s) => s.sketchy === 1 && !s.crashed), 'some tilt is saved sketchy');
console.log('sketchy ok');
const hard = tips.findIndex((s) => s.crashed);
assert.ok(hard > 0 && !(await tipped(hard * 0.02, true)).crashed, 'assist saves a landing that otherwise crashes');
console.log('assist ok');
const wheelie = await ride(() => ({ throttle: 1, lean: -1 }), 2);
assert.ok(wheelie.manual > 0.3 && wheelie.surface === 'dirt', 'manual lifts');
console.log('manual ok');

// features line up with the terrain, and wall rides are rideable
for (const seed of [1, 2, 3]) {
  const e = await createEngine(seed);
  const walls = e.features.filter((f) => f.type === 'wall');
  assert.equal(walls.length, 3);
  assert.equal(e.features.filter((f) => f.type === 'ledge').length, 4);
  for (const w of walls) {
    const [x] = e.trackPoint(w.s / e.length);
    assert.ok(e.height(x + w.side * 6, -w.s) > e.height(x, -w.s) + 1.5, 'wall rises on its side');
  }
}
console.log('features ok');

// career stages: other seeds, styles and lengths
for (const [seed, opts] of [[11, { style: 2, length: 600 }], [12, { style: 1, length: 3000 }], [0, {}]]) {
  const e = await createEngine(seed, opts);
  assert.equal(e.length, opts.length ?? 1500);
  assert.ok(e.obstacles.some((o) => -o.z > e.length), 'scenery reaches the finish');
  const r = drive(e, 500);
  assert.ok(r.finishedAt && r.crashes <= 6, `stage ${seed} ${JSON.stringify(r)}`);
}
console.log('stages ok');

// shortcuts: rideable, shorter than the trail, and clear of trees
let shortcuts = 0;
for (const seed of [1, 2, 3, 5]) {
  const e = await createEngine(seed);
  for (const line of e.lines) {
    shortcuts++;
    assert.ok(!e.obstacles.some((o) => -o.z > line.from && -o.z < line.to && Math.abs(o.x - line.x(-o.z)) < o.radius + 0.5), 'clear');
    const via = async (aimX) => {
      const r = await createEngine(seed);
      let s = r.state(), t = 0, start = null, crashed = false;
      while (-s.pos[2] < line.to && t < 200) {
        const d = -s.pos[2] + 8, x = aimX(d) ?? r.trackPoint(d / r.length)[0];
        let err = Math.atan2(-(x - s.pos[0]), 8) - 2 * Math.atan2(s.quat[1], s.quat[3]);
        err = Math.atan2(Math.sin(err), Math.cos(err));
        r.step(1 / 60, { steer: s.airborne ? 0 : Math.max(-1, Math.min(1, -err * 3)), throttle: s.speed < 14 ? 1 : 0, brake: s.speed > 16 ? 0.6 : 0 });
        s = r.state(); t += 1 / 60;
        if (-s.pos[2] > line.from) { start ??= t; crashed ||= s.crashed; }
      }
      return { time: t - start, crashed };
    };
    const short = await via((d) => (d > line.from && d < line.to ? line.x(d) : null));
    assert.ok(!short.crashed, `seed ${seed} line at ${line.from}: ${JSON.stringify(short)}`);
  }
}
assert.ok(shortcuts >= 4, `found ${shortcuts} shortcuts`);
console.log('shortcuts ok', shortcuts);

// boss: every style, shortest and longest course, is cleared cleanly by a rider at trail speed
// 9 and 31 once landed off the trail beside the ramp, thrown there by a jump just before it
for (const [seed, length] of [[1, 1200], [2, 1600], [3, 2000], [12, 3000], [5, 1200], [9, 2600], [9, 2000], [31, 2000]]) {
  const e = await createEngine(seed, { length, boss: true });
  const boss = e.features.find((f) => f.boss);
  assert.ok(boss.type === 'gap' && boss.s === length - 90, 'boss sits near the finish');
  const r = drive(e, length / 6, 16);
  assert.ok(r.finishedAt, `boss course finishes, seed ${seed}`);
  assert.ok(!r.crashAt.some((s) => s > boss.s - 10 && s < boss.s + 60), `boss landed, seed ${seed}: ${r.crashAt}`);
  const flight = r.air.find(([s]) => s > boss.s);
  console.log('boss', seed, length, flight, r.crashAt);
  assert.ok(flight && flight[1] > 1.3, `boss gives big air, seed ${seed}: ${flight}`);
}
console.log('boss ok');
for (const seed of [1, 2, 3]) assert.ok(drive(await createEngine(seed, { wet: true }), 250, 14).finishedAt, `wet seed ${seed}`);
console.log('wet ok');

// bikes: each one finishes every style and clears the boss; they differ the way the menu says
const bikes = {};
for (const bike of ['enduro', 'downhill', 'hardtail']) {
  for (const [seed, length] of [[1, 1200], [2, 1600], [3, 2000], [12, 3000]]) {
    const e = await createEngine(seed, { length, boss: true });
    e.setBike(bike);
    const boss = e.features.find((f) => f.boss);
    const r = drive(e, length / 6, 16);
    assert.ok(r.finishedAt, `${bike} finishes seed ${seed}`);
    assert.ok(!r.crashAt.some((s) => s > boss.s - 10 && s < boss.s + 60), `${bike} lands the boss, seed ${seed}: ${r.crashAt}`);
    assert.ok(r.crashes <= 3, `${bike} can ride seed ${seed}: ${r.crashAt}`);
  }
  const e = await createEngine(1);
  e.setBike(bike);
  for (let i = 0; i < 180; i++) e.step(1 / 60, { throttle: 1 });
  bikes[bike] = e.state().progress;
}
assert.ok(bikes.hardtail > bikes.enduro && bikes.enduro > bikes.downhill, `off the line: ${JSON.stringify(bikes)}`);
console.log('bikes ok');
