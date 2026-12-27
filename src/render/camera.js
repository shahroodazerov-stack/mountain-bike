import * as THREE from 'three';

const UP = new THREE.Vector3(0, 1, 0), BACK = new THREE.Vector3(0, 0, 1);
const EYE = new THREE.Vector3(0, 1.74, 0.16); // helmet cam, in bike space
const NOD = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -0.42); // chin down, to see the bars

export function createChaseCamera(engine) {
  const camera = new THREE.PerspectiveCamera(65, 1, 0.1, 2000);
  const want = new THREE.Vector3(), look = new THREE.Vector3(), dir = new THREE.Vector3(0, 0, -1);
  const fwd = new THREE.Vector3(), q = new THREE.Quaternion(), right = new THREE.Vector3();
  const eye = new THREE.Vector3(), gaze = new THREE.Quaternion(), tip = new THREE.Quaternion();
  let helmet = false, t = 0, roll = 0, started = false, dip = 0, dipV = 0, tilt = 0, shaking = true, swing = 0, ahead = 3;
  const trunks = (engine.obstacles ?? []).filter((o) => o.type === 'tree');
  // is a trunk in the way of looking at the rider from (x, z) off them? The first 0.6 m is the rider's own.
  const blocked = ([px, , pz], x, z) => {
    const len = Math.hypot(x, z);
    return trunks.some((o) => {
      const at = THREE.MathUtils.clamp(((o.x - px) * x + (o.z - pz) * z) / len, 0.6, len) / len;
      return Math.hypot(o.x - px - x * at, o.z - pz - z * at) < o.radius * 0.8 + 0.4;
    });
  };
  return {
    camera,
    thump(strength) { dipV -= strength * 0.35; },
    setShake(on) { shaking = on; },
    // Photo mode: look at `target` from yaw (around the rider, 0 = behind), pitch (up) and dist.
    orbit(target, quat, { yaw = 0, pitch = 0.2, dist = 4, shift = 0 }) {
      // `shift` moves the picture right by that much of the width, out from under a side panel
      if (shift && camera.aspect > 1) camera.setViewOffset(1, 1, -shift, 0, 1, 1);
      else if (camera.view) camera.view.enabled = false;
      fwd.set(0, 0, -1).applyQuaternion(q.fromArray(quat)).setY(0).normalize().applyAxisAngle(UP, yaw);
      look.copy(target).addScaledVector(UP, 0.8);
      camera.position.copy(look).addScaledVector(fwd, -Math.cos(pitch) * dist).addScaledVector(UP, Math.sin(pitch) * dist);
      // a trunk at the lens fills the frame with bark: come in to just in front of it
      const ax = camera.position.x - look.x, az = camera.position.z - look.z, len = Math.hypot(ax, az);
      let keep = 1;
      for (const o of trunks) {
        const along = ((o.x - look.x) * ax + (o.z - look.z) * az) / len, r = o.radius * 0.8 + 0.3;
        if (along > len - 1.5 - r && along < len + r && Math.abs((o.x - look.x) * az - (o.z - look.z) * ax) / len < r) {
          keep = Math.min(keep, Math.max(1, along - r - 0.3) / len);
        }
      }
      camera.position.sub(look).multiplyScalar(keep).add(look);
      // lift the camera until it sees over whatever is in between: a bank, or the deck of a wall ride
      const { x, z } = camera.position;
      for (let k = 3; k <= 10; k++) {
        const t = k / 10, ground = engine.height(look.x + (x - look.x) * t, look.z + (z - look.z) * t);
        camera.position.y = Math.max(camera.position.y, look.y + (ground + 0.8 - look.y) / t); // 0.8 clears a wall's posts
      }
      camera.lookAt(look);
      camera.near = 0.1;
      camera.fov = 45;
      camera.updateProjectionMatrix();
    },
    update(dt, s, first = false) {
      t += dt;
      if (camera.view) camera.view.enabled = false;
      // Follow the direction of travel so flips and spins don't swing the view; heading when nearly stopped.
      if (Math.hypot(s.vel[0], s.vel[2]) > 2) fwd.fromArray(s.vel);
      else fwd.set(0, 0, -1).applyQuaternion(q.fromArray(s.quat));
      fwd.setY(0).normalize();
      const snap = !started || camera.position.distanceTo(want.fromArray(s.pos)) > 25; // reset / teleport
      started = true;
      if (snap) dir.copy(fwd);
      else dir.lerp(fwd, 1 - Math.exp(-4 * dt)).normalize();
      // Speed feel: the faster you go, the closer and lower the camera and the wider the lens.
      const rush = Math.min(s.speed / 22, 1); // keeps building up to 80 km/h
      // A phone held upright: further back and higher, or the rider hides the trail ahead.
      const tall = Math.max(0, 1 - camera.aspect);
      want.fromArray(s.pos).addScaledVector(dir, -3.7 + rush * 0.8 - tall * 2.5).addScaledVector(UP, 1.95 - rush * 0.45 + tall * 2.5);
      // Lead by most of the follow lag below (speed / 9 metres), or the rider would shrink into the distance.
      want.x += s.vel[0] * 0.08;
      want.z += s.vel[2] * 0.08;
      // Thrown off by a tree: swing round until no trunk is between the camera and the rider.
      if (!s.crashed) swing = 0;
      else {
        const x = want.x - s.pos[0], z = want.z - s.pos[2];
        const turned = (a) => [x * Math.cos(a) - z * Math.sin(a), x * Math.sin(a) + z * Math.cos(a)];
        if (blocked(s.pos, ...turned(swing))) swing = [0, 0.6, -0.6, 1.2, -1.2, 1.8, -1.8].find((a) => !blocked(s.pos, ...turned(a))) ?? swing;
        const [tx, tz] = turned(swing);
        want.x = s.pos[0] + tx;
        want.z = s.pos[2] + tz;
      }
      want.y = Math.max(want.y, engine.height(want.x, want.z) + 1.2);
      if (snap) camera.position.copy(want);
      else camera.position.lerp(want, 1 - Math.exp(-9 * dt));
      const shake = s.airborne || !shaking ? 0 : rush ** 2 * 0.022;
      // Landing and crash thumps: the camera drops and springs back.
      const h = Math.min(dt, 1 / 30); // keep the spring stable on slow frames
      dipV += (-dip * 140 - dipV * 14) * h;
      dip += dipV * h;
      if (!shaking) dip = dipV = 0; // no landing or crash thump either
      if (first) {
        // Rides with the head, flips and spins included; a little smoothing takes the chatter out.
        q.fromArray(s.quat);
        eye.copy(EYE).applyQuaternion(q).add(want.fromArray(s.pos));
        right.set(1, 0, 0).applyQuaternion(q);
        q.multiply(tip.setFromAxisAngle(BACK, -Math.asin(THREE.MathUtils.clamp(right.y, -1, 1)) * 0.65)); // most of the lean levelled out
        q.multiply(NOD);
        if (helmet) gaze.slerp(q, 1 - Math.exp(-14 * dt));
        else gaze.copy(q);
        helmet = true;
        started = false; // the chase camera snaps back into place afterwards
        camera.position.copy(eye);
        camera.position.y = Math.max(eye.y + dip + Math.sin(t * 61) * shake, engine.height(eye.x, eye.z) + 0.3);
        camera.userData.dip = 0;
        camera.quaternion.copy(gaze);
        camera.fov += (72 + rush * 18 - camera.fov) * (1 - Math.exp(-3 * dt));
        camera.near = 0.2; // the body is not drawn here (bike.js), so only keep the depth buffer sharp
        camera.updateProjectionMatrix();
        return;
      }
      helmet = false;
      camera.near = 0.1;
      camera.position.y += dip - (camera.userData.dip ?? 0); // applied as a change, so the follow lerp doesn't pile it up
      camera.userData.dip = dip;
      camera.position.x += Math.sin(t * 47) * shake;
      camera.position.y += Math.sin(t * 61) * shake;
      // In the air, tilt down so the landing stays in view.
      const lift = THREE.MathUtils.clamp(s.pos[1] - engine.height(s.pos[0], s.pos[2]), 0, 5);
      tilt += (lift - tilt) * (snap ? 1 : 1 - Math.exp(-5 * dt));
      // Look up the trail while riding, at the rider themself once they are down.
      ahead += ((s.crashed ? 0 : 3) - ahead) * (snap ? 1 : 1 - Math.exp(-6 * dt));
      camera.lookAt(look.fromArray(s.pos).addScaledVector(dir, ahead).addScaledVector(UP, 0.8 - tilt * 0.55));
      // Bank a little with the bike.
      right.set(1, 0, 0).applyQuaternion(q.fromArray(s.quat));
      const bank = s.airborne || s.crashed ? 0 : THREE.MathUtils.clamp(right.y, -0.7, 0.7) * 0.22;
      roll += (bank - roll) * (1 - Math.exp(-4 * dt));
      camera.rotateZ(roll);
      const fov = 55 + rush * 21 + tall * 14;
      camera.fov += (fov - camera.fov) * (1 - Math.exp(-3 * dt));
      camera.updateProjectionMatrix();
    },
  };
}
