// Game loop and state machine. Owner: gameplay thread.
import { createEngine } from './engine.js';
import { createRenderer } from './render/index.js';
import { createInput, rumble } from './game/input.js';
import { GOALS, newRun } from './game/goals.js';
import { createTricks, GRABS } from './game/tricks.js';
import { createCoach } from './game/coach.js';
import { createAudio } from './game/audio.js';
import { createHud, controlsTable, fmt } from './game/hud.js';

const TITLE = 'Ridgefall';
const LEVELS = ['Larch Run', 'Slate Gully', 'Ember Ridge'];
const STEP = 1 / 120;
const PAR = 140; // s, finishing faster earns a time bonus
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
const FEEL = ['flowing', 'tight and rocky', 'steep'];
const level = Math.max(0, LEVELS.indexOf(new URLSearchParams(location.search).get('level')));
const bestKey = `ridgefall.best.${level}`;
const goalKey = `ridgefall.goals.${level}`;
const goals = GOALS[level];
const engine = await createEngine(level + 1);
const renderer = createRenderer(document.getElementById('game'), engine);
const input = createInput();
const tricks = createTricks();
const coach = createCoach();
const audio = createAudio(level);
const hud = createHud();

let mode, time, countdown, crashed, bail = 0, finishing, resume, run, splits, split, trace, ghost;

const load = (key) => { try { return JSON.parse(localStorage.getItem(key)); } catch { return null; } };
const save = (key, value) => { try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* storage blocked: run still counts */ } };
const best = () => load(bestKey);
const stars = () => { const done = load(goalKey) ?? []; return goals.map(([label], i) => `${done.includes(i) ? '★' : '☆'} ${label}`).join('  ·  '); };

function checkGoals() {
  const done = load(goalKey) ?? [];
  goals.forEach(([label, test], i) => {
    if (done.includes(i) || !test(run)) return;
    done.push(i);
    save(goalKey, done);
    hud.toast(`★ ${label}`);
    audio.beep(true);
  });
}

function toMenu() {
  mode = 'menu';
  engine.reset();
  hud.clear();
  hud.showRide(false);
  const b = best();
  hud.menu(TITLE, [b ? `Best on ${LEVELS[level]}: ${b.score} pts, ${fmt(b.time)}` : 'Gravity does the work. You add the style.', stars(), CONTROLS], [
    [`Drop in: ${LEVELS[level]}`, start],
    LEVELS.map((name, i) => [`${name} · ${FEEL[i]}`, () => { if (i !== level) location.search = `?level=${encodeURIComponent(name)}`; }, i === level]),
  ]);
}

function start() {
  audio.unlock();
  engine.reset();
  tricks.reset();
  run = newRun();
  splits = [];
  split = '';
  trace = []; // progress once a second, raced against next time
  ghost = best()?.trace;
  time = 0; crashed = false; bail = 0; countdown = 3;
  mode = 'countdown';
  hud.hideMenu();
  hud.clear();
  hud.showRide(true);
  hud.big('3');
  const done = load(goalKey) ?? [];
  const next = goals.find((_, i) => !done.includes(i));
  if (next) hud.toast(`Goal: ${next[0]}`);
  audio.beep();
}

function respawn() {
  run.crashes++;
  engine.respawn();
  tricks.bail();
  crashed = false;
  bail = 0;
}

function pause() {
  const from = mode;
  mode = 'paused';
  const resume = () => { mode = from; hud.hideMenu(); };
  hud.menu('Paused', [stars(), CONTROLS], [['Resume', resume], ['Restart run', start], ['Main menu', toMenu]]);
  return resume;
}

function finish() {
  mode = 'finished';
  tricks.bank();
  const bonus = Math.max(0, Math.round((PAR - time) * 300));
  const score = tricks.score + bonus;
  const old = best();
  const record = !old || score > old.score;
  if (record) save(bestKey, { score, time, splits, trace });
  Object.assign(run, { finished: true, time, score: tricks.score });
  checkGoals();
  audio.land(score);
  hud.clear();
  hud.showRide(false);
  hud.menu(record ? 'New best!' : 'Finished', [`${LEVELS[level]} in ${fmt(time)}`, `Tricks ${tricks.score} + time bonus ${bonus} = ${score}`,
    `Top speed ${Math.round(run.topSpeed * 3.6)} km/h · Longest air ${run.longestAir.toFixed(1)} s · Crashes ${run.crashes}`,
    ...(run.biggest ? [`Best jump: ${run.biggest.label} +${run.biggest.points}`] : []), stars()],
    [['Ride again', start], ['Main menu', toMenu]]);
}

