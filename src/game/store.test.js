import test from 'node:test';
import assert from 'node:assert/strict';
import { drop, load } from './store.js';

test('drop removes only the keys with that prefix', () => {
  globalThis.localStorage = Object.create({ removeItem(key) { delete this[key]; } });
  for (const key of ['ridgefall.ghost.day1', 'ridgefall.ghost.day2', 'ridgefall.ghost.0', 'ridgefall.best.day1']) localStorage[key] = '[]';
  drop('ghost.day');
  assert.deepEqual(Object.keys(localStorage), ['ridgefall.ghost.0', 'ridgefall.best.day1']);
});

test('a saved list that is no longer a list loads as the fallback', () => {
  globalThis.localStorage = { getItem: () => '{"a":1}' };
  assert.deepEqual(load('goals.0', []), []);
  assert.deepEqual(load('stats'), { a: 1 });
});
