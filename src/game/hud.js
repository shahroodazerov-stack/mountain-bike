// DOM overlay: in-ride readouts and menus.
import './hud.css';
import { createTouch } from './touch.js';

const fmt = (t) => `${Math.floor(t / 60)}:${(t % 60).toFixed(2).padStart(5, '0')}`;
export { fmt };
// m/s in the rider's units
const unitOf = (mph) => (mph ? 'mph' : 'km/h');
const speedOf = (ms, mph) => Math.round(ms * (mph ? 2.237 : 3.6));
export const speedText = (ms, mph) => `${speedOf(ms, mph)} ${unitOf(mph)}`;

// a button handler that copies `text` and says how it went on the button itself
export const copies = (text, done, failed) => ({ target }) => {
  const fail = () => { target.textContent = failed; };
  if (!navigator.clipboard) return fail();
  navigator.clipboard.writeText(text).then(() => { target.textContent = done; }, fail);
};

// a quiet second line on a menu
export const note = (text) => Object.assign(document.createElement('p'), { textContent: text, className: 'note' });

// label and value pairs
export function statList(rows) {
  const list = Object.assign(document.createElement('dl'), { className: 'stats' });
  for (const [label, value] of rows) list.append(Object.assign(document.createElement('dt'), { textContent: label }), Object.assign(document.createElement('dd'), { textContent: value }));
  return list;
}

// rows: [name, keys, ...more]; the second column is drawn as keycaps
export function controlsTable(rows, caption = 'Controls', headings = ['Action', 'Keys', 'Gamepad']) {
  const table = document.createElement('table');
  table.createCaption().textContent = caption;
  table.insertRow().append(...headings.map((text) => Object.assign(document.createElement('th'), { textContent: text, scope: 'col' })));
  for (const [name, keys, ...more] of rows) {
    const tr = table.insertRow();
    tr.insertCell().textContent = name;
    tr.insertCell().append(...keys.split(' ').map((k) => Object.assign(document.createElement('kbd'), { textContent: k })));
    for (const text of more) tr.insertCell().textContent = text;
  }
  return table;
}

// items: [label, done, isNew]
export function goalList(items) {
  const list = Object.assign(document.createElement('ul'), { className: 'goals' });
  list.append(...items.map(([label, got, isNew]) => Object.assign(document.createElement('li'),
    { textContent: `${got ? '★' : '☆'} ${label}${isNew ? ' (new)' : ''}`, className: isNew ? 'new' : '' })));
  return list;
}

// a score that counts up to its value
export function tally(value) {
  const node = Object.assign(document.createElement('p'), { className: 'tally', textContent: String(value) });
  node.setAttribute('aria-label', `Score ${value}`);
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return node;
  const began = performance.now();
  const timer = setInterval(() => {
    const k = Math.min((performance.now() - began) / 1200, 1);
    node.textContent = String(Math.round(value * (1 - (1 - k) ** 3)));
    if (k === 1) clearInterval(timer);
  }, 30);
  return node;
}

export function slider(label, value, onChange) {
  const row = Object.assign(document.createElement('label'), { textContent: label });
  const input = Object.assign(document.createElement('input'), { type: 'range', min: 0, max: 1, step: 0.1, value });
  input.addEventListener('input', () => onChange(Number(input.value)));
  row.append(input);
  return row;
}

export function toggle(label, value, onChange) {
  const row = Object.assign(document.createElement('label'), { textContent: label });
  const input = Object.assign(document.createElement('input'), { type: 'checkbox', checked: value });
  input.addEventListener('change', () => onChange(input.checked));
  row.append(input);
  return row;
}

