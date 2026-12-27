// Game loop and state machine. Owner: gameplay thread.
import { DefaultLoadingManager } from 'three';
import { createEngine } from './engine.js';
import { createRenderer } from './render/index.js';
import { createInput } from './game/input.js';
import { newRun, sponsor, clock, BONUS_POINTS } from './game/goals.js';
import { sample, replay } from './game/ghost.js';
import { createTricks, GRABS } from './game/tricks.js';
import { createCoach, createLessons } from './game/coach.js';
import { createStunts } from './game/stunts.js';
import { bound, keyName } from './game/binds.js';
import { createAudio } from './game/audio.js';
import { achieve } from './game/achievements.js';
import { createHud, fmt, tally, speedText, copies, note } from './game/hud.js';
import { download, clipType, recordClip } from './game/clip.js';
import { coarse } from './game/touch.js';
import { createScreens } from './game/screens.js';
import { STAGES, dailyStage, done, best, award, record, unlocked, addStats, totalStars, unlocks, perk, MEDALS, medalTimes, medal, topTimes, chase, bike, freeStage, streak, countDay, starLine, PRACTICE, DATED, reputation, champion, livesFor } from './game/career.js';
import { settings, saveSettings, load, save, drop } from './game/store.js';
import * as tour from './game/tour.js';
import { crew, credit } from './game/crews.js';

const STEP = 1 / 120;

const params = new URLSearchParams(location.search);
const wanted = params.get('stage');
const free = freeStage(params.get('free') ?? '');
const leg = wanted === 'tour' && tour.active()?.phase === 'ride' ? tour.legStage(tour.active()) : null;
const stage = free ?? leg ?? (DATED[wanted] ? DATED[wanted]() : wanted === 'practice' ? PRACTICE : STAGES.find((s) => s.id === (wanted ?? load('last'))) ?? STAGES[0]); // the menu offers the stage last ridden
// on the public page a new player should see what is happening, not a black screen
const boot = Object.assign(document.createElement('p'), { textContent: 'Loading Ridgefall…', role: 'status' });
boot.style.cssText = 'position:fixed;inset:45% 10% auto;margin:0;color:#fff;font:18px system-ui,sans-serif;text-align:center';
document.body.append(boot);
const fail = (error) => {
  boot.role = 'alert';
  boot.textContent = 'Ridgefall could not start. Check your connection and reload. It needs WebGL and WebAssembly, so try a current Chrome, Edge, Firefox or Safari.';
  throw error;
};
const engine = await createEngine(stage.seed, { style: stage.style, length: stage.length, boss: stage.boss, wet: stage.wet }).catch(fail);
const PAR = engine.length * (140 / 1500); // s, finishing faster earns a time bonus
const canvas = document.getElementById('game');
let renderer;
try {
  renderer = createRenderer(canvas, engine, { jersey: settings.jersey, frame: settings.frame, bike: bike()[0], quality: settings.quality, night: stage.night });
} catch (error) {
  fail(error);
}
boot.remove();
renderer.setCamera?.(settings.camera ?? 'chase');
renderer.setShake?.(settings.shake);
const PREVIEW = { yaw: 2.2, pitch: 0.12, dist: 3.4, shift: 0.1 }; // Bikes and Rider style: a turntable beside the panel
const calm = matchMedia('(prefers-reduced-motion: reduce)'); // holds the menu camera still
// replay angles, cut every 4 s; null is the chase camera
const CAMERAS = [null, { yaw: 1.5, pitch: 0.15, dist: 4.5 }, { yaw: 0.35, pitch: 0.55, dist: 8 }, { yaw: 2.7, pitch: 0.1, dist: 3.5 }];
const input = createInput();
const tricks = createTricks();
const coach = createCoach();
const lessons = stage === PRACTICE ? createLessons() : null;
const passed = (e) => {
  const name = lessons?.event(e);
  if (name) { hud.toast(`✓ ${name}`); audio.beep(true); }
};
const stunts = createStunts(engine);
const audio = createAudio(stage.seed, stage.night, stage.wet, stage.region);
const hud = createHud();
hud.textSize(settings.large);
// the renderer's models and sky arrive after the first frame
DefaultLoadingManager.onProgress = (url, loaded, total) => hud.loading(loaded, total);
DefaultLoadingManager.onLoad = () => hud.loading();
// landing help, switchable mid-run from the pause menu; one assisted moment marks the whole run
function setAssist(on) {
  engine.setAssist(on);
  if (on && run) run.assisted = true;
}
const screens = createScreens({ hud, audio, input, stage, start, renderer, setAssist });

