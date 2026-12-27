import { ACTIONS as BINDABLE, bound } from './binds.js';

// Keyboard + standard-mapping gamepad. poll() returns held axes and newly pressed actions.
const ACTIONS = {
  Escape: 'pause', KeyP: 'pause', KeyR: 'respawn', Enter: 'confirm', KeyM: 'mute', KeyN: 'music', Backspace: 'restart',
};
const PAD_ACTIONS = { 4: 'camera', 0: 'confirm', 8: 'respawn', 9: 'pause', 12: 'up', 13: 'down', 14: 'left', 15: 'right', 1: 'back' };

// Gamepad rumble where the browser supports it.
export function rumble(strength, ms) {
  const pad = [...(navigator.getGamepads?.() ?? [])].find((p) => p?.vibrationActuator);
  pad?.vibrationActuator.playEffect('dual-rumble', { duration: ms, strongMagnitude: strength, weakMagnitude: strength })?.catch(() => {});
}

export function createInput(target = window) {
  const keys = new Set();
  let queued = [];
  let padWas = [];
  let backAt = 0; // when the pad's Back button went down
  let capture = null; // waiting for a key to bind
  let padded = false; // the gamepad was used more recently than the keyboard
  target.addEventListener('keydown', (e) => {
    padded = false;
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
  target.addEventListener('keyup', (e) => keys.delete(e.code));
  target.addEventListener('blur', () => keys.clear());

  const down = (id) => keys.has(bound(id));
  // arrow keys also steer unless the rider gave them another job
  const arrow = (code) => keys.has(code) && !BINDABLE.some(([id]) => bound(id) === code);
  const dead = (v) => (Math.abs(v) < 0.15 ? 0 : (v - Math.sign(v) * 0.15) / 0.85);
  const clamp = (v) => Math.max(-1, Math.min(1, v));

  return {
    capture(take) { capture = take; },
    get padded() { return padded; }, // prompts name pad buttons when true, keys when not
    poll() {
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
      padWas = b;
      // the right stick is two more grab buttons
      const flick = pad?.axes[3] ?? 0;
      b[20] = flick < -0.6 ? 1 : 0;
      b[21] = flick > 0.6 ? 1 : 0;
      // holding Back restarts the run, as Backspace does
      if (!(b[8] > 0.5)) backAt = 0;
      else if (!backAt) backAt = performance.now();
      else if (performance.now() - backAt > 700) { queued.push('restart'); backAt = Infinity; }
      const out = {
        steer: clamp((down('right') || arrow('ArrowRight') ? 1 : 0) - (down('left') || arrow('ArrowLeft') ? 1 : 0) + dead(pad?.axes[0] ?? 0)),
        lean: clamp((down('tuck') ? 1 : 0) - (down('manual') ? 1 : 0) - dead(pad?.axes[1] ?? 0)), // +1 = weight forward
        throttle: clamp((down('pedal') ? 1 : 0) + (b[7] ?? 0)),
        brake: clamp((down('brake') ? 1 : 0) + (b[6] ?? 0)),
        jump: down('hop') || b[0] > 0.5,
        grab: [['grab1', 2], ['grab2', 3], ['grab3', 1], ['grab4', 5], ['grab5', 20], ['grab6', 21]].findIndex(([id, i]) => down(id) || b[i] > 0.5),
        actions: queued,
        pad: padded,
      };
      queued = [];
      return out;
    },
  };
}
