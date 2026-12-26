import assert from 'node:assert';
import { test } from 'node:test';
import { createTricks } from './tricks.js';

const ID = [0, 0, 0, 1];
const jump = (t, secs, step) => { for (let i = 1; i <= secs * 120; i++) step(i / 120); };

test('short hop scores nothing', () => {
  const t = createTricks();
  jump(t, 0.2, () => t.update(1 / 120, true, ID, 0));
  assert.equal(t.update(1 / 120, false, ID, -1), null);
  assert.equal(t.score, 0);
});

test('released grab lands, held grab bails', () => {
  const t = createTricks();
  jump(t, 1, (s) => t.update(1 / 120, true, ID, s < 0.6 ? 0 : -1));
  const e = t.update(1 / 120, false, ID, -1);
  assert.equal(e.type, 'land');
  assert.equal(e.label, 'Tabletop');
  assert.ok(t.score > 300);
  jump(t, 1, () => t.update(1 / 120, true, ID, 0));
  assert.equal(t.update(1 / 120, false, ID, 0).type, 'bail');
  assert.equal(t.streak, 0);
});

test('full rotation about x is a flip, about y a 360', () => {
  for (const [axis, label] of [[0, 'Backflip'], [1, '360 Spin']]) {
    const t = createTricks();
    jump(t, 1, (s) => {
      const q = [0, 0, 0, Math.cos(Math.PI * s)];
      q[axis] = Math.sin(Math.PI * s);
      t.update(1 / 120, true, q, -1);
    });
    assert.equal(t.update(1 / 120, false, ID, -1).label, label);
  }
});