let shot, leavePhoto, snap = false; // photo mode camera, the way back, save this frame
let starsAtStart = 0, lost = 0; // lost: goals that can no longer be met this run
let won = [], sinceAward = 0; // achievements earned this run
let adrift = 0; // s spent off the trail or barely moving
let asked = -Infinity; // when a tour restart was last asked for by key or pad
let tape = [], reel, showResults; // [time, drawn state, controls] of the last run, and its playback
let clip = null; // the video being recorded from a replay
let target; // [medal, seconds] this run is paced against
let mode, time, countdown, crashed, bail = 0, lives, finishing, run, splits, split, trace, ghost, bonus, bonusWon, objectives;

// what is still up for grabs, shown under the timer
function listObjectives() {
  const open = stage.goals.filter((_, i) => !done(stage).includes(i))
    .map(([label, , gone]) => `${gone?.(run, time) ? '✗' : '☆'} ${label}`);
  objectives = [...open, ...(bonusWon ? [] : [`Challenge: ${bonus[0]} (+${BONUS_POINTS})`])].join('\n');
}

function checkGoals() {
  const gone = stage.goals.filter((g) => g[2]?.(run, time)).length;
  if (gone !== lost) { lost = gone; listObjectives(); }
  const earned = (message) => {
    hud.toast(message);
    audio.beep(true);
    listObjectives();
  };
  if (!bonusWon && bonus[1](run)) {
    bonusWon = true;
    earned(`Challenge done: +${BONUS_POINTS}`);
  }
  for (const label of award(stage, run)) {
    run.won.push(label);
    earned(`★ ${label}`);
  }
}

function toMenu() {
  mode = 'menu';
  bail = 0;
  engine.reset();
  hud.clear();
  hud.showRide(false);
  screens.main();
}

function start() {
  let onTour = null, again = false;
  if (stage.id === 'tour') {
    const t = tour.active();
    if (t?.phase !== 'ride' || tour.legKey(t) !== stage.key) { // this leg is behind us
      if (mode === 'menu') screens.tour();
      return;
    }
    again = t.started;
    onTour = tour.retry(); // a second go at a leg costs a life, however it is asked for
    if (!onTour.phase) { toMenu(); screens.tour(onTour); return; }
  }
  endClip();
  audio.unlock();
  engine.reset();
  engine.setPerk(onTour ? onTour.perk : perk()?.[0] ?? null);
  engine.setBike(bike()[0]);
  tricks.reset(crew()?.ride);
  stunts.reset();
  run = newRun();
  setAssist(!!settings.assist);
  starsAtStart = totalStars();
  won = [];
  tape = [];
  splits = [];
  split = '';
  trace = []; // this run, raced against next time
  ghost = load(`ghost.${stage.key}`, []);
  target = topTimes(stage).length ? chase(stage) : null; // no pace warning on a first ride
  if (stage.region >= 0) save('last', stage.id);
  bonus = sponsor(Math.random(), stage.goals);
  bonusWon = !!lessons; // no sponsor on the practice track
  lives = onTour ? onTour.lives : livesFor(stage);
  time = 0; lost = 0; crashed = false; bail = 0; adrift = 0;
  countdown = mode === 'menu' ? 3 : 1.5; // a retry gets back to riding sooner
  listObjectives();
  mode = 'countdown';
  hud.hideMenu();
  hud.clear();
  hud.showRide(true);
  hud.big('3');
  audio.beep();
  if (again) hud.toast('Riding the leg again cost a life');
}

function respawn() {
  engine.respawn();
  tricks.bail();
  crashed = false;
  bail = 0;
}

