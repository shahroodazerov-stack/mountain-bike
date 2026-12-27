// Pure trick/score/combo logic. No DOM, no engine import: runs under node.
export const GRABS = ['Tabletop', 'No-Footer', 'No-Hander', 'Whip', 'Superman', 'X-up'];
const MIN_AIR = 0.35; // s, shorter hops score nothing and cannot bail
const REAL_AIR = 0.9; // s, a flat hop stays under this: it pays little and builds no combo
const MANUAL_MAX = 5; // s of one manual that score and hold the combo; one paid manual per real jump
const BACK = 10; // m behind the furthest point reached: ground already ridden scores nothing
const RECOVER = 0.2; // s a grab must be released before touchdown
const CHAIN_TIME = 6; // s on the ground to start the next trick before the combo banks
const MAX_CHAIN = 8;
const CLEAN = 0.2; // rad between bike and travel direction at touchdown
const MANUAL = 0.5; // s, shortest manual that scores
const TAU = Math.PI * 2;

// Landed tricks go into a pot that multiplies with each chained jump. It banks
// when the chain timer runs out and is lost on a crash.
export function createTricks() {
  let air, grabTime, pitch, yaw, sinceGrab, lastLabel, chain, pot, left, banked, pumps, sketches, wheelie, wheelied, furthest;
  let boost, open, keep; // the crew's bonus for this run
  const clearJump = () => { air = 0; grabTime = GRABS.map(() => 0); pitch = 0; yaw = 0; sinceGrab = 1; };
  const clearCombo = () => { chain = 0; pot = 0; left = 0; };
  // boost: trick pay, linger: extra seconds a combo stays open, keep: share of the pot a crash banks
  const reset = (crew = {}) => { boost = crew.boost ?? 1; open = CHAIN_TIME + (crew.linger ?? 0); keep = crew.keep ?? 0; clearJump(); clearCombo(); lastLabel = ''; banked = 0; pumps = 0; sketches = 0; wheelie = 0; wheelied = false; furthest = 0; };
  reset();

  function parts() {
    const out = [];
    const flips = Math.floor((Math.abs(pitch) + 1) / TAU); // ~57 deg of slack
    if (flips) out.push([`${flips > 1 ? flips + 'x ' : ''}${pitch > 0 ? 'Back' : 'Front'}flip`, 1000 * flips]);
    const halves = Math.floor((Math.abs(yaw) + 0.95) / Math.PI); // the engine lands up to 0.9 rad short
    if (halves) out.push([`${halves * 180} Spin`, 250 * halves]);
    grabTime.forEach((t, i) => { if (t > 0.15) out.push([GRABS[i], Math.round(300 + 400 * t)]); });
    return out;
  }

  function bank() {
    const points = pot;
    banked += points;
    clearCombo();
    return points;
  }

  return {
    get score() { return banked; },
    get pot() { return pot; },
    get chain() { return chain; },
    get comboLeft() { return left / open; },
    get label() { return parts().map((p) => p[0]).join(' + '); },
    reset,
    bank,
    // trail stunts join a running combo; `link` also restarts its timer. Returns what was added.
    extra(points, link) {
      if (!chain) { banked += points; return points; }
      pot += points * chain;
      if (link) left = open;
      return points * chain;
    },
    // returns what was saved from the pot
    bail() { const saved = Math.round(pot * keep); banked += saved; clearJump(); clearCombo(); wheelie = 0; return saved; },
    // grab: index into GRABS, or -1. off: landing misalignment in radians.
    // Returns null, {type:'bail'}, {type:'land',...}, {type:'manual',...} or {type:'bank',points}.
    update(dt, { pos, airborne, spin, flip, manual = 0, pumps: count = 0, sketchy: saves = 0 }, grab, off = Infinity) {
      if (pos) {
        furthest = Math.max(furthest, -pos[2]);
        if (-pos[2] < furthest - BACK) { this.bail(); pumps = count; sketches = saves; return null; }
      }
      const pumped = count > pumps;
      pumps = count;
      const sketchy = saves > sketches; // landed crooked and only just saved it
      sketches = saves;
      if (airborne) {
        air += dt;
        sinceGrab += dt;
        if (grab >= 0) { grabTime[grab] += dt; sinceGrab = 0; }
        pitch = flip;
        yaw = spin;
        return null;
      }
      if (air >= MIN_AIR) {
        if (sinceGrab < RECOVER) { this.bail(); return { type: 'bail' }; }
        const list = parts();
        if (pumped) list.push(['Pump', 150]);
        const label = list.map((p) => p[0]).join(' + ') || 'Air';
        const repeat = list.length > 0 && label === lastLabel; // variety pays
        const clean = !sketchy && air >= 0.6 && off < CLEAN;
        const real = air >= REAL_AIR;
        const chains = list.length > 0 && real;
        if (chains) { chain = Math.min(chain + 1, MAX_CHAIN); lastLabel = label; }
        if (real) wheelied = false;
        const mult = chains ? list.length * chain : 1;
        const base = list.reduce((sum, p) => sum + p[1], Math.round(air * 100));
        const bonus = list.some(([name]) => name !== 'Pump') ? boost : 1;
        const points = Math.round(base * mult * bonus * (repeat ? 0.5 : 1) * (clean ? 1.5 : sketchy ? 0.75 : 1) * (list.length && !real ? 0.5 : 1));
        if (chains) { pot += points; left = open; } else banked += points;
        clearJump();
        return { type: 'land', label, points, mult, repeat, clean, sketchy };
      }
      clearJump();
      if (manual > 0) {
        wheelie = manual;
        if (!wheelied && manual <= MANUAL_MAX) return null; // a manual holds the combo open
      } else if (wheelie) {
        const held = Math.min(wheelie, MANUAL_MAX);
        wheelie = 0;
        if (!wheelied && held >= MANUAL) {
          wheelied = true;
          const points = Math.round(held * 200) * Math.max(1, chain);
          if (chain) pot += points; else banked += points;
          return { type: 'manual', seconds: held, points };
        }
      }
      if (chain && (left -= dt) <= 0) return { type: 'bank', points: bank() };
      return null;
    },
  };
}
