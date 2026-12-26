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
//   surface ('dirt' | 'grass', under or below the bike), slip (rad between heading and travel),
//   pumps (count since reset; tap jump just before landing for +2 m/s),
//   manual (s the front wheel has been up: lean -1 while rolling),
//   crashVel [x,y,z] (velocity at the last crash, for a ragdoll).
// engine extras: seed (1 flowing, 2 tight and rocky, 3 steep), length (m), trackHalfWidth (m), obstacles [{x,z,radius,type:'tree'|'rock'}]
//   (collidable, so render exactly these), respawn().
// trackPoint(t), t 0..1: centre line, start to finish.
import wasmBase64 from './engine.wasm.js';

const bytes = Uint8Array.from(atob(wasmBase64), (c) => c.charCodeAt(0));

export async function createEngine(seed = 1) {
  const { sin, cos, atan, atan2 } = Math;
  // one instance per engine: the core keeps its world in globals
  const { instance } = await WebAssembly.instantiate(bytes, { env: { sin, cos, atan, atan2 } });
  const w = instance.exports;
  w.init(seed >>> 0);

  const length = w.length();
  const o = new Float64Array(w.memory.buffer, w.obstacles(), w.obstacleCount() * 4);
  const obstacles = Array.from({ length: w.obstacleCount() }, (_, i) => ({
    x: o[i * 4], z: o[i * 4 + 1], radius: o[i * 4 + 2], type: o[i * 4 + 3] ? 'rock' : 'tree',
  }));

  return {
    length,
    seed,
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
        surface: s[19] ? 'grass' : 'dirt',
        slip: s[20],
        pumps: s[21],
        manual: s[22],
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
