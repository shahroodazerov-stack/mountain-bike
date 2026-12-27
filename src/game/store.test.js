import test from 'node:test';
import assert from 'node:assert/strict';
import { drop, load, sameTypes } from './store.js';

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

test('saved entries of the wrong type are left out', () => {
  const shape = { music: 1, mph: false, keys: {}, bike: '' };
  assert.deepEqual(sameTypes(shape, { music: Infinity, mph: 'no', keys: null, bike: 'downhill', extra: 1 }), { bike: 'downhill' });
  for (const junk of [null, 'x', 5, []]) assert.deepEqual(sameTypes(shape, junk), {});
});
