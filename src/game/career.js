// Stages, unlocks, stars and reputation. Every engine seed is its own track;
// seeds cycle through flowing, tight and steep.
import * as g from './goals.js';
import { load, save, settings, sameTypes } from './store.js';

export const STYLES = ['Flowing', 'Tight and rocky', 'Steep'];
export const REGIONS = [['Larch Valley', 0], ['Stonecut Hills', 4], ['High Timber', 10], ['The Crown', 17]]; // [name, stars to unlock]

// longer courses higher up; time goals are set for each length
const LENGTHS = [1200, 1600, 2000, 2600];
const WET = [5, 7, 11]; // stage numbers ridden in the rain
export const STAGES = [
  ['Larch Run', [g.flip, g.clean, g.under(82)]],
  ['Slate Gully', [g.speed(80), g.grabFlip, g.points(20000)]],
  ['Ember Ridge', [g.spin, g.under(84), g.points(30000)]],
  ['Fox Hollow', [g.combo(3), g.under(105), g.gaps(3)]],
  ['Granite Steps', [g.pumps(3), g.clean, g.points(40000)]],
  ['Cinder Drop', [g.finish, g.gaps(5), g.speed(90)], 3],
  ['Birch Switchbacks', [g.manual(3), g.wallRide, g.under(130)]],
  ['Raven Teeth', [g.closeCalls(8), g.clean, g.points(60000)], 0, true], // by night
  ['Furnace Line', [g.flip, g.spin, g.under(140)], 3],
  ['Long Meadow', [g.combo(6), g.under(162), g.points(90000)]],
  ['Shale Maze', [g.pumps(6), g.closeCalls(12), g.clean]],
  ['The Ridgefall', [g.finish, g.combo(4), g.points(60000)], 1],
].map(([name, goals, lives = 0, night = false], i) => {
  const region = Math.floor(i / 3);
  // the last stage of each region ends on the boss jump
  const wet = WET.includes(i + 1);
  return { id: String(i + 1), key: String(i), seed: i + 1, length: i === 11 ? 3000 : LENGTHS[region], name, goals, lives, night, wet, boss: i % 3 === 2, region };
});

// Steep, long, and six wooden walls along the way. The lessons are in coach.js.
export const PRACTICE = { id: 'practice', key: 'practice', seed: 141, style: 2, length: 3000, name: 'Practice track', goals: [], lives: 0, night: false, wet: false, region: -1 };

// A new track every UTC day; every fourth one is ridden at night, every fifth in the rain.
export function dailyStage(day = Math.floor(Date.now() / 864e5)) {
  return { id: 'daily', key: `day${day}`, seed: day, length: 1800, name: 'Daily track', goals: [g.points(15000), g.clean, g.combo(3)], lives: 0, night: day % 4 === 0, wet: day % 5 === 0, region: -1 };
}

// A harder track that changes each Monday (UTC): long, a boss jump, five lives and three goals of its own.
// ponytail: no time goal, a new track has no tested time; add one if the engine can rate a seed
const WEEKLY = [g.points(40000), g.combo(4), g.clean, g.closeCalls(8), g.flip, g.spin, g.grabFlip, g.pumps(4), g.manual(2), g.speed(80)];
export function weeklyStage(week = Math.floor((Date.now() / 864e5 + 3) / 7)) { // day 0 was a Thursday
  return {
    id: 'weekly', key: `week${week}`, seed: 500000 + week, style: week % 3, length: 3000, name: 'Weekly challenge',
    goals: [0, 3, 7].map((i) => WEEKLY[(week + i) % WEEKLY.length]), lives: 5, night: week % 4 === 1, wet: week % 5 === 2, boss: true, region: -1,
  };
}
// the tracks that change with the date, so a page left open knows when its own is over
export const DATED = { daily: dailyStage, weekly: weeklyStage };

// Days in a row with a finished daily track. `day` is the number the track is seeded with.
const keptStreak = () => {
  const s = load('streak');
  return Number.isFinite(s?.day) && Number.isFinite(s?.count) ? s : null;
};
export const streak = (today = Math.floor(Date.now() / 864e5)) => {
  const s = keptStreak();
  return s && s.day >= today - 1 ? s.count : 0;
};
export function countDay(day) {
  const s = keptStreak();
  if (s && s.day >= day) return;
  save('streak', { day, count: s?.day === day - 1 ? s.count + 1 : 1 });
}

export const styleOf = (stage) => STYLES[stage.style ?? (stage.seed - 1) % 3];

