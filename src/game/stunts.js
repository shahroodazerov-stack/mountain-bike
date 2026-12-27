// Rewards for using the trail: clearing gaps, riding the wooden walls, taking shortcut lines, brushing past trees and rocks.
const CLOSE = 0.7; // m between rider and obstacle
const FAST = 12; // m/s, slower passes do not count
const BOSS_MID = 11, BOSS_END = 22; // m past the boss lip: over the ditch, then safely across
const KEPT = 0.75; // of a shortcut; the main trail itself overlaps about 0.45 of one

export function createStunts(engine) {
  // everything crossed once on the way down, in course order
  const marks = [
    ...engine.obstacles.map((o) => ({ s: -o.z, o })),
    ...engine.features.filter((f) => f.type === 'gap' && !f.boss).map((f) => ({ s: f.s + 6 })), // middle of the ditch
    // where the renderer stands spectators: every third gap or table, from the second
    ...engine.features.filter((f) => f.type === 'gap' || f.type === 'table').filter((_, i) => i % 3 === 1).map((f) => ({ s: f.s, crowd: true })),
  ].sort((a, b) => a.s - b.s);
  const walls = engine.features.filter((f) => f.type === 'wall');
  const lines = engine.lines ?? [];
  const boss = engine.features.find((f) => f.boss);
  let next, wall, last, kept; // kept: metres ridden on each shortcut, null once paid or missed
  let riding, furthest; // riding: the wall being ridden
  const paid = new Set(); // walls already paid for
  let flying; // over the boss ditch in the air; null until the rider gets there
  const reset = () => { next = 0; wall = 0; last = 0; riding = null; furthest = 0; paid.clear(); kept = lines.map(() => 0); flying = null; };
  reset();

  return {
    reset,
    // Returns [{type: 'gap'|'close'|'wall'|'line'|'boss', label, points, seconds?}], or {type: 'crowd', loud} for noise only
    update(dt, { pos, airborne, speed, surface, crashed }) {
      const s = -pos[2];
      const out = [];
      furthest = Math.max(furthest, s);
      if (s < furthest - 10) { wall = 0; return out; } // ground already ridden pays nothing
      for (; next < marks.length && marks[next].s <= s; next++) {
        const { o, crowd } = marks[next];
        if (crashed) continue;
        if (crowd) out.push({ type: 'crowd', loud: airborne });
        else if (!o) {
          if (airborne) out.push({ type: 'gap', label: 'Gap cleared', points: 400 });
        } else if (speed > FAST && Math.abs(pos[0] - o.x) - o.radius - 0.25 < CLOSE) {
          out.push({ type: 'close', label: 'Close call', points: 100 });
        }
      }
      const near = !airborne && !crashed && surface === 'wood' && walls.find((f) => Math.abs(s - f.s) < 20 && !paid.has(f));
      if (near && (pos[0] - engine.trackPoint(s / engine.length)[0]) * near.side > 2) {
        wall += dt;
        riding = near;
      } else {
        if (wall > 0.4) {
          paid.add(riding);
          out.push({ type: 'wall', label: `Wall ride ${wall.toFixed(1)} s`, points: Math.round(wall * 500), seconds: wall });
        }
        wall = 0;
      }
      lines.forEach((l, i) => {
        if (kept[i] === null || s <= l.from) return;
        if (!crashed && Math.abs(pos[0] - l.x(s)) < l.halfWidth) kept[i] += Math.max(0, Math.min(s, l.to) - Math.max(last, l.from));
        if (s < l.to) return;
        if (kept[i] >= KEPT * (l.to - l.from)) out.push({ type: 'line', label: 'Shortcut', points: 500 });
        kept[i] = null;
      });
      last = s;
      if (boss && s >= boss.s + BOSS_MID) {
        flying ??= airborne;
        if (crashed) flying = false;
        if (flying && s >= boss.s + BOSS_END) {
          out.push({ type: 'boss', label: 'Boss jump cleared', points: 3000 });
          flying = false;
        }
      }
      return out;
    },
  };
}
