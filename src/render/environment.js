import * as THREE from 'three';
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js';

// One look per level (engine seed 1..3): Larch Run by day, Slate Gully in mist, Ember Ridge at sunset.
const LOOKS = [
  { sky: 'sky', haze: 0xa9bfd0, near: 70, far: 420, sun: 0xfff0d8, power: 3.2, fill: 0.7, ridges: [0x6f88a0, 0x8fa6bc], snow: 0xe8eef5 },
  { sky: 'mist', haze: 0xb4bcc0, near: 25, far: 300, sun: 0xe4ecf4, power: 1.7, fill: 0.9, ridges: [0x7d8b94, 0x9aa5ac], snow: 0xc9d0d4 },
  { sky: 'sunset', haze: 0xb98d80, near: 60, far: 400, sun: 0xff9d52, power: 3.4, fill: 0.8, ridges: [0x5b4a66, 0x86687c], snow: 0xffc7b0 },
];

// Direction of the brightest texel of an equirectangular HDR, so shadows agree with the sky.
function findSun({ data, width, height }, out) {
  let best = 0, at = 0;
  for (let i = 0; i < data.length; i += 4) {
    const l = data[i] + data[i + 1] + data[i + 2];
    if (l > best) { best = l; at = i / 4; }
  }
  const phi = ((at % width) / width - 0.5) * Math.PI * 2;
  const theta = (0.5 - Math.floor(at / width) / height) * Math.PI;
  out.set(Math.cos(theta) * Math.cos(phi), Math.sin(theta), Math.cos(theta) * Math.sin(phi));
  out.y = Math.max(out.y, 0.3); // a very low sun would throw shadows longer than the shadow map
  return out.normalize();
}

// Sky, image-based light, sun with a shadow that follows the bike, fog and a distant ridge line.
export function createEnvironment(scene, level = 1) {
  const look = LOOKS[(level - 1) % LOOKS.length] ?? LOOKS[0];
  scene.background = new THREE.Color(look.haze);
  scene.fog = new THREE.Fog(look.haze, look.near, look.far);
  const sun = new THREE.DirectionalLight(look.sun, look.power);
  const sunDir = new THREE.Vector3(0.5, 0.7, 0.3).normalize();
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -35, right: 35, top: 35, bottom: -35, near: 1, far: 250 });
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.05;
  const fill = new THREE.HemisphereLight(0xcfe4ff, 0x4a4030, 0.5);
  scene.add(sun, sun.target, fill);

  new HDRLoader().setDataType(THREE.FloatType).load(`${import.meta.env.BASE_URL}assets/sky/${look.sky}.hdr`, (hdr) => {
    findSun(hdr.image, sunDir);
    hdr.mapping = THREE.EquirectangularReflectionMapping;
    scene.background = scene.environment = hdr;
    scene.environmentIntensity = look.fill;
    fill.intensity = 0.7;
  });

  // Two rings of ridges that travel with the camera.
  const ridges = new THREE.Group();
  const rock = new THREE.Color(), snow = new THREE.Color(look.snow);
  [[650, look.ridges[0], 150], [850, look.ridges[1], 230]].forEach(([r, colour, tall], k) => {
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
