import assert from 'node:assert';
import { test } from 'node:test';

const data = new Map();
globalThis.localStorage = { getItem: (k) => data.get(k) ?? null, setItem: (k, v) => data.set(k, String(v)) };
const tour = await import('./tour.js');
const { LEGS, MAX_LIVES, offers, begin, active, retry, clear, end, record, legStage, legKey, multiplier, livesBack, current } = tour;
// the screens act on the tour as it was drawn; these act on it as it is
const choose = (i) => tour.choose(active(), i);
const camp = (choice) => tour.camp(active(), choice);
const riding = () => tour.riding(legKey(active()));
const setLives = (n) => tour.setLives(legKey(active()), n);

test('each leg offers a calm and a riskier track, the same every time, and ends on the boss', () => {
  for (let seed = 1; seed < 200; seed++) {
    for (let leg = 0; leg < LEGS - 1; leg++) {
      const [calm, risky] = offers(seed, leg);
      assert.ok(calm.mods.length <= 1 && risky.mods.length >= 2 && new Set(risky.mods).size === risky.mods.length);
      assert.ok(multiplier(risky) > multiplier(calm) && livesBack(risky) === 2 && livesBack(calm) === 1 && calm.name !== risky.name);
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
    assert.equal(result.tour.lives, 4); // the risky track gave two back
    assert.equal(result.tour.phase, 'camp');
    assert.equal(camp(leg ? 'armour' : 'life').lives, leg ? 4 : 5);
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

test('a screen left over from earlier cannot change the tour', () => {
  const chooseScreen = begin(11);
  tour.choose(chooseScreen, 0);
  riding();
  assert.equal(tour.choose(chooseScreen, 1), null); // back button: no second pick, no free retry
  assert.equal(active().pick, 0);
  assert.equal(active().started, true);
  setLives(2);
  setLives(4); // a second tab on the same leg
  assert.equal(active().lives, 2);
  tour.setLives('tour.1.0.0', 1);
  assert.equal(active().lives, 2);
  clear(100, 10);
  const campScreen = active();
  assert.ok(tour.camp(campScreen, 'life'));
  const lives = active().lives;
  assert.equal(tour.camp(campScreen, 'life'), null); // one thing per camp
  assert.equal(active().lives, lives);
  assert.equal(current(campScreen), null);
  end(false);
  assert.equal(end(false), null);
});

test('running out on any leg ends the tour there', () => {
  for (let leg = 0; leg < LEGS; leg++) {
    begin(13);
    for (let i = 0; i < leg; i++) { choose(0); clear(10, 10); camp('armour'); }
    choose(0);
    riding();
    setLives(1);
    const summary = retry();
    assert.deepEqual([summary.won, summary.legs], [false, leg]);
    assert.equal(active(), null);
  }
});

test('a tampered or half-written save cannot break the screens', () => {
  const good = begin(5);
  for (const change of [{ lives: 1e9 }, { lives: 2.5 }, { seed: -4 }, { score: null }, { leg: -1 }, { perk: 'rocket' }, { phase: 'ride', pick: 'length' }]) {
    data.set('ridgefall.tour', JSON.stringify({ ...good, ...change }));
    assert.equal(active(), null, JSON.stringify(change));
  }
  for (const bad of ['7', '"x"', 'not json']) {
    data.set('ridgefall.bestTour', bad);
    assert.equal(record(), null);
  }
  data.set('ridgefall.bestTour', '{"wins":"9","score":"lots"}');
  assert.deepEqual(record(), { wins: 0 });
  begin(5);
  choose(0);
  clear(300, 30);
  assert.equal(end(false).isBest, true);
});