// every fall counts, and on limited-life stages the last one ends the run
function fall(message) {
  run.crashes++;
  const saved = tricks.bail();
  if (saved) hud.toast(`Ironroot held on to +${saved}`);
  audio.crash();
  hud.hurt();
  input.rumble(1, 1, 500); // both motors, long
  // said once a run, where a rider who wants to start over will be looking
  hud.toast(run.crashes === 1 && stage.id !== 'tour' ? `${message} · ${input.padded ? 'Hold Back' : 'Backspace'} restarts` : message);
  if (!lives) return;
  if (--lives > 0) {
    if (stage.id === 'tour') tour.setLives(stage.key, lives); // saved at once, so leaving does not give it back
    return;
  }
  mode = 'finishing';
  finishing = 2;
  hud.big('RUN OVER');
}

function pause(from = mode) {
  mode = 'paused';
  const resume = () => { mode = from; hud.hideMenu(); };
  const sheet = () => hud.menu('Controls', [screens.controls()], [['Back', () => pause(from), { back: true }]]);
  hud.menu('Paused', [screens.goals(stage)], [['Resume', resume, { back: true }], [['Controls', sheet], ['Photo mode', () => photoMode(from)], ['Settings', () => screens.options(() => pause(from))]], ...(lessons && !lessons.done ? [['Skip lesson', () => { lessons.skip(); resume(); }]] : []), [stage.id === 'tour' ? 'Restart leg (costs a life)' : 'Restart run', start], ['Quit to menu', toMenu]]);
}

// the run is frozen; steer turns the camera, lean tilts it, pedal and brake zoom
function photoMode(from) {
  mode = 'photo';
  shot = { yaw: 0.6, pitch: 0.15, dist: 4 };
  leavePhoto = () => { hud.clear(); hud.showRide(true); pause(from); };
  hud.hideMenu();
  hud.showRide(false);
  hud.clear();
  hud.toast(input.padded ? 'Stick and triggers move. A saves, B leaves' : coarse ? 'Buttons move the camera. II leaves' : `${['tuck', 'manual', 'left', 'right', 'pedal', 'brake'].map((id) => keyName(bound(id))).join(' ')} move. Enter saves, Esc leaves`);
}

function savePhoto() {
  canvas.toBlob((blob) => {
    if (!blob) return hud.toast('Could not save the photo');
    download(blob, `ridgefall-${stage.key}-${Math.round(time)}s.png`);
  });
}

function watch() {
  mode = 'replay';
  reel = { time: 0, i: 0, skip: 0 };
  hud.hideMenu();
  hud.clear();
  hud.toast(input.padded ? 'Replay. A changes camera, B leaves' : coarse ? 'Replay. II leaves' : 'Replay. Enter changes camera, Esc leaves');
}

// the replay once more, recorded to a video file
function saveClip() {
  watch();
  hud.clear();
  try {
    clip = recordClip(canvas, audio.tracks(), `ridgefall-${stage.key}-${Math.round(time)}s`);
    hud.toast(`Recording. ${input.padded ? 'B' : coarse ? 'II' : 'Esc'} stops and saves the clip`);
  } catch {
    hud.toast('Could not record a clip');
  }
}

function endClip() {
  clip?.stop();
  clip = null;
}

function endReplay() {
  mode = 'finished';
  hud.clear();
  if (clip) hud.toast('Clip saved to your downloads');
  endClip();
  showResults();
  hud.move(1); // on "Watch replay", so a late camera press cannot restart the run
}

// the recorded frame for this moment and the camera to film it with
function playback(dt) {
  reel.time += dt;
  while (reel.i + 1 < tape.length && tape[reel.i + 1][0] <= reel.time) reel.i++;
  if (reel.time > tape.at(-1)[0] + 1) return endReplay(); // endReplay returns nothing
  const [, frame, controls] = tape[reel.i];
  const camera = CAMERAS[(Math.floor(reel.time / 4) + reel.skip) % CAMERAS.length];
  // the orbit is measured from where the bike points; measure from where it travels so flips don't swing it
  const { quat: [x, y, z, w], vel } = frame;
  const view = camera && { ...camera, yaw: camera.yaw + Math.atan2(-vel[0], -vel[2]) - Math.atan2(2 * (x * z + w * y), 1 - 2 * (x * x + y * y)) };
  return { frame, controls, view };
}