// Free ride: the same "seed.style.length" code is always the same track, so links can be shared.
export const FREE_LENGTHS = [1200, 2000, 3000];
export function freeStage(code) {
  const [, seed, style, length] = /^([1-9]\d{0,8})\.([0-2])\.(1200|2000|3000)$/.exec(code) ?? [];
  if (!seed) return null;
  return { id: 'free', key: `free.${code}`, seed: Number(seed), style: Number(style), length: Number(length), name: `Free ride ${seed}`, goals: [], lives: 0, night: false, wet: false, region: -1 };
}
export const done = (stage) => load(`goals.${stage.key}`, []);
export const best = (stage) => {
  const b = load(`best.${stage.key}`);
  return Number.isFinite(b?.score) ? b : null;
};
export const starLine = (stage) => stage.goals.map((_, i) => (done(stage).includes(i) ? '★' : '☆')).join('');
export const totalStars = () => STAGES.reduce((n, s) => n + done(s).length, 0);
export const unlocked = (stage) => stage.region < 0 || totalStars() >= REGIONS[stage.region][1];

// Finishing the last stage ends the career: it opens a jersey and hard mode.
// (saves from before the flag only have the time)
export const champion = () => !!load('champion') || BIKES.some(([id]) => topTimes(STAGES.at(-1), false, id).length > 0);
export const hardOn = (stage) => !!settings.hard && stage.region >= 0 && champion();
// crashes that end the run, 0 for no limit
export const livesFor = (stage) => (hardOn(stage) ? (stage.lives ? 1 : 3) : stage.lives);

const RANKS = [[0, 'Rookie'], [40000, 'Trail regular'], [150000, 'Local hero'], [400000, 'Pro'], [900000, 'Legend']];
export function reputation() {
  const points = STAGES.reduce((n, s) => n + (best(s)?.score ?? 0), 0);
  return { points, rank: RANKS.findLast(([min]) => points >= min)[1] };
}

// Paint for the rider style screen: [name, hex (null keeps the model's own), stars needed, champions only]
// a fifth entry names the crew and the rank that earns it (see crews.js)
export const PAINT = {
  jersey: [['Team', null, 0], ['Racing red', 0xc8202c, 0], ['Forest', 0x1f7a44, 3], ['Sky', 0x2b8fe0, 8], ['Violet', 0x7a3fd1, 16], ['Gold', 0xd9a520, 28], ['Champion', 0x18c6c0, 0, true],
    ['Skylarks', 0xff6f61, 0, false, ['skylarks', 1]], ['Longline', 0xd81b8c, 0, false, ['longline', 1]], ['Ironroot', 0x8a6a2f, 0, false, ['ironroot', 1]]],
  frame: [['Factory', null, 0], ['Black', 0x181a1c, 0], ['Orange', 0xff6a13, 3], ['Lime', 0x86d81f, 8], ['White', 0xe8e8e8, 16], ['Gold', 0xd9a520, 28],
    ['Skylarks', 0xff6f61, 0, false, ['skylarks', 2]], ['Longline', 0xd81b8c, 0, false, ['longline', 2]], ['Ironroot', 0x8a6a2f, 0, false, ['ironroot', 2]]],
};

// Riding perks, one per run: [id for engine.setPerk, name, stars needed, what it does]
export const PERKS = [
  ['tyres', 'Grip tyres', 3, 'more grip'],
  ['armour', 'Armour', 8, 'harder to crash'],
  ['air', 'Air control', 14, 'faster flips and spins'],
];
// the chosen perk, or null when none is picked or its stars are gone
export const perk = () => PERKS.find(([id, , need]) => id === settings.perk && totalStars() >= need) ?? null;

// Bikes, ids as engine.setBike takes them: [id, name, what it does, medal time factor].
// A faster bike has tighter medal limits and every bike keeps its own top times. The factors are
// autopilot finish times against the enduro on all twelve stages.
export const BIKES = [
  ['enduro', 'Enduro', 'all-round, the standard handling', 1],
  ['downhill', 'Downhill', 'fast and planted, takes hard hits, slow to spin', 0.97],
  ['hardtail', 'Hardtail', 'lively to pedal, hop and spin, lands rougher', 1.015],
];
export const bikeOf = (id) => BIKES.find(([name]) => name === id) ?? BIKES[0];
export const bike = () => bikeOf(settings.bike);

