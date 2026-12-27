import assert from 'node:assert';
import { test } from 'node:test';
import { createTricks, GRABS } from './tricks.js';

const AIR = { airborne: true, spin: 0, flip: 0 };
const GROUND = { airborne: false, spin: 0, flip: 0 };
const jump = (t, secs, step) => { for (let i = 1; i <= secs * 120; i++) step(i / 120); };
// one second of air holding `grab` for the first 0.6 s, then touchdown
const land = (t, grab = 0, off) => {
  jump(t, 1, (s) => t.update(1 / 120, AIR, s < 0.6 ? grab : -1));
  return t.update(1 / 120, GROUND, -1, off);
};
const wait = (t, secs) => {
  let banked = null;
  jump(t, secs, () => { const e = t.update(1 / 120, GROUND, -1); if (e) banked = e; });
  return banked;
};

test('short hop scores nothing', () => {
  const t = createTricks();
  jump(t, 0.2, () => t.update(1 / 120, AIR, 0));
  assert.equal(t.update(1 / 120, GROUND, -1), null);
  assert.equal(t.score + t.pot, 0);
});

test('released grab lands, held grab bails and loses the combo', () => {
  const t = createTricks();
  assert.equal(land(t).label, 'Tabletop');
  assert.ok(t.pot > 300);
  jump(t, 1, () => t.update(1 / 120, AIR, 0));
  assert.equal(t.update(1 / 120, GROUND, 0).type, 'bail');
  assert.equal(t.pot + t.chain + t.score, 0);
});

test('every grab scores and names itself', () => {
  GRABS.forEach((name, i) => assert.equal(land(createTricks(), i).label, name));
});

test('engine flip and spin radians name the trick', () => {
  for (const [jumpState, label] of [[{ flip: 6 }, 'Backflip'], [{ flip: -6 }, 'Frontflip'], [{ spin: -6.2 }, '360 Spin'], [{ spin: 5.4 }, '360 Spin']]) {
    const t = createTricks();
    jump(t, 1, () => t.update(1 / 120, { ...AIR, ...jumpState }, -1));
    assert.equal(t.update(1 / 120, GROUND, -1).label, label);
  }
});

test('chained jumps multiply, then bank when the timer runs out', () => {
  const t = createTricks();
  const a = land(t, 0), b = land(t, 1);
  assert.equal(b.mult, 2);
  assert.equal(t.score, 0);
  const bank = wait(t, 6.1);
  assert.equal(bank.points, a.points + b.points);
  assert.equal(t.score, bank.points);
  assert.equal(t.chain, 0);
});

test('repeating the same trick halves it, clean landing adds half', () => {
  const t = createTricks(), u = createTricks();
  land(t);
  const again = land(t), sloppy = land(u, 0, 0.5);
  assert.equal(again.repeat, true);
  assert.equal(again.points, sloppy.points); // 2x chain * half for repeating
  assert.equal(land(createTricks(), 0, 0.1).points, Math.round(sloppy.points * 1.5));
});

test('a pump counts as a trick on the landing', () => {
  const t = createTricks();
  jump(t, 1, () => t.update(1 / 120, AIR, -1));
  assert.equal(t.update(1 / 120, { ...GROUND, pumps: 1 }, -1).label, 'Pump');
  assert.equal(t.chain, 1);
});

test('a manual holds the combo open and pays into it', () => {
  const t = createTricks();
  land(t);
  const pot = t.pot;
  jump(t, 10, (s) => t.update(1 / 120, { ...GROUND, manual: s }, -1));
  assert.equal(t.pot, pot);
  const e = t.update(1 / 120, GROUND, -1);
  assert.equal(e.type, 'manual');
  assert.equal(t.pot, pot + e.points);
});

test('a sketchy landing pays less and is never clean', () => {
  const t = createTricks();
  jump(t, 1, () => t.update(1 / 120, { ...AIR, sketchy: 0 }, -1));
  const e = t.update(1 / 120, { ...GROUND, sketchy: 1 }, -1, 0);
  assert.deepEqual([e.sketchy, e.clean, e.points], [true, false, 75]);
  jump(t, 1, () => t.update(1 / 120, { ...AIR, sketchy: 1 }, -1));
  assert.equal(t.update(1 / 120, { ...GROUND, sketchy: 1 }, -1, 0).clean, true);
});

test('hop spam builds no combo', () => {
  const t = createTricks();
  for (let i = 0; i < 20; i++) {
    jump(t, 0.7, (s) => t.update(1 / 120, AIR, s < 0.4 ? i % 6 : -1));
    t.update(1 / 120, { ...GROUND, pumps: i + 1 }, -1, 0);
  }
  assert.equal(t.chain + t.pot, 0);
  assert.ok(t.score < 20 * 800, `${t.score} from 20 hops`);
});

test('an endless manual pays once, for five seconds, and lets the combo bank', () => {
  const t = createTricks();
  land(t);
  let bank = null;
  jump(t, 60, (s) => { bank = t.update(1 / 120, { ...GROUND, manual: s }, -1) ?? bank; });
  assert.equal(bank.type, 'bank');
  assert.equal(t.update(1 / 120, GROUND, -1).points, 1000);
  jump(t, 5, (s) => t.update(1 / 120, { ...GROUND, manual: s }, -1));
  assert.equal(t.update(1 / 120, GROUND, -1), null, 'no second manual without a jump');
  land(t);
  jump(t, 2, (s) => t.update(1 / 120, { ...GROUND, manual: s }, -1));
  assert.equal(t.update(1 / 120, GROUND, -1).type, 'manual');
});

test('riding back over ground already covered scores nothing', () => {
  const t = createTricks(), at = (d, more) => ({ ...more, pos: [0, 0, -d] });
  t.update(1 / 120, at(100, GROUND), -1);
  jump(t, 1, () => t.update(1 / 120, at(60, AIR), 0));
  assert.equal(t.update(1 / 120, at(60, GROUND), -1), null);
  assert.equal(t.score + t.pot, 0);
  jump(t, 1, (s) => t.update(1 / 120, at(101, AIR), s < 0.6 ? 0 : -1));
  assert.equal(t.update(1 / 120, at(101, GROUND), -1).label, 'Tabletop');
});
