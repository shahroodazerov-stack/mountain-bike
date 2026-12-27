// Rebindable keyboard controls. Gamepad layout is fixed.
import { settings, saveSettings } from './store.js';

export const ACTIONS = [
  // [id, label, default code]
  ['pedal', 'Pedal', 'KeyW'],
  ['brake', 'Brake', 'KeyS'],
  ['left', 'Steer left', 'KeyA'],
  ['right', 'Steer right', 'KeyD'],
  ['tuck', 'Tuck / front flip', 'ArrowUp'],
  ['manual', 'Manual / backflip', 'ArrowDown'],
  ['hop', 'Hop / pump', 'Space'],
  ['grab1', 'Tabletop', 'KeyJ'],
  ['grab2', 'No-Footer', 'KeyK'],
  ['grab3', 'No-Hander', 'KeyL'],
  ['grab4', 'Whip', 'KeyI'],
  ['grab5', 'Superman', 'KeyU'],
  ['grab6', 'X-up', 'KeyO'],
  ['camera', 'Chase / helmet camera', 'KeyC'],
];
const RESERVED = ['Escape', 'Enter', 'Tab', 'Backspace', 'KeyM', 'KeyN', 'KeyP', 'KeyR'];

// '' when a newer action's default is a key the player already gave to something else
export function bound(id) {
  if (typeof settings.keys?.[id] === 'string') return settings.keys[id];
  const code = ACTIONS.find((a) => a[0] === id)[2];
  return Object.values(settings.keys ?? {}).includes(code) ? '' : code;
}

// Gives `code` to action `id`, swapping with whatever held it. False if the key is reserved.
export function bind(id, code) {
  if (RESERVED.includes(code)) return false;
  const other = ACTIONS.find(([a]) => a !== id && bound(a) === code);
  settings.keys = { ...settings.keys, [id]: code, ...(other && { [other[0]]: bound(id) }) };
  saveSettings();
  return true;
}

export function resetBinds() {
  delete settings.keys;
  saveSettings();
}

const NAMES = { ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→', ShiftLeft: 'L-Shift', ShiftRight: 'R-Shift', ControlLeft: 'L-Ctrl', ControlRight: 'R-Ctrl' };
export const keyName = (code) => NAMES[code] ?? code.replace(/^(Key|Digit)/, '').replace(/^Numpad/, 'Num ');
