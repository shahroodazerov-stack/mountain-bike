// Dressing for the boss jump (the feature with `boss`): tall flags lining the flight and a painted
// landing. The gate and the crowd come from effects.js and props.js. Ditch: s+1.5 to s+20.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export function createBoss(engine) {
  const group = new THREE.Group();
  const jump = (engine.features ?? []).find((f) => f.boss);
  if (!jump) return group;
  const x = (s) => engine.trackPoint(s / engine.length)[0], half = engine.trackHalfWidth;
  const mesh = (parts, material) => group.add(new THREE.Mesh(mergeGeometries(parts), material));

  // feather flags both sides, alternating colours
  const poles = [], cloth = [[], []];
  let n = 0;
  for (let s = jump.s - 8; s <= jump.s + 34; s += 3, n++) for (const side of [-1, 1]) {
    const px = x(s) + side * (half + 1), y = engine.height(px, -s);
    poles.push(new THREE.CylinderGeometry(0.05, 0.07, 4.2, 6).translate(px, y + 2.1, -s));
    // turned toward the rider coming down
    cloth[n % 2].push(new THREE.PlaneGeometry(0.9, 2.6, 1, 4).rotateY(-side * 0.35).translate(px + side * 0.45, y + 2.8, -s));
  }
  mesh(poles, new THREE.MeshLambertMaterial({ color: 0x1b1d22 }));
  [0xffd21a, 0xe8481c].forEach((color, i) => mesh(cloth[i], new THREE.MeshLambertMaterial({ color, emissive: color, emissiveIntensity: 0.25, side: THREE.DoubleSide })));

  // bright bars across the landing, so the far side of the ditch reads from the lip
  const bars = [20.6, 23, 25.4].map((d) => {
    const geo = new THREE.PlaneGeometry(half * 1.7, 0.7, 12, 1).rotateX(-Math.PI / 2).translate(x(jump.s + d), 0, -(jump.s + d));
    const p = geo.attributes.position;
    for (let i = 0; i < p.count; i++) p.setY(i, engine.height(p.getX(i), p.getZ(i)) + 0.05);
    geo.computeVertexNormals();
    return geo;
  });
  mesh(bars, new THREE.MeshLambertMaterial({ color: 0xffd21a, emissive: 0x6a5200, polygonOffset: true, polygonOffsetFactor: -4 }));
  return group;
}
