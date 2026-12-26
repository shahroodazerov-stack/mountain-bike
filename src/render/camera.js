import * as THREE from 'three';

const UP = new THREE.Vector3(0, 1, 0);

export function createChaseCamera(engine) {
  const camera = new THREE.PerspectiveCamera(65, 1, 0.1, 2000);
  const want = new THREE.Vector3(), look = new THREE.Vector3(), dir = new THREE.Vector3(0, 0, -1);
  const fwd = new THREE.Vector3(), q = new THREE.Quaternion();
  let t = 0, started = false;
  return {
    camera,
    update(dt, s) {
      t += dt;
      fwd.set(0, 0, -1).applyQuaternion(q.fromArray(s.quat)).setY(0).normalize();
      const snap = !started || camera.position.distanceTo(want.fromArray(s.pos)) > 25; // reset / teleport
      started = true;
      if (snap) dir.copy(fwd);
      else dir.lerp(fwd, 1 - Math.exp(-4 * dt)).normalize();
      want.fromArray(s.pos).addScaledVector(dir, -4.6).addScaledVector(UP, 2.1);
      want.y = Math.max(want.y, engine.height(want.x, want.z) + 1.2);
      if (snap) camera.position.copy(want);
      else camera.position.lerp(want, 1 - Math.exp(-9 * dt));
      const shake = s.airborne ? 0 : Math.min(s.speed / 25, 1) ** 2 * 0.025;
      camera.position.x += Math.sin(t * 47) * shake;
      camera.position.y += Math.sin(t * 61) * shake;
      camera.lookAt(look.fromArray(s.pos).addScaledVector(dir, 3).addScaledVector(UP, 0.8));
      const fov = 62 + Math.min(s.speed, 25) * 0.8;
      camera.fov += (fov - camera.fov) * (1 - Math.exp(-3 * dt));
      camera.updateProjectionMatrix();
    },
  };
}
