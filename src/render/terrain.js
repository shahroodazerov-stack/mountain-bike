import * as THREE from 'three';
import { underWall } from './features.js';
import { biomeOf } from './biome.js';

const ASSETS = import.meta.env.BASE_URL + 'assets/';
const CHUNK = 32; // metres per chunk side
const FINE = 0.75, COARSE = 3; // metres per vertex near / away from the trail (physics jump lips need FINE)
const MARGIN = 70; // metres of hillside beyond the track
const REACH = 12; // trail distance is measured up to this

// Spatial hash over the engine's centre line: distance(x,z) to the trail, capped at REACH.
export function trailIndex(engine) {
  const pts = [], grid = new Map();
  const key = (i, j) => i * 100003 + j;
  for (let i = 0; i <= 3000; i++) {
    const [x, y, z] = engine.trackPoint(i / 3000);
    pts.push([x, y, z]);
    const k = key(Math.floor(x / REACH), Math.floor(z / REACH));
    if (!grid.has(k)) grid.set(k, []);
    grid.get(k).push([x, z]);
  }
  // Shortcut lines are narrower than the track: their points count as that much further away.
  const narrow = new Map();
  let lineExtra = 0;
  for (const l of engine.lines ?? []) {
    lineExtra = 4.5 - l.halfWidth;
    for (let s = l.from; s <= l.to; s += 0.5) {
      const x = l.x(s), k = key(Math.floor(x / REACH), Math.floor(-s / REACH));
      if (!narrow.has(k)) narrow.set(k, []);
      narrow.get(k).push([x, -s]);
    }
  }
  const distance = (x, z) => {
    let line = REACH * REACH;
    const ci = Math.floor(x / REACH), cj = Math.floor(z / REACH);
    let best = REACH * REACH;
    for (let i = ci - 1; i <= ci + 1; i++) for (let j = cj - 1; j <= cj + 1; j++) {
      for (const [px, pz] of grid.get(key(i, j)) ?? []) best = Math.min(best, (x - px) ** 2 + (z - pz) ** 2);
      for (const [px, pz] of narrow.get(key(i, j)) ?? []) line = Math.min(line, (x - px) ** 2 + (z - pz) ** 2);
    }
    return Math.min(Math.sqrt(best), Math.sqrt(line) + lineExtra);
  };
  const xs = pts.map((p) => p[0]), zs = pts.map((p) => p[2]);
  // x of the centre line at z (the course runs monotonically toward -Z).
  const centre = (z) => engine.trackPoint(-z / engine.length)[0];
  return {
    pts, distance, centre,
    bounds: {
      x0: Math.min(...xs) - MARGIN, x1: Math.max(...xs) + MARGIN,
      z0: Math.min(...zs) - MARGIN, z1: Math.max(...zs) + MARGIN,
    },
  };
}

