// Engine contract. Owner: engine thread. This JS stub gets replaced by the C++/WASM core.
//
// Units metres/seconds. Y up. Downhill toward -Z.
// Bike local axes: forward -Z, right +X, up +Y. state().quat rotates local to world.
// state().pos is the point between the wheels at tyre-contact level.
// Input: steer -1..1 (+ = right), throttle 0..1 (pedal), brake 0..1,
//        jump boolean (hold to crouch, release to hop), lean -1..1 (+ = nose down).
// trackPoint(t), t 0..1: centre line, start to finish.

export async function createEngine(seed = 1) {
  const LENGTH = 1500;
  const centre = (z) => 18 * Math.sin((z + seed) / 90);
  const height = (x, z) => 0.18 * z + 0.02 * (x - centre(z)) ** 2;

  let p, v, yaw, air;
  const reset = () => {
    p = [centre(0), height(centre(0), 0), 0]; v = 0; yaw = 0; air = 0;
  };
  reset();

  return {
    step(dt, { steer = 0, throttle = 0, brake = 0 } = {}) {
      yaw -= steer * 1.6 * dt;
      v = Math.max(0, v + (1.8 + 6 * throttle - 12 * brake - 0.008 * v * v) * dt);
      p[0] -= Math.sin(yaw) * v * dt;
      p[2] -= Math.cos(yaw) * v * dt;
      p[1] = height(p[0], p[2]);
    },
    state: () => ({
      pos: [...p],
      quat: [0, Math.sin(yaw / 2), 0, Math.cos(yaw / 2)],
      vel: [-Math.sin(yaw) * v, 0, -Math.cos(yaw) * v],
      speed: v,
      airborne: air > 0,
      crashed: false,
    }),
    height,
    trackPoint(t) {
      const z = -LENGTH * t;
      return [centre(z), height(centre(z), z), z];
    },
    reset,
  };
}
