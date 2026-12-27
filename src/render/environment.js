import * as THREE from 'three';
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js';

// grade: [exposure, saturation, contrast, red, green, blue], applied inside tone mapping (see index.js).
// One look per track style (engine.style 0..2): Larch Run by day, Slate Gully in mist, Ember Ridge at sunset.
const LOOKS = [
  { sky: 'sky', haze: 0xa9bfd0, near: 70, far: 420, sun: 0xfff0d8, power: 3.2, fill: 0.7, ridges: [0x6f88a0, 0x8fa6bc], snow: 0xe8eef5, woods: 0x17301c, grade: [0.95, 1.12, 0.18, 1.02, 1, 0.97] },
  { sky: 'mist', dim: 0.75, haze: 0x9fabb5, near: 25, far: 300, sun: 0xe4ecf4, power: 1.7, fill: 0.9, ridges: [0x7d8b94, 0x9aa5ac], snow: 0xc9d0d4, woods: 0x1c2b28, grade: [0.9, 0.96, 0.25, 0.96, 1, 1.05] },
  { sky: 'sunset', haze: 0xb98d80, near: 60, far: 400, sun: 0xff9d52, power: 3.4, fill: 0.8, ridges: [0x7a3b30, 0xa4604a], snow: 0xe59a70, woods: 0x5a3326, grade: [0.9, 1.02, 0.2, 1.02, 0.99, 0.96],
    rain: { haze: 0x83776f, ridges: [0x5e3a30, 0x7a574a], snow: 0x8a6a5c } }, // warm murk and wet sandstone, not blue alps
];

const NIGHT = { haze: 0x0b1224, near: 15, far: 190, sun: 0x8fb0ff, power: 1.6, ridges: [0x1b2540, 0x26304a], snow: 0x55688f, woods: 0x03090a, grade: [1, 0.9, 0.12, 0.92, 0.98, 1.1] };

// Time of day, laid over the style's own look. Stages of one style are three seeds apart, so each
// block of three seeds moves the clock on: the four Larch (Slate, Ember) stages all differ.
const MORNING = { sky: 'sky', dim: 0.9, haze: 0xc9bcc2, near: 40, far: 340, sun: 0xffd4b4, power: 2.4, fill: 0.75, turn: 2.3, grade: [1, 1.05, 0.1, 1.04, 0.98, 0.99] };
const OVERCAST = { sky: 'mist', dim: 0.8, haze: 0x99a3ab, near: 45, far: 340, sun: 0xdfe6ee, power: 1.5, fill: 1, grade: [1, 0.9, 0.22, 0.97, 1, 1.03] };
const GOLDEN = { sky: 'sunset', haze: 0xc19a82, near: 55, far: 390, sun: 0xffa658, power: 3.3, fill: 0.8, grade: [0.93, 1.15, 0.22, 1.08, 0.98, 0.88] };
const NOON = { sky: 'sky', haze: 0xb3c6da, near: 60, far: 420, sun: 0xfff4e2, power: 3, fill: 0.7, grade: [0.88, 1.1, 0.2, 1, 1, 1] };
const TIMES = [
  [{}, MORNING, OVERCAST, GOLDEN], // larch: by day already
  [{}, NOON, MORNING, GOLDEN], // slate: in mist already
  [{}, NOON, MORNING, OVERCAST], // canyon: at sunset already
];
export const timeOfDay = (style, seed) => (TIMES[style] ?? TIMES[0])[Math.floor((seed - 1) / 3) % 4];

// engine.wet: a low grey ceiling in place of whatever the biome's sky was, and the fog closes in.
const RAIN = { sky: 'mist', dim: 0.42, haze: 0x6f7a84, near: 14, far: 230, sun: 0xc8d4e0, power: 0.8, fill: 0.65, ridges: [0x55626c, 0x6d7983], snow: 0xa4adb4, veil: 0.7, grade: [1.02, 0.85, 0.25, 0.95, 1, 1.04] };

