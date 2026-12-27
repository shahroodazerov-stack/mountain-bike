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
  // the teardrop of a feather flag, pole edge at x = 0
  const feather = new THREE.Shape().moveTo(0, 0).lineTo(0.45, 0.2).bezierCurveTo(1.05, 1.1, 1.1, 2.75, 0, 2.8);
  let n = 0;
  for (let s = jump.s - 8; s <= jump.s + 34; s += 3, n++) for (const side of [-1, 1]) {
    const px = x(s) + side * (half + 1), y = engine.height(px, -s);
    poles.push(new THREE.CylinderGeometry(0.05, 0.07, 4.2, 6).translate(px, y + 2.1, -s));
    // turned toward the rider coming down; `wave` is how far each point is from its pole
    const sail = new THREE.ShapeGeometry(feather, 14);
    const at = sail.attributes.position;
    sail.setAttribute('wave', new THREE.Float32BufferAttribute(Array.from({ length: at.count }, (_, i) => at.getX(i)), 1));
    cloth[n % 2].push(sail.scale(side, 1, 1).rotateY(-side * 0.35).translate(px, y + 1.45, -s));
  }
  mesh(poles, new THREE.MeshLambertMaterial({ color: 0x1b1d22 }));
  const time = { value: 0 };
  [0xffd21a, 0xe8481c].forEach((color, i) => {
    const mat = new THREE.MeshLambertMaterial({ color, emissive: color, emissiveIntensity: 0.14, side: THREE.DoubleSide });
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.uTime = time;
      shader.vertexShader = 'uniform float uTime; attribute float wave;\n' + shader.vertexShader.replace('#include <begin_vertex>',
        '#include <begin_vertex>\n transformed.z += sin(uTime * 5.0 - wave * 6.0 + position.y * 2.0 + position.x * 9.0) * 0.14 * wave;');
    };
    mesh(cloth[i], mat);
    group.children.at(-1).onBeforeRender = () => { time.value = performance.now() / 1000; };
  });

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