function groundMaterial(anisotropy, biome, wet) {
  const loader = new THREE.TextureLoader();
  // Until all six arrive the ground is painted in flat colours: an unloaded texture samples as black.
  const ready = { value: 0 };
  let waiting = 6;
  const tex = (name, colour) => {
    const t = loader.load(`${ASSETS}textures/${name}.webp`, () => { if (--waiting === 0) ready.value = 1; });
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = anisotropy;
    if (colour) t.colorSpace = THREE.SRGBColorSpace;
    return t;
  };
  const mat = new THREE.MeshStandardMaterial({
    map: tex('ground_diff', true), normalMap: tex('ground_nor'), roughness: 0.95,
  });
  const uniforms = { dirtMap: { value: tex('dirt_diff', true) }, rockMap: { value: tex('rock_diff', true) },
    dirtNor: { value: tex('dirt_nor') }, rockNor: { value: tex('rock_nor') }, uSnow: { value: biome.snow }, uWet: { value: wet ? 1 : 0 }, uReady: ready, uDetail: { value: 1 }, uTime: { value: 0 } };
  mat.userData.detail = uniforms.uDetail; // the low preset turns it off
  mat.userData.time = uniforms.uTime;
  for (const key of ['grassLo', 'grassHi', 'dirt', 'rock']) uniforms[`u_${key}`] = { value: new THREE.Vector3(...biome[key]) };
  mat.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, uniforms);
    s.vertexShader = s.vertexShader
      .replace('#include <common>', `#include <common>
        attribute float aTrail; attribute float aCrest; attribute float aPit; varying float vPit; varying float vCrest; varying float vTrail; varying float vUp; varying vec3 vPos;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vTrail = aTrail; vCrest = aCrest; vPit = aPit; vUp = normal.y; vPos = position;`);
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>
        uniform sampler2D dirtMap; uniform sampler2D rockMap; uniform sampler2D dirtNor; uniform sampler2D rockNor;
        uniform vec3 u_grassLo, u_grassHi, u_dirt, u_rock; uniform float uSnow, uWet, uReady, uDetail, uTime;
        varying float vTrail; varying float vCrest; varying float vPit; varying float vUp; varying vec3 vPos;
        float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        float noise(vec2 p) {
          vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
          return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + 1.0), f.x), f.y);
        }
        // a raindrop ring in each cell of p, each to its own beat
        float ripple(vec2 p) {
          float h = hash(floor(p)), age = fract(uTime * 1.4 + h * 7.0);
          vec2 d = fract(p) - 0.5 - (vec2(h, fract(h * 17.0)) - 0.5) * 0.4;
          return smoothstep(0.06, 0.0, abs(length(d) - age * 0.45)) * (1.0 - age) * (1.0 - age) * step(0.45, fract(h * 31.0));
        }
        // three's own bump mapping, for a height in metres worked out here
        vec3 bumped(vec3 at, vec3 n, float height, float facing) {
          vec3 sx = dFdx(at), sy = dFdy(at), r1 = cross(sy, n), r2 = cross(n, sx);
          float det = dot(sx, r1) * facing;
          return normalize(abs(det) * n - sign(det) * (dFdx(height) * r1 + dFdy(height) * r2));
        }`)
      .replace('#include <map_fragment>', `
        vec3 grass = mix(vec3(0.17, 0.2, 0.09), texture2D(map, vPos.xz / 4.0).rgb, uReady) * mix(u_grassLo, u_grassHi, noise(vPos.xz / 17.0));
        vec3 dirt = mix(vec3(0.2, 0.13, 0.08), texture2D(dirtMap, vPos.xz / 3.0).rgb, uReady);
        vec3 rock = mix(vec3(0.2, 0.18, 0.16), texture2D(rockMap, vec2(vPos.x + vPos.z, vPos.y * 1.5) / 7.0).rgb, uReady) * u_rock;
        float n = noise(vPos.xz * 0.9) - 0.5;
        float onTrail = 1.0 - smoothstep(4.0, 5.4, vTrail + n * 1.8);
        float steep = 1.0 - smoothstep(0.62, 0.8, vUp + (noise(vPos.xz / 5.0) - 0.5) * 0.25);
        vec3 col = mix(grass, rock, steep);
        col = mix(col, dirt * u_dirt, onTrail);
        // damp patches and packed streaks running down the trail break up the dirt
        float damp = onTrail * smoothstep(0.5, 0.85, noise(vPos.xz / 3.5));
        col *= 1.0 - 0.3 * damp;
        col *= 1.0 + 0.22 * onTrail * (noise(vec2(vPos.x * 3.0, vPos.z * 0.35)) - 0.5);
        float rut = onTrail * (1.0 - smoothstep(0.15, 0.6, abs(vTrail - 1.3 - noise(vPos.xz / 9.0)))); // wheel ruts
        col *= 1.0 - 0.25 * rut;
        // up close: loose stones that catch the light. Fades out before it shimmers.
        float near = uDetail * (1.0 - smoothstep(10.0, 28.0, length(vViewPosition)));
        vec2 tile = mod(vPos.xz, 64.0); // small numbers: the sine hash turns to dashes on big ones
        float stony = near * onTrail * smoothstep(0.35, 0.6, noise(tile / 1.7));
        float stone = stony * smoothstep(0.66, 0.86, noise(tile * 8.0));
        // lit on one side and shaded on the other. Painted, not bumped: screen derivatives turn pebbles this small into blocks
        float side = stony * (smoothstep(0.6, 0.9, noise(tile * 8.0 + 0.3)) - smoothstep(0.6, 0.9, noise(tile * 8.0 - 0.3)));
        col *= 1.0 + 0.55 * stone * (noise(tile * 3.0) - 0.25) + 0.45 * side;
        float bump = -0.025 * rut * near;
        // pale packed lips and shaded hollows so jumps read from a distance
        col *= 1.0 + onTrail * (vCrest > 0.0 ? 0.55 : 0.35) * vCrest;
        // ledge faces and gap walls show bare rock, so drops are unmistakable
        col = mix(col, rock * 0.8, onTrail * (1.0 - smoothstep(0.66, 0.8, vUp)));
        // dark, scuffed verge where the dirt meets the turf
        col *= 1.0 - 0.3 * (1.0 - smoothstep(0.0, 0.9, abs(vTrail + n * 1.8 - 4.9))) * (1.0 - steep);
        // drifts of snow on the flats, thin on the trail
        float snow = uSnow * smoothstep(0.42, 0.62, noise(vPos.xz / 9.0) + n * 0.3) * smoothstep(0.75, 0.92, vUp) * (1.0 - onTrail * 0.85);
        col = mix(col, vec3(0.8, 0.84, 0.92) * (0.9 + 0.1 * grass.g * 3.0), snow);
        // the floor of a gap jump lies in deep shade, so the hole reads from the air
        float pit = vPit * onTrail * (0.85 + 0.3 * n);
        col = mix(col, rock * 0.22, pit);
        // rain darkens everything and pools in the trail
        float puddle = uWet * onTrail * smoothstep(0.52, 0.66, noise(vPos.xz / 2.6)) * smoothstep(0.86, 0.95, vUp);
        col *= (1.0 - 0.3 * uWet) * (1.0 - 0.35 * puddle);
        if (puddle > 0.0) col += 0.2 * puddle * near * (ripple(tile * 3.0) + ripple(tile * 3.0 + 7.5));
        diffuseColor.rgb *= col;`)
      // damp patches catch the light
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n roughnessFactor = mix(roughnessFactor, 0.55, damp);\n roughnessFactor = mix(mix(roughnessFactor, 0.5, uWet), 0.04, puddle);')
      // each surface has its own relief: turf, packed dirt, rock; snow lies smooth
      .replace('#include <normal_fragment_maps>', `
        vec3 relief = mix(mix(texture2D(normalMap, vNormalMapUv).xyz, texture2D(rockNor, vec2(vPos.x + vPos.z, vPos.y * 1.5) / 7.0).xyz, steep),
          texture2D(dirtNor, vec2(vPos.x, -vPos.z) / 3.0).xyz, onTrail) * 2.0 - 1.0;
        relief.xy *= normalScale * (1.0 - 0.7 * snow) * (1.0 - puddle);
        normal = normalize(tbn * mix(vec3(0.0, 0.0, 1.0), relief, uReady));
        normal = bumped(-vViewPosition, normal, bump * (1.0 - snow) * (1.0 - puddle), faceDirection);`);
  };
  return mat;
}

// Index over the same vertices that keeps every fourth interior row and column (plus the skirt ring).
function everyFourth(segments) {
  const lines = [0];
  for (let i = 1; i < segments - 1; i += 4) lines.push(i);
  lines.push(segments - 1, segments);
  const index = [], row = segments + 1;
  for (let j = 0; j < lines.length - 1; j++) for (let i = 0; i < lines.length - 1; i++) {
    const a = lines[j] * row + lines[i], b = lines[j + 1] * row + lines[i];
    const c = lines[j + 1] * row + lines[i + 1], d = lines[j] * row + lines[i + 1];
    index.push(a, b, d, b, c, d); // same winding as PlaneGeometry
  }
  return new THREE.Uint16BufferAttribute(index, 1);
}

// Hide what the fog covers; swap distant trail chunks to the coarse index (physics only matters up close).
export function cullTerrain(terrain, eye) {
  for (const m of terrain.children) {
    const { center, radius } = m.geometry.boundingSphere;
    const d = center.distanceTo(eye) - radius;
    m.visible = d < 440;
    if (m.visible && m.userData.far) m.geometry.setIndex(d > 90 ? m.userData.far : m.userData.full);
  }
}

export function createTerrain(engine, trail, anisotropy) {
  const { x0, x1, z0, z1 } = trail.bounds;
  const group = new THREE.Group();
  const mat = groundMaterial(anisotropy, biomeOf(engine), engine.wet);
  const clamp = THREE.MathUtils.clamp;
  let farIndex;
  const hidden = underWall(engine);
  // how deep into a gap jump's ditch a point `s` metres down the course is (the boss gap is the long one)
  const gaps = (engine.features ?? []).filter((f) => f.type === 'gap');
  const inGap = (s) => gaps.reduce((most, f) => Math.max(most, clamp(Math.min(s - f.s - 0.5, f.s + (f.boss ? 19 : 10.5) - s) / 1.5, 0, 1)), 0);
  for (let cx = x0; cx < x1; cx += CHUNK) for (let cz = z0; cz < z1; cz += CHUNK) {
    let near = false;
    for (let z = cz; z <= cz + CHUNK; z += 8) {
      near ||= Math.abs(trail.centre(z) - (cx + CHUNK / 2)) < CHUNK / 2 + 14;
    }
    const cell = near ? FINE : COARSE;
    const cells = 4 * Math.ceil(CHUNK / cell / 4); // multiple of 4, for the distant index below
    // One extra ring of cells, folded down as a skirt to hide cracks between resolutions.
    const full = CHUNK + 2 * (CHUNK / cells);
    const geo = new THREE.PlaneGeometry(full, full, cells + 2, cells + 2).rotateX(-Math.PI / 2)
      .translate(cx + CHUNK / 2, 0, cz + CHUNK / 2);
    const p = geo.attributes.position, uv = geo.attributes.uv, n = geo.attributes.normal;
    const d = new Float32Array(p.count), crest = new Float32Array(p.count), pit = new Float32Array(p.count);
    for (let i = 0; i < p.count; i++) {
      const rx = p.getX(i), rz = p.getZ(i), e = 0.4;
      const x = clamp(rx, cx, cx + CHUNK), z = clamp(rz, cz, cz + CHUNK);
      const skirt = Math.abs(rx - x) + Math.abs(rz - z) > 0.01;
      p.setXYZ(i, x, engine.height(x, z) - (skirt ? 1.5 : hidden(x, z) ? 0.3 : 0), z);
      // Normals from the height function, so chunk edges have no seams.
      const nx = engine.height(x - e, z) - engine.height(x + e, z);
      const nz = engine.height(x, z - e) - engine.height(x, z + e);
      const len = Math.hypot(nx, 2 * e, nz);
      n.setXYZ(i, nx / len, (2 * e) / len, nz / len);
      d[i] = trail.distance(x, z);
      // Height above the average 3 m up and down the hill: + on jump lips, - in hollows.
      if (d[i] < REACH) {
        const c = engine.height(x, z) - (engine.height(x, z + 3) + engine.height(x, z - 3)) / 2;
        crest[i] = clamp(c * 2.2, -1, 1);
      }
      pit[i] = inGap(-z);
      uv.setXY(i, x / 4, -z / 4);
    }
    geo.setAttribute('aTrail', new THREE.BufferAttribute(d, 1));
    geo.setAttribute('aCrest', new THREE.BufferAttribute(crest, 1));
    geo.setAttribute('aPit', new THREE.BufferAttribute(pit, 1));
    geo.computeBoundingSphere();
    const mesh = new THREE.Mesh(geo, mat);
    mesh.userData.full = geo.index;
    mesh.userData.far = near ? (farIndex ||= everyFourth(cells + 2)) : null;
    mesh.receiveShadow = true;
    group.add(mesh);
  }
  group.userData.detail = mat.userData.detail;
  group.userData.time = mat.userData.time;
  return group;
}
