import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createInput } from './input.js';
import { GRABS } from './tricks.js';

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

test('flicking the right stick holds Superman or X-up', () => {
  let flick = 0;
  Object.defineProperty(globalThis, 'navigator', { value: { getGamepads: () => [{ mapping: 'standard', axes: [0, 0, 0, flick], buttons: [] }] }, configurable: true });
  const input = createInput({ addEventListener() {} });
  assert.equal(GRABS[input.poll().grab], undefined);
  flick = -1;
  assert.equal(GRABS[input.poll().grab], 'Superman');
  flick = 1;
  assert.equal(GRABS[input.poll().grab], 'X-up');
});

test('sticks and triggers rest at zero and reach full', () => {
  let axes = [0, 0];
  let trigger = 0;
  Object.defineProperty(globalThis, 'navigator', { value: { getGamepads: () => [{ mapping: 'standard', axes, buttons: Array.from({ length: 16 }, (_, i) => ({ value: i === 7 ? trigger : 0 })) }] }, configurable: true });
  const input = createInput({ addEventListener() {} });
  axes = [0.1, -0.18];
  trigger = 0.04;
  let c = input.poll();
  assert.deepEqual([c.steer, c.lean, c.throttle], [0, 0, 0], 'drift is ignored');
  axes = [-0.96, 0.92];
  trigger = 0.97;
  c = input.poll();
  assert.deepEqual([c.steer, c.lean, c.throttle], [-1, -1, 1]);
  axes = [0.5, 0];
  trigger = 0.5;
  c = input.poll();
  assert.ok(c.steer > 0.2 && c.steer < 0.4, 'half stick steers gently');
  assert.ok(c.throttle > 0.4 && c.throttle < 0.6);
});

test('rumble needs a pad in use, and surface feel never cuts off a landing', () => {
  const played = [];
  let held = 0;
  Object.defineProperty(globalThis, 'navigator', { value: { getGamepads: () => [{ mapping: 'standard', axes: [0, 0], buttons: [{ value: held }], vibrationActuator: { playEffect: (_, e) => { played.push(e); } } }] }, configurable: true });
  const input = createInput({ addEventListener() {} });
  input.poll();
  input.rumble(1, 1, 500);
  assert.equal(played.length, 0, 'plugged in but untouched');
  held = 1;
  input.poll();
  input.rumble(1, 1, 500);
  input.rumble(0, 0.1, 120, 100);
  assert.equal(played.length, 1);
});

test('keys are let go when their release cannot arrive', () => {
  Object.defineProperty(globalThis, 'navigator', { value: { getGamepads: () => [] }, configurable: true });
  const on = {};
  const input = createInput({ addEventListener: (type, f) => { on[type] = f; } });
  const down = (code, extra) => on.keydown({ code, target: {}, preventDefault() {}, ...extra });
  for (const lose of [() => on.blur(), () => on.contextmenu(), () => on.keyup({ code: 'MetaLeft' })]) {
    down('KeyW');
    assert.equal(input.poll().throttle, 1);
    lose();
    assert.equal(input.poll().throttle, 0);
  }
  down('KeyR', { metaKey: true });
  assert.deepEqual(input.poll().actions, [], 'a browser reload is not a respawn');
});

test('the A press that closes a menu does not hop', () => {
  let a = 1;
  Object.defineProperty(globalThis, 'navigator', { value: { getGamepads: () => [{ mapping: 'standard', axes: [0, 0], buttons: [{ value: a }] }] }, configurable: true });
  const input = createInput({ addEventListener() {} });
  const c = input.poll(true);
  assert.deepEqual([c.jump, c.actions], [false, ['confirm']]);
  assert.equal(input.poll().jump, false, 'still held after the menu closed');
  a = 0;
  input.poll();
  a = 1;
  assert.equal(input.poll().jump, true);
});
