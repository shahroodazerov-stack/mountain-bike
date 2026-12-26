// Rewards for using the trail: clearing gaps, riding the wooden walls, taking shortcut lines, brushing past trees and rocks.
const CLOSE = 0.7; // m between rider and obstacle
const FAST = 12; // m/s, slower passes do not count
const KEPT = 0.75; // of a shortcut; the main trail itself overlaps about 0.45 of one

export function createStunts(engine) {
  // everything crossed once on the way down, in course order
  const marks = [
    ...engine.obstacles.map((o) => ({ s: -o.z, o })),
    ...engine.features.filter((f) => f.type === 'gap').map((f) => ({ s: f.s + 6 })), // middle of the ditch
    // where the renderer stands spectators: every third gap or table, from the second
    ...engine.features.filter((f) => f.type === 'gap' || f.type === 'table').filter((_, i) => i % 3 === 1).map((f) => ({ s: f.s, crowd: true })),
  ].sort((a, b) => a.s - b.s);
  const walls = engine.features.filter((f) => f.type === 'wall');
  const lines = engine.lines ?? [];
  let next, wall, last, kept; // kept: metres ridden on each shortcut, null once paid or missed
  const reset = () => { next = 0; wall = 0; last = 0; kept = lines.map(() => 0); };
  reset();

  return {
    reset,
    // Returns [{type: 'gap'|'close'|'wall'|'line', label, points, seconds?}], or {type: 'crowd', loud} for noise only
    update(dt, { pos, airborne, speed, surface, crashed }) {
      const s = -pos[2];
      const out = [];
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
      const near = !airborne && !crashed && surface === 'wood' && walls.find((f) => Math.abs(s - f.s) < 20);
      if (near && (pos[0] - engine.trackPoint(s / engine.length)[0]) * near.side > 2) {
        wall += dt;
      } else {
        if (wall > 0.4) out.push({ type: 'wall', label: `Wall ride ${wall.toFixed(1)} s`, points: Math.round(wall * 500), seconds: wall });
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
      return out;
    },
  };
}
