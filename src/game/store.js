// localStorage with JSON, safe when storage is blocked, plus player settings.
export const load = (key, fallback = null) => {
  try { return JSON.parse(localStorage.getItem(`ridgefall.${key}`)) ?? fallback; } catch { return fallback; }
};
export const save = (key, value) => {
  try { localStorage.setItem(`ridgefall.${key}`, JSON.stringify(value)); } catch { /* storage blocked: lasts this visit */ }
};
// phones start on low graphics
const weak = globalThis.matchMedia?.('(pointer: coarse)').matches;
export const settings = { music: 0.8, sfx: 0.8, mph: false, hints: true, quality: weak ? 'low' : 'high', ...load('settings', {}) };
export const saveSettings = () => save('settings', settings);