function finish() {
  mode = 'finished';
  hud.showRide(false);
  const buttons = [['Ride again', start], ['Watch replay', watch], ['Career', () => { toMenu(); screens.career(); }], ['Main menu', toMenu]];
  if (clipType()) buttons.splice(2, 0, ['Save clip', saveClip]);
  const rows = () => [buttons[0], buttons.slice(1)]; // one row under "Ride again", so the results fit short windows
  addStats(run, engine.length * (run.finished ? 1 : engine.state().progress));
  if (run.finished) checkGoals(); // finish-line goals
  if (run.finished && stage.id === 'daily') countDay(stage.seed);
  hud.clear(); // the results list the new stars, so their toasts would only cover it
  if (stage.id === 'tour') return finishLeg();
  if (lessons) { // nothing is scored or saved here
    buttons.splice(buttons.findIndex(([label]) => label === 'Career'), 1); // no Career from the practice track
    showResults = () => hud.menu('Practice', [lessons.done ? 'All lessons done' : 'Ride again to carry on with the lessons'], rows());
    showResults();
    return;
  }
  const crewNews = credit(run);
  const rankBefore = reputation().rank;
  const risen = () => (reputation().rank === rankBefore ? [] : [`New rank: ${reputation().rank}`]);
  const opened = () => [[...risen(), ...unlocks(starsAtStart, totalStars())].join(' · '), won.length ? `Achievement: ${won.join(' · ')}` : '', crewNews.join(' · ')].filter(Boolean); // a line each, to fit
  if (!run.finished) {
    won.push(...achieve({ run, stage }));
    const lines = opened();
    const reached = `You made it ${Math.round(engine.state().progress * 100)}% of the way down`;
    showResults = () => hud.menu('Run over', [reached, screens.goals(stage, run.won), ...lines], rows());
    showResults();
    return;
  }
  const speedy = Math.max(0, Math.round((PAR - time) * 300));
  const extra = bonusWon ? BONUS_POINTS : 0;
  const score = tricks.score + speedy + extra;
  const old = best(stage);
  const wasChampion = champion();
  const isBest = record(stage, { score, time, splits }, run.assisted);
  if (isBest) {
    // ghosts fill storage, so keep one daily, one weekly and one free ride
    if (stage.region < 0) drop(`ghost.${{ daily: 'day', weekly: 'week' }[stage.id] ?? 'free'}`);
    save(`ghost.${stage.key}`, trace);
  }
  if (isBest) audio.fanfare();
  else audio.land(score);
  const days = stage.id === 'daily' ? streak(stage.seed) : 0;
  if (DATED[stage.id]) buttons.splice(2, 0, ['Copy result', copies(resultCard(score, days), 'Copied, paste it anywhere', 'Copying is blocked here')]);
  const next = STAGES[Number(stage.key) + 1];
  if (next && unlocked(next)) {
    const on = [`Next: ${next.name}`, () => screens.go(next.id)];
    if (best(next)) buttons.splice(2, 0, on);
    else buttons.unshift(on); // the way on leads until that track has been finished
  }
  won.push(...achieve({ run, stage })); // after the time and score are saved, for medals
  const lines = opened();
  // the score first, then what it was made of, then what it earned
  showResults = () => hud.menu(isBest ? 'New best!' : 'Finished', [
    tally(score),
    `${stage.name} in ${fmt(time)} on the ${bike()[1]}${isBest ? '' : ` · your best is ${old.score} pts`}`,
    ...medalResult(),
    ...(stage.boss ? [run.boss ? '⚑ Boss jump cleared' : '⚑ Boss jump missed'] : []),
    ...(days ? [`${days} day streak`] : []),
    ...[
      `Tricks ${tricks.score} + time bonus ${speedy}${extra ? ` + challenge ${extra}` : ''}`,
      `Top speed ${speedText(run.topSpeed, settings.mph)} · Longest air ${run.longestAir.toFixed(1)} s · Crashes ${run.crashes}`,
      ...(run.biggest ? [`Best jump: ${run.biggest.label} +${run.biggest.points}`] : []),
      ...timesResult(),
    ].map(note),
    screens.goals(stage, run.won),
    ...lines,
  ], rows());
  if (!wasChampion && champion()) screens.finale(showResults); // the end of the career, once
  else showResults();
}

