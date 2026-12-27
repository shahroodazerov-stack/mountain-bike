// Menu screens built on hud.menu: main, career map, stage briefing, how to ride, settings.
import { clock } from './goals.js';
import { GRABS } from './tricks.js';
import { STAGES, REGIONS, PAINT, PERKS, perk, styleOf, done, best, starLine, totalStars, unlocked, reputation, dailyStage, weeklyStage, DATED, stats, MEDALS, medalTimes, medal, medalWon, fastest, BIKES, bike, bikeOf, STYLES, FREE_LENGTHS, freeStage, streak, champion, hardOn, livesFor } from './career.js';
import { ACHIEVEMENTS, earned } from './achievements.js';
import { controlsTable, goalList, slider, toggle, speedText, copies, note, statList } from './hud.js';
import { settings, saveSettings } from './store.js';
import * as tour from './tour.js';
import { CREWS, REWARDS, crew, progress, rank as crewRank } from './crews.js';
import { ACTIONS, bound, bind, resetBinds, keyName } from './binds.js';

const key = (...ids) => ids.map((id) => keyName(bound(id))).filter(Boolean).join(' ');
const controls = () => controlsTable([
  ['Pedal', key('pedal'), 'RT'],
  ['Brake, turn tighter', key('brake'), 'LT'],
  ['Steer, spin in the air', key('left', 'right'), 'Left stick'],
  ['Tuck, manual, flip', key('tuck', 'manual'), 'Left stick'],
  ['Hop; tap at touchdown to pump', key('hop'), 'A'],
  ['Grab or whip (let go before landing)', key('grab1', 'grab2', 'grab3', 'grab4', 'grab5', 'grab6'), 'X Y B RB, right stick ↑↓'],
  ['Helmet camera on and off', key('camera'), 'LB'],
  ['Respawn', 'R', 'Back'],
  ['Restart run', 'Backspace', 'Hold Back'],
  ['Pause', 'Esc', 'Start'],
  ['Mute all / music', 'M N', '—'],
]);

