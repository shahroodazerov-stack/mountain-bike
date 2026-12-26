// DOM overlay: in-ride readouts and menus.
import './hud.css';

const fmt = (t) => `${Math.floor(t / 60)}:${(t % 60).toFixed(2).padStart(5, '0')}`;
export { fmt };

export function controlsTable(rows) {
  const table = document.createElement('table');
  table.innerHTML = '<caption>Controls</caption><tr><th scope="col">Action</th><th scope="col">Keys</th><th scope="col">Gamepad</th></tr>';
  for (const [action, keys, pad] of rows) {
    const tr = table.insertRow();
    tr.insertCell().textContent = action;
    tr.insertCell().append(...keys.split(' ').map((k) => Object.assign(document.createElement('kbd'), { textContent: k })));
    tr.insertCell().textContent = pad;
  }
  return table;
}

export function createHud() {
  const root = document.createElement('div');
  root.id = 'hud';
  root.innerHTML = `
    <div class="ride" hidden>
      <div class="top"><span data-k="time"></span><span class="track"><progress max="1" value="0" aria-label="Track progress"></progress><i class="ghost" title="Your best run" hidden></i></span><span data-k="score"></span></div>
      <div data-k="split" class="split"></div>
      <div class="combo" hidden><span data-k="combo"></span><i></i></div>
      <div data-k="hint" class="hint"></div>
      <meter class="charge" min="0" max="1" value="0" aria-label="Hop charge" hidden></meter>
      <div data-k="speed" class="speed"></div>
      <div data-k="trick" class="trick"></div>
    </div>
    <div data-k="toast" class="toast" role="status"></div>
    <div data-k="big" class="big" role="status"></div>
    <div class="menu" role="dialog" aria-modal="true" aria-labelledby="menu-title" hidden></div>`;
  document.body.append(root);

  const el = Object.fromEntries([...root.querySelectorAll('[data-k]')].map((n) => [n.dataset.k, n]));
  const ride = root.querySelector('.ride');
  const bar = root.querySelector('progress');
  const meter = root.querySelector('meter');
  const marker = root.querySelector('.ghost');
  const combo = root.querySelector('.combo');
  const comboBar = combo.querySelector('i');
  const menu = root.querySelector('.menu');
  const text = (n, v) => { if (n.textContent !== v) n.textContent = v; };
  let toastLeft = 0;
  const still = matchMedia('(prefers-reduced-motion: reduce)');
  const pop = (n) => { if (!still.matches) n.animate([{ transform: 'scale(1.5)', opacity: 0 }, { transform: 'scale(1)', opacity: 1 }], { duration: 220, easing: 'ease-out' }); };

  return {
    // lines: strings or elements. buttons: [label, onClick, current?], or an array of them for one row.
    menu(title, lines, buttons) {
      const h = document.createElement('h1');
      h.id = 'menu-title';
      h.textContent = title;
      const ps = lines.map((l) => (l instanceof Node ? l : Object.assign(document.createElement('p'), { textContent: l })));
      const button = ([label, onClick, current]) => {
        const b = Object.assign(document.createElement('button'), { textContent: label, onclick: onClick });
        if (current) b.setAttribute('aria-current', 'true');
        return b;
      };
      const bs = buttons.map((spec) => {
        if (!Array.isArray(spec[0])) return button(spec);
        const row = Object.assign(document.createElement('div'), { className: 'row' });
        row.append(...spec.map(button));
        return row;
      });
      menu.replaceChildren(h, ...ps, ...bs);
      menu.hidden = false;
      menu.querySelector('button')?.focus();
    },
    hideMenu() { menu.replaceChildren(); menu.hidden = true; },
    move(dir) {
      const bs = [...menu.querySelectorAll('button')];
      bs[(bs.indexOf(document.activeElement) + dir + bs.length) % bs.length]?.focus();
    },
    confirm() { if (menu.contains(document.activeElement)) document.activeElement.click(); },
    showRide(on) { ride.hidden = !on; },
    update(dt, { time, score, chain, pot, comboLeft, speed, progress, trick, warn, charge, split, ghost, hint }) {
      text(el.time, fmt(time));
      text(el.score, String(score));
      combo.hidden = !chain;
      text(el.combo, `Combo x${chain}  ${pot}`);
      comboBar.style.transform = `scaleX(${comboLeft})`;
      text(el.hint, hint);
      text(el.speed, `${Math.round(speed * 3.6)} km/h`);
      text(el.trick, trick);
      el.trick.classList.toggle('warn', warn);
      bar.value = progress;
      marker.hidden = ghost === null;
      marker.style.left = `${ghost * 100}%`;
      text(el.split, split);
      el.split.classList.toggle('ahead', split[0] === '-');
      el.split.classList.toggle('behind', split[0] === '+');
      meter.value = charge;
      meter.hidden = !charge;
      if (toastLeft > 0 && (toastLeft -= dt) <= 0) text(el.toast, '');
    },
    toast(msg) { text(el.toast, msg); toastLeft = 2; pop(el.toast); },
    big(msg) { text(el.big, msg); pop(el.big); },
    clear() { toastLeft = 0; text(el.toast, ''); text(el.big, ''); },
  };
}
