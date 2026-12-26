// Rewards for using the trail: clearing gaps, riding the wooden walls, brushing past trees and rocks.
const CLOSE = 0.7; // m between rider and obstacle
const FAST = 12; // m/s, slower passes do not count

export function createStunts(engine) {
  // everything crossed once on the way down, in course order
  const marks = [
    ...engine.obstacles.map((o) => ({ s: -o.z, o })),
    ...engine.features.filter((f) => f.type === 'gap').map((f) => ({ s: f.s + 6 })), // middle of the ditch
  ].sort((a, b) => a.s - b.s);
  const walls = engine.features.filter((f) => f.type === 'wall');
  let next, wall;
  const reset = () => { next = 0; wall = 0; };
  reset();

  return {
    reset,
    // Returns [{type: 'gap'|'close'|'wall', label, points, seconds?}]
    update(dt, { pos, airborne, speed, surface, crashed }) {
      const s = -pos[2];
      const out = [];
      for (; next < marks.length && marks[next].s <= s; next++) {
        const { o } = marks[next];
        if (crashed) continue;
        if (!o) {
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
      return out;
    },
  };
}
