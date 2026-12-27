// Goal builders: [label, test(run), lost?(run, time)]. `run` is the live tally of the current run;
// lost says the goal can no longer be met this run.
export const clock = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
const has = (r, word) => r.tricks.some((l) => l.includes(word));

export const flip = ['Land a flip', (r) => has(r, 'flip')];
export const spin = ['Land a 360 spin', (r) => has(r, '360')];
export const grabFlip = ['Land a grab and a flip in one jump', (r) => r.tricks.some((l) => l.includes('flip') && l.includes('+'))];
export const clean = ['Finish without crashing', (r) => r.finished && !r.crashes, (r) => r.crashes > 0];
export const finish = ['Reach the bottom', (r) => r.finished];
export const under = (s) => [`Finish under ${clock(s)}`, (r) => r.finished && r.time < s, (r, time) => time >= s];
export const speed = (kmh) => [`Hit ${kmh} km/h`, (r) => r.topSpeed * 3.6 >= kmh];
export const points = (n) => [`Score ${n} trick points`, (r) => r.score >= n];
export const combo = (n) => [`Chain a x${n} combo`, (r) => r.combo >= n];
export const cleans = (n) => [`Land ${n} clean jumps`, (r) => r.cleans >= n];
export const pumps = (n) => [`Pump ${n} landings`, (r) => r.pumps >= n];
export const manual = (s) => [`Hold a manual for ${s} seconds`, (r) => r.manual >= s];
export const air = (s) => [`Stay airborne ${s} seconds`, (r) => r.longestAir >= s];

export const gaps = (n) => [`Clear ${n} gaps`, (r) => r.gaps >= n];
export const closeCalls = (n) => [`Make ${n} close calls`, (r) => r.closeCalls >= n];
export const wallRide = ['Ride a wooden wall', (r) => r.walls >= 1];

export const newRun = () => ({
  tricks: [], won: [], crashes: 0, topSpeed: 0, longestAir: 0, biggest: null, score: 0, time: 0, finished: false,
  combo: 0, cleans: 0, pumps: 0, manual: 0, gaps: 0, closeCalls: 0, walls: 0,
});

// One random challenge per run, worth extra points at the finish.
export const BONUS_POINTS = 5000;
// `taken`: the stage's goals, so the challenge never repeats one of them with another number
export const sponsor = (random = Math.random(), taken = []) => {
  const kind = ([label]) => label.replace(/[\d.:]+/g, '');
  const all = [flip, combo(3), cleans(4), pumps(2), manual(3), speed(85), air(1.5), gaps(3), closeCalls(5), wallRide]
    .filter((c) => !taken.some((g) => kind(g) === kind(c)));
  return all[Math.floor(random * all.length)];
};
