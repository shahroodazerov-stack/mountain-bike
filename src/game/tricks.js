// Pure trick/score logic. No DOM, no engine import: runs under node.
export const GRABS = ['Tabletop', 'No-Footer', 'No-Hander'];
const MIN_AIR = 0.35; // s, shorter hops score nothing and cannot bail
const RECOVER = 0.2; // s a grab must be released before touchdown
const TAU = Math.PI * 2;
// flip and spin are the engine's radians turned this jump; flip > 0 is nose up

export function createTricks() {
  let air, grabTime, pitch, yaw, sinceGrab, lastLabel, streak = 0, score = 0;
  const clearJump = () => { air = 0; grabTime = [0, 0, 0]; pitch = 0; yaw = 0; sinceGrab = 1; };
  clearJump();

  function parts() {
    const out = [];
    const flips = Math.floor((Math.abs(pitch) + 1) / TAU); // ~57 deg of slack
    if (flips) out.push([`${flips > 1 ? flips + 'x ' : ''}${pitch > 0 ? 'Back' : 'Front'}flip`, 1000 * flips]);
    const halves = Math.floor((Math.abs(yaw) + 0.7) / Math.PI);
    if (halves) out.push([`${halves * 180} Spin`, 250 * halves]);
    grabTime.forEach((t, i) => { if (t > 0.15) out.push([GRABS[i], Math.round(300 + 400 * t)]); });
    return out;
  }

  return {
    get score() { return score; },
    get streak() { return streak; },
    get label() { return parts().map((p) => p[0]).join(' + '); },
    reset() { clearJump(); lastLabel = ''; streak = 0; score = 0; },
    bail() { clearJump(); streak = 0; },
    // grab: index into GRABS, or -1. Returns null, {type:'bail'} or {type:'land',...}.
    update(dt, { airborne, spin, flip }, grab) {
      if (airborne) {
        air += dt;
        sinceGrab += dt;
        if (grab >= 0) { grabTime[grab] += dt; sinceGrab = 0; }
        pitch = flip;
        yaw = spin;
        return null;
      }
      if (air < MIN_AIR) { clearJump(); return null; }
      if (sinceGrab < RECOVER) { this.bail(); return { type: 'bail' }; }
      const list = parts();
      let points = Math.round(air * 100);
      for (const [, p] of list) points += p;
      if (list.length) streak = Math.min(streak + 1, 5);
      const mult = Math.max(1, list.length) * Math.max(1, streak);
      const label = list.map((p) => p[0]).join(' + ') || 'Air';
      const repeat = list.length > 0 && label === lastLabel; // variety pays: same trick twice is half
      points = Math.round(points * mult * (repeat ? 0.5 : 1));
      lastLabel = label;
      score += points;
      clearJump();
      return { type: 'land', label, points, mult, repeat };
    },
  };
}
