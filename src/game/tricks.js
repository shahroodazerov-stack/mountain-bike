// Pure trick/score logic. No DOM, no engine import: runs under node.
export const GRABS = ['Tabletop', 'No-Footer', 'No-Hander'];
const MIN_AIR = 0.35; // s, shorter hops score nothing and cannot bail
const RECOVER = 0.2; // s a grab must be released before touchdown
const TAU = Math.PI * 2;

export function createTricks() {
  let air, grabTime, pitch, yaw, sinceGrab, prev, streak = 0, score = 0;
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
    reset() { clearJump(); prev = null; streak = 0; score = 0; },
    bail() { clearJump(); streak = 0; },
    // grab: index into GRABS, or -1. quat: [x,y,z,w]. Returns null, {type:'bail'} or {type:'land',...}.
    update(dt, airborne, quat, grab) {
      const last = prev;
      prev = [...quat];
      if (airborne) {
        air += dt;
        sinceGrab += dt;
        if (grab >= 0) { grabTime[grab] += dt; sinceGrab = 0; }
        if (last) {
          // body-frame rotation since last step: conj(last) * quat
          const [ax, ay, az, aw] = last, [bx, by, bz, bw] = quat;
          const s = aw * bw + ax * bx + ay * by + az * bz < 0 ? -2 : 2;
          pitch += s * (aw * bx - ax * bw - ay * bz + az * by);
          yaw += s * (aw * by + ax * bz - ay * bw - az * bx);
        }
        return null;
      }
      if (air < MIN_AIR) { clearJump(); return null; }
      if (sinceGrab < RECOVER) { this.bail(); return { type: 'bail' }; }
      const list = parts();
      let points = Math.round(air * 100);
      for (const [, p] of list) points += p;
      if (list.length) streak = Math.min(streak + 1, 5);
      const mult = Math.max(1, list.length) * Math.max(1, streak);
      points *= mult;
      score += points;
      const label = list.map((p) => p[0]).join(' + ') || 'Air';
      clearJump();
      return { type: 'land', label, points, mult };
    },
  };
}
