// Dresses engine.features: plank decks on wooden jumps and wall rides. The shape is already in
// engine.height(), so each deck is a surface draped just above it.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const TEX = import.meta.env.BASE_URL + 'assets/textures/';
const LIFT = 0.06;

// Areas of deck as {s0, s1, d0, d1} in course metres / metres right of the centre line.
function decks(engine) {
  const out = [];
  for (const f of engine.features ?? []) {
    if (f.type === 'wall') {
      const [d0, d1] = f.side > 0 ? [2.4, 6.8] : [-6.8, -2.4];
      out.push({ s0: f.s - 18.5, s1: f.s + 18.5, d0, d1, wall: f.side });
    } else if (f.wood) out.push({ s0: f.s - 8, s1: f.s + 0.25, d0: -4.2, d1: 4.2 });
  }
  return out;
}

// Is (x, z) on one of these decks, grown by that much along and across the course (shrunk if negative)?
const within = (engine, list, along, across) => (x, z) => {
  const s = -z, d = x - engine.trackPoint(s / engine.length)[0];
  return list.some((k) => s > k.s0 - along && s < k.s1 + along && d > k.d0 - across && d < k.d1 + across);
};
// where scenery keeps off
export const deckTest = (engine) => within(engine, decks(engine), 1, 0.6);
// Where the ground is well covered by a wall ride. Its curve is coarser than the planks and would show
// through them, so the terrain ducks there; a cell's margin keeps the dip out of sight.
export const underWall = (engine) => within(engine, decks(engine).filter((k) => k.wall), -0.75, -0.75);

export function createFeatures(engine, anisotropy) {
  const loader = new THREE.TextureLoader();
  const tex = (name, colour) => {
    const t = loader.load(`${TEX}${name}.webp`);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = anisotropy;
    if (colour) t.colorSpace = THREE.SRGBColorSpace;
    return t;
  };
  const wood = new THREE.MeshStandardMaterial({
    map: tex('plank_diff', true), normalMap: tex('plank_nor'), roughness: engine.wet ? 0.3 : 0.85,
    polygonOffset: true, polygonOffsetFactor: -2, side: THREE.DoubleSide,
  });
  // fresh-sawn timber: the weathered texture alone read as tarmac, most of all in the rain
  wood.color.setRGB(1.9, 1.45, 1).multiplyScalar(engine.wet ? 0.6 : 1);
  const timber = new THREE.MeshLambertMaterial({ color: 0x6b4a2c });
  const paint = new THREE.MeshLambertMaterial({ color: 0xf2b61c, polygonOffset: true, polygonOffsetFactor: -4 });
  const group = new THREE.Group();
  const centre = (s) => engine.trackPoint(s / engine.length)[0];
  const at = (s, d) => {
    const x = centre(s) + d;
    return new THREE.Vector3(x, engine.height(x, -s) + LIFT, -s);
  };
  // Pieces are collected and merged by material at the end: one draw call each instead of dozens.
  const pieces = new Map();
  const add = (geo, mat, cast) => {
    const m = new THREE.Mesh(geo, mat);
    m.castShadow = cast;
    if (!pieces.has(mat)) pieces.set(mat, []);
    pieces.get(mat).push(m);
    return m;
  };

  for (const k of decks(engine)) {
    const nu = Math.ceil((k.s1 - k.s0) / 0.4), nv = Math.ceil((k.d1 - k.d0) / 0.5);
    const geo = new THREE.PlaneGeometry(1, 1, nv, nu);
    const p = geo.attributes.position, uv = geo.attributes.uv;
    for (let j = 0; j <= nu; j++) for (let i = 0; i <= nv; i++) {
      const s = k.s0 + ((k.s1 - k.s0) * j) / nu, d = k.d0 + ((k.d1 - k.d0) * i) / nv;
      const n = j * (nv + 1) + i, v = at(s, d);
      p.setXYZ(n, v.x, v.y, v.z);
      uv.setXY(n, d / 3, s / 3); // boards run across the direction of travel
    }
    geo.computeVertexNormals();
    add(geo, wood, false);

    if (!k.wall) { // a painted line along the take-off edge, so the lip can be judged at speed
      const stripe = new THREE.PlaneGeometry(1, 1, 16, 1);
      const q = stripe.attributes.position;
      for (let n = 0; n < q.count; n++) {
        const v = at(k.s1 - (n < 17 ? 0.3 : 0.75), k.d0 + ((k.d1 - k.d0) * (n % 17)) / 16);
        q.setXYZ(n, v.x, v.y + 0.015, v.z);
      }
      stripe.computeVertexNormals();
      add(stripe, paint, false);
    }

    // Edge beams: both sides of a ramp, the top of a wall. Posts hold up the wall's top rail.
    const edges = k.wall ? [k.wall > 0 ? k.d1 : k.d0] : [k.d0, k.d1];
    for (const d of edges) {
      const pts = [];
      for (let s = k.s0; s <= k.s1 + 0.01; s += (k.s1 - k.s0) / 24) pts.push(at(s, d));
      add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 48, 0.11, 6), timber, true);
      if (!k.wall) continue;
      for (let s = k.s0 + 2; s < k.s1; s += 3.4) {
        const top = at(s, d + 0.25 * k.wall);
        const post = add(new THREE.CylinderGeometry(0.12, 0.14, 3, 7), timber, true);
        post.position.copy(top).y -= 1.1;
      }
    }
  }

  // A pair of orange flags marks the way into each shortcut.
  const pole = new THREE.CylinderGeometry(0.04, 0.05, 2, 6).translate(0, 1, 0);
  const pennant = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute([0, 2, 0, 0, 1.45, 0, 0.75, 1.72, 0], 3));
  pennant.computeVertexNormals();
  const orange = new THREE.MeshLambertMaterial({ color: 0xff6a1a, emissive: 0x7a2800, side: THREE.DoubleSide });
  for (const line of engine.lines ?? []) {
    let s = line.from; // first point where the shortcut has left the track
    while (s < line.to && Math.abs(line.x(s) - centre(s)) < engine.trackHalfWidth + 1) s += 1;
    for (const side of [-1, 1]) {
      const x = line.x(s) + side * (line.halfWidth + 0.3);
      for (const [geo, mat] of [[pole, timber], [pennant, orange]]) {
        const m = add(geo, mat, true);
        m.position.set(x, engine.height(x, -s), -s);
        if (mat === orange) m.scale.x = side; // flags point away from the gap
      }
    }
  }
  for (const [mat, list] of pieces) {
    const merged = new THREE.Mesh(mergeGeometries(list.map((m) => { m.updateMatrix(); return m.geometry.clone().applyMatrix4(m.matrix); })), mat);
    merged.receiveShadow = true;
    merged.castShadow = list[0].castShadow;
    group.add(merged);
  }
  return group;
}
