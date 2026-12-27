// Off-trail set dressing from licensed models (see CREDITS.md). Decoration only: the engine does
// not collide with these, so they keep clear of the racing line.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { deckTest } from './features.js';
import { gltfLoader, unpack } from './bike.js';

const MODELS = import.meta.env.BASE_URL + 'assets/models/';

// Every mesh of a model, baked to one shared frame: base on y = 0, centred, 1 m tall.
async function loadProp(name) {
  const { scene } = await gltfLoader().loadAsync(`${MODELS}${name}.glb`);
  scene.updateMatrixWorld(true);
  const parts = [], box = new THREE.Box3();
  scene.traverse((m) => {
    if (!m.isMesh) return;
    const geo = unpack(m.geometry.clone()).applyMatrix4(m.matrixWorld);
    geo.computeBoundingBox();
    box.union(geo.boundingBox);
    parts.push({ geo, mat: m.material });
  });
  const c = box.getCenter(new THREE.Vector3()), tall = box.max.y - box.min.y;
  for (const { geo, mat } of parts) {
    geo.translate(-c.x, -box.min.y, -c.z).scale(1 / tall, 1 / tall, 1 / tall);
    mat.side = THREE.DoubleSide;
  }
  parts.half = [(box.max.x - box.min.x) / 2 / tall, (box.max.z - box.min.z) / 2 / tall]; // footprint of a 1 m tall one
  return parts;
}