// Gold medal time per stage, in seconds; silver and bronze allow 9% and 20% more.
const GOLD = [76, 79, 78, 100, 104, 103, 126, 129, 128, 158, 169, 188];
export const MEDALS = ['Gold', 'Silver', 'Bronze'];
// [gold, silver, bronze] in whole seconds, or null off the career
export const medalTimes = (stage, id = bike()[0]) => {
  const gold = GOLD[STAGES.indexOf(stage)];
  const tighter = (hardOn(stage) ? 0.95 : 1) * bikeOf(id)[3];
  return gold ? [1, 1.09, 1.2].map((slack) => Math.round(gold * slack * tighter)) : null;
};
// the medal a finish in `time` earns, or null (also when there is no finish yet)
export const medal = (stage, time, id) => (time == null ? null : MEDALS[medalTimes(stage, id)?.findIndex((limit) => time < limit)] ?? null);
// the best medal held on a stage, whichever bike won it
export const medalWon = (stage) => MEDALS.find((name) => BIKES.some(([id]) => medal(stage, fastest(stage, id), id) === name)) ?? null;
// the medal to chase, as [name, seconds]: the next one not yet won, or gold; null off the career
export function chase(stage) {
  const times = medalTimes(stage);
  if (!times) return null;
  const won = medal(stage, fastest(stage));
  const next = Math.max((won ? MEDALS.indexOf(won) : MEDALS.length) - 1, 0);
  return [MEDALS[next], times[next]];
}

// The five quickest finishes, fastest first; they need not be the best-scoring run kept in `best`.
// Saves from before the list kept only one time. Hard mode medals need a hard mode run, so it has its own list.
const timesKey = (stage, hard, id) => `times.${hard ? 'hard.' : ''}${id === 'enduro' ? '' : `${id}.`}${stage.key}`;
export const topTimes = (stage, hard = hardOn(stage), id = bike()[0]) => {
  const list = load(timesKey(stage, hard, id));
  if (Array.isArray(list)) return list.filter(Number.isFinite);
  if (hard || id !== 'enduro') return [];
  const old = best(stage); // a `best` that names its bike is from after the lists
  return [load(`fastest.${stage.key}`, old?.bike ? null : old?.time)].filter(Number.isFinite);
};
export const fastest = (stage, id) => topTimes(stage, undefined, id)[0] ?? null;

// What the stars earned between `before` and `after` opened up, for the results screen.
export function unlocks(before, after) {
  const crossed = (need) => before < need && need <= after;
  return [
    ...REGIONS.filter(([, need]) => crossed(need)).map(([name]) => `New region: ${name}`),
    ...PERKS.filter(([, , need]) => crossed(need)).map(([, name]) => `New perk: ${name}`),
    ...Object.entries(PAINT).flatMap(([part, list]) => list.filter(([, , need]) => crossed(need)).map(([name]) => `New ${part} colour: ${name}`)),
  ];
}

// Lifetime totals and records, updated once per run that reaches an end.
export const stats = () => {
  const none = { runs: 0, finishes: 0, crashes: 0, distance: 0, gaps: 0, tricks: 0, topSpeed: 0, longestAir: 0, combo: 0, bestJump: 0, book: {} };
  return { ...none, ...sameTypes(none, load('stats')) };
};
export const addStats = (run, distance) => save('stats', addRun(stats(), run, distance));
// adds `run` to the totals `s`, in place
export function addRun(s, run, distance) {
  s.runs++;
  s.finishes += run.finished ? 1 : 0;
  s.crashes += run.crashes;
  s.distance += Math.round(distance);
  s.gaps += run.gaps;
  s.tricks += run.tricks.filter((t) => t !== 'Air').length;
  for (const name of run.tricks.flatMap((t) => t.split(' + '))) { // times each was landed, for the trick book
    const key = name.replace(/^\d+x /, '');
    s.book[key] = (s.book[key] ?? 0) + Number(/^(\d+)x /.exec(name)?.[1] ?? 1);
  }
  s.topSpeed = Math.max(s.topSpeed, run.topSpeed);
  s.longestAir = Math.max(s.longestAir, run.longestAir);
  s.combo = Math.max(s.combo, run.combo);
  s.bestJump = Math.max(s.bestJump, run.biggest?.points ?? 0);
  return s;
}

// Marks newly met goals and returns their labels.
export function award(stage, run) {
  const list = done(stage);
  const won = stage.goals.filter(([, test], i) => !list.includes(i) && test(run) && list.push(i)).map(([label]) => label);
  if (won.length) save(`goals.${stage.key}`, list);
  return won;
}

// Keeps the higher score. Returns true for a new best. A run with landing help counts for the
// score and the career, but not for top times, so it cannot win a medal.
export function record(stage, result, assisted = false) {
  const id = bike()[0];
  // a hard mode run is a run too: it goes on both lists
  for (const hard of hardOn(stage) ? [false, true] : [false]) {
    // saved even when assisted, so that the time is never read back from `best` below
    const times = [...topTimes(stage, hard, id), ...(assisted ? [] : [result.time])];
    save(timesKey(stage, hard, id), times.sort((a, b) => a - b).slice(0, 5));
  }
  if (stage === STAGES.at(-1)) save('champion', true);
  const old = best(stage);
  if (old && old.score >= result.score) return false;
  save(`best.${stage.key}`, { ...result, bike: id });
  return true;
}
