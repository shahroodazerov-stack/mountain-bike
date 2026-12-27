import assert from 'node:assert';
import { test } from 'node:test';
import { newRun } from './goals.js';

const data = new Map();
globalThis.localStorage = { getItem: (k) => data.get(k) ?? null, setItem: (k, v) => data.set(k, String(v)) };
const { STAGES, REGIONS, stats, addStats, award, record, unlocked, totalStars, reputation, dailyStage, weeklyStage, unlocks, medal, medalTimes, fastest, topTimes, streak, countDay, chase, freeStage, styleOf, STYLES, BIKES, medalWon } = await import('./career.js');
const { settings } = await import('./store.js');

test('goals are awarded once and unlock the next region', () => {
  const later = STAGES[3];
  assert.equal(unlocked(later), false);
  const run = { ...newRun(), tricks: ['Backflip + Tabletop'], finished: true, time: 75, topSpeed: 25, score: 50000 };
  assert.equal(award(STAGES[0], run).length, 3);
  assert.equal(award(STAGES[0], run).length, 0);
  assert.equal(unlocked(later), false); // 3 of 4 stars
  award(STAGES[1], run);
  assert.ok(totalStars() >= REGIONS[1][1]);
  assert.equal(unlocked(later), true);
});

test('only a higher score replaces the best', () => {
  assert.equal(record(STAGES[0], { score: 100 }), true);
  assert.equal(record(STAGES[0], { score: 90 }), false);
  assert.equal(reputation().points, 100);
});

test('every region has enough stars before it to unlock', () => {
  REGIONS.forEach(([, need], r) => assert.ok(need <= r * 9));
});

test('daily track changes each day', () => {
  assert.notEqual(dailyStage(1).key, dailyStage(2).key);
});

test('stats add up and keep records', () => {
  const run = { ...newRun(), finished: true, tricks: ['Air', 'Backflip'], topSpeed: 20, combo: 3 };
  addStats(run, 1200);
  addStats({ ...run, finished: false, topSpeed: 10 }, 300);
  assert.deepEqual([stats().runs, stats().finishes, stats().distance, stats().tricks, stats().topSpeed], [2, 1, 1500, 2, 20]);
});

test('unlocks lists what a star total newly opens', () => {
  assert.deepEqual(unlocks(2, 4), ['New region: Stonecut Hills', 'New perk: Grip tyres', 'New jersey colour: Forest', 'New frame colour: Orange']);
  assert.deepEqual(unlocks(4, 4), []);
});

test('the trick book counts each trick in a combined jump', () => {
  const count = (name) => stats().book[name] ?? 0;
  const before = [count('Backflip'), count('Tabletop')];
  addStats({ ...newRun(), tricks: ['2x Backflip + Tabletop', 'Backflip', 'Air'] }, 0);
  assert.deepEqual([count('Backflip'), count('Tabletop')], [before[0] + 3, before[1] + 1]);
});

test('a crash or the clock puts a goal out of reach', () => {
  const [flip, clean, under] = STAGES[0].goals;
  assert.equal(flip[2], undefined);
  assert.deepEqual([clean[2](newRun(), 0), clean[2]({ ...newRun(), crashes: 1 }, 0)], [false, true]);
  assert.deepEqual([under[2](newRun(), 81), under[2](newRun(), 82)], [false, true]);
});

test('rain falls on the listed stages and every fifth day', () => {
  assert.deepEqual(STAGES.filter((s) => s.wet).map((s) => s.id), ['5', '7', '11']);
  assert.deepEqual([dailyStage(20000).wet, dailyStage(20001).wet], [true, false]);
});

test('medals go by the fastest finish, not the best score', () => {
  const stage = STAGES[0];
  const [gold, silver, bronze] = medalTimes(stage);
  assert.deepEqual([medal(stage, gold - 1), medal(stage, silver - 1), medal(stage, bronze - 1), medal(stage, bronze)], ['Gold', 'Silver', 'Bronze', null]);
  assert.equal(medalTimes({}), null);
});

test('a free ride link picks the track, and junk in it is ignored', () => {
  const stage = freeStage('4711.2.3000');
  assert.deepEqual([stage.seed, stage.style, stage.length, stage.key], [4711, 2, 3000, 'free.4711.2.3000']);
  assert.equal(styleOf(stage), STYLES[2]);
  assert.equal(medalTimes(stage), null);
  for (const junk of ['', '0.0.2000', '5.3.2000', '5.0.99999', '5.0.2000x', '-1.0.2000']) assert.equal(freeStage(junk), null);
});

test('a stage never finished holds no medal', () => {
  assert.equal(fastest(STAGES[7]), null);
  assert.equal(medal(STAGES[7], fastest(STAGES[7])), null);
});

test('the five quickest times are kept, fastest first', () => {
  const stage = freeStage('99.0.1200');
  for (const time of [70, 65, 80, 62, 75, 90, 64]) record(stage, { score: 1, time, splits: [] });
  assert.deepEqual(topTimes(stage), [62, 64, 65, 70, 75]);
  assert.equal(fastest(stage), 62);
});

