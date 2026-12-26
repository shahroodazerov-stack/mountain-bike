// Keyboard + standard-mapping gamepad. poll() returns held axes and newly pressed actions.
const ACTIONS = {
  Escape: 'pause', KeyP: 'pause', KeyR: 'respawn', Enter: 'confirm', KeyM: 'mute', KeyN: 'music', Backspace: 'restart',
};
const PAD_ACTIONS = { 0: 'confirm', 8: 'respawn', 9: 'pause', 12: 'up', 13: 'down', 14: 'left', 15: 'right', 1: 'back' };

// Gamepad rumble where the browser supports it.
export function rumble(strength, ms) {
  const pad = [...(navigator.getGamepads?.() ?? [])].find((p) => p?.vibrationActuator);
  pad?.vibrationActuator.playEffect('dual-rumble', { duration: ms, strongMagnitude: strength, weakMagnitude: strength })?.catch(() => {});
}

export function createInput(target = window) {
  const keys = new Set();
  let queued = [];
  let padWas = [];
  target.addEventListener('keydown', (e) => {
    const onButton = e.target.tagName === 'BUTTON';
    const onInput = e.target.tagName === 'INPUT'; // sliders and checkboxes keep their native keys
    if (!onInput && ((e.code === 'Space' && !onButton) || e.code.startsWith('Arrow'))) e.preventDefault();
    keys.add(e.code);
    if (e.repeat || (onInput && e.code !== 'Escape')) return;
    // a focused <button> already turns Enter into a click
    if (ACTIONS[e.code] && !(e.code === 'Enter' && onButton)) queued.push(ACTIONS[e.code]);
    if (e.code.startsWith('Arrow')) queued.push(e.code.slice(5).toLowerCase());
  });
  target.addEventListener('keyup', (e) => keys.delete(e.code));
  target.addEventListener('blur', () => keys.clear());

  const axis = (neg, pos) => (pos.some((k) => keys.has(k)) ? 1 : 0) - (neg.some((k) => keys.has(k)) ? 1 : 0);
  const dead = (v) => (Math.abs(v) < 0.15 ? 0 : (v - Math.sign(v) * 0.15) / 0.85);
  const clamp = (v) => Math.max(-1, Math.min(1, v));

  return {
    poll() {
      const pad = [...(navigator.getGamepads?.() ?? [])].find((p) => p?.mapping === 'standard');
      const b = pad ? pad.buttons.map((x) => x.value) : [];
      if (pad) { // left stick moves menu focus like the d-pad
        b[12] ||= pad.axes[1] < -0.6 ? 1 : 0;
        b[13] ||= pad.axes[1] > 0.6 ? 1 : 0;
        b[14] ||= pad.axes[0] < -0.6 ? 1 : 0;
        b[15] ||= pad.axes[0] > 0.6 ? 1 : 0;
      }
      for (const [i, name] of Object.entries(PAD_ACTIONS)) if (b[i] > 0.5 && !(padWas[i] > 0.5)) queued.push(name);
      padWas = b;
      const out = {
        steer: clamp(axis(['KeyA', 'ArrowLeft'], ['KeyD', 'ArrowRight']) + dead(pad?.axes[0] ?? 0)),
        lean: clamp(axis(['ArrowDown'], ['ArrowUp']) - dead(pad?.axes[1] ?? 0)), // +1 = weight forward
        throttle: clamp((keys.has('KeyW') ? 1 : 0) + (b[7] ?? 0)),
        brake: clamp((keys.has('KeyS') ? 1 : 0) + (b[6] ?? 0)),
        jump: keys.has('Space') || b[0] > 0.5,
        grab: [['KeyJ', 2], ['KeyK', 3], ['KeyL', 1]].findIndex(([k, i]) => keys.has(k) || b[i] > 0.5),
        actions: queued,
        pad: !!pad,
      };
      queued = [];
      return out;
    },
  };
}
