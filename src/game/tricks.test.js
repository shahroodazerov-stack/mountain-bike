import assert from 'node:assert';
import { test } from 'node:test';
import { createTricks } from './tricks.js';
import { GOALS, newRun } from './goals.js';

const AIR = { airborne: true, spin: 0, flip: 0 };
const GROUND = { airborne: false, spin: 0, flip: 0 };
const jump = (t, secs, step) => { for (let i = 1; i <= secs * 120; i++) step(i / 120); };

test('short hop scores nothing', () => {
  const t = createTricks();
  jump(t, 0.2, () => t.update(1 / 120, AIR, 0));
  assert.equal(t.update(1 / 120, GROUND, -1), null);
  assert.equal(t.score, 0);
});

test('released grab lands, held grab bails', () => {
  const t = createTricks();
  jump(t, 1, (s) => t.update(1 / 120, AIR, s < 0.6 ? 0 : -1));
  const e = t.update(1 / 120, GROUND, -1);
  assert.equal(e.type, 'land');
  assert.equal(e.label, 'Tabletop');
  assert.ok(t.score > 300);
  jump(t, 1, () => t.update(1 / 120, AIR, 0));
  assert.equal(t.update(1 / 120, GROUND, 0).type, 'bail');
  assert.equal(t.streak, 0);
});

test('engine flip and spin radians name the trick', () => {
  for (const [jumpState, label] of [[{ flip: 6 }, 'Backflip'], [{ flip: -6 }, 'Frontflip'], [{ spin: -6.2 }, '360 Spin']]) {
    const t = createTricks();
    jump(t, 1, () => t.update(1 / 120, { ...AIR, ...jumpState }, -1));
    assert.equal(t.update(1 / 120, GROUND, -1).label, label);
  }
});

test('repeating the same trick pays half multiplier value', () => {
  const t = createTricks();
  const land = () => { jump(t, 1, (s) => t.update(1 / 120, AIR, s < 0.6 ? 0 : -1)); return t.update(1 / 120, GROUND, -1); };
  const a = land(), b = land();
  assert.equal(b.repeat, true);
  assert.equal(b.points, Math.round((a.points * b.mult) / a.mult / 2));
});

test('goals read the run tally', () => {
  const run = { ...newRun(), tricks: ['Backflip + Tabletop'], finished: true, time: 105 };
  assert.deepEqual(GOALS[0].map(([, done]) => done(run)), [true, true, true]);
  assert.deepEqual(GOALS[1].map(([, done]) => done(run)), [false, true, false]);
});
