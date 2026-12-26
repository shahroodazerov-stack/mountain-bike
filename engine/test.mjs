// Self-check: node engine/test.mjs
import assert from 'node:assert/strict';
import { createEngine } from '../src/engine.js';

// autopilot: chase a point ahead on the trail
function drive(e, seconds, speedCap = 16) {
  const r = { crashes: 0, jumps: 0, maxSpeed: 0, finishedAt: null };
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
    });
    const n = e.state();
    assert.ok(n.pos.every(Number.isFinite) && n.quat.every(Number.isFinite), 'finite state');
    if (n.crashed && !was.crashed) r.crashes++;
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