// a tour leg banks into the tour: no best, ghost or top times of its own
function finishLeg() {
  const t = tour.active();
  if (t?.phase !== 'ride' || tour.legKey(t) !== stage.key) { toMenu(); screens.tour(); return; } // closed in another tab
  const speedy = run.finished ? Math.max(0, Math.round((PAR - time) * 300)) : 0;
  const result = run.finished ? tour.clear(tricks.score + speedy + (bonusWon ? BONUS_POINTS : 0), time) : { summary: tour.end(false) };
  const { summary, points, back } = result;
  if (summary?.won) audio.fanfare();
  else if (run.finished) audio.land(points);
  const crewNews = credit(run); // first, so its colours count for the achievements
  won.push(...achieve({ run, stage }));
  const buttons = [['Watch replay', watch], ['Main menu', toMenu]];
  if (clipType()) buttons.splice(1, 0, ['Save clip', saveClip]);
  const next = [summary ? 'Tour screen' : 'Continue tour', () => { toMenu(); screens.tour(); }];
  const title = summary ? (summary.won ? 'Tour complete' : 'Tour over') : 'Leg clear';
  const lines = [
    tally(summary ? summary.score : points),
    run.finished ? `${stage.name} in ${fmt(time)} · +${points} pts${back ? ` · ${back === 1 ? 'a life' : `${back} lives`} back` : ''}` : `Out of lives ${Math.round(engine.state().progress * 100)}% of the way down leg ${summary.legs + 1}`,
    ...(summary ? [summary.isBest ? 'Your best tour yet' : `${summary.legs} of ${tour.LEGS} legs`] : [`${'♥'.repeat(result.tour.lives)} · tour total ${result.tour.score} pts`]),
    ...(won.length ? [`Achievement: ${won.join(' · ')}`] : []),
    ...(crewNews.length ? [crewNews.join(' · ')] : []),
  ];
  showResults = () => hud.menu(title, lines, [next, buttons]);
  showResults();
}

// how far ahead of an even pace to the target medal; riders hold a near even pace down these tracks
function pace(progress) {
  if (!target || run.assisted || progress < 0.05) return ''; // the standing start says nothing yet
  const gap = target[1] * progress - time;
  return `${target[0]} pace: ${Math.abs(gap).toFixed(1)} s ${gap < 0 ? 'behind' : 'ahead'}`;
}

// the medal this run earned and the time the next one needs
function medalResult() {
  const times = medalTimes(stage);
  if (!times) return [];
  if (run.assisted) return ['Landing help was on: no medal or top time'];
  const won = medal(stage, time);
  const next = (won ? MEDALS.indexOf(won) : 3) - 1;
  const text = [won && `● ${won} medal`, next >= 0 && `${MEDALS[next].toLowerCase()} is under ${clock(times[next])}`].filter(Boolean).join(' · ');
  return [Object.assign(document.createElement('p'), { textContent: text, className: won ? `medal ${won.toLowerCase()}` : '' })];
}

// where this run stands among the quickest; one time alone is already in the headline
function timesResult() {
  const times = run.assisted ? [] : topTimes(stage);
  const place = times.indexOf(time);
  return times.length < 2 ? [] : [`Top times: ${times.map((t, i) => `${fmt(t)}${i === place ? ' (this run)' : ''}`).join(' · ')}`];
}

