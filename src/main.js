// Game loop and state machine. Owner: gameplay thread.
import { createEngine } from './engine.js';
import { createRenderer } from './render/index.js';
import { createInput } from './game/input.js';
import { createTricks, GRABS } from './game/tricks.js';
import { createAudio } from './game/audio.js';
import { createHud, fmt } from './game/hud.js';

const TITLE = 'Ridgefall';
const LEVELS = ['Larch Run', 'Slate Gully', 'Ember Ridge'];
const STEP = 1 / 120;
const SAMPLES = 600;
const PAR = 150; // s, finishing faster earns a time bonus
const CONTROLS = [
  'W pedal · S brake · A/D steer · ↑/↓ lean · Space hop (hold, release)',
  'In the air: J K L grabs, ↑/↓ to flip, A/D to spin. Let go of grabs before you land.',
  'R respawn · Esc pause · M mute',
  'Gamepad: RT pedal · LT brake · left stick steer/lean · A hop · X Y B grabs',
];

const level = Math.max(0, LEVELS.indexOf(new URLSearchParams(location.search).get('level')));
const bestKey = `ridgefall.best.${level}`;
const engine = await createEngine(level + 1);
const renderer = createRenderer(document.getElementById('game'), engine);
const input = createInput();
const tricks = createTricks();
const audio = createAudio();
const hud = createHud();
const path = Array.from({ length: SAMPLES + 1 }, (_, i) => engine.trackPoint(i / SAMPLES));

let mode, time, countdown, wipeout, at, checkpoint, acc = 0;

const best = () => { try { return JSON.parse(localStorage.getItem(bestKey)); } catch { return null; } };

// nearest track sample to pos within [from, to]
function locate(pos, from = 0, to = SAMPLES) {
  let index = from, dist = Infinity;
  for (let i = Math.max(0, from); i <= Math.min(SAMPLES, to); i++) {
    const d = Math.hypot(pos[0] - path[i][0], pos[2] - path[i][2]);
    if (d < dist) { dist = d; index = i; }
  }
  return { index, dist };
}

function toMenu() {
  mode = 'menu';
  engine.reset();
  hud.clear();
  hud.showRide(false);
  const b = best();
  hud.menu(TITLE, [b ? `Best on ${LEVELS[level]}: ${b.score} pts, ${fmt(b.time)}` : 'Gravity does the work. You add the style.', ...CONTROLS], [
    [`Drop in: ${LEVELS[level]}`, start],
    ...LEVELS.map((name, i) => [name, () => { if (i !== level) location.search = `?level=${encodeURIComponent(name)}`; }, i === level]),
  ]);
}

function start() {
  audio.unlock();
  engine.reset();
  tricks.reset();
  time = 0; at = 0; checkpoint = 0; wipeout = 0; countdown = 3; acc = 0;
  mode = 'countdown';
  hud.hideMenu();
  hud.clear();
  hud.showRide(true);
  hud.big('3');
  audio.beep();
}

function respawn() {
  engine.reset(checkpoint / SAMPLES);
  tricks.bail();
  wipeout = 0;
  at = locate(engine.state().pos).index;
}

function crash() {
  if (wipeout) return;
  wipeout = 1.5;
  tricks.bail();
  audio.crash();
  hud.toast('Wipeout!');
}

function pause() {
  const from = mode;
  mode = 'paused';
  const resume = () => { mode = from; hud.hideMenu(); };
  hud.menu('Paused', CONTROLS, [['Resume', resume], ['Restart run', start], ['Main menu', toMenu]]);
  return resume;
}
let resume;

function finish() {
  mode = 'finished';
  const bonus = Math.max(0, Math.round((PAR - time) * 100));
  const score = tricks.score + bonus;
  const old = best();
  const record = !old || score > old.score;
  if (record) try { localStorage.setItem(bestKey, JSON.stringify({ score, time })); } catch { /* storage blocked: run still counts */ }
  audio.land(score);
  hud.clear();
  hud.showRide(false);
  hud.menu(record ? 'New best!' : 'Finished', [`${LEVELS[level]} in ${fmt(time)}`, `Tricks ${tricks.score} + time bonus ${bonus} = ${score}`],
    [['Ride again', start], ['Main menu', toMenu]]);
}

function ride(c) {
  engine.step(STEP, wipeout ? { steer: 0, throttle: 0, brake: 1, jump: false, lean: 0 } : c);
  time += STEP;
  const s = engine.state();
  if (wipeout) {
    if ((wipeout -= STEP) <= 0) respawn();
    return;
  }
  if (s.crashed) return crash();
  const e = tricks.update(STEP, s.airborne, s.quat, c.grab);
  if (e?.type === 'bail') return crash();
  if (e?.type === 'land') {
    audio.land(e.points);
    if (e.points > 100) hud.toast(`${e.label}  +${e.points}`);
  }

  let near = locate(s.pos, at - 10, at + 40);
  if (near.dist > 30) near = locate(s.pos);
  at = near.index;
  if (near.dist > 60 || s.pos[1] < path[at][1] - 40) return respawn();
  if (!s.airborne && near.dist < 8 && at - checkpoint > 30) checkpoint = at;
  if (at >= SAMPLES - 1) finish();
}

let last = performance.now();
function frame(now) {
  const dt = Math.min((now - last) / 1000, 0.1);
  last = now;
  const c = input.poll();

  for (const a of c.actions) {
    if (a === 'mute') audio.toggleMute();
    else if (mode === 'riding' || mode === 'countdown') {
      if (a === 'pause') resume = pause();
      else if (a === 'respawn' && mode === 'riding') respawn();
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

  if (mode === 'riding') {
    for (acc += dt; acc >= STEP && mode === 'riding'; acc -= STEP) ride(c);
  }

  const s = engine.state();
  audio.update(s.speed, s.airborne, mode === 'riding');
  if (mode === 'riding' || mode === 'countdown') {
    hud.update(dt, { time, score: tricks.score, streak: tricks.streak, speed: s.speed, progress: at / SAMPLES, trick: s.airborne ? tricks.label : '' });
  }
  // extra fields let the renderer pose the rider
  renderer.draw(dt, { ...s, grab: s.airborne ? GRABS[c.grab] ?? null : null, steer: c.steer, lean: c.lean, wipeout: wipeout > 0 });
  requestAnimationFrame(frame);
}

addEventListener('keydown', () => audio.unlock(), { once: true });
addEventListener('pointerdown', () => audio.unlock(), { once: true });
document.addEventListener('visibilitychange', () => { if (document.hidden && (mode === 'riding' || mode === 'countdown')) resume = pause(); });
toMenu();
requestAnimationFrame(frame);
