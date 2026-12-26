import assert from 'node:assert';
import { test } from 'node:test';
import { sample, replay } from './ghost.js';

test('records ten times a second and interpolates', () => {
  const rec = [];
  for (let i = 0; i <= 24; i++) sample(rec, i / 120, { pos: [i, 0, 0], quat: [0, 0, 0, 1] });
  assert.equal(rec.length, 3);
  assert.deepEqual(replay(rec, 0.05).pos, [6, 0, 0]);
  assert.equal(replay(rec, 9), null);
  assert.equal(replay(undefined, 0), null);
});