function stars() {
  const pos = new Float32Array(1800 * 3);
  for (let i = 0; i < 1800; i++) {
    const a = hash(i, 1) * Math.PI * 2, up = 0.08 + hash(i, 2) * 0.92, r = Math.sqrt(1 - up * up);
    pos.set([Math.cos(a) * r * 1500, up * 1500, Math.sin(a) * r * 1500], i * 3);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const points = new THREE.Points(geo, new THREE.PointsMaterial({ color: 0xdfe8ff, size: 1.6, sizeAttenuation: false, fog: false }));
  points.frustumCulled = false;
  return points;
}

// Hung ahead and to the left, where the chase camera sees it over the mountains, which hide its foot.
function moon() {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d'), halo = g.createRadialGradient(64, 64, 14, 64, 64, 63);
  halo.addColorStop(0, 'rgba(170,195,255,0.35)');
  halo.addColorStop(1, 'rgba(170,195,255,0)');
  g.fillStyle = halo;
  g.fillRect(0, 0, 128, 128);
  g.fillStyle = '#eef2ff';
  g.beginPath(); g.arc(64, 64, 15, 0, 7); g.fill();
  g.fillStyle = 'rgba(150,165,200,0.45)'; // seas
  for (const [x, y, r] of [[58, 58, 5], [69, 68, 4], [62, 72, 2.5]]) { g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); }
  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map, fog: false, depthWrite: false, toneMapped: false }));
  sprite.scale.setScalar(260);
  return sprite;
}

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

