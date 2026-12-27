import assert from 'node:assert';
import { test } from 'node:test';

const data = new Map();
globalThis.localStorage = { getItem: (k) => data.get(k) ?? null, setItem: (k, v) => data.set(k, String(v)) };
const tour = await import('./tour.js');
const { LEGS, MAX_LIVES, offers, begin, choose, active, riding, retry, setLives, clear, camp, end, record, legStage, multiplier, givesLife } = tour;

test('each leg offers a calm and a riskier track, the same every time, and ends on the boss', () => {
  for (let seed = 1; seed < 200; seed++) {
    for (let leg = 0; leg < LEGS - 1; leg++) {
      const [calm, risky] = offers(seed, leg);
      assert.ok(calm.mods.length <= 1 && risky.mods.length >= 2 && new Set(risky.mods).size === risky.mods.length);
      assert.ok(multiplier(risky) > multiplier(calm) && givesLife(risky) && !givesLife(calm) && calm.name !== risky.name);
      assert.ok([0, 1, 2].includes(calm.style) && !calm.boss);
    }
    const last = offers(seed, LEGS - 1);
    assert.equal(last.length, 1);
    assert.ok(last[0].boss);
    assert.deepEqual(offers(seed, 2), offers(seed, 2));
  }
  assert.notDeepEqual(offers(1, 0), offers(2, 0));
});

test('a whole tour: shared lives, scores multiply, a perk or a life between legs, a record at the end', () => {
  begin(7);
  for (let leg = 0; leg < LEGS; leg++) {
    const t = choose(offers(7, leg).length - 1); // always the risky one
    assert.equal(legStage(t).lives, t.lives);
    assert.equal(legStage(t).boss, leg === LEGS - 1);
    riding();
    setLives(2);
    const spec = offers(7, leg)[t.pick];
    const result = clear(1000, 60);
    assert.equal(result.points, Math.round(1000 * multiplier(spec)));
    if (leg === LEGS - 1) {
      assert.ok(result.summary.won && result.summary.isBest);
      break;
    }
    assert.equal(result.tour.lives, 3); // the risky track gave one back
    assert.equal(result.tour.phase, 'camp');
    assert.equal(camp(leg ? 'armour' : 'life').lives, leg ? 3 : 4);
    assert.equal(active().perk, leg ? 'armour' : null);
    assert.equal(active().phase, 'choose');
  }
  assert.equal(active(), null);
  assert.equal(record().wins, 1);
  assert.equal(record().time, 300);
});

test('riding a leg again costs a life, and the last one ends the tour', () => {
  begin(9);
  choose(0);
  assert.equal(retry().lives, MAX_LIVES); // not yet started: free
  for (let lives = MAX_LIVES - 1; lives >= 1; lives--) {
    riding();
    assert.equal(retry().lives, lives);
  }
  riding();
  const summary = retry();
  assert.deepEqual([summary.won, summary.legs, summary.phase], [false, 0, undefined]);
  assert.equal(active(), null);
});

test('a finished tour beats an unfinished one, however high it scored', () => {
  const won = record();
  begin(3);
  choose(0);
  data.set('ridgefall.tour', JSON.stringify({ ...active(), score: 1e9 }));
  assert.equal(end(false).isBest, false);
  assert.deepEqual(record(), won);
  data.delete('ridgefall.bestTour');
  begin(3);
  end(false); // a tour with nothing scored leaves no best, and does not block the next one
  begin(3);
  choose(0);
  clear(500, 50);
  assert.equal(end(false).isBest, true);
});

test('a damaged save is no tour', () => {
  for (const bad of ['{}', '"x"', '{"phase":"ride","seed":1,"leg":0,"lives":3,"score":0,"time":0,"pick":7}', '{"phase":"choose","seed":1,"leg":9,"lives":3,"score":0,"time":0}']) {
    data.set('ridgefall.tour', bad);
    assert.equal(active(), null);
  }
});
