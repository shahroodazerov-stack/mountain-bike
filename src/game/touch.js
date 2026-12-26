// On-screen buttons for touch screens. Each one presses the key bound to its action,
// so the game reads them exactly like a keyboard.
import { bound } from './binds.js';

export const coarse = !!globalThis.matchMedia?.('(pointer: coarse)').matches;
// [action, what the button says, accessible name]
const PADS = {
  left: [['tuck', '▲', 'Tuck or front flip'], ['manual', '▼', 'Manual or backflip'], ['left', '◀', 'Steer left'], ['right', '▶', 'Steer right']],
  right: [['grab1', 'Tab', 'Tabletop'], ['grab2', 'Foot', 'No-Footer'], ['grab3', 'Hand', 'No-Hander'], ['brake', 'Brake'], ['hop', 'Hop'], ['pedal', 'Pedal']],
};
export const TOUCH_NAMES = Object.fromEntries(Object.values(PADS).flat().map(([id, text]) => [id, text]));

export function createTouch(root) {
  if (!coarse) return;
  const press = (type, code) => window.dispatchEvent(new KeyboardEvent(type, { code }));
  const button = (text, name, code) => {
    const b = Object.assign(document.createElement('button'), { textContent: text, tabIndex: -1 });
    b.setAttribute('aria-label', name ?? text);
    let held; // the code this button is holding down
    b.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      b.setPointerCapture(e.pointerId);
      press('keydown', held = code());
    });
    for (const end of ['pointerup', 'pointercancel', 'lostpointercapture']) {
      b.addEventListener(end, () => { if (held) press('keyup', held); held = null; });
    }
    return b;
  };
  const touch = Object.assign(document.createElement('div'), { className: 'touch' });
  for (const [side, list] of Object.entries(PADS)) {
    const pad = Object.assign(document.createElement('div'), { className: side });
    pad.append(...list.map(([id, text, name]) => button(text, name, () => bound(id))));
    touch.append(pad);
  }
  touch.append(button('II', 'Pause', () => 'Escape'));
  root.append(touch); // after the menu, so CSS can hide it while one is open
}