// Two mountain rings that travel with the camera, the far one hazier. Smooth-shaded, with rock
// streaks, snow on the gentler high ground and forest on the lower slopes painted per pixel.
function mountains(look) {
  const group = new THREE.Group();
  const haze = new THREE.Color(look.haze);
  [[520, 260, 125, 0.35], [820, 330, 230, 0.62]].forEach(([inner, depth, tall, fade], k) => {
    const geo = new THREE.RingGeometry(inner, inner + depth, 360, 40).rotateX(-Math.PI / 2);
    const p = geo.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), z = p.getZ(i);
      const t = (Math.hypot(x, z) - inner) / depth; // 0 near edge, 1 far edge
      // ridged noise: sharp crests
      let h = 0, amp = 0.55, f = 1 / 250;
      for (let o = 0; o < 6; o++, amp *= 0.47, f *= 2.1) h += amp * (1 - Math.abs(2 * noise(x * f + k * 17, z * f) - 1));
      p.setY(i, Math.pow(h, 1.8) * Math.sin(Math.PI * Math.min(t * 0.85 + 0.05, 1)) * tall * 1.5 - 90);
    }
    geo.computeVertexNormals();
    const mat = new THREE.MeshLambertMaterial({
      color: new THREE.Color(look.ridges[k]).multiplyScalar(0.5), fog: false,
      emissive: haze, emissiveIntensity: fade * 0.12 + (look.veil ?? 0) * 0.2,
    });
    mat.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, {
        uSnow: { value: new THREE.Color(look.snow).multiplyScalar(0.75) }, uHaze: { value: haze },
        uWoods: { value: new THREE.Color(look.woods) }, uTall: { value: tall },
        uFade: { value: fade * 0.6 + (look.veil ?? 0) * (1 - fade * 0.6) }, // how far into the haze
      });
      s.vertexShader = 'varying vec3 vAt; varying float vUp;\n' + s.vertexShader.replace('#include <begin_vertex>',
        '#include <begin_vertex>\n vAt = position; vUp = normal.y;');
      s.fragmentShader = `varying vec3 vAt; varying float vUp;
        uniform vec3 uSnow, uHaze, uWoods; uniform float uTall, uFade;
        float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        float noise(vec2 p) {
          vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
          return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + 1.0), f.x), f.y);
        }
      ` + s.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
        float high = (vAt.y + 90.0) / (uTall * 1.5);
        float grain = noise(vAt.xz / 9.0) * 0.6 + noise(vAt.xz / 2.5) * 0.4;
        float band = noise(vec2(vAt.y / 6.0, (vAt.x + vAt.z) / 90.0)); // strata
        diffuseColor.rgb *= 0.65 + 0.45 * grain + 0.3 * band;
        float wooded = 1.0 - smoothstep(0.16, 0.3, high + (noise(vAt.xz / 30.0) - 0.5) * 0.2);
        diffuseColor.rgb = mix(diffuseColor.rgb, uWoods * (0.5 + grain), wooded);
        float snow = smoothstep(0.42, 0.5, high + (noise(vAt.xz / 22.0) - 0.5) * 0.3 + (grain - 0.5) * 0.15)
          * smoothstep(0.42, 0.66, vUp + (grain - 0.5) * 0.3);
        diffuseColor.rgb = mix(diffuseColor.rgb, uSnow, snow);
        diffuseColor.rgb = mix(diffuseColor.rgb, uHaze, uFade);`);
    };
    const mesh = new THREE.Mesh(geo, mat);
    mesh.frustumCulled = false;
    group.add(mesh);
  });
  // A hazy floor under the ranges, so no sky shows through where the hillside ends.
  const floor = new THREE.Mesh(new THREE.CircleGeometry(900, 48).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ color: new THREE.Color(look.woods).lerp(haze, 0.55), fog: false }));
  floor.position.y = -92;
  floor.frustumCulled = false;
  group.add(floor);
  return group;
}

// Sky, image-based light, sun with a shadow that follows the bike, fog and a distant ridge line.
export function createEnvironment(scene, style = 0, night = false, wet = false, seed = 1) {
  const day = { ...(LOOKS[style] ?? LOOKS[0]), ...timeOfDay(style, seed) };
  const look = night ? (wet ? { ...NIGHT, far: 150, veil: 0.7 } : NIGHT) : wet ? { ...day, ...RAIN, ...day.rain } : day;
  scene.background = new THREE.Color(look.haze);
  scene.fog = new THREE.Fog(look.haze, look.near, look.far);
  const sun = new THREE.DirectionalLight(look.sun, look.power);
  const sunDir = new THREE.Vector3(0.5, 0.7, 0.3).normalize();
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -28, right: 28, top: 28, bottom: -28, near: 1, far: 250 });
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.05;
  const fill = new THREE.HemisphereLight(night ? 0x3a5080 : 0xcfe4ff, night ? 0x1a1a20 : 0x4a4030, night ? 1.6 : 0.5);
  scene.add(sun, sun.target, fill);

  const sky = night && !wet ? stars() : null; // no stars through cloud
  if (sky) scene.add(sky);
  const disc = sky && moon(); // and no moon either
  const MOON = new THREE.Vector3(-0.42, 0.34, -1).setLength(1400);
  if (disc) scene.add(disc);
  if (!night) new HDRLoader().setDataType(THREE.FloatType).load(`${import.meta.env.BASE_URL}assets/sky/${look.sky}.hdr`, (hdr) => {
    findSun(hdr.image, sunDir);
    if (look.turn) { // swing the whole sky, and the shadows with it
      scene.backgroundRotation.y = scene.environmentRotation.y = look.turn;
      sunDir.applyAxisAngle(new THREE.Vector3(0, 1, 0), look.turn);
    }
    hdr.mapping = THREE.EquirectangularReflectionMapping;
    scene.background = scene.environment = hdr;
    scene.environmentIntensity = look.fill;
    scene.backgroundIntensity = look.dim ?? 1;
    fill.intensity = 0.7;
  });

  const ridges = mountains(look);
  scene.add(ridges);

  const across = new THREE.Vector3(), along = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0);
  const TEXEL = 56 / 2048; // metres of ground per shadow texel

  return {
    sun,
    grade: look.grade,
    update(focus, camera) {
      // centre the shadow map ahead of the camera: that is where it is looked at
      const aim = camera.getWorldDirection(sun.target.position).setY(0).normalize().multiplyScalar(12).add(focus);
      // move it in whole texels, or every shadow edge crawls as the bike rolls
      across.crossVectors(UP, sunDir).normalize();
      along.crossVectors(sunDir, across);
      for (const axis of [across, along]) {
        const at = aim.dot(axis);
        aim.addScaledVector(axis, Math.round(at / TEXEL) * TEXEL - at);
      }
      sun.position.copy(sun.target.position).addScaledVector(sunDir, 120);
      ridges.position.copy(camera.position);
      sky?.position.copy(camera.position);
      disc?.position.copy(camera.position).add(MOON);
    },
  };
}