// Returns a group that fills itself as the models arrive; `userData.cull(eye)` hides far batches.
export function createProps(engine, trail, biomeIndex, night = false, contacts) {
  const group = new THREE.Group();
  let seed = 91;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const at = (s, d, height, turn = rnd() * 7) => ({ x: trail.centre(-s) + d, z: -s, height, turn });
  // `count` spots along the course, `near` to `near + spread` metres either side
  const scatter = (count, near, spread, low, high) => Array.from({ length: count }, () => {
    const s = 40 + rnd() * (engine.length - 40);
    return at(s, (rnd() < 0.5 ? -1 : 1) * (near + rnd() * spread), low + rnd() * (high - low));
  }).filter((p) => trail.distance(p.x, p.z) > near - 1);

  function place(name, spots, { sink = 0.03, tint, range = 130, dress, colour, split, shadow = true } = {}) {
    if (!spots.length) return;
    loadProp(name).then((parts) => {
      const o = new THREE.Object3D(), batches = new Map();
      for (const p of spots) {
        const [w, d] = parts.half;
        contacts?.add(p.x, p.z, w * p.height * 1.25 + 0.1, d * p.height * 1.25 + 0.1, p.turn);
        const k = Math.floor(p.z / 80);
        if (!batches.has(k)) batches.set(k, []);
        batches.get(k).push(p);
      }
      for (const [part, { geo, mat }] of parts.entries()) {
        if (tint) mat.color.set(tint);
        dress?.(mat);
        for (let list of batches.values()) {
          if (split) list = list.filter((_, i) => i % parts.length === part); // parts are alternative poses
          if (!list.length) continue;
          const mesh = new THREE.InstancedMesh(geo, mat, list.length);
          list.forEach((p, i) => {
            o.position.set(p.x, engine.height(p.x, p.z) - sink * p.height, p.z);
            o.rotation.y = p.turn;
            o.scale.setScalar(p.height);
            o.updateMatrix();
            mesh.setMatrixAt(i, o.matrix);
            if (colour) mesh.setColorAt(i, colour());
          });
          mesh.computeBoundingSphere();
          mesh.castShadow = shadow;
          mesh.receiveShadow = true;
          mesh.userData.range = range;
          group.add(mesh);
        }
      }
    });
  }

  if (biomeIndex === 2) { // canyon
    place('cactus', scatter(220, 8, 22, 2.4, 5), { tint: 0x7fa866 }); // the texture alone is chalky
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
    at(s - 12 + i * 2.7, side * (half + 3.2), 1.15, Math.PI / 2)))), { dress: (mat) => mat.color.setRGB(8, 5.5, 3.5) }); // weathered texture, warmed to fresh timber

  // Sponsor boards on every other fence panel: made-up makers, one canvas, one draw call per end.
  const sheet = document.createElement('canvas');
  sheet.width = sheet.height = 512;
  const ink = sheet.getContext('2d');
  ink.font = 'italic 900 60px system-ui, sans-serif';
  ink.textAlign = 'center';
  ink.textBaseline = 'middle';
  [['RIDGEFALL', '#e8481c', '#fff'], ['TALUS TYRES', '#15161a', '#ffd21a'], ['SCREE & CO', '#1f6f8b', '#fff'], ['MARMOT BREW', '#f1ead8', '#2b4a2f']].forEach(([name, back, text], row) => {
    ink.fillStyle = back;
    ink.fillRect(0, row * 128, 512, 128);
    ink.fillStyle = text;
    ink.fillText(name, 256, row * 128 + 68, 470);
  });
  const boards = new THREE.CanvasTexture(sheet);
  boards.colorSpace = THREE.SRGBColorSpace;
  boards.anisotropy = 4;
  const painted = new THREE.MeshLambertMaterial({ map: boards });
  ends.forEach((end, e) => {
    const panels = [-1, 1].flatMap((side) => [0, 2, 4, 6, 8].map((i) => {
      const z = -(end - 12 + i * 2.7), x = trail.centre(z) + side * (half + 3.05), row = (i / 2 + e + (side > 0 ? 2 : 0)) % 4;
      const geo = new THREE.PlaneGeometry(2.3, 0.575, 4, 1).rotateY(-side * Math.PI / 2).translate(x, 0.62, z);
      const at3 = geo.attributes.position, uv = geo.attributes.uv;
      for (let k = 0; k < at3.count; k++) {
        at3.setY(k, at3.getY(k) + engine.height(at3.getX(k), at3.getZ(k))); // follow the slope, as the fence does
        uv.setY(k, (uv.getY(k) + 3 - row) / 4);
      }
      return geo;
    }));
    const mesh = new THREE.Mesh(mergeGeometries(panels), painted);
    mesh.geometry.computeBoundingSphere();
    mesh.boundingSphere = mesh.geometry.boundingSphere;
    mesh.userData.range = 200;
    mesh.receiveShadow = true;
    group.add(mesh);
  });

  // Spectators behind the fences at both ends and beside every third big jump.
  const time = { value: 0 }, rider = { value: new THREE.Vector3(1e9, 0, 0) };
  const crowd = (mat) => {
    mat.onBeforeCompile = (s) => {
      s.uniforms.uTime = time;
      s.uniforms.uRider = rider;
      // hop on the spot, each to their own beat; as the bike comes past they all go wild
      s.vertexShader = 'uniform float uTime; uniform vec3 uRider; varying float vHigh, vWho;\n' + s.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
        float beat = instanceMatrix[3].x * 1.7 + instanceMatrix[3].z * 2.3;
        vHigh = position.y; vWho = fract(sin(beat) * 43758.5453);
        float wild = 1.0 - smoothstep(10.0, 28.0, distance(instanceMatrix[3].xyz, uRider));
        transformed.y += max(sin(uTime * (7.0 + 3.0 * step(0.5, wild)) + beat), 0.0) * (0.05 + 0.08 * wild) * max(step(0.0, sin(uTime * 0.8 + beat * 0.3)), step(0.5, wild));
        transformed.x += sin(uTime * 9.0 + beat) * 0.05 * wild * smoothstep(0.55, 1.0, position.y); // arms waving`);
      // one model, many people: the blue shirt takes the instance colour; skin, hair (or a beanie) and trousers vary
      s.fragmentShader = 'varying float vHigh, vWho;\n' + s.fragmentShader.replace('#include <color_fragment>', `
        vec3 base = diffuseColor.rgb;
        float dark = step(max(base.r, max(base.g, base.b)), 0.1);
        if (vHigh < 0.48 && vHigh > 0.07 && max(base.r, base.g) < 0.15) { // trousers: jeans, khaki or black
          diffuseColor.rgb = fract(vWho * 5.0) > 0.6 ? vec3(0.04, 0.1, 0.24) : fract(vWho * 5.0) > 0.3 ? vec3(0.22, 0.16, 0.08) : vec3(0.015);
        } else if (base.b > base.r * 1.2) diffuseColor.rgb = vColor.rgb * base.b * 1.8;
        else if (base.r > 0.15 && base.r > base.b * 1.6 && base.g < base.r * 0.85)
          diffuseColor.rgb *= mix(vec3(1.0), vec3(0.42, 0.3, 0.24), step(0.68, fract(vWho * 7.0)));
        else if (dark > 0.5 && vHigh > 0.805) { // the top of the head: a beanie on every other one
          if (fract(vWho * 13.0) > 0.5) diffuseColor.rgb = vColor.gbr * 0.6;
        }`);
    };
  };
  const shirts = [0xd8342c, 0xf2b01e, 0x2c6bd8, 0x2f9e58, 0x1fa7a0, 0x8a3fc0, 0xff6a1a].map((c) => new THREE.Color(c));
  const fan = (s, side, gap) => at(s + rnd() * 0.8, side * (half + gap + rnd() * 0.5), 2 + rnd() * 0.3, -side * Math.PI / 2 + (rnd() - 0.5) * 0.7);
  const fans = ends.flatMap((s) => [-1, 1].flatMap((side) => Array.from({ length: 22 }, (_, i) => fan(s - 10 + (i % 11) * 2, side, i < 11 ? 4 : 5.2))));
  (engine.features ?? []).filter((f) => f.type === 'gap' || f.type === 'table').filter((_, i) => i % 3 === 1)
    .forEach((f, i) => { for (let j = 0; j < 7; j++) fans.push(fan(f.s - 4 + j * 1.3, i % 2 ? 1 : -1, 2.2 + (j % 2))); });
  // the whole mountain turns out for the boss jump: two packed rows from run-up to landing
  const boss = (engine.features ?? []).find((f) => f.boss);
  if (boss) for (let s = boss.s - 22; s < boss.s + 36; s += 2.8) for (const side of [-1, 1]) fans.push(fan(s, side, 2.4), fan(s + 0.7, side, 3.6));
  // nobody stands on a shortcut or on top of a wooden ramp
  const onDeck = deckTest(engine);
  place('spectator', fans.filter((p) => trail.distance(p.x, p.z) > 5.5 && !onDeck(p.x, p.z)), { sink: 0, range: 110, dress: crowd, colour: () => shirts[Math.floor(rnd() * shirts.length)], split: true,
    shadow: false }); // 1.5k triangles each: their shadows alone cost 200k a frame at the start

  // Life off the trail: log cabins, picnic camps and grazing deer, clear of the engine's trees and rocks.
  const clear = (p, r) => engine.obstacles.every((o) => Math.hypot(o.x - p.x, o.z - p.z) > r);
  const beside = (s, i, off) => at(s, (i % 2 ? 1 : -1) * off, 1); // alternate sides
  const every = (gap, first, off) => Array.from({ length: Math.ceil((engine.length - first) / gap) }, (_, i) =>
    beside(first + i * gap, i, off + rnd() * 6));
  // how far the ground rises and falls across a cabin's footprint
  const tilt = (q) => {
    const h = [[-3, -3], [3, -3], [-3, 3], [3, 3]].map(([x, z]) => engine.height(q.x + x, q.z + z));
    return Math.max(...h) - Math.min(...h);
  };
  // the forest is thick and the hills steep: slide along until a cabin fits, on the flattest such spot
  const cabins = every(330, 90, 17).map((p) => Array.from({ length: 20 }, (_, k) => {
    const side = Math.sign(p.x - trail.centre(p.z));
    return at(-p.z + k * 5, side * (15 + (k % 4) * 4), 5, -side * Math.PI / 2);
  }).filter((q) => clear(q, 4) && trail.distance(q.x, q.z) > 11).sort((a, b) => tilt(a) - tilt(b))[0]).filter(Boolean);
  // snow settles on the roofs up on the slate; the canyon's dust turns the moss brown
  const snowy = (mat) => {
    mat.onBeforeCompile = (s) => {
      s.vertexShader = 'varying float vSky;\n' + s.vertexShader.replace('#include <begin_vertex>',
        '#include <begin_vertex>\n vSky = abs(normalize(mat3(modelMatrix) * mat3(instanceMatrix) * objectNormal).y);');
      s.fragmentShader = 'varying float vSky;\n' + s.fragmentShader.replace('#include <color_fragment>',
        '#include <color_fragment>\n diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.75, 0.8, 0.88), smoothstep(0.35, 0.6, vSky));');
    };
  };
  const rusty = (mat) => mat.map && mat.color.set(0xffa878); // the painted walls only, not the chimney or its smoke
  place('cabin', cabins, { sink: 0.06, range: 240, dress: [undefined, snowy, rusty][biomeIndex] });
  const camps = every(420, 260, 11).filter((p) => clear(p, 3) && trail.distance(p.x, p.z) > 8);
  place('campfire', camps.map((p) => ({ ...p, height: 0.6 })), { range: 100 });
  place('bench', camps.flatMap((p) => [-1, 1].map((d) => ({ ...p, z: p.z + d * 2.4, height: 0.9, turn: rnd() - 0.5 }))), { range: 100 });
  if (biomeIndex !== 2) {
    const herd = every(230, 150, 14).flatMap((p) => Array.from({ length: 3 }, () =>
      ({ x: p.x + rnd() * 8 - 4, z: p.z + rnd() * 10 - 5, height: 1.5 + rnd() * 0.6, turn: rnd() * 7 })));
    place('deer', herd.filter((p) => clear(p, 1.5) && trail.distance(p.x, p.z) > 9), { sink: 0, tint: 0x8a5a34, range: 150 });
  }

  // Race paddock: team vans behind the tents and a marshal's tower at each end.
  // parked in the first gap in the trees, working outwards from the trail
  const park = (s, side, turn) => Array.from({ length: 24 }, (_, k) => at(s + (k % 6) * 3, side * (half + 8 + Math.floor(k / 6) * 3), 2.2, turn))
    .find((q) => engine.obstacles.every((o) => Math.hypot(o.x - q.x, o.z - q.z) > 3.5) && trail.distance(q.x, q.z) > half + 5);
  place('van', ends.flatMap((s) => [park(s, -1, 0.2), park(s + 9, 1, 3.3)]).filter(Boolean), { sink: 0.05 });
  place('tower', ends.map((s) => at(s + 14, -(half + 8), 7, Math.PI / 2)), { range: 200 });

  // Livestock in the high pastures; forestry leftovers beside the trail.
  const flock = (name, gap, first, off, size, height, range) => place(name, every(gap, first, off).flatMap((p) => Array.from({ length: size }, () =>
    ({ x: p.x + rnd() * 10 - 5, z: p.z + rnd() * 12 - 6, height: height * (0.85 + rnd() * 0.3), turn: rnd() * 7 })))
    .filter((p) => clear(p, 1.5) && trail.distance(p.x, p.z) > 8), { sink: 0, range });
  const oneOff = (name, gap, first, off, height, opts) => place(name, every(gap, first, off)
    .map((p, i) => ({ ...p, height, turn: i * 2.3 })).filter((p) => clear(p, 2.5) && trail.distance(p.x, p.z) > 7), opts);
  if (biomeIndex === 2) {
    oneOff('windpump', 260, 130, 22, 10, { range: 260 });
    oneOff('truck', 520, 210, 10, 2.4, { range: 150 }); // left where it broke down
  } else {
    flock('sheep', 370, 200, 13, 5, 1.1, 120);
    if (biomeIndex === 0) flock('cow', 510, 320, 16, 3, 1.6, 150);
    oneOff('logpile', 290, 180, 9, 1.3, { sink: 0.08, range: 120 });
    place('log', scatter(55, 7.5, 16, 0.55, 0.85), { sink: 0.2, range: 80 });
  }

  // Flickering camp fires; after dark they and the cabin doorways spill warm light on the ground.
  const flame = new THREE.InstancedMesh(new THREE.ConeGeometry(0.22, 0.8, 7, 4, true).translate(0, 0.4, 0),
    new THREE.MeshBasicMaterial({ color: 0xff7a18, transparent: true, opacity: 0.8, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true, toneMapped: false }), camps.length * 3);
  flame.material.onBeforeCompile = (s) => {
    s.uniforms.uTime = time;
    s.vertexShader = 'uniform float uTime;\n' + s.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
      float beat = instanceMatrix[3].x * 5.0 + instanceMatrix[3].z * 3.0;
      transformed.y *= 1.0 + 0.3 * sin(uTime * 11.0 + beat) + 0.15 * sin(uTime * 23.0 + beat * 2.0);
      transformed.x += sin(uTime * 9.0 + beat + position.y * 8.0) * 0.08 * position.y;`);
  };
  const tongue = new THREE.Object3D();
  camps.forEach((p, i) => [[0, 0, 1], [0.15, 0.1, 0.65], [-0.14, -0.06, 0.55]].forEach(([x, z, size], j) => {
    tongue.position.set(p.x + x, engine.height(p.x, p.z) + 0.12, p.z + z);
    tongue.scale.setScalar(size);
    tongue.updateMatrix();
    flame.setMatrixAt(i * 3 + j, tongue.matrix);
  }));
  flame.computeBoundingSphere();
  flame.userData.range = 150;
  if (camps.length) group.add(flame);
  const spill = (x, z, radius, power = 1) => {
    const geo = new THREE.PlaneGeometry(radius * 2, radius * 2, 12, 12).rotateX(-Math.PI / 2);
    const at3 = geo.attributes.position, warm = new THREE.Color(0xff8a30).multiplyScalar(power), colours = [];
    for (let i = 0; i < at3.count; i++) {
      const px = at3.getX(i), pz = at3.getZ(i), glow = Math.max(0, 1 - Math.hypot(px, pz) / radius) ** 2;
      at3.setXYZ(i, x + px, engine.height(x + px, z + pz) + 0.08, z + pz);
      colours.push(warm.r * glow, warm.g * glow, warm.b * glow);
    }
    geo.setAttribute('color', new THREE.Float32BufferAttribute(colours, 3));
    geo.computeBoundingSphere();
    const mesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
    mesh.userData.range = 200;
    group.add(mesh);
  };
  if (night) {
    ends.forEach((s) => spill(trail.centre(-s), -s - 4, 10, 0.3)); // floodlit start and finish; the helmet lamp adds on top
    camps.forEach((p) => spill(p.x, p.z, 6));
    cabins.forEach((p) => spill(p.x + Math.sin(p.turn) * 3, p.z, 5));
  }

  group.userData.time = time;
  group.userData.rider = rider.value;
  group.userData.cull = (eye, reach = 1) => {
    for (const m of group.children) {
      const ball = m.boundingSphere ?? m.geometry.boundingSphere; // the glow patches are plain meshes
      m.visible = ball.center.distanceTo(eye) - ball.radius < m.userData.range * reach;
    }
  };
  return group;
}
