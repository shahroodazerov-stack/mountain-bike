import test from 'node:test';
import assert from 'node:assert/strict';
import { createCoach } from './coach.js';

test('every hint is shown in turn and then they stop', () => {
  const coach = createCoach();
  const nothing = { c: { throttle: 0, brake: 0, lean: 0 }, speed: 0, airborne: false, airTime: 0, pumps: 0, manual: 0, chain: 0, flip: 0 };
  const seen = new Set();
  for (let i = 0; i < 20; i++) {
    seen.add(coach.update(0, nothing));
    coach.update(30, nothing); // timed out
  }
  seen.delete('');
  assert.equal(seen.size, 9);
  assert.ok([...seen].every((hint) => !hint.includes('{')), 'a key name was not filled in');
});

test('practice lessons pass one at a time, on a landed trick', async () => {
  const { createLessons } = await import('./coach.js');
  const lessons = createLessons();
  assert.match(lessons.hint(false), /^Lesson 1\/6, Grabs/);
  assert.equal(lessons.event({ type: 'land', label: 'Whip' }), null); // not this lesson yet
  assert.equal(lessons.event({ type: 'bail' }), null);
  for (const [name, e] of [['Grabs', 'Tabletop'], ['Whip', 'Whip'], ['Pumps', 'Air + Pump'], ['Spins', '180 Spin'], ['Flips', 'Backflip']]) {
    assert.equal(lessons.event({ type: 'land', label: e }), name);
  }
  assert.equal(lessons.event({ type: 'wall' }), 'Wall rides');
  assert.equal(lessons.done, true);
});
