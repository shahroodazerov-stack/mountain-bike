// Things to brag about, kept in this browser. Each is read off the lifetime
// stats (with the run in progress added), the career, or the run itself.
import { load, save } from './store.js';
import { stats, addRun, totalStars, champion, streak, medalWon, STAGES } from './career.js';
import { GRABS } from './tricks.js';
import * as tour from './tour.js';
import { CREWS, rank } from './crews.js';

// [id, name, what to do, test({ s: stats, run, stage })]
export const ACHIEVEMENTS = [
  ['first', 'First descent', 'Finish a run', ({ s }) => s.finishes >= 1],
  ['flip', 'Upside down', 'Land a flip', ({ s }) => s.book.Backflip > 0 || s.book.Frontflip > 0],
  ['spin', 'Round trip', 'Land a 360 spin', ({ s }) => Object.keys(s.book).some((k) => k.endsWith('Spin') && parseInt(k, 10) >= 360)],
  ['grabs', 'Full bag', 'Land every grab and the whip', ({ s }) => GRABS.every((g) => s.book[g] > 0)],
  ['combo', 'On a roll', 'Chain a x5 combo', ({ s }) => s.combo >= 5],
  ['air', 'Hang time', 'Stay airborne 2 seconds', ({ s }) => s.longestAir >= 2],
  ['speed', 'Flat out', 'Reach 100 km/h', ({ s }) => s.topSpeed * 3.6 >= 100],
  ['clean', 'Not a scratch', 'Finish a career stage without crashing', ({ run, stage }) => stage.region >= 0 && run.finished && !run.crashes],
  ['gaps', 'Mind the gap', 'Clear 50 gaps', ({ s }) => s.gaps >= 50],
  ['distance', 'Long way down', 'Ride 50 km', ({ s }) => s.distance >= 50000],
  ['crashes', 'Gravity wins', 'Crash 25 times', ({ s }) => s.crashes >= 25],
  ['gold', 'Golden', 'Win a gold medal', () => STAGES.some((t) => medalWon(t) === 'Gold')],
  ['stars', 'Halfway there', 'Earn 18 stars', () => totalStars() >= 18],
  ['champion', 'Ridgefall', 'Finish The Ridgefall', () => champion()],
  ['streak', 'Regular', 'Finish the daily track 3 days running', () => streak() >= 3],
  ['weekly', 'This week’s line', 'Finish a weekly challenge', ({ run, stage }) => stage.id === 'weekly' && run.finished],
  ['tour', 'Grand tour', 'Complete a tour', () => tour.record()?.wins > 0],
  ['crew', 'Full colours', 'Earn both colours of a crew', () => CREWS.some((c) => rank(c.id) === c.need.length)],
];

export const earned = () => load('achievements', []);

// Saves what has just been earned and returns their names. `run` is not yet in the
// stats while it is being ridden: pass the metres covered to count it in.
export function achieve({ run, stage, distance }) {
  const have = earned();
  const s = distance === undefined ? stats() : addRun(stats(), run, distance);
  const fresh = ACHIEVEMENTS.filter(([id, , , test]) => !have.includes(id) && test({ s, run, stage }));
  if (fresh.length) save('achievements', [...have, ...fresh.map(([id]) => id)]);
  return fresh.map(([, name]) => name);
}
