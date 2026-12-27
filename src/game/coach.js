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
const fill = (keys) => keys.replace(/\{(\w+)\}/g, (_, id) => (coarse ? TOUCH_NAMES[id] : keyName(bound(id))));

// Practice track lessons, one at a time: [name, keyboard, gamepad, passed by this landing or stunt]
const landed = (word) => (e) => e.type === 'land' && word.test(e.label);
const LESSONS = [
  ['Grabs', 'Hop off a lip, hold {grab1}, {grab2}, {grab3}, {grab5} or {grab6}, let go before you land', 'Hop off a lip, hold X, Y or B, or flick the right stick, let go before you land', landed(/Tabletop|No-Footer|No-Hander|Superman|X-up/)],
  ['Whip', 'In the air, hold {grab4} while steering to one side, let go before you land', 'In the air, hold RB while steering to one side, let go before you land', landed(/Whip/)],
  ['Pumps', 'Tap {hop} just before your wheels touch down', 'Tap A just before your wheels touch down', landed(/Pump/)],
  ['Spins', 'In the air, hold {left} or {right} for a full turn, then let go', 'In the air, hold the left stick sideways for a full turn, then let go', landed(/Spin/)],
  ['Flips', 'On a big jump, press {manual} after take-off for a full backflip, then let go', 'On a big jump, pull the stick back after take-off for a full backflip, then let go', landed(/flip/)],
  ['Wall rides', 'Steer up a wooden wall on a bend and stay on it', 'Steer up a wooden wall on a bend and stay on it', (e) => e.type === 'wall'],
];

export function createLessons() {
  let step = 0;
  const skip = () => { step = Math.min(step + 1, LESSONS.length); };
  return {
    skip,
    get done() { return step >= LESSONS.length; },
    // event: what tricks.update or stunts.update returned. Returns the lesson it passed, or null.
    event(e) {
      if (!LESSONS[step]?.[3](e)) return null;
      const [name] = LESSONS[step];
      skip();
      return name;
    },
    hint(pad) {
      if (step >= LESSONS.length) return 'All lessons done. Ride on, or quit from the pause menu';
      const [name, keys, buttons] = LESSONS[step];
      return `Lesson ${step + 1}/${LESSONS.length}, ${name}: ${pad ? buttons : fill(keys)}`;
    },
  };
}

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
      return pad ? buttons : fill(keys);
    },
  };
}
