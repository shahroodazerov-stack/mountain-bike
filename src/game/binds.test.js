import assert from 'node:assert';
import { test } from 'node:test';

globalThis.localStorage = { getItem: () => null, setItem: () => {} };
const { bind, bound, resetBinds, keyName } = await import('./binds.js');

test('binding a used key swaps the two actions', () => {
  assert.equal(bind('pedal', 'KeyS'), true);
  assert.equal(bound('pedal'), 'KeyS');
  assert.equal(bound('brake'), 'KeyW');
  assert.equal(bind('hop', 'Escape'), false);
  assert.equal(bound('hop'), 'Space');
  resetBinds();
  assert.equal(bound('pedal'), 'KeyW');
  assert.equal(keyName('KeyJ'), 'J');
});
