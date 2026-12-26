// Off-trail set dressing from licensed models (see CREDITS.md). Decoration only: the engine does
// not collide with these, so they keep clear of the racing line.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

const MODELS = import.meta.env.BASE_URL + 'assets/models/';

// Every mesh of a model, baked to one shared frame: base on y = 0, centred, 1 m tall.
async function loadProp(name) {
  const { scene } = await new GLTFLoader().loadAsync(`${MODELS}${name}.glb`);
  scene.updateMatrixWorld(true);
  const parts = [], box = new THREE.Box3();
  scene.traverse((m) => {
    if (!m.isMesh) return;
    const geo = m.geometry.clone().applyMatrix4(m.matrixWorld);
    geo.computeBoundingBox();
    box.union(geo.boundingBox);
    parts.push({ geo, mat: m.material });
  });
  const c = box.getCenter(new THREE.Vector3()), tall = box.max.y - box.min.y;
  for (const { geo, mat } of parts) {
    geo.translate(-c.x, -box.min.y, -c.z).scale(1 / tall, 1 / tall, 1 / tall);
    mat.side = THREE.DoubleSide;
  }
  return parts;
}

// Returns a group that fills itself as the models arrive; `userData.cull(eye)` hides far batches.
export function createProps(engine, trail, biomeIndex) {
  const group = new THREE.Group();
  let seed = 91;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const at = (s, d, height, turn = rnd() * 7) => ({ x: trail.centre(-s) + d, z: -s, height, turn });
  // `count` spots along the course, `near` to `near + spread` metres either side
  const scatter = (count, near, spread, low, high) => Array.from({ length: count }, () => {
    const s = 40 + rnd() * (engine.length - 40);
    return at(s, (rnd() < 0.5 ? -1 : 1) * (near + rnd() * spread), low + rnd() * (high - low));
  }).filter((p) => trail.distance(p.x, p.z) > near - 1);

  function place(name, spots, { sink = 0.03, tint, range = 130 } = {}) {
    if (!spots.length) return;
    loadProp(name).then((parts) => {
      const o = new THREE.Object3D(), batches = new Map();
      for (const p of spots) {
        const k = Math.floor(p.z / 80);
        if (!batches.has(k)) batches.set(k, []);
        batches.get(k).push(p);
      }
      for (const { geo, mat } of parts) {
        if (tint) mat.color.set(tint);
        for (const list of batches.values()) {
          const mesh = new THREE.InstancedMesh(geo, mat, list.length);
          list.forEach((p, i) => {
            o.position.set(p.x, engine.height(p.x, p.z) - sink * p.height, p.z);
            o.rotation.y = p.turn;
            o.scale.setScalar(p.height);
            o.updateMatrix();
            mesh.setMatrixAt(i, o.matrix);
          });
          mesh.computeBoundingSphere();
          mesh.castShadow = mesh.receiveShadow = true;
          mesh.userData.range = range;
          group.add(mesh);
        }
      }
    });
  }

  if (biomeIndex === 2) { // canyon
    place('cactus', scatter(220, 8, 22, 2.4, 5));
    place('deadtree', scatter(45, 10, 24, 2, 4), { sink: 0.08 });
  } else {
    place('stump', scatter(90, 8, 20, 0.45, 0.8), { sink: 0.2, range: 80 });
    if (biomeIndex === 1) place('deadtree', scatter(55, 10, 24, 2.5, 5), { sink: 0.08 });
  }

  // Race-day dressing at the start and finish: tents, hay bales, fencing.
  const half = engine.trackHalfWidth;
  const ends = [4, engine.length - 6];
  place('tent', ends.flatMap((s) => [at(s, -(half + 6), 2.2, 1.2), at(s + 7, half + 7, 2.2, -1.9)]));
  place('hay', ends.flatMap((s) => [-1, 1].flatMap((side) => Array.from({ length: 5 }, (_, i) =>
    at(s - 6 + i * 2.6, side * (half + 1.6), 0.6, Math.PI / 2 + (rnd() - 0.5) * 0.4)))), { sink: 0 });
  // fence panels are 2.3 heights wide
  place('fence', ends.flatMap((s) => [-1, 1].flatMap((side) => Array.from({ length: 9 }, (_, i) =>
    at(s - 12 + i * 2.7, side * (half + 3.2), 1.15, Math.PI / 2)))), { tint: 0x8a6440 });

  group.userData.cull = (eye, reach = 1) => {
    for (const m of group.children) m.visible = m.boundingSphere.center.distanceTo(eye) - m.boundingSphere.radius < m.userData.range * reach;
  };
  return group;
}
