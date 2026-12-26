// Menu screens built on hud.menu: main, career map, stage briefing, how to ride, settings.
import { clock } from './goals.js';
import { STAGES, REGIONS, styleOf, done, best, starLine, totalStars, unlocked, reputation, dailyStage } from './career.js';
import { controlsTable, goalList, slider, toggle } from './hud.js';
import { settings, saveSettings } from './store.js';

const CONTROLS = controlsTable([
  ['Pedal', 'W', 'RT'],
  ['Brake, turn tighter', 'S', 'LT'],
  ['Steer, spin in the air', 'A D', 'Left stick'],
  ['Tuck (↑), manual (↓), flip', '↑ ↓', 'Left stick'],
  ['Hop; tap at touchdown to pump', 'Space', 'A'],
  ['Grab (let go before landing)', 'J K L', 'X Y B'],
  ['Respawn', 'R', 'Back'],
  ['Restart run', 'Backspace', '—'],
  ['Pause', 'Esc', 'Start'],
  ['Mute all / music', 'M N', '—'],
]);

// stage: the track that is loaded. go(id) loads another one. start() drops in.
export function createScreens({ hud, audio, stage, start }) {
  const goals = (s) => goalList(s.goals.map(([label], i) => [label, done(s).includes(i)]));
  const go = (id) => { if (id === stage.id) briefing(); else location.search = `?stage=${id}`; };
  const back = (label, to) => [label, to, { back: true }];

  function main() {
    const { rank, points } = reputation();
    const daily = dailyStage();
    hud.menu('Ridgefall', [`${rank} · ${points} reputation · ★ ${totalStars()}/${STAGES.length * 3}`], [
      [`Drop in: ${stage.name}`, start],
      ['Career', career],
      [`Daily track ${starLine(daily)}`, () => go('daily')],
      ['How to ride', howTo],
      ['Settings', options],
    ]);
  }

  function career() {
    const stars = totalStars();
    hud.menu('Career', [`★ ${stars}/${STAGES.length * 3}`], [
      ...REGIONS.map(([name, need], r) => [
        stars >= need ? name : `${name} · needs ★${need}`,
        ...STAGES.filter((s) => s.region === r).map((s) => [
          `${s.name} ${starLine(s)}${s.lives ? ' ♥' : ''}`, () => go(s.id), { current: s.id === stage.id, disabled: !unlocked(s) },
        ]),
      ]),
      back('Back', main),
    ]);
  }

  function briefing() {
    const b = best(stage);
    const place = stage.region < 0 ? 'New every day' : REGIONS[stage.region][0];
    hud.menu(stage.name, [
      `${place} · ${styleOf(stage)} · ${(stage.length / 1000).toFixed(1)} km`,
      goals(stage),
      b ? `Best ${b.score} pts in ${clock(b.time)}` : 'No finish yet',
      ...(stage.lives ? [`Limited lives: ${stage.lives === 1 ? 'one crash ends the run' : `${stage.lives} crashes end the run`}`] : []),
    ], [['Drop in', start], back('Back', stage.region < 0 ? main : career)]);
  }

  function howTo() {
    hud.menu('How to ride', [
      CONTROLS,
      'Land tricks back to back to multiply a combo. A manual keeps it alive. A crash loses it.',
    ], [back('Back', main)]);
  }

  function options() {
    const change = (key) => (value) => { settings[key] = value; saveSettings(); audio.volume(); };
    hud.menu('Settings', [
      slider('Music volume', settings.music, change('music')),
      slider('Effects volume', settings.sfx, change('sfx')),
      toggle('Show speed in mph', settings.mph, change('mph')),
      toggle('Show riding hints', settings.hints, change('hints')),
    ], [back('Back', main)]);
  }

  return { main, career, briefing, goals, controls: CONTROLS, go };
}
