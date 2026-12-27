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
