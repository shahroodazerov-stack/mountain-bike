import * as THREE from 'three';

const ASSETS = import.meta.env.BASE_URL + 'assets/';
const CELL = 1.5; // metres per vertex
const CHUNK = 64; // cells per chunk side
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
  const distance = (x, z) => {
    const ci = Math.floor(x / REACH), cj = Math.floor(z / REACH);
    let best = REACH * REACH;
    for (let i = ci - 1; i <= ci + 1; i++) for (let j = cj - 1; j <= cj + 1; j++) {
      for (const [px, pz] of grid.get(key(i, j)) ?? []) best = Math.min(best, (x - px) ** 2 + (z - pz) ** 2);
    }
    return Math.sqrt(best);
  };
  const xs = pts.map((p) => p[0]), zs = pts.map((p) => p[2]);
  return {
    pts, distance,
    bounds: {
      x0: Math.min(...xs) - MARGIN, x1: Math.max(...xs) + MARGIN,
      z0: Math.min(...zs) - MARGIN, z1: Math.max(...zs) + MARGIN,
    },
  };
}

function groundMaterial(anisotropy) {
  const loader = new THREE.TextureLoader();
  const tex = (name, colour) => {
    const t = loader.load(`${ASSETS}textures/${name}.jpg`);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = anisotropy;
    if (colour) t.colorSpace = THREE.SRGBColorSpace;
    return t;
  };
  const mat = new THREE.MeshStandardMaterial({
    map: tex('ground_diff', true), normalMap: tex('ground_nor'), roughness: 0.95,
  });
  const uniforms = { dirtMap: { value: tex('dirt_diff', true) }, rockMap: { value: tex('rock_diff', true) } };
  mat.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, uniforms);
    s.vertexShader = s.vertexShader
      .replace('#include <common>', `#include <common>
        attribute float aTrail; varying float vTrail; varying float vUp; varying vec3 vPos;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vTrail = aTrail; vUp = normal.y; vPos = position;`);
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>
        uniform sampler2D dirtMap; uniform sampler2D rockMap;
        varying float vTrail; varying float vUp; varying vec3 vPos;
        float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        float noise(vec2 p) {
          vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
          return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + 1.0), f.x), f.y);
        }`)
      .replace('#include <map_fragment>', `
        vec3 grass = texture2D(map, vPos.xz / 4.0).rgb * mix(vec3(0.65, 0.9, 0.5), vec3(1.15, 1.05, 0.8), noise(vPos.xz / 17.0));
        vec3 dirt = texture2D(dirtMap, vPos.xz / 3.0).rgb;
        vec3 rock = texture2D(rockMap, vec2(vPos.x + vPos.z, vPos.y * 1.5) / 7.0).rgb;
        float n = noise(vPos.xz * 0.9) - 0.5;
        float onTrail = 1.0 - smoothstep(1.8, 3.2, vTrail + n * 1.4);
        float steep = 1.0 - smoothstep(0.62, 0.8, vUp + (noise(vPos.xz / 5.0) - 0.5) * 0.25);
        vec3 col = mix(grass, rock, steep);
        col = mix(col, dirt * 1.1, onTrail);
        col *= 1.0 - 0.25 * onTrail * (1.0 - smoothstep(0.15, 0.6, abs(vTrail - 0.8))); // wheel ruts
        diffuseColor.rgb *= col;`);
  };
  return mat;
}

export function createTerrain(engine, trail, anisotropy) {
  const { x0, x1, z0, z1 } = trail.bounds;
  const group = new THREE.Group();
  const mat = groundMaterial(anisotropy);
  const size = CELL * CHUNK;
  for (let cx = x0; cx < x1; cx += size) for (let cz = z0; cz < z1; cz += size) {
    const geo = new THREE.PlaneGeometry(size, size, CHUNK, CHUNK).rotateX(-Math.PI / 2)
      .translate(cx + size / 2, 0, cz + size / 2);
    const p = geo.attributes.position, uv = geo.attributes.uv;
    const d = new Float32Array(p.count), n = geo.attributes.normal;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), z = p.getZ(i), e = CELL / 2;
      p.setY(i, engine.height(x, z));
      // Normals from the height function, so chunk edges have no seams.
      const nx = engine.height(x - e, z) - engine.height(x + e, z);
      const nz = engine.height(x, z - e) - engine.height(x, z + e);
      const len = Math.hypot(nx, CELL, nz);
      n.setXYZ(i, nx / len, CELL / len, nz / len);
      d[i] = trail.distance(x, z);
      uv.setXY(i, x / 4, -z / 4);
    }
    geo.setAttribute('aTrail', new THREE.BufferAttribute(d, 1));
    geo.computeBoundingSphere();
    const mesh = new THREE.Mesh(geo, mat);
    mesh.receiveShadow = true;
    group.add(mesh);
  }
  return group;
}
