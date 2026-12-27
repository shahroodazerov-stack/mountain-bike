// First-ride hints. Each one stays until the rider does the thing (or 25 s pass).
import { bound, keyName } from './binds.js';
import { coarse, TOUCH_NAMES } from './touch.js';

// {action} in a keyboard hint becomes the bound key
const STEPS = [
  ['Hold {pedal} to pedal, steer with {left} and {right}', 'Pull RT to pedal, steer with the left stick', ({ c, speed }) => c.throttle > 0 && speed > 8],
  ['Brake with {brake} before a tight corner', 'Brake with LT before a tight corner', ({ c, speed }) => c.brake > 0 && speed > 3],
  ['Hold {tuck} to tuck and go faster', 'Push the stick forward to tuck', ({ c, airborne }) => !airborne && c.lean > 0.5],
  ['Hold {hop}, then release at a lip to jump', 'Hold A, then release at a lip to jump', ({ airTime }) => airTime > 0.6],
  ['In the air, hold {grab1}, {grab2}, {grab3} or {grab4}. Let go before you land', 'In the air, hold X, Y, B or RB. Let go before you land', ({ chain }) => chain >= 1],
  ['Land another trick soon after to build a combo', 'Land another trick soon after to build a combo', ({ chain }) => chain >= 2],
  ['Tap {hop} just before touchdown to pump for speed', 'Tap A just before touchdown to pump for speed', ({ pumps }) => pumps > 0],
  ['Hold {manual} while rolling to manual', 'Pull the stick back to manual', ({ manual }) => manual > 0.8],
  ['On a big jump, press {manual} after take-off to backflip, and let go to land', 'On a big jump, pull the stick back after take-off to backflip, and let go to land', ({ flip }) => Math.abs(flip) > 5],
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
      return pad ? buttons : keys.replace(/\{(\w+)\}/g, (_, id) => (coarse ? TOUCH_NAMES[id] : keyName(bound(id))));
    },
  };
}