test('a daily streak grows day by day and lapses after a missed one', () => {
  assert.equal(streak(100), 0);
  countDay(100);
  countDay(100);
  assert.equal(streak(100), 1);
  countDay(101);
  assert.equal(streak(102), 2, 'today is not ridden yet');
  assert.equal(streak(103), 0);
  countDay(103);
  assert.equal(streak(103), 1);
});

test('the pace chases the next medal, and gold once it is won', () => {
  const stage = STAGES[8];
  const [gold, silver, bronze] = medalTimes(stage);
  assert.deepEqual(chase(stage), ['Bronze', bronze]);
  record(stage, { score: 1, time: bronze - 0.5, splits: [] });
  assert.deepEqual(chase(stage), ['Silver', silver]);
  record(stage, { score: 1, time: gold - 0.5, splits: [] });
  assert.deepEqual(chase(stage), ['Gold', gold]);
  assert.equal(chase(freeStage('1.0.1200')), null);
});

test('finishing The Ridgefall opens hard mode, which has its own medal times', async () => {
  const { champion, hardOn, livesFor, PAINT } = await import('./career.js');
  const { settings } = await import('./store.js');
  data.clear();
  settings.hard = true;
  assert.equal(hardOn(STAGES[0]), false, 'not before the last stage is finished');
  record(STAGES.at(-1), { score: 1, time: 190 });
  assert.equal(champion(), true);
  assert.deepEqual([livesFor(STAGES[0]), livesFor(STAGES.at(-1)), livesFor(dailyStage(1))], [3, 1, 0]);
  assert.deepEqual(medalTimes(STAGES[0]), [72, 79, 87]);
  assert.equal(fastest(STAGES.at(-1)), null, 'the normal mode finish earns no hard medal');
  record(STAGES[0], { score: 1, time: 71 });
  settings.hard = false;
  assert.deepEqual(medalTimes(STAGES[0]), [76, 83, 91]);
  assert.equal(fastest(STAGES[0]), 71, 'a hard run counts in normal mode too');
  assert.ok(PAINT.jersey.some(([name, , , crown]) => name === 'Champion' && crown));
  settings.hard = true;
  for (const off of [dailyStage(1), freeStage('5.1.2000')]) assert.deepEqual([hardOn(off), livesFor(off), medalTimes(off)], [false, 0, null], 'career only');
  settings.hard = false;
});

test('an assisted run scores and opens the ending, but sets no time', async () => {
  const { champion } = await import('./career.js');
  data.clear();
  assert.equal(record(STAGES[0], { score: 500, time: 60 }, true), true);
  assert.equal(fastest(STAGES[0]), null, 'not read back from the best score either');
  record(STAGES[0], { score: 100, time: 80 });
  record(STAGES[0], { score: 900, time: 50 }, true);
  assert.deepEqual(topTimes(STAGES[0]), [80]);
  record(STAGES.at(-1), { score: 1, time: 200 }, true);
  assert.equal(champion(), true);
});

test('each bike keeps its own top times, and a faster bike has tighter medal times', () => {
  data.clear();
  const stage = STAGES[2];
  const [gold] = medalTimes(stage, 'enduro');
  assert.ok(medalTimes(stage, 'downhill')[0] < gold && medalTimes(stage, 'hardtail')[0] > gold);
  settings.bike = 'downhill';
  record(stage, { score: 10, time: gold - 0.5 }); // gold on an enduro, not on a downhill bike
  assert.equal(medalWon(stage), 'Silver');
  settings.bike = 'enduro';
  assert.equal(fastest(stage), null); // the downhill time is not read back as an enduro one
  settings.bike = 'hardtail';
  record(stage, { score: 5, time: gold - 0.5 });
  assert.equal(medalWon(stage), 'Gold');
  settings.bike = 'nonsense';
  assert.equal(medalTimes(stage)[0], gold);
  assert.equal(BIKES[0][0], 'enduro');
  delete settings.bike;
});

test('a save from before the bikes counts as enduro', () => {
  data.clear();
  data.set('ridgefall.best.0', JSON.stringify({ score: 10, time: 70 }));
  assert.equal(fastest(STAGES[0]), 70);
});

test('the weekly challenge changes on Monday and asks three different things', () => {
  const at = (date) => { const now = Date.now; Date.now = () => Date.parse(date); try { return weeklyStage(); } finally { Date.now = now; } };
  assert.equal(at('2026-12-28T00:00:00Z').key, at('2027-01-03T23:59:59Z').key);
  assert.notEqual(at('2026-12-27T23:59:59Z').key, at('2026-12-28T00:00:00Z').key);
  for (let week = 2900; week < 2960; week++) {
    const w = weeklyStage(week);
    assert.equal(new Set(w.goals.map(([label]) => label)).size, 3);
  }
});
