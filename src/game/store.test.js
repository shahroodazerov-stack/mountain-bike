import test from 'node:test';
import assert from 'node:assert/strict';
import { drop } from './store.js';

test('drop removes only the keys with that prefix', () => {
  globalThis.localStorage = Object.create({ removeItem(key) { delete this[key]; } });
  for (const key of ['ridgefall.ghost.day1', 'ridgefall.ghost.day2', 'ridgefall.ghost.0', 'ridgefall.best.day1']) localStorage[key] = '[]';
  drop('ghost.day');
  assert.deepEqual(Object.keys(localStorage), ['ridgefall.ghost.0', 'ridgefall.best.day1']);
});
