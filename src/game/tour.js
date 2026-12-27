// Tour mode: a chain of generated tracks on one pool of lives. Pure rules over localStorage.
// Phases: choose (pick the next track) → ride → camp (pick a perk or a life) → choose … → boss leg.
import { load, save } from './store.js';
import { PERKS } from './career.js';

export const LEGS = 5;
export const MAX_LIVES = 5;
const MODS = [['night', 'Night'], ['wet', 'Rain'], ['steep', 'Steep'], ['long', 'Long']];
const NAMES = ['Creek Run', 'Goat Path', 'Pine Chute', 'Mill Descent', 'Crow Line', 'Slate Drop', 'Fox Trail', 'Ridge Spur', 'Dust Bowl', 'Elk Pass'];

// the same tour seed always deals the same tracks, so leaving does not re-roll them
const dealer = (seed) => {
  let s = seed % 2147483647 || 1;
  return (n) => (s = (s * 48271) % 2147483647) % n;
};

// The tracks on offer for a leg: a calm one and a risky one, or the boss alone.
export function offers(seed, leg) {
  const pick = dealer(seed * 31 + leg + 1);
  for (let i = 0; i < 4; i++) pick(2); // the first draws of this generator follow the seed too closely
  const boss = leg === LEGS - 1;
  const name = pick(NAMES.length);
  return (boss ? [1] : [pick(2), 2 + pick(2)]).map((count, option) => {
    const left = MODS.map(([id]) => id);
    const mods = [];
    while (mods.length < count) mods.push(left.splice(pick(left.length), 1)[0]);
    return {
      name: boss ? 'The Summit' : NAMES[(name + option * 3) % NAMES.length],
      boss,
      seed: 1000 + pick(900000),
      style: mods.includes('steep') ? 2 : pick(2),
      length: boss ? 2000 : mods.includes('long') ? 2000 : 1200,
      mods: MODS.filter(([id]) => mods.includes(id)).map(([id]) => id),
    };
  });
}

export const modNames = (spec) => MODS.filter(([id]) => spec.mods.includes(id)).map(([, name]) => name);
export const multiplier = (spec) => (spec.boss ? 2 : 1 + spec.mods.length / 4);
// Every cleared leg gives a life back, a risky one two. Balanced on simulated riders: with less,
// a steady one finished about one tour in ten.
export const livesBack = (spec) => (spec.mods.length >= 2 ? 2 : 1);

const whole = (n, min, max) => Number.isSafeInteger(n) && n >= min && n <= max;
const amount = (n) => Number.isFinite(n) && n >= 0;
// the saved tour, or null when there is none or the save makes no sense
export function active() {
  const t = load('tour');
  const ok = t && ['choose', 'ride', 'camp'].includes(t.phase) && whole(t.seed, 1, 1e12)
    && whole(t.leg, 0, LEGS - 1) && whole(t.lives, 1, MAX_LIVES) && amount(t.score) && amount(t.time)
    && (t.perk == null || PERKS.some(([id]) => id === t.perk))
    && (t.phase !== 'ride' || whole(t.pick, 0, offers(t.seed, t.leg).length - 1));
  return ok ? t : null;
}
const keep = (change) => {
  const t = { ...active(), ...change };
  save('tour', t);
  return t;
};
// the tour a screen was drawn from, if it has not moved on since (back button, second tab)
export const current = (t) => {
  const now = active();
  return now && now.seed === t.seed && now.leg === t.leg && now.phase === t.phase ? now : null;
};
// the leg being ridden, if it is still the one saved
const riddenAs = (key) => {
  const t = active();
  return t?.phase === 'ride' && legKey(t) === key ? t : null;
};

export function begin(seed) {
  save('tour', { seed, leg: 0, lives: MAX_LIVES, score: 0, time: 0, perk: null, phase: 'choose' });
  return active();
}
export const choose = (t, pick) => (current(t) ? keep({ pick, phase: 'ride', started: false }) : null);
export const legKey = (t) => `tour.${t.seed}.${t.leg}.${t.pick}`;
export function legStage(t) {
  const spec = offers(t.seed, t.leg)[t.pick];
  return {
    id: 'tour', key: legKey(t), seed: spec.seed, style: spec.style, length: spec.length, boss: spec.boss,
    night: spec.mods.includes('night'), wet: spec.mods.includes('wet'), name: spec.name, goals: [], lives: t.lives, region: -1,
  };
}

// Starting a leg that was already ridden (restart, quit or reload) costs a life.
// Returns the tour, or the summary of a tour that this ended.
export function retry() {
  const t = active();
  if (!t.started) return t;
  return t.lives > 1 ? keep({ lives: t.lives - 1, started: false }) : end(false);
}
export const riding = (key) => { if (riddenAs(key)) keep({ started: true }); };
// only ever down: a second tab on the same leg cannot hand lives back
export const setLives = (key, lives) => { const t = riddenAs(key); if (t) keep({ lives: Math.min(t.lives, lives) }); };

// A finished leg. Returns { points, back: lives won back } with the next tour state or the final summary.
export function clear(points, time) {
  const t = active();
  const spec = offers(t.seed, t.leg)[t.pick];
  const paid = Math.round(points * multiplier(spec));
  const back = Math.min(livesBack(spec), MAX_LIVES - t.lives);
  const next = keep({ score: t.score + paid, time: t.time + time, lives: t.lives + back, phase: 'camp', started: false });
  if (t.leg === LEGS - 1) return { points: paid, back: 0, summary: end(true) };
  return { points: paid, back, tour: keep({ ...next, leg: t.leg + 1, pick: undefined, perk: null }) };
}

// between legs: one of the riding perks for the next leg, or a life back
export function camp(t, choice) {
  const now = current(t);
  return now && keep({ phase: 'choose', ...(choice === 'life' ? { lives: Math.min(MAX_LIVES, now.lives + 1) } : { perk: choice }) });
}

export function record() {
  const r = load('bestTour');
  if (!r || typeof r !== 'object') return null;
  const wins = whole(r.wins, 0, 1e9) ? r.wins : 0;
  return whole(r.legs, 0, LEGS) && amount(r.score) && amount(r.time) ? { ...r, wins } : { wins };
}
// Closes the tour. A completed one always beats an unfinished one, then score decides.
export function end(won) {
  const t = active();
  if (!t) return null; // already closed
  const summary = { won, legs: won ? LEGS : t.leg, score: t.score, time: t.time };
  const old = record();
  const isBest = summary.score > 0 && (!old?.score || (won !== old.won ? won : summary.score > old.score));
  save('bestTour', { ...(isBest ? summary : old), wins: (old?.wins ?? 0) + (won ? 1 : 0) });
  save('tour', null);
  return { ...summary, isBest };
}
