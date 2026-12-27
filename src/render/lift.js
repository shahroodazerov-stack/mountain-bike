// The resort's chairlift, running uphill beside the course. Scenery only: it stands well off the racing line.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const OFF = 34, SPAN = 55, TALL = 15, GAUGE = 1.8, EVERY = 14; // metres
const box = (w, h, d, x, y, z) => new THREE.BoxGeometry(w, h, d).translate(x, y, z);

export function createLift(engine, trail) {
  const steel = new THREE.MeshLambertMaterial({ color: 0x8d969c }), paint = new THREE.MeshLambertMaterial({ color: 0x2c3a44 });
  const tops = [];
  for (let s = -20; s < engine.length + SPAN; s += SPAN) {
    const x = trail.centre(-s) + OFF, z = -s;
    tops.push(new THREE.Vector3(x, engine.height(x, z) + TALL, z));
  }
  const group = new THREE.Group(), o = new THREE.Object3D();

  const mast = new THREE.CylinderGeometry(0.28, 0.45, TALL + 2, 8).translate(0, -TALL / 2 - 1, 0);
  const pylons = new THREE.InstancedMesh(mergeGeometries([mast, box(GAUGE * 2 + 0.6, 0.3, 0.4, 0, 0, 0)]), steel, tops.length);
  tops.forEach((p, i) => { o.position.copy(p); o.updateMatrix(); pylons.setMatrixAt(i, o.matrix); });

  const ropes = [];
  for (let i = 1; i < tops.length; i++) for (const d of [-GAUGE, GAUGE]) {
    ropes.push(tops[i - 1].x + d, tops[i - 1].y, tops[i - 1].z, tops[i].x + d, tops[i].y, tops[i].z);
  }
  const cable = new THREE.LineSegments(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(ropes, 3)),
    new THREE.LineBasicMaterial({ color: 0x23282c }));

  // a two-seater hanging from its grip at the origin
  const chair = mergeGeometries([box(0.1, 2.4, 0.1, 0, -1.2, 0), box(1.5, 0.12, 0.55, 0, -2.4, 0), box(1.5, 0.6, 0.1, 0, -2.05, 0.28),
    box(0.08, 0.7, 0.08, -0.7, -2.05, -0.1), box(0.08, 0.7, 0.08, 0.7, -2.05, -0.1)]);
  const length = (tops.length - 1) * SPAN, count = Math.floor(length / EVERY) * 2;
  const chairs = new THREE.InstancedMesh(chair, paint, count);
  // every fourth climbing chair carries someone's bike up, across its front
  const tube = (length, angle, x, y) => new THREE.BoxGeometry(length, 0.07, 0.07).rotateZ(angle).translate(x, y - 2.75, -0.42);
  const wheel = (x) => new THREE.TorusGeometry(0.34, 0.05, 4, 10).translate(x, -2.75, -0.42);
  const bikes = new THREE.InstancedMesh(mergeGeometries([wheel(-0.58), wheel(0.58), tube(0.75, 0.05, -0.02, 0.36),
    tube(0.72, -0.62, -0.28, 0.14), tube(0.55, 1.25, 0.1, 0.2), tube(0.65, -1.15, 0.46, 0.2), tube(0.55, -0.1, 0.32, 0)]),
  new THREE.MeshLambertMaterial({ color: 0xd8452c }), Math.ceil(count / 8));
  let t = 0;
  const update = (dt) => {
    t += dt;
    for (let i = 0; i < count; i++) {
      const up = i % 2 === 0; // one rope climbs, the other comes back down
      let at = ((Math.floor(i / 2) * EVERY + (up ? -t : t) * 2.5) % length + length) % length; // metres down the line
      const k = Math.floor(at / SPAN);
      o.position.lerpVectors(tops[k], tops[k + 1], at / SPAN - k);
      o.position.x += up ? GAUGE : -GAUGE;
      o.rotation.y = up ? 0 : Math.PI;
      o.updateMatrix();
      chairs.setMatrixAt(i, o.matrix);
      if (i % 8 === 0) bikes.setMatrixAt(i / 8, o.matrix); // chairs 0, 8, 16… all ride the climbing rope
      o.rotation.y = 0;
    }
    chairs.instanceMatrix.needsUpdate = bikes.instanceMatrix.needsUpdate = true;
  };
  update(0);
  chairs.computeBoundingSphere();
  bikes.computeBoundingSphere();
  group.add(pylons, cable, chairs, bikes);
  return { object: group, update };
}
