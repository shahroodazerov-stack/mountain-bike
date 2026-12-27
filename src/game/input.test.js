import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createInput } from './input.js';

test('prompts follow whichever of pad or keyboard was used last', () => {
  let pad = null;
  Object.defineProperty(globalThis, 'navigator', { value: { getGamepads: () => [pad] }, configurable: true });
  const on = {};
  const input = createInput({ addEventListener: (type, f) => { on[type] = f; } });
  const press = (held) => ({ mapping: 'standard', axes: [0, 0], buttons: Array.from({ length: 16 }, (_, i) => ({ value: i === held ? 1 : 0 })) });
  pad = press(-1);
  assert.equal(input.poll().pad, false, 'plugged in but untouched');
  pad = press(0);
  assert.equal(input.poll().pad, true);
  pad = press(-1);
  assert.equal(input.poll().pad, true, 'stays until the keyboard is used');
  on.keydown({ code: 'KeyW', target: {}, preventDefault() {} });
  assert.equal(input.padded, false);
  pad = press(7);
  input.poll();
  pad = null;
  assert.equal(input.poll().pad, false, 'unplugged');
});