// today's run as a few lines of text to share
const resultCard = (score, days) => [
  stage.id === 'daily' ? `Ridgefall daily track, ${new Date(stage.seed * 864e5).toISOString().slice(0, 10)}`
    : `Ridgefall weekly challenge, week of ${new Date((stage.key.slice(4) * 7 - 3) * 864e5).toISOString().slice(0, 10)}`,
  `${fmt(time)} · ${score} pts · ${starLine(stage)} · ${bike()[1]} bike${crew() ? ` · ${crew().name}` : ''}${run.assisted ? ' · landing help' : ''}`,
  ...(days ? [`${days} day streak`] : []),
  `${location.origin}${location.pathname}?stage=${stage.id}`,
].join('\n');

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
    tricks.bank();
    Object.assign(run, { finished: true, time, score: tricks.score });
    finishing = 1.8;
    hud.big('FINISH');
    hud.toast(fmt(time));
    audio.cheer();
    return;
  }
  sample(trace, time, s);
  if (s.crashed) {
    if (!crashed) fall('Wipeout!');
    crashed = true;
    return;
  }
  crashed = false;
  const e = tricks.update(dt, s, c.grab, misalignment(s));
  if (e?.type === 'bail') {
    bail = 1.5;
    fall('Bailed! Let go sooner');
  } else if (e?.type === 'land') {
    audio.land(e.points);
    if (e.sketchy) audio.wobble();
    // clean: a light tick; heavy: a thump; only just saved: a long hard shudder
    input.rumble(...(e.sketchy ? [0.8, 0.5, 320] : e.clean ? [0, 0.6, 80] : [0.55, 0.2, 160]));
    if (e.points > 100 || e.sketchy) hud.toast(`${e.clean ? 'Clean! ' : e.sketchy ? 'Sketchy! ' : ''}${e.label}  +${e.points}${e.repeat ? '  (repeat)' : ''}`);
    run.tricks.push(e.label);
    passed(e);
    if (e.clean) run.cleans++;
    if (e.label !== 'Air' && e.points > (run.biggest?.points ?? 0)) run.biggest = e; // a plain hop is no best jump
    if (e.label.includes('Pump')) audio.pump();
  } else if (e?.type === 'manual') {
    hud.toast(`Manual ${e.seconds.toFixed(1)} s  +${e.points}`);
  } else if (e?.type === 'bank') {
    audio.beep(true);
    hud.toast(`Combo banked  +${e.points}`);
  }
  for (const stunt of stunts.update(dt, s)) {
    if (stunt.type === 'crowd') { audio.cheer(stunt.loud ? 0.6 : 0.25); continue; } // louder for a jump
    const points = tricks.extra(stunt.points, stunt.type !== 'close');
    hud.toast(`${stunt.label}  +${points}`);
    if (stunt.type === 'gap') run.gaps++;
    else if (stunt.type === 'close') run.closeCalls++;
    else if (stunt.type === 'wall') run.walls++;
    else if (stunt.type === 'boss') run.boss = true;
    audio.stunt();
    passed(stunt);
  }
  run.topSpeed = Math.max(run.topSpeed, s.speed);
  run.score = tricks.score;
  run.longestAir = Math.max(run.longestAir, s.airTime);
  run.combo = Math.max(run.combo, tricks.chain);
  run.pumps = s.pumps;
  run.manual = Math.max(run.manual, s.manual);

  // splits at each quarter, compared with the best run
  if (splits.length < 3 && s.progress >= (splits.length + 1) / 4) {
    const old = best(stage)?.splits?.[splits.length];
    splits.push(time);
    split = old ? `${time < old ? '-' : '+'}${Math.abs(time - old).toFixed(2)}` : ''; // no best yet: nothing to compare
  }
}

