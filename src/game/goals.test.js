import assert from 'node:assert';
import { test } from 'node:test';
import { sponsor, flip, gaps, speed, clean } from './goals.js';

test('the challenge never repeats a stage goal', () => {
  const taken = [flip, gaps(5), speed(80), clean];
  for (let i = 0; i < 40; i++) assert.doesNotMatch(sponsor(i / 40, taken)[0], /flip|gaps|km\/h/);
});