// the engine respawns the bike by itself a few seconds after a crash
function ride(c, dt) {
  if (bail > 0) { // thrown off by a held grab: the physics did not crash, so we respawn
    engine.step(dt, { brake: 1 });
    time += dt;
    if ((bail -= dt) <= 0) respawn();
    return;
  }
  engine.step(dt, c);
  time += dt;
  const s = engine.state();
  if (s.finished) { // a beat at the line before the results
    mode = 'finishing';
    finishing = 1.8;
    hud.big('FINISH');
    hud.toast(fmt(time));
    audio.beep(true);
    return;
  }
  if (time >= trace.length) trace.push(Math.round(s.progress * 1000) / 1000);
  if (s.crashed) {
    if (!crashed) {
      tricks.bail();
      run.crashes++;
      audio.crash();
      rumble(1, 500);
      hud.toast('Wipeout!');
    }
    crashed = true;
    return;
  }
  crashed = false;
  const e = tricks.update(dt, s, c.grab, misalignment(s));
  if (e?.type === 'bail') {
    audio.crash();
    rumble(1, 500);
    hud.toast('Bailed! Let go sooner');
    bail = 1.5;
  } else if (e?.type === 'land') {
    audio.land(e.points);
    rumble(e.clean ? 0.7 : 0.4, 120);
    if (e.points > 100) hud.toast(`${e.clean ? 'Clean! ' : ''}${e.label}  +${e.points}${e.repeat ? '  (repeat)' : ''}`);
    run.tricks.push(e.label);
    if (e.points > (run.biggest?.points ?? 0)) run.biggest = e;
    if (e.label.includes('Pump')) audio.pump();
  } else if (e?.type === 'manual') {
    hud.toast(`Manual ${e.seconds.toFixed(1)} s  +${e.points}`);
  } else if (e?.type === 'bank') {
    audio.beep(true);
    hud.toast(`Combo banked  +${e.points}`);
  }
  run.topSpeed = Math.max(run.topSpeed, s.speed);
  run.score = tricks.score;
  run.longestAir = Math.max(run.longestAir, s.airTime);
  checkGoals();

  // splits at each quarter, compared with the best run
  if (splits.length < 3 && s.progress >= (splits.length + 1) / 4) {
    const old = best()?.splits?.[splits.length];
    splits.push(time);
    split = old ? `${time < old ? '-' : '+'}${Math.abs(time - old).toFixed(2)}` : fmt(time);
  }
}

// will the ballistic path meet the ground within half a second? (sampled, so a ditch far side counts)
function landingSoon({ airborne, pos, vel }) {
  return airborne && [0.15, 0.3, 0.5].some((t) => pos[1] + vel[1] * t - 4.9 * t * t <= engine.height(pos[0] + vel[0] * t, pos[2] + vel[2] * t));
}

// angle between where the bike points and where it travels, for judging landings
function misalignment({ quat: [x, y, z, w], vel }) {
  const dot = -2 * (x * z + w * y) * vel[0] - 2 * (y * z - w * x) * vel[1] - (1 - 2 * (x * x + y * y)) * vel[2];
  return Math.acos(Math.max(-1, Math.min(1, dot / (Math.hypot(...vel) || 1))));
}

// where the best run was at this moment, or null without one
function ghostAt(t) {
  if (!ghost?.length) return null;
  const i = Math.floor(t);
  const a = ghost[i] ?? 1;
  return a + ((ghost[i + 1] ?? 1) - a) * (t - i);
}

let last = performance.now();
function frame(now) {
  const dt = Math.max(0, Math.min((now - last) / 1000, 0.1));
  last = now;
  const c = input.poll();

  for (const a of c.actions) {
    if (a === 'mute') audio.toggleMute();
    else if (a === 'music') audio.toggleMusic();
    else if (a === 'restart' && mode !== 'menu') start();
    else if (mode === 'riding' || mode === 'countdown') {
      if (a === 'pause') resume = pause();
      else if (a === 'respawn' && mode === 'riding' && !crashed && !bail) respawn();
    } else if (a === 'pause' && mode === 'paused') resume();
    else if (a === 'up') hud.move(-1);
    else if (a === 'down') hud.move(1);
    else if (a === 'confirm') { audio.unlock(); hud.confirm(); }
  }

  if (mode === 'countdown') {
    const before = Math.ceil(countdown);
    countdown -= dt;
    if (countdown <= 0) { mode = 'riding'; hud.big(''); hud.toast('Drop in!'); audio.beep(true); }
    else if (Math.ceil(countdown) !== before) { hud.big(String(Math.ceil(countdown))); audio.beep(); }
  }

  // the whole frame, in slices: every displayed frame moves, on any refresh rate
  if (mode === 'riding') {
    const n = Math.ceil(dt / STEP);
    for (let i = 0; i < n && mode === 'riding'; i++) ride(c, dt / n);
  }

  if (mode === 'finishing' && (finishing -= dt) <= 0) finish();
  if (mode === 'finishing' || mode === 'finished') engine.step(dt, {}); // roll out past the line

  const s = engine.state();
  audio.update(s, c, mode === 'riding');
  if (mode === 'riding' || mode === 'countdown') {
    const warn = c.grab >= 0 && landingSoon(s);
    const air = s.airTime > 0.6 ? `${s.airTime.toFixed(1)} s` : '';
    const trick = warn ? 'LET GO!' : s.airborne ? [tricks.label, air].filter(Boolean).join('  ·  ') : s.manual > 0.3 ? `Manual ${s.manual.toFixed(1)} s` : '';
    const hint = mode === 'riding' ? coach.update(dt, { ...s, c, chain: tricks.chain }, c.pad) : '';
    hud.update(dt, { time, score: tricks.score, chain: tricks.chain, pot: tricks.pot, comboLeft: tricks.comboLeft, hint, speed: s.speed, progress: s.progress, trick, warn, charge: s.charge, split, ghost: ghostAt(time) });
  }
  // extra fields let the renderer pose the rider
  renderer.draw(dt, { ...s, crashed: s.crashed || bail > 0, grab: s.airborne ? GRABS[c.grab] ?? null : null, steer: c.steer, lean: c.lean });
  requestAnimationFrame(frame);
}

addEventListener('gamepaddisconnected', () => { if (mode === 'riding' || mode === 'countdown') resume = pause(); });
addEventListener('keydown', () => audio.unlock(), { once: true });
addEventListener('pointerdown', () => audio.unlock(), { once: true });
document.addEventListener('visibilitychange', () => { if (document.hidden && (mode === 'riding' || mode === 'countdown')) resume = pause(); });
toMenu();
requestAnimationFrame(frame);