// off in the trees or wedged on something (not just crashed, airborne or on a shortcut)
function astray({ pos: [x, , z], speed, progress, airborne, crashed }) {
  if (airborne || crashed) return false;
  if (speed < 2) return true;
  const onLine = engine.lines.some((l) => -z > l.from && -z < l.to && Math.abs(x - l.x(-z)) < 4);
  return !onLine && Math.abs(x - engine.trackPoint(progress)[0]) > engine.trackHalfWidth + 4;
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

let last = performance.now();
function frame(now) {
  const dt = Math.max(0, Math.min((now - last) / 1000, 0.1));
  last = now;
  const c = input.poll(mode !== 'riding' && mode !== 'countdown');

  if (c.actions.length) hud.pad(c.pad);
  for (const a of c.actions) {
    if (a === 'mute') audio.toggleMute();
    else if (a === 'music') audio.toggleMusic();
    // not in the beat after the line, or the run just finished would never be saved
    else if (a === 'restart' && mode !== 'menu' && mode !== 'finishing') {
      // a tour life is too dear to lose to one stray key, so a ridden leg asks twice
      const dear = stage.id === 'tour' && ['riding', 'paused', 'photo'].includes(mode) && tour.active()?.started;
      if (!dear || performance.now() - asked < 3000) { asked = -Infinity; start(); }
      else { asked = performance.now(); hud.toast(`${c.pad ? 'Hold Back' : 'Press Backspace'} again to restart the leg. It costs a life`); }
    }
    else if (mode === 'replay') {
      if (a === 'pause' || a === 'back') endReplay();
      else if (a === 'confirm') reel.skip++;
    } else if (mode === 'photo') {
      if (a === 'pause' || a === 'back') leavePhoto();
      else if (a === 'confirm') snap = true;
    }
    else if (mode === 'riding' || mode === 'countdown') {
      if (a === 'pause') pause();
      else if (a === 'camera') {
        settings.camera = settings.camera === 'helmet' ? 'chase' : 'helmet';
        saveSettings();
        renderer.setCamera?.(settings.camera);
        hud.toast(settings.camera === 'helmet' ? 'Helmet camera' : 'Chase camera');
      }
      else if (a === 'respawn' && mode === 'riding' && !crashed && !bail) {
        fall('Respawned'); // costs a life, so it cannot be used to dodge one
        if (mode === 'riding') respawn();
      }
    } else if (a === 'pause' || a === 'back') hud.back();
    else if (a === 'up') hud.move(-1);
    else if (a === 'down') hud.move(1);
    else if (a === 'left') hud.nudge(-1);
    else if (a === 'right') hud.nudge(1);
    else if (a === 'confirm') { audio.unlock(); hud.confirm(); }
  }

  hud.scroll(c.scroll * dt * 900); // does nothing without a menu

  if (mode === 'countdown') {
    const before = Math.ceil(countdown);
    countdown -= dt;
    if (countdown <= 0) { mode = 'riding'; if (stage.id === 'tour') tour.riding(stage.key); hud.big(''); hud.toast(c.pad && audio.blocked() ? 'Click or press a key once for sound' : 'Drop in!'); audio.beep(true); }
    else if (Math.ceil(countdown) !== before) { hud.big(String(Math.ceil(countdown))); audio.beep(); }
  }

  // the whole frame, in slices: every displayed frame moves, on any refresh rate
  if (mode === 'riding') {
    const n = Math.ceil(dt / STEP);
    for (let i = 0; i < n && mode === 'riding'; i++) ride(c, dt / n);
    // twice a second is plenty; nothing is earned on the practice track
    if (!lessons && (sinceAward += dt) > 0.5) {
      sinceAward = 0;
      for (const name of achieve({ run, stage, distance: engine.length * engine.state().progress })) {
        won.push(name);
        hud.toast(`Achievement: ${name}`);
        audio.beep(true);
      }
    }
  }

  if (mode === 'finishing') hud.quiet(time);
  if (mode === 'finishing' && (finishing -= dt) <= 0) finish();
  if (mode === 'finishing' || mode === 'finished') engine.step(dt, {}); // roll out past the line

  if (mode === 'photo') {
    shot.yaw += c.steer * dt * 2;
    shot.pitch = Math.max(-0.1, Math.min(1.3, shot.pitch + c.lean * dt));
    shot.dist = Math.max(1.5, Math.min(12, shot.dist + (c.brake - c.throttle) * dt * 4));
  }

  const s = engine.state();
  if (mode === 'riding') checkGoals();
  if (mode === 'riding' && !s.airborne && !s.crashed && s.speed > 3) {
    const v = Math.min(s.speed / 25, 1);
    if (s.surface === 'wood') input.rumble(0, 0.5 * v, 35, Math.max(70, 900 / s.speed)); // plank knocks
    else if (s.surface === 'grass') input.rumble(0.3 * v, 0.1 * v, 120, 100); // soft, heavy ground
    else input.rumble(0, 0.12 * v, 120, 100); // a faint dirt buzz
  }
  let rival = null;
  if (mode === 'riding' || mode === 'countdown') {
    rival = replay(ghost, time);
    const warn = c.grab >= 0 && landingSoon(s);
    const air = s.airTime > 0.6 ? `${s.airTime.toFixed(1)} s` : '';
    const trick = warn ? 'LET GO!' : s.airborne ? [tricks.label, air].filter(Boolean).join('  ·  ') : s.manual > 0.3 ? `Manual ${s.manual.toFixed(1)} s` : '';
    let hint = mode !== 'riding' ? '' : lessons ? lessons.hint(c.pad)
      : settings.hints ? coach.update(dt, { ...s, c, chain: tricks.chain }, c.pad) : '';
    // nothing else says that a lost rider can get back, so this shows even with hints off
    adrift = mode === 'riding' && astray(s) ? adrift + dt : 0;
    if (adrift > 2.5) hint = `Press ${c.pad ? 'Back' : 'R'} to get back on the trail`;
    hud.update({ time, score: tricks.score, chain: tricks.chain, pot: tricks.pot, comboLeft: tricks.comboLeft, hint, mph: settings.mph, lives, speed: s.speed, progress: s.progress, trick, warn, charge: s.charge, split, pace: pace(s.progress), objectives, ghost: rival ? -rival.pos[2] / engine.length : null });
  }
  // extra fields let the renderer pose the rider
  const drawn = { ...s, crashed: s.crashed || bail > 0, grab: s.airborne ? GRABS[c.grab] ?? null : null, whip: s.airborne && GRABS[c.grab] === 'Whip' ? Math.sign(c.steer) || 1 : 0, steer: c.steer, lean: c.lean };
  if (mode === 'riding') tape.push([time, drawn, c]);
  const film = mode === 'replay' ? playback(dt) : null; // null again once the tape has run out
  if (film) {
    audio.update(film.frame, film.controls, true, 0);
    renderer.draw(dt, { ...film.frame, view: film.view });
  } else {
    audio.update(s, c, mode === 'riding', tricks.chain);
    // behind the menus the camera swings slowly round the rider; behind the results it faces the celebration
    const sway = calm.matches ? 0 : Math.sin(now / 3000);
    const view = mode === 'menu' && !hud.peeking() ? { yaw: calm.matches ? 0.6 : Math.sin(now / 9000) * 0.9, pitch: 0.22, dist: 6 }
      : mode === 'finished' ? { yaw: 2.5 + sway * 0.4, pitch: 0.14, dist: 4.5 } : null;
    renderer.draw(dt, { ...drawn, ghost: rival, view, photo: mode === 'photo' ? shot : hud.peeking() ? { ...PREVIEW, yaw: PREVIEW.yaw + sway * 0.9 } : null });
  }
  if (snap) { snap = false; savePhoto(); } // same task as the render, so the buffer is still there
  requestAnimationFrame(frame);
}

addEventListener('gamepaddisconnected', () => { if (mode === 'riding' || mode === 'countdown') pause(); });
// the back button can bring a page back as it was, menus and all; start it over from the save
addEventListener('pageshow', (e) => { if (e.persisted) location.reload(); });
addEventListener('keydown', () => audio.unlock(), { once: true });
addEventListener('pointerdown', () => audio.unlock(), { once: true });
// menus answer the rider; no tick for the focus a new screen takes by itself. Capture: a press redraws the menu
addEventListener('focusin', (e) => { if (e.relatedTarget && e.target.matches('#hud .menu :focus-visible, #hud.pad .menu :focus')) audio.ui(); }); // a mouse press gets the blip alone
addEventListener('pointerdown', () => hud.pad(false));
addEventListener('click', (e) => { if (e.target.closest('#hud .menu button')) audio.ui(true); }, true);
// in fullscreen the browser keeps Esc for itself, so leaving it is what pauses
document.addEventListener('fullscreenchange', () => { if (!document.fullscreenElement && (mode === 'riding' || mode === 'countdown')) pause(); });
// nobody should lose a run to a hidden tab or another window
const away = () => { if (mode === 'riding' || mode === 'countdown') pause(); };
document.addEventListener('visibilitychange', () => { if (document.hidden) away(); });
addEventListener('blur', away);
toMenu();
if (wanted === 'tour') screens.tour();
else if (wanted || free) { if (unlocked(stage)) screens.briefing(); else screens.career(); }
requestAnimationFrame(frame);
