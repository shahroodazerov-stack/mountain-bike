import assert from 'node:assert';
import { test } from 'node:test';
import { newRun } from './goals.js';

const data = new Map();
globalThis.localStorage = { getItem: (k) => data.get(k) ?? null, setItem: (k, v) => data.set(k, String(v)) };
const { CREWS, crew, credit, progress, rank } = await import('./crews.js');
const { settings } = await import('./store.js');
const { createTricks } = await import('./tricks.js');

test('a run counts for the crew ridden for, and ranks unlock colours once', () => {
  const run = { ...newRun(), tricks: ['Backflip + Tabletop', 'Air', 'Pump', '360 Spin + Pump'], combo: 4, finished: true };
  assert.deepEqual(credit(run), []); // nobody's crew yet
  settings.crew = 'skylarks';
  assert.deepEqual(credit(run), ['Skylarks: +3 (3/15)']);
  data.set('ridgefall.crews', '{"skylarks":14,"longline":8}');
  assert.deepEqual(credit(run), ['Skylarks: +3 (17/90)', 'New jersey colour: Skylarks']);
  settings.crew = 'longline';
  assert.equal(progress('longline'), 8); // kept while riding for another
  credit(run);
  assert.equal(rank('longline'), 1);
  settings.crew = 'ironroot';
  assert.deepEqual(credit({ ...run, crashes: 1 }), []);
  data.set('ridgefall.crews', '{"ironroot":"lots"}');
  assert.equal(progress('ironroot'), 0);
  settings.crew = 'gone';
  assert.equal(crew(), null);
});

test('each crew bonus changes the scoring it says it does', () => {
  const jump = (bonus) => {
    const t = createTricks();
    t.reset(bonus);
    for (let i = 0; i < 120; i++) t.update(1 / 120, { airborne: true, spin: 0, flip: 6.3 * i / 119 }, -1);
    return [t, t.update(1 / 120, { airborne: false, spin: 0, flip: 0 }, -1, 1)];
  };
  const bonus = (id) => CREWS.find((c) => c.id === id).ride;
  assert.equal(jump(bonus('skylarks'))[1].points, Math.round(jump()[1].points * 1.1));
  const linger = (ride) => {
    const [t] = jump(ride);
    let s = 0;
    for (; t.chain; s += 0.1) t.update(0.1, { airborne: false, spin: 0, flip: 0 }, -1);
    return s;
  };
  assert.ok(linger(bonus('longline')) - linger() > 0.85);
  const [plain] = jump();
  assert.equal(plain.bail(), 0);
  assert.equal(plain.score, 0);
  const [iron, landed] = jump(bonus('ironroot'));
  assert.equal(iron.bail(), Math.round(landed.points / 2));
  assert.equal(iron.score, Math.round(landed.points / 2));
  iron.reset();
  assert.equal(iron.bail(), 0); // the bonus lasts one run
});
