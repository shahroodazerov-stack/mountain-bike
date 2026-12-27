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
// phones start on low graphics
const weak = globalThis.matchMedia?.('(pointer: coarse)').matches;
// camera shake starts off for players who ask their system for less motion
const calm = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
export const settings = { music: 0.8, sfx: 0.8, mph: false, hints: true, assist: false, large: false, shake: !calm, rumble: true, quality: weak ? 'low' : 'high', ...load('settings', {}) };
export const saveSettings = () => save('settings', settings);