// stage: the track that is loaded. go(id) loads another one. start() drops in.
export function createScreens({ hud, audio, input, stage, start, renderer, setAssist }) {
  const goals = (s, won = []) => goalList(s.goals.map(([label], i) => [label, done(s).includes(i), won.includes(label)]));
  const go = (id) => {
    // dated tracks change at midnight UTC, so a page left open must load the new one
    if (id === stage.id && (!DATED[id] || stage.key === DATED[id]().key)) briefing();
    else location.search = `?stage=${id}`;
  };
  const back = (label, to) => [label, to, { back: true }];
  // a redraw keeps the focus on the button that was pressed
  const focusRow = (i) => document.querySelectorAll('#hud .row button')[i]?.focus();
  const focusLabel = (label) => [...document.querySelectorAll('#hud .menu button')].find((b) => b.textContent === label)?.focus();
  const look = () => renderer.setLook({ jersey: settings.jersey, frame: settings.frame });
  const bikeLine = () => note(`${bike()[1]} bike: ${bike()[2]}`);

  function main() {
    const { rank } = reputation();
    const days = streak();
    const onTour = stage.id === 'tour'; // a tour leg is ridden only through the tour screen
    const tourButton = [tour.active() ? 'Continue tour' : 'Tour', () => tourScreen()];
    hud.menu('Ridgefall', [`${rank} · ★ ${totalStars()}/${STAGES.length * 3}${days ? ` · ${days} day streak` : ''}${crew() ? ` · ${crew().name}` : ''}`], [
      // a shared link can point at a stage this rider has not opened yet
      onTour ? tourButton : unlocked(stage) ? [`Drop in: ${stage.name}`, start] : [`Drop in: ${STAGES[0].name}`, () => go(STAGES[0].id)],
      ['Career', career],
      ...(onTour ? [] : [tourButton]),
      ['More tracks', tracks],
      [['Rider', rider], ['How to ride', howTo], ['Settings', () => options()]],
    ], true); // the rider stays in view beside the menu
  }

  const hearts = (lives) => '♥'.repeat(lives);
  const km = (spec) => `${(spec.length / 1000).toFixed(1)} km`;
  // what a track risks and what it pays
  const offerLabel = (spec) => [spec.name, km(spec), STYLES[spec.style], ...tour.modNames(spec).filter((m) => m !== 'Steep' && m !== 'Long'),
    ...(spec.boss ? ['⚑ boss jump'] : []), `pays ×${tour.multiplier(spec)}`, ...(!spec.boss && tour.livesBack(spec) > 1 ? ['2 lives back'] : [])].join(' · ');
  const loadLeg = () => { location.search = '?stage=tour'; };

  // ended: the summary of a tour that a restart has just ended
  function tourScreen(ended) {
    const t = tour.active();
    if (!t) {
      const best = tour.record();
      return hud.menu('Tour', [
        ...(ended ? [`Out of lives. The tour ended on leg ${ended.legs + 1} with ${ended.score} pts`] : []),
        `${tour.LEGS} legs on one pool of ${tour.MAX_LIVES} lives, ending on a boss jump. Pick your track each leg, and a perk or a spare life between them. Clearing a leg gives a life back, a risky one two.`,
        ...(best?.score ? [`Best tour: ${best.score} pts, ${best.won ? `completed in ${clock(best.time)}` : `${best.legs} of ${tour.LEGS} legs`}`] : []),
        ...(best?.wins ? [`Tours completed: ${best.wins}`] : []),
      ], [['Start tour', () => { tour.begin(1 + Math.floor(Math.random() * 1e9)); tourScreen(); }], back('Back', main)]);
    }
    const status = `${hearts(t.lives)} · ${t.score} pts`;
    const abandon = ['Abandon tour', () => hud.menu('Abandon this tour?', [status], [
      back('Keep going', () => tourScreen()),
      ['Abandon', () => { if (tour.current(t)) tour.end(false); tourScreen(); }],
    ])];
    const leave = [abandon, back('Back', main)];
    if (t.phase === 'camp') {
      const pick = (choice) => () => { tour.camp(t, choice); tourScreen(); };
      return hud.menu('Camp', [status, `Leg ${t.leg} of ${tour.LEGS} is behind you. Take one thing before the next.`], [
        ...PERKS.map(([id, name, , what]) => [`${name}: ${what} for the next leg`, pick(id)]),
        ['+1 life', pick('life'), { disabled: t.lives >= tour.MAX_LIVES }],
        leave,
      ]);
    }
    const title = `Tour · leg ${t.leg + 1} of ${tour.LEGS}`;
    const perkName = PERKS.find(([id]) => id === t.perk)?.[1];
    if (t.phase === 'choose') {
      return hud.menu(title, [status, note(t.leg === tour.LEGS - 1 ? 'One way down is left.' : 'Harder tracks pay more. The pay multiplies everything you score on the leg.')], [
        ...tour.offers(t.seed, t.leg).map((spec, i) => [offerLabel(spec), () => { if (tour.choose(t, i)) loadLeg(); else tourScreen(); }]),
        leave,
      ]);
    }
    const spec = tour.offers(t.seed, t.leg)[t.pick];
    const here = stage.key === tour.legKey(t);
    hud.menu(title, [
      status,
      offerLabel(spec),
      ...(perkName ? [`Perk: ${perkName}`] : []),
      ...(spec.mods.includes('wet') ? ['☂ Rain: less grip, brake earlier'] : []),
      ...(t.started ? ['You already started this leg: riding it again costs a life'] : []),
    ], [[here ? 'Drop in' : `Ride ${spec.name}`, here ? start : loadLeg], loadoutButton(() => tourScreen()), leave]);
  }

  function tracks() {
    hud.menu('More tracks', [note('A challenge every week, a new track every day, your own by seed, or a place to learn tricks')], [
      [`Weekly challenge ${starLine(weeklyStage())}`, () => go('weekly')],
      [`Daily track ${starLine(dailyStage())}`, () => go('daily')],
      ['Free ride', () => freeRide()],
      ['Practice track', () => go('practice')],
      back('Back', main),
    ]);
  }

  function stageButton(s) {
    const won = medalWon(s);
    const marks = `${livesFor(s) && !hardOn(s) ? ' ♥' : ''}${s.night ? ' ☾' : ''}${s.wet ? ' ☂' : ''}${s.boss ? ' ⚑' : ''}`;
    return [`${s.name} ${starLine(s)}${marks}${won ? ` · ${won}` : ''}`, () => go(s.id), { current: s.id === stage.id, disabled: !unlocked(s) }];
  }

  function career() {
    const stars = totalStars();
    hud.menu('Career', [
      `★ ${stars}/${STAGES.length * 3}`,
      ...(stars < 10 ? [note('Each track has three goals worth a star. Stars open regions, perks and paint.')] : []),
      note(`${settings.hard && champion() ? '' : '♥ limited lives · '}⚑ boss jump · ☂ rain · ☾ night`),
    ], [
      ...REGIONS.map(([name, need], r) => [
        stars >= need ? name : `${name} · needs ★${need}`,
        ...STAGES.filter((s) => s.region === r).map(stageButton),
      ]),
      champion()
        ? [[`Hard mode: ${settings.hard ? 'on' : 'off'}`, () => {
          settings.hard = !settings.hard;
          saveSettings();
          career();
          [...document.querySelectorAll('#hud .menu button')].find((b) => b.textContent.startsWith('Hard mode'))?.focus();
        }], back('Back', main)]
        : back('Back', main),
    ]);
  }

  const distance = (s) => (settings.mph ? `${(s.distance / 1609).toFixed(1)} miles` : `${(s.distance / 1000).toFixed(1)} km`);

  // shown once, on the first finish of the last stage
  function finale(then) {
    const s = stats();
    const { rank, points } = reputation();
    hud.menu('Ridgefall conquered', [
      statList([
        ['Stars', `${totalStars()} of ${STAGES.length * 3}`],
        ['Medals', MEDALS.map((name) => `${STAGES.filter((t) => medalWon(t) === name).length} ${name.toLowerCase()}`).join(' · ')],
        ['Reputation', `${points} · ${rank}`],
        ['Runs', `${s.runs}, ${s.finishes} finished`],
        ['Distance', distance(s)],
        ['Crashes', s.crashes],
      ]),
      'New: the Champion jersey, under Rider',
      'New: hard mode, on the Career screen, with fewer lives and quicker medals',
    ], [['Continue', then, { back: true }]]);
  }

  const randomSeed = () => 1 + Math.floor(Math.random() * 999999);
  const picked = stage.id === 'free' ? { seed: stage.seed, style: stage.style, length: stage.length } : { seed: randomSeed(), style: 0, length: 2000 };
  function freeRide(focus = 'Ride this track') {
    const seed = Object.assign(document.createElement('input'), { type: 'number', min: 1, max: 999999999, step: 1, required: true, value: picked.seed });
    const row = Object.assign(document.createElement('label'), { textContent: 'Track number' });
    row.append(seed);
    const ride = () => {
      if (!seed.reportValidity()) return;
      const code = `${seed.valueAsNumber}.${picked.style}.${picked.length}`;
      if (stage.key === `free.${code}`) briefing();
      else location.search = `?free=${code}`;
    };
    seed.addEventListener('input', () => { picked.seed = seed.value; });
    seed.addEventListener('keydown', (e) => { if (e.key === 'Enter') ride(); });
    const choice = (part, value, label) => [label, () => { picked[part] = value; freeRide(label); }, { current: picked[part] === value }];
    hud.menu('Free ride', ['The same number, style and length is always the same track', row], [
      ['Style', ...STYLES.map((name, i) => choice('style', i, name))],
      ['Length', ...FREE_LENGTHS.map((m) => choice('length', m, `${(m / 1000).toFixed(1)} km`))],
      [['Random number', () => { picked.seed = randomSeed(); freeRide('Random number'); }], ['Ride this track', ride]],
      back('Back', tracks),
    ]);
    [...document.querySelectorAll('#hud .menu button')].find((b) => b.textContent === focus)?.focus();
  }

  function medalLine() {
    const times = medalTimes(stage);
    if (!times) return []; // the daily track has no medals
    const won = medal(stage, fastest(stage));
    return [`${times.map((t, i) => `${MEDALS[i]} ${clock(t)}`).join(' · ')}${won ? ` · yours: ${won}` : ''}${bike()[0] === 'enduro' ? '' : ` (${bike()[1]} times)`}`];
  }

  function briefing() {
    const b = best(stage);
    const free = stage.id === 'free';
    const practice = stage.id === 'practice';
    const place = free ? 'Free ride' : practice ? 'Flips, spins, grabs, whip, pumps and wall rides' : stage.region < 0 ? `New every ${stage.id === 'weekly' ? 'Monday' : 'day'}` : REGIONS[stage.region][0];
    hud.menu(stage.name, [
      note(`${place} · ${styleOf(stage)} · ${(stage.length / 1000).toFixed(1)} km${stage.night ? ' · Night ride' : ''}${hardOn(stage) ? ' · Hard mode' : ''}`),
      ...(stage.boss ? ['⚑ Ends on the boss jump: keep your speed up'] : []),
      ...(stage.wet ? ['☂ Rain: less grip, brake earlier'] : []),
      ...(free || practice ? [] : [goals(stage)]),
      ...(practice ? [] : [b ? `Best ${b.score} pts in ${clock(b.time)}${b.bike ? ` on the ${bikeOf(b.bike)[1]}` : ''}` : 'No finish yet']),
      ...medalLine().map(note),
      ...(settings.assist && medalTimes(stage) ? [note('Landing help is on: no medals or top times')] : []),
      ...(livesFor(stage) ? [`Limited lives: ${livesFor(stage) === 1 ? 'one crash ends the run' : `${livesFor(stage)} crashes end the run`}`] : []),
    ], [['Drop in', start], loadoutButton(briefing), ...(free ? [['Copy link to this track', copies(location.href, 'Link copied', 'Copy the address bar to share')]] : []), back('Back', free ? () => freeRide() : stage.region < 0 ? tracks : career)]);
  }

  // a row of choices; picking one redraws the screen with the focus left on it
  const choiceRow = (heading, choices, chosen, set, redraw) => [heading, ...choices.map(([id, label, locked]) => [label, () => {
    set(id);
    saveSettings();
    redraw();
    focusLabel(label);
  }, { current: id === chosen, disabled: locked }])];

  const loadoutButton = (leave) => [`Loadout: ${[bike()[1], stage.id !== 'tour' && perk()?.[1], crew()?.name].filter(Boolean).join(' · ')}`, () => loadout(leave)];

  // bike, perk and crew in one place; a tour picks its perks at camp
  function loadout(leave) {
    const redraw = () => loadout(leave);
    const stars = totalStars();
    const c = crew();
    const done = c ? crewRank(c.id) : 0;
    const next = c?.need[done];
    hud.menu('Loadout', [
      bikeLine(),
      note('Each bike keeps its own top times; a faster one has tighter medal times.'),
      note(c ? `${c.name} ${'★'.repeat(done)}${'☆'.repeat(c.need.length - done)}: ${c.what.toLowerCase()}. ${c.goal}: ${next ? `${progress(c.id)}/${next} for the ${REWARDS[done]} colour` : `${progress(c.id)}, both colours earned`}` : 'Ride for a crew to get its bonus and earn its colours.'),
    ], [
      choiceRow('Bike', BIKES.map(([id, name]) => [id, name]), bike()[0], (id) => { settings.bike = id; renderer.setBike?.(id); }, redraw),
      // no row of locked buttons before the first perk is earned
      ...(stage.id !== 'tour' && stars >= PERKS[0][2] ? [choiceRow('Perk', [[undefined, 'None'], ...PERKS.map(([id, name, need, what]) => [id, stars >= need ? `${name}: ${what}` : `${name} · ★${need}`, stars < need])], perk()?.[0], (id) => { settings.perk = id; }, redraw)] : []),
      choiceRow('Crew', [[undefined, 'Nobody'], ...CREWS.map((t) => [t.id, t.name])], c?.id, (id) => { settings.crew = id; }, redraw),
      back('Back', leave),
    ], true);
    focusLabel(bike()[1]);
  }

  function style(focus = 0) {
    const stars = totalStars();
    let n = 0;
    // another crew's colours stay out of the list until earned, so it fits the window
    const shown = ([, , , , from]) => !from || crew()?.id === from[0] || crewRank(from[0]) >= from[1];
    const row = (part, heading) => [heading, ...PAINT[part].filter(shown).map(([name, hex, need, crown, from]) => {
      const i = n++;
      const open = stars >= need && (!crown || champion()) && (!from || crewRank(from[0]) >= from[1]);
      const how = from ? `crew ${'★'.repeat(from[1])}` : crown ? 'finish The Ridgefall' : `★${need}`;
      return [open ? name : `${name} · ${how}`, () => {
        settings[part] = hex ?? undefined;
        saveSettings();
        look();
        style(i);
      }, { current: (settings[part] ?? null) === hex, disabled: !open }];
    })];
    hud.menu('Rider style', [`★ ${stars} earned`], [row('jersey', 'Jersey'), row('frame', 'Frame'), back('Back', rider)], true);
    focusRow(focus);
  }

  function rider() {
    const s = stats();
    hud.menu('Rider', [statList([
      ['Runs', `${s.runs}, ${s.finishes} finished`],
      ['Distance', distance(s)],
      ['Tricks landed', s.tricks],
      ['Gaps cleared', s.gaps],
      ['Crashes', s.crashes],
      ['Top speed', speedText(s.topSpeed, settings.mph)],
      ['Longest air', `${s.longestAir.toFixed(1)} s`],
      ['Best combo', `x${s.combo}`],
      ['Best jump', `${s.bestJump} points`],
    ])], [loadoutButton(rider), ['Jersey and frame', () => style()], [`Achievements ${earned().length}/${ACHIEVEMENTS.length}`, achievements], back('Back', main)], true);
  }

  function achievements() {
    const have = earned();
    hud.menu('Achievements', [statList(ACHIEVEMENTS.map(([id, name, what]) => [`${have.includes(id) ? '★' : '☆'} ${name}`, what]))], [back('Back', rider)]);
  }

  // CC BY 4.0 needs title, author, source, licence and changes; keep in step with public/assets/CREDITS.md
  function credits(leave) {
    const link = (text, href) => Object.assign(document.createElement('a'), { textContent: text, href, target: '_blank', rel: 'noopener' });
    const line = (...parts) => { const p = document.createElement('p'); p.append(...parts); return p; };
    const model = (title, author, id, changes) => line(link(`"${title}" by ${author}`, `https://sketchfab.com/3d-models/${id}`), `. Changes: ${changes}.`);
    const models = document.createElement('div');
    models.className = 'credits'; // columns, so the list fits one screen
    models.append(
      model('Mountainbike', 'lessers91', '90ed20a578854f30940265b23a5bdee1', 'split into moving parts, textures baked to vertex colours, simplified, cables and spokes removed'),
      model('[Sarah] Female Character', 'Voogiefab', '6c71840197aa4c418126c40d87e2e622', 'textures resized, posed in code'),
      model('Full Face MTB Helmet', 'chett33', '2b0bb690bbca4453b6d385e4ee0f3294', 'simplified, textures resized'),
      model('Granite Cliff', 'nathanmlange', 'c6283febc8a845eeb9c0ef439fd03729', 'simplified, textures resized'),
      model('Pine Tree', 'onkelg', '85770f3c938b400090b4eee95f592279', 'branches rendered to a flat texture'),
      model('Cactus 2 (saguaro)', 'evolveduk', 'e7ba6d448e2c44ce89c716fa71cbb716', 'simplified, textures resized'),
      model('Old Dead Tree', 'Harry_L', '8c680561463a4e909fd24b4cc8bc7e48', 'simplified, textures resized'),
      model('Boubín Stump', '3dhdscan', 'b968b5dc462148989cb87b072885da85', 'simplified, textures resized'),
      model('Tent', 'Tactical_Beard', '9006af5d7af4491dbb573fdddaf8b30b', 'simplified, textures resized'),
      model('Hay Bale', 'ThomasWhalley', '16f3d0337ad54e92b186d8a6e8494699', 'simplified, textures resized'),
      model('Wood fence', 'mutanretox', 'f647738f3a474a67b23f5534ea9f2092', 'simplified, textures resized'),
      model('Casual LowPoly Male Rig T-pose', 'denysalmaral', '2f69be91f3044fe68881e354b220fc60', 'posed into two static cheers, textures resized'),
      model('A cozy cabin for chilltober 2019', 'taj_tajima', 'd75b6a779c6d4a5883b6ef2ea800345b', 'ground, grass and trees removed, textures resized'),
      model('Deer', 'sinork123', 'ff5d94e3b3634ec5b7e8689106968bec', 'recoloured'),
      model('French Picnic Bench', 'dradnon', '6856c37e6f88401f8d5c689428e536e3', 'textures resized'),
      model('Campfire', 'perlings', '1ef99d8d5bda4995871bcf39ef4bcb1d', 'textures resized'),
      model('cow', 'rocket95', 'dfa314a5b6bb4ec6b3fdbdc2ab59cbad', 'simplified, textures resized'),
      model('Sheep', 'hendrikReyneke', '67abff7459f34afca11e3effab62c761', 'simplified, textures resized'),
      model('Log Pile', 'meerschaumdigital', '3f4205a30a7d4adda50c775fb8cce06c', 'simplified, textures resized'),
      model('Simple Hollow Log', 'thunderpwn', '38a001559eb745a68bf5a8e72e338224', 'textures resized'),
      model('Wooden Watch Tower2', 'cgpianstudio', '4c58cd5ad93842bcbc2e575b09af950c', 'textures resized'),
      model('RAF Taxi Van low-poly', 'robinmikart', 'fa7d006173df4c3fbe0bfd1fc514bfaa', 'textures resized'),
      model('Pickup', 'cracker542', '32db2fd03c724d29bed08c02dec82993', 'simplified, textures resized'),
      model('Windmill', 'yanix', '747c168a3adc47528e8cd6483f0dabba', 'simplified, textures resized'),
    );
    hud.menu('Credits', [
      models,
      line('Models above: ', link('CC BY 4.0', 'https://creativecommons.org/licenses/by/4.0/'), '. Sky, textures and plants: ', link('Poly Haven', 'https://polyhaven.com'), ', CC0.'),
    ], [back('Back', () => options(leave))]);
  }

  function howTo() {
    hud.menu('How to ride', [
      controls(),
      'Land tricks back to back to multiply a combo. A manual keeps it alive. A crash loses it.',
      'Clear gaps, take the narrow shortcuts, ride the wooden walls and pass close to trees for extra points.',
    ], [[['Practice track', () => go('practice')], ['Trick book', trickBook]], back('Back', main)]);
  }

  function trickBook() {
    const { book } = stats();
    const how = (button, ...ids) => (input.padded ? button : key(...ids));
    const spins = Object.entries(book).reduce((n, [name, count]) => n + (name.endsWith(' Spin') ? count : 0), 0);
    hud.menu('Trick book', [
      controlsTable([
        ['Backflip', how('Stick↓', 'manual'), '1000 a turn', book.Backflip ?? 0],
        ['Frontflip', how('Stick↑', 'tuck'), '1000 a turn', book.Frontflip ?? 0],
        ['Spin', how('Stick←→', 'left', 'right'), '500 a full turn', spins],
        ...GRABS.map((name, i) => [name, how(['X', 'Y', 'B', 'RB', 'R-stick↑', 'R-stick↓'][i], `grab${i + 1}`), '300, more the longer', book[name] ?? 0]),
        ['Pump', how('A', 'hop'), '150, tap at touchdown', book.Pump ?? 0],
      ], 'Tricks', ['Trick', input.padded ? 'Pad' : 'Keys', 'Points', 'Landed']),
      'Do flips, spins and grabs in the air. Let go of a grab before you land.',
      'Tricks in one jump and jumps in a row multiply. The same trick twice pays half. A straight landing pays extra. Short hops pay little and build no combo.',
    ], [back('Back', howTo)]);
  }

  function fullscreen() {
    // a gamepad press does not count as the click browsers ask for, so say what will work
    const blocked = () => hud.toast('Fullscreen needs a mouse click or Enter');
    (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen()).catch(blocked);
  }

  // leave: where Back goes (the main menu, or the pause menu mid-run)
  function options(leave = main) {
    const change = (key) => (value) => { settings[key] = value; saveSettings(); audio.volume(); };
    hud.menu('Settings', [
      slider('Music volume', settings.music, change('music')),
      slider('Effects volume', settings.sfx, change('sfx')),
      toggle('Show speed in mph', settings.mph, change('mph')),
      toggle('Show riding hints', settings.hints, change('hints')),
      toggle('Landing help (no medals or top times)', settings.assist, (on) => { change('assist')(on); setAssist(on); }),
      toggle('Large text', settings.large, (on) => { change('large')(on); hud.textSize(on); }),
      toggle('Camera shake', settings.shake, (on) => { change('shake')(on); renderer.setShake?.(on); }),
      toggle('Controller rumble', settings.rumble, change('rumble')),
      toggle('Low graphics, for slow computers', settings.quality === 'low', (low) => {
        settings.quality = low ? 'low' : 'high';
        saveSettings();
        renderer.setQuality(settings.quality);
      }),
    ], [[['Keyboard controls', () => keys(leave)], ['Toggle fullscreen', fullscreen], ['Credits', () => credits(leave)]], back('Back', leave)]);
  }

  function keys(leave, message = 'Pick an action, then press its new key. Esc cancels.', focus = 0) {
    const rows = ACTIONS.map(([id, label], i) => [`${label}: ${keyName(bound(id))}`, () => {
      document.activeElement.textContent = `${label}: press a key…`;
      input.capture((code) => {
        if (code === 'Escape') keys(leave, undefined, i);
        else keys(leave, bind(id, code) ? `${label} is now ${keyName(code)}.` : `${keyName(code)} is reserved.`, i);
      });
    }]);
    const pairs = [];
    for (let i = 0; i < rows.length; i += 2) pairs.push(rows.slice(i, i + 2));
    hud.menu('Keys', [message], [...pairs, ['Restore defaults', () => { input.capture(null); resetBinds(); keys(leave, 'Defaults restored.'); }],
      back('Back', () => { input.capture(null); options(leave); })]); // or the next key press would still be taken
    focusRow(focus);
  }

  return { main, career, briefing, options, goals, controls, go, finale, tour: tourScreen };
}
