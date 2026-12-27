// localStorage with JSON, safe when storage is blocked, plus player settings.
export const load = (key, fallback = null) => {
  try {
    const value = JSON.parse(localStorage.getItem(`ridgefall.${key}`)) ?? fallback;
    // a list that was saved as something else is damaged: start it over rather than crash
    return Array.isArray(fallback) && !Array.isArray(value) ? fallback : value;
  } catch { return fallback; }
};
export const save = (key, value) => {
  try { localStorage.setItem(`ridgefall.${key}`, JSON.stringify(value)); } catch { /* storage blocked: lasts this visit */ }
};
// removes every saved key starting with `prefix`
export const drop = (prefix) => {
  try {
    for (const key of Object.keys(localStorage)) if (key.startsWith(`ridgefall.${prefix}`)) localStorage.removeItem(key);
  } catch { /* storage blocked: nothing saved to remove */ }
};
// keeps the entries of the same type as in `shape`, so a damaged save cannot crash a screen
export const sameTypes = (shape, saved) => Object.fromEntries(Object.entries(saved ?? {}).filter(([k, v]) => v !== null && typeof v === typeof shape[k] && (typeof v !== 'number' || Number.isFinite(v))));
// phones start on low graphics
const weak = globalThis.matchMedia?.('(pointer: coarse)').matches;
// camera shake starts off for players who ask their system for less motion
const calm = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
const DEFAULTS = { music: 0.8, sfx: 0.8, mph: false, hints: true, assist: false, large: false, shake: !calm, rumble: true, quality: weak ? 'low' : 'high' };
// settings with no default: only their type is listed
const OPTIONAL = { bike: '', crew: '', perk: '', camera: '', jersey: 0, frame: 0, hard: false, keys: {} };
export const settings = { ...DEFAULTS, ...sameTypes({ ...DEFAULTS, ...OPTIONAL }, load('settings')) };
export const saveSettings = () => save('settings', settings);
