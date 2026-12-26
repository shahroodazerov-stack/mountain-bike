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

// Value noise for the mountain profile.
const hash = (x, y) => { const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return s - Math.floor(s); };
function noise(x, y) {
  const i = Math.floor(x), j = Math.floor(y), f = x - i, g = y - j;
  const u = f * f * (3 - 2 * f), v = g * g * (3 - 2 * g);
  return THREE.MathUtils.lerp(
    THREE.MathUtils.lerp(hash(i, j), hash(i + 1, j), u), THREE.MathUtils.lerp(hash(i, j + 1), hash(i + 1, j + 1), u), v);
}

// Two faceted mountain rings that travel with the camera. Far one is hazier.
function mountains(look) {
  const group = new THREE.Group();
  const haze = new THREE.Color(look.haze), snow = new THREE.Color(look.snow), c = new THREE.Color();
  [[520, 260, 125, 0.35], [820, 330, 230, 0.62]].forEach(([inner, depth, tall, fade], k) => {
    const geo = new THREE.RingGeometry(inner, inner + depth, 220, 14).rotateX(-Math.PI / 2);
    const p = geo.attributes.position, heights = new Float32Array(p.count);
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), z = p.getZ(i);
      const t = (Math.hypot(x, z) - inner) / depth; // 0 near edge, 1 far edge
      // ridged noise: sharp crests
      let h = 0, amp = 0.55, f = 1 / 250;
      for (let o = 0; o < 4; o++, amp *= 0.45, f *= 2.1) h += amp * (1 - Math.abs(2 * noise(x * f + k * 17, z * f) - 1));
      h = Math.pow(h, 1.8) * Math.sin(Math.PI * Math.min(t * 0.85 + 0.05, 1));
      heights[i] = h;
      p.setY(i, h * tall * 1.5 - 90);
    }
    const flat = geo.toNonIndexed(), q = flat.attributes.position;
    const colours = new Float32Array(q.count * 3);
    for (let i = 0; i < q.count; i += 3) { // one colour per facet
      const h = (q.getY(i) + q.getY(i + 1) + q.getY(i + 2) + 270) / (4.5 * tall);
      c.set(look.ridges[k]).multiplyScalar(0.5);
      if (h + (hash(q.getX(i), q.getZ(i)) - 0.5) * 0.12 > 0.66) c.copy(snow).multiplyScalar(0.6);
      c.lerp(haze, fade * 0.6);
      for (let j = 0; j < 3; j++) c.toArray(colours, (i + j) * 3);
    }
    flat.setAttribute('color', new THREE.BufferAttribute(colours, 3));
    flat.computeVertexNormals();
    const mesh = new THREE.Mesh(flat, new THREE.MeshLambertMaterial({
      vertexColors: true, fog: false, emissive: haze, emissiveIntensity: fade * 0.12,
    }));
    mesh.frustumCulled = false;
    group.add(mesh);
  });
  return group;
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

  const ridges = mountains(look);
  scene.add(ridges);

  return {
    update(focus, camera) {
      sun.target.position.copy(focus);
      sun.position.copy(focus).addScaledVector(sunDir, 120);
      ridges.position.copy(camera.position);
    },
  };
}