export function createHud() {
  const root = document.createElement('div');
  root.id = 'hud';
  root.innerHTML = `
    <div class="ride" hidden>
      <div class="corner left">
        <div class="card"><span data-k="time" class="time"></span><span data-k="split" class="split"></span></div>
        <div data-k="pace" class="pace"></div>
        <div data-k="lives" class="lives" aria-label="Lives left"></div>
        <div data-k="objectives" class="objectives"></div>
      </div>
      <span class="track"><progress max="1" value="0" aria-label="Track progress"></progress><i class="ghost" title="Your best run" hidden></i></span>
      <div class="corner right">
        <div class="card"><span data-k="score" class="score"></span></div>
        <div class="combo" hidden><span data-k="combo"></span><i></i></div>
      </div>
      <div class="gauge"><b data-k="speed"></b><small data-k="unit"></small></div>
      <meter class="charge" min="0" max="1" value="0" aria-label="Hop charge" hidden></meter>
      <div data-k="trick" class="trick"></div>
      <div data-k="hint" class="hint"></div>
    </div>
    <div data-k="toast" class="toast" role="status"></div>
    <div data-k="big" class="big" role="status"></div>
    <div class="menu" role="dialog" aria-modal="true" aria-labelledby="menu-title" hidden></div>
    <div class="loading" role="status"></div>`;
  document.body.append(root);
  createTouch(root);

  const el = Object.fromEntries([...root.querySelectorAll('[data-k]')].map((n) => [n.dataset.k, n]));
  const ride = root.querySelector('.ride');
  const bar = root.querySelector('progress');
  const meter = root.querySelector('meter');
  const marker = root.querySelector('.ghost');
  const gauge = root.querySelector('.gauge');
  const combo = root.querySelector('.combo');
  const comboBar = combo.querySelector('i');
  const menu = root.querySelector('.menu');
  const wait = root.querySelector('.loading');
  const text = (n, v) => { if (n.textContent !== v) n.textContent = v; };
  const still = matchMedia('(prefers-reduced-motion: reduce)');
  const pop = (n) => { if (!still.matches) n.animate([{ transform: 'scale(1.5)', opacity: 0 }, { transform: 'scale(1)', opacity: 1 }], { duration: 220, easing: 'ease-out' }); };

  // a number that just went up, or a life that just went: it swells and settles
  const bump = (n) => { if (!still.matches) n.animate([{ transform: 'scale(1.3)' }, { transform: 'none' }], { duration: 200, easing: 'ease-out' }); };
  let links = 0; // the combo shown last

  return {
    // lines: strings or elements. buttons: [label, onClick, {current, disabled, back}],
    // an array of them for one row, or [rowHeading, ...buttons].
    menu(title, lines, buttons, peek = false) {
      const h = document.createElement('h1');
      h.id = 'menu-title';
      h.textContent = title;
      const ps = lines.map((l) => (l instanceof Node ? l : Object.assign(document.createElement('p'), { textContent: l })));
      const button = ([label, onClick, { current, disabled, back } = {}]) => {
        const b = Object.assign(document.createElement('button'), { textContent: label, onclick: onClick, disabled: !!disabled });
        if (current) b.setAttribute('aria-current', 'true');
        if (back) b.dataset.back = '';
        return b;
      };
      const bs = buttons.map((spec) => {
        const headed = typeof spec[0] === 'string' && Array.isArray(spec[1]);
        if (!headed && !Array.isArray(spec[0])) return button(spec);
        const row = Object.assign(document.createElement('div'), { className: 'row' });
        if (headed) row.append(Object.assign(document.createElement('h2'), { textContent: spec[0] }));
        row.append(...spec.slice(headed ? 1 : 0).map(button));
        return row;
      });
      menu.classList.toggle('peek', peek); // panel at the side, the rider stays in view
      // a new screen slides in; a redraw of the same one stays still
      menu.classList.toggle('enter', menu.dataset.title !== title);
      menu.dataset.title = title;
      menu.replaceChildren(h, ...ps, ...bs);
      menu.hidden = false;
      menu.scrollTop = 0;
      menu.querySelector('button:not(:disabled), input')?.focus();
    },
    hideMenu() { menu.replaceChildren(); menu.hidden = true; menu.classList.remove('peek'); delete menu.dataset.title; },
    peeking: () => menu.classList.contains('peek'),
    // a gamepad is driving: browsers hide the focus it moves once the mouse has been used
    pad(on) { root.classList.toggle('pad', on); },
    move(dir) {
      const all = [...menu.querySelectorAll('button:not(:disabled), input')];
      all[(all.indexOf(document.activeElement) + dir + all.length) % all.length]?.focus();
    },
    // gamepad left/right: nudge a slider, otherwise move focus
    nudge(dir) {
      const el = document.activeElement;
      if (el?.type !== 'range') return this.move(dir);
      el.stepUp(dir);
      el.dispatchEvent(new Event('input'));
    },
    scroll(by) { if (by) menu.scrollTop += by; },
    confirm() { if (menu.contains(document.activeElement)) document.activeElement.click(); },
    back() { menu.querySelector('[data-back]')?.click(); },
    textSize(large) { root.style.setProperty('--text', large ? 1.25 : 1); },
    showRide(on) { ride.hidden = !on; },
    update({ time, score, chain, pot, comboLeft, speed, mph, lives, progress, trick, warn, charge, split, pace, objectives, ghost, hint }) {
      text(el.time, fmt(time));
      text(el.score, String(score));
      combo.hidden = !chain;
      if (chain > links) bump(combo);
      links = chain;
      text(el.combo, `Combo x${chain}  ${pot}`);
      comboBar.style.transform = `scaleX(${comboLeft})`;
      text(el.hint, hint);
      text(el.speed, String(speedOf(speed, mph)));
      text(el.unit, unitOf(mph));
      gauge.style.setProperty('--v', Math.min(speed / 27, 1).toFixed(3));
      text(el.lives, lives ? '♥'.repeat(lives) : '');
      text(el.objectives, objectives);
      text(el.trick, trick);
      el.trick.classList.toggle('warn', warn);
      bar.value = progress;
      marker.hidden = ghost === null;
      marker.style.left = `${ghost * 100}%`;
      text(el.split, split);
      el.split.classList.toggle('ahead', split[0] === '-');
      el.split.classList.toggle('behind', split[0] === '+');
      text(el.pace, pace);
      el.pace.classList.toggle('behind', pace.endsWith('behind'));
      meter.value = charge;
      meter.hidden = !charge;
    },
    // newest at the bottom, three at most, each fades by itself
    toast(msg) {
      const line = Object.assign(document.createElement('div'), { textContent: msg });
      el.toast.append(line);
      while (el.toast.children.length > 3) el.toast.firstChild.remove();
      const from = still.matches ? 'none' : 'translateY(14px) scale(1.15)';
      line.animate([{ opacity: 0, transform: from }, { opacity: 1, transform: 'none', offset: 0.08 },
        { opacity: 1, offset: 0.85 }, { opacity: 0 }], 2600).onfinish = () => line.remove();
    },
    // past the line: stop the clock and drop the riding prompts
    quiet(time) { text(el.time, fmt(time)); text(el.hint, ''); text(el.trick, ''); meter.hidden = true; },
    // art still downloading; '' once it is all in
    loading(done, total) { text(wait, total ? `Loading art ${done} of ${total}` : ''); },
    big(msg) { text(el.big, msg); pop(el.big); },
    // a crash: a red edge that fades, and the hearts that are left
    hurt() {
      if (still.matches) return;
      root.animate([{ boxShadow: 'inset 0 0 140px 30px #e0200080' }, { boxShadow: 'inset 0 0 140px 30px #e0200000' }], 600);
      bump(el.lives);
    },
    clear() { el.toast.replaceChildren(); text(el.big, ''); },
  };
}
