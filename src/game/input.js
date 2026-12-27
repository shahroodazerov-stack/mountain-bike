import { ACTIONS as BINDABLE, bound } from './binds.js';
import { settings } from './store.js';

// Keyboard + standard-mapping gamepad. poll() returns held axes and newly pressed actions.
const ACTIONS = {
  Escape: 'pause', KeyP: 'pause', KeyR: 'respawn', Enter: 'confirm', KeyM: 'mute', KeyN: 'music', Backspace: 'restart',
};
const PAD_ACTIONS = { 4: 'camera', 0: 'confirm', 8: 'respawn', 9: 'pause', 12: 'up', 13: 'down', 14: 'left', 15: 'right', 1: 'back' };

// Sticks and triggers rarely rest at exactly zero or reach exactly one: cut both ends.
const axis = (v, low, high = 0.95) => Math.sign(v) * Math.min(Math.max(Math.abs(v) - low, 0) / (high - low), 1);
// steering is finer near the middle of the stick and still reaches full lock
const curve = (v) => Math.sign(v) * Math.abs(v) ** 1.6;

export function createInput(target = window) {
  const keys = new Set();
  let queued = [];
  let padWas = [];
  let backAt = 0; // when the pad's Back button went down
  let capture = null; // waiting for a key to bind
  let busy = 0; // surface rumble waits until then
  const spent = new Set(); // pad buttons pressed in a menu, ignored by the bike until let go
  let padded = false; // the gamepad was used more recently than the keyboard
  target.addEventListener('keydown', (e) => {
    padded = false;
    if (e.metaKey && !e.code.startsWith('Meta')) return; // a browser shortcut, and macOS never reports its release
    if (capture) {
      e.preventDefault();
      const take = capture;
      capture = null;
      take(e.code);
      return;
    }
    const onButton = e.target.tagName === 'BUTTON';
    const onInput = e.target.tagName === 'INPUT'; // sliders and checkboxes keep their native keys
    if (!onInput && ((e.code === 'Space' && !onButton) || e.code.startsWith('Arrow'))) e.preventDefault();
    keys.add(e.code);
    if (e.repeat || (onInput && e.code !== 'Escape')) return;
    // a focused <button> already turns Enter into a click
    if (ACTIONS[e.code] && !(e.code === 'Enter' && onButton)) queued.push(ACTIONS[e.code]);
    if (e.code.startsWith('Arrow')) queued.push(e.code.slice(5).toLowerCase());
    if (e.code === bound('camera')) queued.push('camera');
  });
  target.addEventListener('keyup', (e) => {
    if (e.code.startsWith('Meta')) keys.clear();
    else keys.delete(e.code);
  });
  // the key-up goes elsewhere once the window loses focus or a right-click menu opens
  for (const type of ['blur', 'contextmenu']) target.addEventListener(type, () => keys.clear());

  const down = (id) => keys.has(bound(id));
  // arrow keys also steer unless the rider gave them another job
  const arrow = (code) => keys.has(code) && !BINDABLE.some(([id]) => bound(id) === code);
  const clamp = (v) => Math.max(-1, Math.min(1, v));

  return {
    capture(take) { capture = take; },
    get padded() { return padded; }, // prompts name pad buttons when true, keys when not
    // Where the browser supports it. strong is the heavy low motor, weak the light buzzy one.
    // An event (no `every`) always plays; surface feel passes `every` ms and waits its turn.
    rumble(strong, weak, ms, every) {
      const now = performance.now();
      if (!padded || !settings.rumble || (every && now < busy)) return;
      busy = now + (every || ms);
      const pad = [...(navigator.getGamepads?.() ?? [])].find((p) => p?.vibrationActuator);
      pad?.vibrationActuator.playEffect('dual-rumble', { duration: ms, strongMagnitude: strong, weakMagnitude: weak })?.catch(() => {});
    },
    // `menu`: a menu is open, so A or B pressed now is a click, not a hop or a grab
    poll(menu = false) {
      const pad = [...(navigator.getGamepads?.() ?? [])].find((p) => p?.mapping === 'standard');
      const b = pad ? pad.buttons.map((x) => x.value) : [];
      // a pad left plugged in does not count until it is touched
      if (!pad) padded = false;
      else if (b.some((v) => v > 0.5) || pad.axes.some((v) => Math.abs(v) > 0.5)) padded = true;
      if (pad) { // left stick moves menu focus like the d-pad
        b[12] ||= pad.axes[1] < -0.6 ? 1 : 0;
        b[13] ||= pad.axes[1] > 0.6 ? 1 : 0;
        b[14] ||= pad.axes[0] < -0.6 ? 1 : 0;
        b[15] ||= pad.axes[0] > 0.6 ? 1 : 0;
      }
      for (const [i, name] of Object.entries(PAD_ACTIONS)) if (b[i] > 0.5 && !(padWas[i] > 0.5)) queued.push(name);
      padWas = b.slice();
      for (const i of [0, 1, 2, 3, 5]) {
        if (!(b[i] > 0.5)) spent.delete(i);
        else if (menu) spent.add(i);
        if (spent.has(i)) b[i] = 0;
      }
      // the right stick is two more grab buttons
      const flick = pad?.axes[3] ?? 0;
      b[20] = flick < -0.6 ? 1 : 0;
      b[21] = flick > 0.6 ? 1 : 0;
      // holding Back restarts the run, as Backspace does
      if (!(b[8] > 0.5)) backAt = 0;
      else if (!backAt) backAt = performance.now();
      else if (performance.now() - backAt > 700) { queued.push('restart'); backAt = Infinity; }
      const out = {
        steer: clamp((down('right') || arrow('ArrowRight') ? 1 : 0) - (down('left') || arrow('ArrowLeft') ? 1 : 0) + curve(axis(pad?.axes[0] ?? 0, 0.12))),
        lean: clamp((down('tuck') ? 1 : 0) - (down('manual') ? 1 : 0) - axis(pad?.axes[1] ?? 0, 0.2, 0.9)), // +1 = weight forward
        throttle: clamp((down('pedal') ? 1 : 0) + axis(b[7] ?? 0, 0.05)),
        brake: clamp((down('brake') ? 1 : 0) + axis(b[6] ?? 0, 0.05)),
        jump: down('hop') || b[0] > 0.5,
        grab: [['grab1', 2], ['grab2', 3], ['grab3', 1], ['grab4', 5], ['grab5', 20], ['grab6', 21]].findIndex(([id, i]) => down(id) || b[i] > 0.5),
        actions: queued,
        pad: padded,
        scroll: axis(pad?.axes[3] ?? 0, 0.25), // the right stick, for menus taller than the window
      };
      queued = [];
      return out;
    },
  };
}
