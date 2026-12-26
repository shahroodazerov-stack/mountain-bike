// First-ride hints. Each one stays until the rider does the thing (or 25 s pass).
const STEPS = [
  ['Hold W to pedal, steer with A and D', 'Pull RT to pedal, steer with the left stick', ({ c, speed }) => c.throttle > 0 && speed > 8],
  ['Hold ↑ to tuck and go faster', 'Push the stick forward to tuck', ({ c, airborne }) => !airborne && c.lean > 0.5],
  ['Hold Space, then release at a lip to jump', 'Hold A, then release at a lip to jump', ({ airTime }) => airTime > 0.6],
  ['Tap Space just before touchdown to pump for speed', 'Tap A just before touchdown to pump for speed', ({ pumps }) => pumps > 0],
  ['Hold ↓ while rolling to manual', 'Pull the stick back to manual', ({ manual }) => manual > 0.8],
  ['In the air, hold J, K or L. Let go before you land', 'In the air, hold X, Y or B. Let go before you land', ({ chain }) => chain >= 1],
  ['Land another trick soon after to build a combo', 'Land another trick soon after to build a combo', ({ chain }) => chain >= 2],
];
const KEY = 'ridgefall.coach';

export function createCoach() {
  let step = 0, age = 0;
  try { step = Number(localStorage.getItem(KEY)) || 0; } catch { /* storage blocked: hints show each visit */ }

  return {
    // info: the engine state plus c (controls) and chain. Returns the hint text, or ''.
    update(dt, info, pad) {
      if (step >= STEPS.length) return '';
      const [keys, buttons, done] = STEPS[step];
      age += dt;
      if (done(info) || age > 25) {
        step++;
        age = 0;
        try { localStorage.setItem(KEY, step); } catch { /* see above */ }
        return '';
      }
      return pad ? buttons : keys;
    },
  };
}
