// Engine contract. Owner: engine thread. Core lives in engine/engine.cpp (C++ -> WASM).
//
// Units metres/seconds. Y up. Downhill toward -Z.
// Bike local axes: forward -Z, right +X, up +Y. state().quat rotates local to world.
// state().pos is the point between the wheels at tyre-contact level.
// Input: steer -1..1 (+ = right), throttle 0..1 (pedal), brake 0..1,
//        jump boolean (hold to crouch, release to hop), lean -1..1 (+ = nose down).
//        On the ground lean + tucks (faster) and brake tightens turns.
//        In the air: steer spins, lean flips. Bad landings crash. Steer or lean already held
//        at take-off does nothing until released once.
// After a crash the bike respawns on the trail by itself after 2.5 s, already rolling.
//
// state() extras: finished, progress (0..1), airTime (s, 0 on ground),
//   spin and flip (radians turned during the current or last jump), charge (0..1 crouch),
//   surface ('dirt' | 'grass' | 'wood', under or below the bike), slip (rad between heading and travel),
//   pumps (count since reset; tap jump just before landing for +2 m/s),
//   manual (s the front wheel has been up: lean -1 while rolling),
//   sketchy (count since reset; landings saved crooked, short of a crash),
//   crashVel [x,y,z] (velocity at the last crash, for a ragdoll).
// createEngine(seed, {style, length, boss, wet}): any seed is a new course. style 0 flowing, 1 tight and rocky,
//   2 steep with big air (default (seed-1)%3, so seeds 1..3 are one of each). length 600..3000 m.
//   boss: the last jump, 90 m from the finish, is a huge gap on a straightened stretch; its feature
//   is type 'gap' with boss true (ditch s+1.5..s+20, others end at s+12). wet: less grip and braking.
//   setPerk(null|'tyres'|'armour'|'air'): more grip, harder to crash, faster air rotation. Set per run.
//   setBike('enduro'|'downhill'|'hardtail'): handling. Downhill grips, rolls faster and lands harder hits
//     but spins and pedals slower; hardtail pedals, hops, pumps and spins quicker but lands rougher. Set per run.
//   setAssist(bool): landing help (bike levels itself faster, takes 50% more error before a crash).
// engine extras: seed, style, length (m), trackHalfWidth (m), obstacles [{x,z,radius,type:'tree'|'rock'}]
//   (collidable, so render exactly these), respawn().
// engine.features, for dressing the trail: [{type:'kicker'|'table'|'gap'|'ledge'|'wall', s, height, wood, side}]
//   s = metres down the course (z = -s). Kickers, tables and gaps: ramp is s-8..s, lip at s.
//   wood: build that ramp from planks. Walls: wooden wall ride, s is its middle (about s-20..s+20),
//   side -1 left / +1 right, rising from 1.5 m off centre. Geometry is already in height().
// engine.lines: narrow shortcuts across bends [{from, to, halfWidth, x(s)}], s in from..to, with a
//   kicker halfway. Paint them as trail; state().surface is 'dirt' on them.
// trackPoint(t), t 0..1: centre line, start to finish.
import wasmBase64 from './engine.wasm.js';

const bytes = Uint8Array.from(atob(wasmBase64), (c) => c.charCodeAt(0));

export async function createEngine(seed = 1, { style, length: stageLength = 1500, boss = false, wet = false } = {}) {
  const { sin, cos, atan, atan2 } = Math;
  // one instance per engine: the core keeps its world in globals
  const { instance } = await WebAssembly.instantiate(bytes, { env: { sin, cos, atan, atan2 } });
  const w = instance.exports;
  const styleIndex = style ?? ((seed >>> 0) - 1) % 3;
  w.init(seed >>> 0, styleIndex, stageLength, boss ? 1 : 0, wet ? 1 : 0);

  const length = w.length();
  const o = new Float64Array(w.memory.buffer, w.obstacles(), w.obstacleCount() * 4);
  const obstacles = Array.from({ length: w.obstacleCount() }, (_, i) => ({
    x: o[i * 4], z: o[i * 4 + 1], radius: o[i * 4 + 2], type: o[i * 4 + 3] ? 'rock' : 'tree',
  }));

  const names = ['kicker', 'table', 'gap', 'ledge', 'wall', 'line'];
  const f = new Float64Array(w.memory.buffer, w.features(), w.featureCount() * 4);
  const features = Array.from({ length: w.featureCount() }, (_, i) => {
    const [type, d, height, side] = f.subarray(i * 4, i * 4 + 4);
    const wall = type === 4;
    if (type === 5) return { type: 'line', s: d, height: 0, length: height, wood: false, side: 0 };
    return { type: names[type], s: d, height, wood: wall || (type < 3 && !!side), side: wall ? side : 0 };
  });

  // the boss is the last jump in the list
  if (boss) features.filter((f) => ['kicker', 'table', 'gap'].includes(f.type)).at(-1).boss = true;

  const lines = features.filter((f) => f.type === 'line').map(({ s: from, length: span }, i) => (
    { from, to: from + span, halfWidth: 2.2, x: (d) => w.lineX(i, d) }
  ));

  return {
    length,
    features,
    lines,
    seed,
    boss: !!boss,
    wet: !!wet,
    setPerk: (perk) => w.setPerk(['tyres', 'armour', 'air'].indexOf(perk) + 1),
    setAssist: (on) => w.setAssist(on ? 1 : 0),
    setBike: (bike) => w.setBike(['enduro', 'downhill', 'hardtail'].indexOf(bike)),
    style: styleIndex, // 0 flowing, 1 tight and rocky, 2 steep
    trackHalfWidth: w.halfWidth(),
    obstacles,
    step(dt, { steer = 0, throttle = 0, brake = 0, jump = false, lean = 0 } = {}) {
      w.step(dt, +steer || 0, +throttle || 0, +brake || 0, jump ? 1 : 0, +lean || 0);
    },
    state() {
      const s = new Float64Array(w.memory.buffer, w.state(), 28);
      return {
        pos: [s[0], s[1], s[2]],
        quat: [s[3], s[4], s[5], s[6]],
        vel: [s[7], s[8], s[9]],
        speed: s[10],
        airborne: !!s[11],
        crashed: !!s[12],
        finished: !!s[13],
        progress: s[14],
        airTime: s[15],
        spin: s[16],
        flip: s[17],
        charge: s[18],
        surface: ['dirt', 'grass', 'wood'][s[19]],
        slip: s[20],
        pumps: s[21],
        manual: s[22],
        sketchy: s[26],
        crashVel: [s[23], s[24], s[25]],
      };
    },
    height: (x, z) => w.height(x, z),
    trackPoint(t) {
      const d = Math.min(Math.max(t, 0), 1) * length;
      const x = w.centre(d);
      return [x, w.height(x, -d), -d];
    },
    reset: () => w.reset(),
    respawn: () => w.respawn(),
  };
}
