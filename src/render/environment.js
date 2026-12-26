import * as THREE from 'three';
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js';

const HAZE = 0xa9bfd0;

// Sky, image-based light, sun with a shadow that follows the bike, fog and a distant ridge line.
export function createEnvironment(scene) {
  scene.background = new THREE.Color(HAZE);
  scene.fog = new THREE.Fog(HAZE, 70, 420);
  const sun = new THREE.DirectionalLight(0xfff0d8, 3.2);
  const sunDir = new THREE.Vector3(0.5, 0.7, 0.3).normalize();
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -35, right: 35, top: 35, bottom: -35, near: 1, far: 250 });
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.05;
  const fill = new THREE.HemisphereLight(0xcfe4ff, 0x4a4030, 0.5);
  scene.add(sun, sun.target, fill);

  new HDRLoader().load(import.meta.env.BASE_URL + 'assets/sky/sky.hdr', (hdr) => {
    hdr.mapping = THREE.EquirectangularReflectionMapping;
    scene.background = scene.environment = hdr;
    scene.environmentIntensity = 0.7;
    fill.intensity = 0.7;
  });

  // Two rings of ridges that travel with the camera.
  const ridges = new THREE.Group();
  const rock = new THREE.Color(), snow = new THREE.Color(0xe8eef5);
  [[650, 0x6f88a0, 150], [850, 0x8fa6bc, 230]].forEach(([r, colour, tall], k) => {
    const geo = new THREE.CylinderGeometry(r, r, 1, 180, 1, true);
    const p = geo.attributes.position, colours = new Float32Array(p.count * 3);
    for (let i = 0; i < p.count; i++) {
      const a = Math.atan2(p.getZ(i), p.getX(i));
      const h = 0.55 + 0.25 * Math.sin(a * 5 + k) + 0.13 * Math.sin(a * 13 + 2 * k) + 0.07 * Math.sin(a * 31);
      const top = p.getY(i) > 0;
      p.setY(i, top ? tall * h - 40 : -500);
      const c = rock.set(colour);
      if (top) c.lerp(snow, THREE.MathUtils.smoothstep(h, 0.55, 0.9));
      c.toArray(colours, i * 3);
    }
    geo.setAttribute('color', new THREE.BufferAttribute(colours, 3));
    ridges.add(new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide, fog: false })));
  });
  scene.add(ridges);

  return {
    update(focus, camera) {
      sun.target.position.copy(focus);
      sun.position.copy(focus).addScaledVector(sunDir, 120);
      ridges.position.copy(camera.position);
    },
  };
}
