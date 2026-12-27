import assert from 'node:assert';
import { test } from 'node:test';
import { createStunts } from './stunts.js';

const engine = {
  length: 1000,
  obstacles: [{ x: 1.2, z: -20, radius: 0.4 }, { x: 8, z: -30, radius: 0.4 }],
  features: [{ type: 'gap', s: 40 }, { type: 'wall', s: 100, side: 1 }],
  trackPoint: (t) => [0, 0, -t * 1000],
};
const rider = (s, more) => ({ pos: [0, 0, -s], airborne: false, speed: 15, surface: 'dirt', crashed: false, ...more });

test('close call once, only near and fast', () => {
  const t = createStunts(engine);
  assert.deepEqual(t.update(0.1, rider(25)).map((e) => e.type), ['close']);
  assert.deepEqual(t.update(0.1, rider(35)), []);
  t.reset();
  assert.deepEqual(t.update(0.1, rider(25, { speed: 5 })), []);
});

test('gap counts in the air, not on the ground', () => {
  const t = createStunts(engine);
  t.update(0.1, rider(35));
  assert.deepEqual(t.update(0.1, rider(47, { airborne: true })).map((e) => e.type), ['gap']);
  t.reset();
  t.update(0.1, rider(35));
  assert.deepEqual(t.update(0.1, rider(47)), []);
});

test('wall ride pays when the rider leaves it', () => {
  const t = createStunts(engine);
  const on = rider(100, { pos: [3, 0, -100], surface: 'wood' });
  for (let i = 0; i < 10; i++) t.update(0.1, on);
  const e = t.update(0.1, rider(125)).find((x) => x.type === 'wall');
  assert.equal(e.points, 500);
});

test('shortcut pays once, only when most of it is ridden', () => {
  const t = createStunts({ ...engine, obstacles: [], features: [], lines: [{ from: 200, to: 300, halfWidth: 2, x: () => 10 }] });
  const ride = (x) => {
    const out = [];
    for (let s = 190; s <= 320; s += 10) out.push(...t.update(0.1, rider(s, { pos: [x, 0, -s] })));
    return out.map((e) => e.type);
  };
  assert.deepEqual(ride(10), ['line']);
  t.reset();
  assert.deepEqual(ride(0), []);
});

test('spectators at every third jump cheer a passing rider', () => {
  const t = createStunts({ ...engine, obstacles: [], features: [{ type: 'table', s: 20 }, { type: 'table', s: 60 }] });
  assert.deepEqual(t.update(0.1, rider(30)), []);
  assert.deepEqual(t.update(0.1, rider(70, { airborne: true })), [{ type: 'crowd', loud: true }]);
});

test('the boss jump pays only when flown across', () => {
  const boss = { ...engine, obstacles: [], features: [{ type: 'gap', s: 100, boss: true }] };
  const ride = (air, crashAt = 0) => {
    const t = createStunts(boss);
    const out = [];
    for (let s = 90; s <= 140; s += 1) out.push(...t.update(0.1, rider(s, { airborne: air && s > 100 && s < 122, crashed: s === crashAt })));
    return out.map((e) => e.type);
  };
  assert.deepEqual(ride(true), ['boss']);
  assert.deepEqual(ride(false), []);
  assert.deepEqual(ride(true, 115), []);
});

test('a wall pays once, and backtracking pays nothing', () => {
  const t = createStunts({ ...engine, obstacles: [], features: [{ type: 'wall', s: 100, side: 1 }] });
  const lap = () => {
    for (let i = 0; i < 10; i++) t.update(0.1, rider(100, { pos: [3, 0, -100], surface: 'wood' }));
    return t.update(0.1, rider(105)).map((e) => e.type);
  };
  assert.deepEqual(lap(), ['wall']);
  assert.deepEqual(lap(), []);
  t.reset();
  t.update(0.1, rider(300));
  assert.deepEqual(lap(), []);
});
