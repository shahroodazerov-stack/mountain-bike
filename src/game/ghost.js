// The best run as pos+quat samples, 10 per second: drives the progress marker and the ghost rider.
const RATE = 10;
const round = (v) => Math.round(v * 1000) / 1000;

export function sample(samples, time, { pos, quat }) {
  if (time * RATE >= samples.length) samples.push([...pos, ...quat].map(round));
}

// {pos, quat} at `time`, or null without a recording or once it has ended.
export function replay(samples, time) {
  const i = Math.floor(time * RATE);
  const a = samples?.[i];
  if (!a) return null;
  const b = samples[i + 1] ?? a;
  const k = time * RATE - i;
  const flip = a[3] * b[3] + a[4] * b[4] + a[5] * b[5] + a[6] * b[6] < 0 ? -1 : 1; // short way round
  const v = a.map((x, j) => x + (b[j] * (j > 2 ? flip : 1) - x) * k);
  const n = Math.hypot(...v.slice(3));
  return { pos: v.slice(0, 3), quat: v.slice(3).map((q) => q / n) };
}
