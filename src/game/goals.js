// Three goals per level. `run` is the live tally of the current run.
const flip = ['Land a flip', (r) => r.tricks.some((l) => l.includes('flip'))];
const clean = ['Finish without crashing', (r) => r.finished && !r.crashes];
const under = (s, label) => [`Finish under ${label}`, (r) => r.finished && r.time < s];
const speed = (kmh) => [`Hit ${kmh} km/h`, (r) => r.topSpeed * 3.6 >= kmh];
const points = (n) => [`Score ${n} trick points`, (r) => r.score >= n];

export const GOALS = [
  [flip, clean, under(100, '1:40')],
  [speed(80), ['Land a grab and a flip in one jump', (r) => r.tricks.some((l) => l.includes('flip') && l.includes('+'))], points(20000)],
  [['Land a 360 spin', (r) => r.tricks.some((l) => l.includes('360'))], under(100, '1:40'), points(40000)],
];

export const newRun = () => ({ tricks: [], crashes: 0, topSpeed: 0, longestAir: 0, biggest: null, score: 0, time: 0, finished: false });
