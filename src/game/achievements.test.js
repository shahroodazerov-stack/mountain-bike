import assert from 'node:assert';
import { test } from 'node:test';
import { newRun } from './goals.js';

const data = new Map();
globalThis.localStorage = { getItem: (k) => data.get(k) ?? null, setItem: (k, v) => data.set(k, String(v)) };
const { achieve, earned, ACHIEVEMENTS } = await import('./achievements.js');
const { STAGES, PRACTICE, addStats, stats } = await import('./career.js');

test('the run being ridden counts, once, without being saved to the stats', () => {
  assert.equal(new Set(ACHIEVEMENTS.map(([id]) => id)).size, ACHIEVEMENTS.length);
  const run = { ...newRun(), tricks: ['Backflip + Tabletop', '360 Spin'], combo: 5 };
  assert.deepEqual(achieve({ run, stage: STAGES[0], distance: 300 }), ['Upside down', 'Round trip', 'On a roll']);
  assert.deepEqual(achieve({ run, stage: STAGES[0], distance: 300 }), []);
  assert.equal(stats().runs, 0);
  assert.equal(earned().length, 3);
});

test('a clean finish counts on a career stage only', () => {
  data.clear();
  const run = { ...newRun(), finished: true };
  addStats(run, 1200);
  assert.deepEqual(achieve({ run, stage: PRACTICE }), ['First descent']);
  assert.deepEqual(achieve({ run, stage: STAGES[0] }), ['Not a scratch']);
});

test('the newer modes have their own', () => {
  data.clear();
  const run = { ...newRun(), finished: true };
  data.set('ridgefall.bestTour', JSON.stringify({ wins: 1 }));
  data.set('ridgefall.crews', JSON.stringify({ ironroot: 12 }));
  const got = achieve({ run, stage: { id: 'weekly', region: -1 } });
  for (const name of ['This week’s line', 'Grand tour', 'Full colours']) assert.ok(got.includes(name), name);
});
