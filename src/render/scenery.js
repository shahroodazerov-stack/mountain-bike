import * as THREE from 'three';
import { gltfLoader, unpack } from './bike.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { deckTest } from './features.js';
import { waterfall } from './water.js';
import { biomeOf, BIOMES } from './biome.js';

const MODELS = import.meta.env.BASE_URL + 'assets/models/';
const SEGMENT = 80; // metres of course per instanced batch, so off-screen scenery is culled

// Seeded so the forest looks the same every run.
let seed = 7;
const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);

// Baked from a CC BY pine model (see CREDITS.md): trunk end at the top of the image, tip at the bottom.
function needleTexture() {
  const t = new THREE.TextureLoader().load(import.meta.env.BASE_URL + 'assets/textures/pine_branch.png');
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

function grassTexture() {
  const c = document.createElement('canvas');
  c.width = 256; c.height = 128;
  const g = c.getContext('2d');
  for (let i = 0; i < 120; i++) {
    const spread = rnd() + rnd() - 1; // clumped toward the middle
    const x = 128 + spread * 90, h = (30 + rnd() * 95) * (1 - 0.6 * Math.abs(spread));
    const tip = x + spread * 34 + (rnd() - 0.5) * 30, w = 2 + rnd() * 2;
    const fill = g.createLinearGradient(0, 128, 0, 128 - h);
    const hue = 62 + rnd() * 30;
    fill.addColorStop(0, `hsl(${hue} 34% 14%)`);
    fill.addColorStop(1, `hsl(${hue} 40% ${30 + rnd() * 20}%)`);
    g.fillStyle = fill;
    g.beginPath();
    g.moveTo(x - w, 128);
    g.quadraticCurveTo(x - w * 0.5, 128 - h * 0.7, tip, 128 - h);
    g.quadraticCurveTo(x + w, 128 - h * 0.6, x + w, 128);
    g.fill();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// A conifer 10 m tall with a trunk of radius 1 (instances scale x/z of the trunk separately).
function foliageGeometry(tiers, cards) {
  const parts = [];
  for (let k = 0; k < tiers; k++) {
    const t = k / (tiers - 1);
    const y = 2.2 + t * 7.4, len = 2.9 * (1 - t) + 0.7;
    for (let j = 0; j < cards; j++) {
      const card = new THREE.PlaneGeometry(len * 0.95, len).rotateX(-Math.PI / 2).translate(0, 0, len / 2);
      card.rotateX(0.35 + rnd() * 0.2).rotateY(((j + rnd() * 0.5) / cards) * Math.PI * 2 + k * 2.4).translate(0, y, 0);
      // Dark by the trunk, bright at the tips and up the crown: cheap depth.
      const q = card.attributes.position;
      card.setAttribute('color', new THREE.Float32BufferAttribute(Array.from({ length: q.count }, (_, i) => {
        const v = (0.45 + 0.85 * Math.min(Math.hypot(q.getX(i), q.getZ(i)) / len, 1)) * (0.82 + 0.3 * t);
        return [v, v, v];
      }).flat(), 3));
      // Normals point out and up so the crown shades like a volume, not like flat cards.
      const p = card.attributes.position, n = card.attributes.normal, v = new THREE.Vector3();
      for (let i = 0; i < p.count; i++) {
        v.set(p.getX(i), 1.2, p.getZ(i)).normalize();
        n.setXYZ(i, v.x, v.y, v.z);
      }
      parts.push(card);
    }
  }
  const top = new THREE.PlaneGeometry(1.3, 2.2);
  const tp = top.attributes.position;
  for (let i = 0; i < tp.count; i++) if (tp.getY(i) > 0) tp.setX(i, tp.getX(i) * 0.08); // pointed tip, not a blob
  top.translate(0, 9.9, 0);
  top.attributes.normal.array.forEach((_, i, n) => { n[i] = i % 3 === 1 ? 1 : 0; }); // lit like the crown, not edge-on
  top.setAttribute('color', new THREE.Float32BufferAttribute(new Array(top.attributes.position.count * 3).fill(1.15), 3));
  parts.push(top, top.clone().rotateY(Math.PI / 2));
  return mergeGeometries(parts);
}

// Leaves for the birch crowns.
function leafTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d');
  for (let i = 0; i < 420; i++) {
    const a = rnd() * 7, r = Math.sqrt(rnd()) * 118;
    g.fillStyle = `hsl(${62 + rnd() * 30} 55% ${22 + rnd() * 30}%)`;
    g.beginPath();
    g.ellipse(128 + Math.cos(a) * r, 128 + Math.sin(a) * r, 9, 5.5, rnd() * 3.2, 0, 7);
    g.fill();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// A birch crown about 10 m tall: leaf cards scattered through an egg shape, lit as one volume.
function birchGeometry() {
  const parts = [], v = new THREE.Vector3();
  for (let k = 0; k < 46; k++) {
    do v.set(rnd() * 2 - 1, rnd() * 2 - 1, rnd() * 2 - 1); while (v.lengthSq() > 1);
    const x = v.x * 2.4, y = 7 + v.y * 3.1, z = v.z * 2.4;
    const card = new THREE.PlaneGeometry(1.7, 1.7).rotateX((rnd() - 0.5) * 1.6).rotateY(rnd() * 7).translate(x, y, z);
    const n = card.attributes.normal;
    v.set(x, (y - 7) * 0.8 + 1, z).normalize();
    for (let i = 0; i < n.count; i++) n.setXYZ(i, v.x, v.y, v.z);
    const shade = 0.6 + 0.55 * Math.min(Math.hypot(x, (y - 7) * 0.8, z) / 2.6, 1) + (y - 7) * 0.06;
    card.setAttribute('color', new THREE.Float32BufferAttribute(new Array(card.attributes.position.count * 3).fill(shade), 3));
    parts.push(card);
  }
  return mergeGeometries(parts);
}

// Instance `items` (objects with x, z) in per-segment batches.
// Small things grow out of the ground over the last fifth of their range, so they never pop into view.
const reachNow = { value: 1 }; // the quality preset's share of every range
function growIn(material, range) {
  if (material.userData.grows) return;
  material.userData.grows = true;
  const inner = material.onBeforeCompile;
  material.onBeforeCompile = (s, renderer) => {
    inner.call(material, s, renderer);
    s.uniforms.uReach = reachNow;
    s.vertexShader = 'uniform float uReach;\n' + s.vertexShader.replace('#include <project_vertex>', `
      float far = ${range.toFixed(1)} * uReach;
      transformed *= 1.0 - smoothstep(far * 0.8, far, distance(cameraPosition, (modelMatrix * instanceMatrix[3]).xyz));
      #include <project_vertex>`);
  };
  material.customProgramCacheKey = () => `grow${range}${inner}`;
}

function batches(group, items, geometry, material, place, shadow, range = 430, tint) {
  if (range < 100) growIn(material, range);
  const bySegment = new Map();
  for (const it of items) {
    const k = Math.floor(it.z / (range < 100 ? SEGMENT / 2 : SEGMENT)); // short-range things cull in smaller pieces
    if (!bySegment.has(k)) bySegment.set(k, []);
    bySegment.get(k).push(it);
  }
  const o = new THREE.Object3D();
  for (const list of bySegment.values()) {
    const mesh = new THREE.InstancedMesh(geometry, material, list.length);
    list.forEach((it, i) => {
      o.position.set(0, 0, 0); o.rotation.set(0, 0, 0); o.scale.set(1, 1, 1);
      place(o, it, i);
      o.updateMatrix();
      mesh.setMatrixAt(i, o.matrix);
      if (tint) mesh.setColorAt(i, tint(it));
    });
    mesh.computeBoundingSphere();
    mesh.castShadow = shadow;
    mesh.userData.range = range; // hidden beyond this many metres
    mesh.receiveShadow = true;
    group.add(mesh);
  }
}

// The meshes of a GLB, each recentred to sit on y=0 with footprint radius 1.
async function loadVariants(name) {
  const gltf = await gltfLoader().loadAsync(`${MODELS}${name}.glb`);
  const out = [];
  gltf.scene.updateMatrixWorld(true);
  gltf.scene.traverse((m) => {
    if (!m.isMesh) return;
    const geo = unpack(m.geometry.clone()).applyQuaternion(m.getWorldQuaternion(new THREE.Quaternion()));
    geo.computeBoundingBox();
    const b = geo.boundingBox, c = b.getCenter(new THREE.Vector3());
    const r = Math.max(b.max.x - b.min.x, b.max.z - b.min.z) / 2;
    geo.translate(-c.x, -b.min.y, -c.z).scale(1 / r, 1 / r, 1 / r);
    out.push({ geo, mat: m.material, tall: (b.max.y - b.min.y) / r });
  });
  return out;
}

export function createScenery(engine, trail, night = false, contacts) {
  const group = new THREE.Group();
  const onDeck = deckTest(engine);
  const biome = biomeOf(engine);
  const tinted = (mat, rgb) => { mat.color.multiply(new THREE.Color(...rgb)); return mat; };
  const ground = (x, z) => engine.height(x, z);

  // Collidable trees and rocks come from the engine; decorative forest only starts beyond the crash limit (45 m).
  const trees = engine.obstacles.filter((o) => o.type === 'tree');
  const rocks = engine.obstacles.filter((o) => o.type === 'rock');
  trees.forEach((o) => contacts?.add(o.x, o.z, o.radius * 2.6));
  rocks.forEach((o) => contacts?.add(o.x, o.z, o.radius * 1.7));
  const decor = [];
  for (let z = 30; z > -engine.length - 90; z -= 3.2) {
    for (const side of [-1, 1]) {
      const tree = { x: trail.centre(z) + side * (47 + rnd() * 24), z: z + rnd() * 3, radius: 0.3 };
      if (rnd() < biome.forest) decor.push(tree);
    }
  }

  // Crags among the far forest, beyond the crash limit, sunk into the slope.
  // Away from the canyon, every third one pours a waterfall, on the side the chairlift leaves open.
  const crags = [];
  for (let z = -20; z > -engine.length - 90; z -= biome.cragEvery) {
    const falls = biome !== BIOMES[2] && crags.length % 3 === 1;
    const side = falls || rnd() < 0.5 ? -1 : 1, cz = z - rnd() * 30;
    crags.push({ x: trail.centre(cz) + side * (falls ? 46 : 52 + rnd() * 10), z: cz, s: falls ? 1 : rnd(), side, falls });
  }
  // no trees standing in front of the water
  const open = (t) => !crags.some((c) => c.falls && t.x < trail.centre(t.z) && Math.abs(t.z - c.z) < 15);

  const barkMap = (name, colour) => {
    const t = new THREE.TextureLoader().load(`${import.meta.env.BASE_URL}assets/textures/${name}.webp`);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(3, 6);
    if (colour) t.colorSpace = THREE.SRGBColorSpace;
    return t;
  };
  const bark = new THREE.MeshLambertMaterial({ map: barkMap('bark_diff', true), normalMap: barkMap('bark_nor') });
  const trunk = new THREE.CylinderGeometry(0.45, 1, 9, 7, 1, true).translate(0, 4.2, 0);
  const needles = new THREE.MeshLambertMaterial({
    map: needleTexture(), alphaTest: 0.35, side: THREE.DoubleSide, vertexColors: true,
  });
  // Wind: tips sway, roots stay put. `height` is the model's height in its own units.
  const wind = { value: 0 };
  const sway = (s, height, reach) => {
    s.uniforms.uWind = wind;
    s.vertexShader = 'uniform float uWind;\n' + s.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
      float phase = instanceMatrix[3].x * 0.37 + instanceMatrix[3].z * 0.23;
      float bend = clamp(position.y / ${height.toFixed(1)}, 0.0, 1.0);
      transformed.x += sin(uWind * 1.9 + phase) * ${reach.toFixed(3)} * bend * bend;
      transformed.z += sin(uWind * 1.3 + phase * 1.7) * ${reach.toFixed(3)} * 0.6 * bend * bend;`);
  };
  group.userData.wind = wind;
  // Foliage within this distance of the camera dissolves, so the rider stays visible; the renderer widens it after a crash.
  const clear = { value: 3.5 };
  group.userData.clear = clear;
  const seeThrough = (s) => {
    s.uniforms.uClear = clear;
    s.fragmentShader = 'uniform float uClear;\n' + s.fragmentShader
      .replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>\n if (length(vViewPosition) < uClear) discard;');
  };
  // Keep the authored outward normals on back faces too.
  needles.onBeforeCompile = (s) => {
    sway(s, 10, 0.16);
    s.uniforms.uSnow = { value: biome.snow };
    s.fragmentShader = 'uniform float uSnow;\n' + s.fragmentShader
      // soft clumps of snow caught on the branches (value noise over the card)
      .replace('#include <map_fragment>', `#include <map_fragment>
        vec2 cell = floor(vMapUv * 12.0), f = fract(vMapUv * 12.0); f = f * f * (3.0 - 2.0 * f);
        vec4 h = fract(sin(vec4(dot(cell, vec2(12.9, 78.2))) + vec4(0.0, 12.9, 78.2, 91.1)) * 43758.5);
        float clump = mix(mix(h.x, h.y, f.x), mix(h.z, h.w, f.x), f.y);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.7, 0.76, 0.85), uSnow * 0.8 * smoothstep(0.5, 0.75, clump));`)
      .replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\n normal *= faceDirection;');
    seeThrough(s);
  };
  const tree = (o, it) => {
    o.position.set(it.x, ground(it.x, it.z) - 0.2, it.z);
    o.rotation.y = it.x * 13.7;
  };
  const size = (it) => (0.8 + ((Math.abs(it.x * 7.3 + it.z * 3.1) % 1)) * 0.55) * biome.treeTall;
  // some slim, some broad
  const crown = (o, it) => {
    tree(o, it);
    const w = size(it) / Math.sqrt(biome.treeTall) * (0.78 + (Math.abs(it.x * 3.7 - it.z * 5.3) % 1) * 0.45);
    o.scale.set(w, size(it), w);
  };
  const stem = (o, it) => { tree(o, it); o.scale.set(it.radius * 0.8, size(it), it.radius * 0.8); };
  const all = trees.concat(decor);
  // In the larch valley every sixth tree is a birch.
  const isBirch = (it) => biome.birch > 0 && Math.abs(Math.sin(it.x * 41.3 + it.z * 17.7) * 43758.5) % 1 < biome.birch;
  const birches = all.filter(isBirch);
  const pale = new THREE.MeshLambertMaterial({ color: night ? 0x8a877f : 0xd9d5c8 });
  batches(group, all.filter((it) => !isBirch(it)), trunk, bark, stem, true);
  batches(group, birches, new THREE.CylinderGeometry(0.22, 0.6, 7.5, 7, 1, true).translate(0, 3.6, 0), pale, stem, true);
  // No two trees quite the same green, and the odd one turning gold.
  const shade = new THREE.Color();
  const green = (it) => {
    const h = Math.abs(Math.sin(it.x * 12.9 + it.z * 78.2) * 43758.5) % 1;
    const [r, g, b] = biome.needle;
    return h > 1 - biome.gold ? shade.setRGB(2.6, 1.5, 0.45) : shade.setRGB((0.75 + h * 0.6) * r, (0.8 + h * 0.35) * g, 0.8 * b);
  };
  batches(group, trees.filter((it) => !isBirch(it)), foliageGeometry(11, 6), needles, crown, true, 430, green);
  const leaves = new THREE.MeshLambertMaterial({ map: leafTexture(), alphaTest: 0.5, side: THREE.DoubleSide, vertexColors: true });
  if (night) leaves.color.setScalar(0.4); // pale crowns glow under the lamp otherwise
  leaves.onBeforeCompile = (s) => {
    sway(s, 10, 0.22);
    s.fragmentShader = s.fragmentShader
      .replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\n normal *= faceDirection;');
    seeThrough(s);
  };
  if (birches.length) batches(group, birches, birchGeometry(), leaves, crown, true, 430);
  batches(group, decor.filter((it) => !isBirch(it) && open(it)), foliageGeometry(5, 5), needles, crown, false, 430, green);

  loadVariants('cliff').then(([{ geo, mat }]) => {
    const stand = (o, it) => {
      const r = 7 + it.s * 7;
      o.position.set(it.x, ground(it.x, it.z) - r * 0.25, it.z);
      o.rotation.y = it.s * 40;
      o.rotation.z = (it.s - 0.5) * 0.35;
      o.scale.set(r, r * (it.falls ? 1.5 : 0.6 + it.s * 0.6), r); // waterfall crags tower
    };
    // In clear weather the far crags keep their colour: fogged out entirely they stand as pale boxes on the darker ranges.
    if (!night && !engine.wet) mat.onBeforeCompile = (s) => {
      s.fragmentShader = s.fragmentShader.replace('#include <fog_fragment>',
        'gl_FragColor.rgb = mix(gl_FragColor.rgb, fogColor, min(smoothstep(fogNear, fogFar, vFogDepth), 0.45));');
    };
    batches(group, crags, geo, tinted(mat, biome.crag), stand, false);
    for (const it of crags.filter((c) => c.falls)) {
      const rock = new THREE.Mesh(geo, mat);
      stand(rock, it);
      rock.updateMatrixWorld();
      for (const m of waterfall(rock, ground, wind, night)) group.add(m);
    }
  });

  // Undergrowth: grass tufts and soft plants off the trail.
  const plants = (count, minOff, spread) => Array.from({ length: count }, () => {
    const z = 20 - rnd() * (engine.length + 60);
    const x = trail.centre(z) + (rnd() < 0.5 ? -1 : 1) * (minOff + rnd() ** 2 * spread);
    return { x, z, s: rnd() };
  }).filter((p) => trail.distance(p.x, p.z) > minOff - 0.5 && !onDeck(p.x, p.z));

  const card = new THREE.PlaneGeometry(1, 0.6).translate(0, 0.28, 0);
  const tuft = mergeGeometries([card, card.clone().rotateY(Math.PI / 3), card.clone().rotateY(-Math.PI / 3)]);
  tuft.attributes.normal.array.forEach((_, i, n) => { n[i] = i % 3 === 1 ? 1 : 0; }); // lit like the ground
  const grass = new THREE.MeshLambertMaterial({ map: grassTexture(), alphaTest: 0.4, side: THREE.DoubleSide });
  grass.onBeforeCompile = (s) => {
    sway(s, 0.55, 0.09);
    s.fragmentShader = s.fragmentShader.replace('#include <normal_fragment_begin>',
      '#include <normal_fragment_begin>\n normal *= faceDirection;');
  };
  // plus a thick fringe along the trail edge, which frames the ride
  batches(group, plants(20000 * biome.tufts, 5.6, 22).concat(plants(9000 * biome.tufts, 5.3, 2.5)), tuft, tinted(grass, biome.tuft), (o, it) => {
    o.position.set(it.x, ground(it.x, it.z) - 0.04, it.z);
    o.rotation.y = it.s * 40;
    o.scale.setScalar(0.5 + it.s * 0.7);
  }, false, 70);

  // Flat grit on the trail: something to rush past. Too low to read as an obstacle.
  const grit = Array.from({ length: 16000 }, () => {
    const z = 20 - rnd() * (engine.length + 60);
    return { x: trail.centre(z) + (rnd() * 2 - 1) * engine.trackHalfWidth, z, s: rnd() };
  }).filter((p) => !onDeck(p.x, p.z));
  const chip = new THREE.IcosahedronGeometry(1, 0);
  const at = chip.attributes.position; // knocked out of round, the same way for every copy of a shared corner
  for (let i = 0; i < at.count; i++) {
    const k = 0.6 + Math.abs(Math.sin(at.getX(i) * 12.9 + at.getY(i) * 78.2 + at.getZ(i) * 37.7)) * 0.7;
    at.setXYZ(i, at.getX(i) * k, at.getY(i) * k, at.getZ(i) * k);
  }
  batches(group, grit, chip, // half way to grey: in the dirt's own colour the canyon's lit faces glow orange
    new THREE.MeshLambertMaterial({ color: new THREE.Color(biome.dust).lerp(new THREE.Color(0x77706a), 0.4).multiplyScalar(1.05), flatShading: true }),
    (o, it) => {
      o.position.set(it.x, ground(it.x, it.z) + 0.008, it.z); // proud of the dirt, so it shows a lit and a shaded side
      o.rotation.set((it.s * 29) % 0.6 - 0.3, it.s * 40, (it.s * 53) % 0.6 - 0.3);
      o.scale.set(0.025 + it.s ** 3 * 0.06, 0.02 + it.s ** 2 * 0.016, 0.025 + it.s ** 2 * 0.045);
    }, false, 45, (it) => shade.setScalar(0.85 + ((it.s * 17) % 1) * 0.35));

  // Wildflowers in loose drifts.
  const bloom = new THREE.CircleGeometry(1, 6).rotateX(-Math.PI / 2);
  const flowers = plants(biome.flowers ? 350 : 0, 6, 20).flatMap((p) => Array.from({ length: 8 }, () =>
    ({ x: p.x + rnd() * 2.4 - 1.2, z: p.z + rnd() * 2.4 - 1.2, s: rnd(), hue: p.s })));
  batches(group, flowers, bloom, new THREE.MeshLambertMaterial({ side: THREE.DoubleSide }), (o, it) => {
    o.position.set(it.x, ground(it.x, it.z) + 0.14 + it.s * 0.14, it.z);
    o.scale.setScalar(0.035 + it.s * 0.025);
  }, false, 55, (it) => shade.set([0xffe14d, 0xf4f1ff, 0xc77dff, 0xff7a59][Math.floor(it.hue * 4)]));

  const scatter = (list, variants, scale, wide = 1, sink = 0) => variants.forEach((v, k) => {
    v.mat.side = THREE.DoubleSide;
    v.mat.onBeforeCompile = seeThrough; // a fern leaf at the lens hides as much as a branch
    batches(group, list.filter((_, i) => i % variants.length === k), v.geo, v.mat, (o, it) => {
      const s = scale(it);
      o.position.set(it.x, ground(it.x, it.z) - 0.03 - sink * s, it.z);
      o.rotation.y = it.s * 40;
      o.scale.set(s * wide, s, s * wide);
    }, false, 45); // the heaviest triangles in the scene, and specks beyond this
  });
  loadVariants('fern_02').then((all) => {
    // Only the two full clumps: the sparse ones lose their fine stems at a distance and look airborne.
    const v = all.slice(0, 2);
    v.forEach(({ mat }) => tinted(mat, biome.leaf).color.multiplyScalar(1.35)); // the authored green reads as black against the grass
    scatter(plants(1800 * biome.plants, 6, 26), v, (p) => 0.45 + p.s * 0.45, 1, 0.15);
  });
  loadVariants('shrub_03').then((v) => {
    v.forEach(({ mat }) => tinted(mat, biome.leaf)); // frosted in the snow, dry in the canyon
    scatter(plants(700 * biome.plants, 6.5, 30), v, (p) => 0.22 + p.s * 0.2, 2.2); // squat and wide: a single stem stretched into a bush
  });

  loadVariants('rock_moss_set_01').then((variants) => variants.forEach((v, k) => {
    batches(group, rocks.filter((_, i) => i % variants.length === k), v.geo, tinted(v.mat, biome.stone), (o, it) => {
      // Footprint = collision radius, top about one radius above ground (matches the engine).
      o.position.set(it.x, ground(it.x, it.z) - it.radius * 0.15, it.z);
      o.rotation.y = it.x * 5;
      o.scale.set(it.radius * 1.1, (it.radius * 1.15) / v.tall, it.radius * 1.1);
    }, true);
  }));

  // Frustum culling handles the sides; this drops what fog or size hides anyway.
  group.userData.cull = (eye, reach = 1) => {
    reachNow.value = reach;
    for (const m of group.children) {
      const b = m.boundingSphere;
      m.visible = b.center.distanceTo(eye) - b.radius < m.userData.range * reach;
    }
  };
  return group;
}
