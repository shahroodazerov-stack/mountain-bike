// Bike, rider and helmet models (see public/assets/CREDITS.md), posed in code: the rider's
// skeleton is aimed limb by limb at the grips and pedals, and tumbles as a loose body in a crash.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const MODELS = import.meta.env.BASE_URL + 'assets/models/';
export const gltfLoader = () => new GLTFLoader().setMeshoptDecoder(MeshoptDecoder); // models are meshopt-packed

// Packed models store small integers. Baking transforms into those would clip, so widen them first.
export function unpack(geo) {
  for (const [name, a] of Object.entries(geo.attributes)) {
    if (a.array instanceof Float32Array && !a.isInterleavedBufferAttribute) continue;
    const plain = new Float32Array(a.count * a.itemSize);
    for (let i = 0; i < plain.length; i++) plain[i] = a.getComponent(Math.floor(i / a.itemSize), i % a.itemSize);
    geo.setAttribute(name, new THREE.BufferAttribute(plain, a.itemSize));
  }
  return geo;
}
const WHEEL = 0.351; // tyre radius
const AXLE = 0.55; // half wheelbase; bike forward is -Z
const HEAD = V(0, 0.819, -0.3471); // steering pivot
const STEER_AXIS = V(0, 0.946, 0.325);
const BB = V(0, 0.2886, 0.1053);
const CRANK_LEVEL = -0.442; // the model's cranks are tilted by this much

// How much each vertex follows a hand (x: the jersey shader darkens it into a glove) or a whole arm
// (y: all that is left of the body in the helmet view).
function glove({ geometry, skeleton, bindMatrix }) {
  const parts = [/Hand/, /(Left|Right)(Fore)?Arm|Hand/].map((re) => skeleton.bones.map((b) => re.test(b.name)));
  const { skinIndex: i, skinWeight: w, position } = geometry.attributes;
  const flag = Float32Array.from({ length: position.count * 2 }, (_, at) =>
    [0, 1, 2, 3].reduce((sum, k) => sum + (parts[at % 2][i.getComponent(at >> 1, k)] ? w.getComponent(at >> 1, k) : 0), 0));
  geometry.setAttribute('glove', new THREE.BufferAttribute(flag, 2));
  // And where each vertex sits down a leg, for the shorts, knee pads and socks: x counts thigh lengths
  // from the knee (negative above it), y is how much it is torso, hips or leg (shoes left out).
  const joint = (re) => V(0, 0, 0).setFromMatrixPosition(skeleton.boneInverses[skeleton.bones.findIndex((b) => re.test(b.name))].clone().invert());
  const legs = ['Left', 'Right'].map((side) => {
    const hip = joint(new RegExp(`${side}UpLeg`)), knee = joint(new RegExp(`${side}Leg_`)), ankle = joint(new RegExp(`${side}Foot`));
    return { knee, down: ankle.sub(hip).normalize(), thigh: hip.distanceTo(knee) };
  });
  const cloth = skeleton.bones.map((b) => /Hips|Leg|Spine/.test(b.name)), v = V(0, 0, 0);
  const leg = new Float32Array(position.count * 2);
  for (let n = 0; n < position.count; n++) {
    v.fromBufferAttribute(position, n).applyMatrix4(bindMatrix);
    const l = v.distanceToSquared(legs[0].knee) < v.distanceToSquared(legs[1].knee) ? legs[0] : legs[1];
    leg[n * 2] = v.sub(l.knee).dot(l.down) / l.thigh;
    for (let k = 0; k < 4; k++) if (cloth[i.getComponent(n, k)]) leg[n * 2 + 1] += w.getComponent(n, k);
  }
  geometry.setAttribute('leg', new THREE.BufferAttribute(leg, 2));
}

// Career colours, patched into the models' shaders so they can change live. w = 0 keeps the authored look.
// Jersey: the pale cloth in the shirt and sleeve areas of the rider's texture.
function paintJersey(material, colour, armsOnly, mud) {
  material.onBeforeCompile = (s) => {
    s.uniforms.uTint = colour;
    s.uniforms.uArmsOnly = armsOnly;
    s.uniforms.uMud = mud;
    s.vertexShader = 'attribute vec2 glove, leg;\nvarying vec2 vGlove, vLeg;\n' + s.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
      vGlove = glove;
      vLeg = leg;`);
    s.fragmentShader = `uniform vec4 uTint; uniform float uArmsOnly, uMud; varying vec2 vGlove, vLeg;
      float grain(vec2 p) { vec2 i = floor(p), f = fract(p); vec4 h = fract(sin(vec4(0.0, 1.0, 57.0, 58.0) + i.x + i.y * 57.0) * 43758.5453); f = f * f * (3.0 - 2.0 * f); return mix(mix(h.x, h.y, f.x), mix(h.z, h.w, f.x), f.y); }\n` + s.fragmentShader.replace('#include <map_fragment>', `#include <map_fragment>
      if (vGlove.y < uArmsOnly * 0.5) discard;
      float skin = step(0.15, diffuseColor.r) * step(diffuseColor.b * 1.6, diffuseColor.r) * step(diffuseColor.g, diffuseColor.r * 0.85);
      float hi = max(max(diffuseColor.r, diffuseColor.g), diffuseColor.b), lo = min(min(diffuseColor.r, diffuseColor.g), diffuseColor.b);
      if (vMapUv.y < 0.5 && vMapUv.y > (vMapUv.x < 0.52 ? 0.362 : 0.325) && lo > 0.1 && hi - lo < 0.3 * hi)
        diffuseColor.rgb = mix(diffuseColor.rgb, uTint.rgb * hi * 1.2, uTint.a);
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.02, 0.022, 0.026), smoothstep(0.4, 0.6, vGlove.x));
      // the model wears a crop top: tuck a jersey in over the bare middle and belt
      if (vLeg.y > 0.5 && vLeg.x < -1.18 && vLeg.x > -1.75 && (hi < 0.15 || skin > 0.5)) {
        diffuseColor.rgb = mix(vec3(0.55), uTint.rgb * 0.8, uTint.a);
        skin = 0.0;
      }
      // and plain black leggings: make them olive shorts, knee pads, and socks to match the jersey
      if (vLeg.y > 0.5 && vLeg.x >= -1.18 && hi < 0.15) {
        if (vLeg.x < -0.12) diffuseColor.rgb = vec3(0.075, 0.09, 0.055) + hi * 0.3;
        else if (vLeg.x < 0.3) diffuseColor.rgb = vec3(abs(vLeg.x - 0.09) > 0.17 ? 0.22 : 0.012);
        else if (vLeg.x > 0.62) diffuseColor.rgb = mix(vec3(0.55), uTint.rgb * 0.8, uTint.a);
      }
      // splashed with mud: more of it the further down a wet track
      float splat = grain(vMapUv * 110.0) * 0.6 + grain(vMapUv * 320.0) * 0.4, edge = 0.86 - uMud * 0.24;
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.13, 0.085, 0.05), (smoothstep(edge - 0.05, edge + 0.09, splat) * 0.85 + uMud * 0.12) * step(0.01, uMud) * (1.0 - 0.8 * skin));`);
  };
  material.customProgramCacheKey = () => 'jersey';
}
// Frame: the blue paint in the bike's vertex colours.
function paintFrame(material, colour) {
  material.onBeforeCompile = (s) => {
    s.uniforms.uTint = colour;
    s.fragmentShader = 'uniform vec4 uTint;\n' + s.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
      if (vColor.r < 0.15 && vColor.b > 0.1) diffuseColor.rgb = mix(diffuseColor.rgb, uTint.rgb * min(vColor.b * 3.0, 1.2), uTint.a);`);
  };
  material.customProgramCacheKey = () => 'frame';
}

function spokes() {
  const parts = [];
  for (let i = 0; i < 24; i++) {
    const a = (i / 24) * Math.PI * 2, side = i % 2 ? 0.028 : -0.028;
    const from = V(side, 0, 0), to = V(0, Math.cos(a) * 0.285, Math.sin(a) * 0.285), d = to.clone().sub(from);
    const g = new THREE.CylinderGeometry(0.0022, 0.0022, d.length(), 3, 1, true);
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), d.clone().normalize()));
    parts.push(g.translate(...from.add(to).multiplyScalar(0.5).toArray()));
  }
  const m = new THREE.Mesh(mergeGeometries(parts), new THREE.MeshStandardMaterial({ color: 0xb9bec4, metalness: 0.9, roughness: 0.35 }));
  return m;
}

// The frame's tubes as [z0, y0, z1, y1] in bike space; the last two are the stays.
const TUBES = [[-0.333, 0.783, -0.283, 0.911], [-0.283, 0.878, 0.206, 0.628], [-0.289, 0.85, 0.1, 0.289], [0.106, 0.3, 0.228, 0.683],
  [0.211, 0.622, 0.578, 0.339], [0.111, 0.283, 0.578, 0.344]];
// A copy of a frame geometry with the painted tubes drawn in towards their axes: the hardtail's thinner steel.
function slimmed(geo, matrix) {
  const out = geo.clone(), { position: pos, color } = out.attributes, back = matrix.clone().invert(), v = V(0, 0, 0);
  for (let i = 0; i < pos.count; i++) {
    if (color.getX(i) >= 0.15 || color.getZ(i) <= 0.1) continue; // paint only, as the shader picks it
    v.fromBufferAttribute(pos, i).applyMatrix4(matrix);
    let near = 0.06, at;
    TUBES.forEach(([z0, y0, z1, y1], tube) => {
      const dz = z1 - z0, dy = y1 - y0, t = THREE.MathUtils.clamp(((v.z - z0) * dz + (v.y - y0) * dy) / (dz * dz + dy * dy), 0, 1);
      const z = z0 + dz * t, y = y0 + dy * t, d = Math.hypot(v.z - z, v.y - y);
      if (d < near) { near = d; at = { z, y, main: tube < 4 }; }
    });
    if (!at) continue;
    v.set(at.main ? v.x * 0.6 : v.x, at.y + (v.y - at.y) * 0.6, at.z + (v.z - at.z) * 0.6).applyMatrix4(back);
    pos.setXYZ(i, v.x, v.y, v.z);
  }
  return out;
}

// What the downhill bike adds: a dual-crown fork (on the steering) and a coil shock (on the frame).
function bigForkAndShock(steer, body, dress) {
  const metal = (color, roughness = 0.35) => new THREE.MeshStandardMaterial({ color, metalness: 0.8, roughness });
  const black = metal(0x17181b, 0.5), gold = metal(0xc8962e), red = metal(0xc22a1e);
  const up = V(0, 1, 0);
  // parts are merged to one mesh per colour: each mesh is a draw call, again for its shadow and the ghost
  const parts = (group) => {
    const bins = new Map();
    const add = (geometry, material, at, turn) => {
      if (!bins.has(material)) bins.set(material, []);
      bins.get(material).push(geometry.applyQuaternion(turn ?? new THREE.Quaternion()).translate(at.x, at.y, at.z));
    };
    const rod = (from, to, radius, material) => {
      const d = to.clone().sub(from), length = d.length();
      add(new THREE.CylinderGeometry(radius, radius, length, 10), material, from.clone().addScaledVector(d, 0.5), new THREE.Quaternion().setFromUnitVectors(up, d.normalize()));
    };
    const done = () => {
      for (const [material, list] of bins) group.add(new THREE.Mesh(mergeGeometries(list), material));
      dress(group);
      return group;
    };
    return { add, rod, done };
  };
  const fork = parts(new THREE.Group()), shock = parts(new THREE.Group());
  const on = (x, y, z) => V(x, y, z).sub(HEAD); // fork parts live in the steering group
  for (const x of [-0.078, 0.078]) {
    fork.rod(on(x, 0.72, -0.366), on(x, 0.945, -0.285), 0.022, gold);
    fork.rod(on(x, 0.45, -0.432), on(x, 0.73, -0.363), 0.031, black);
  }
  for (const [y, z] of [[0.75, -0.358], [0.935, -0.289]]) fork.add(new THREE.BoxGeometry(0.22, 0.038, 0.07), black, on(0, y, z)); // crowns
  const top = V(0, 0.69, -0.02), low = V(0, 0.53, 0.14), along = low.clone().sub(top);
  const flat = new THREE.Quaternion().setFromUnitVectors(V(0, 0, 1), along.clone().normalize());
  shock.rod(top, low, 0.017, black);
  for (let i = 0; i < 6; i++) shock.add(new THREE.TorusGeometry(0.033, 0.008, 6, 14), red, top.clone().addScaledVector(along, 0.18 + i * 0.13), flat); // the coil
  shock.rod(low, V(0, 0.56, 0.19), 0.014, black); // to the seat tube
  const groups = [fork.done(), shock.done()];
  steer.add(groups[0]);
  body.add(groups[1]);
  return groups;
}

function buildBike(dress, look) {
  const bike = new THREE.Group(), body = new THREE.Group(), steer = new THREE.Group(), cranks = new THREE.Group();
  const wheelF = new THREE.Group(), wheelR = new THREE.Group();
  steer.position.copy(HEAD);
  cranks.position.copy(BB);
  wheelF.position.set(0, WHEEL, -AXLE).sub(HEAD);
  wheelR.position.set(0, WHEEL, AXLE);
  wheelF.add(spokes());
  wheelR.add(spokes());
  steer.add(wheelF);
  body.add(steer, cranks);
  bike.add(body, wheelR);
  dress(bike);
  const downhill = bigForkAndShock(steer, body, dress), tubes = []; // [mesh, full, slim]
  let kind = 'enduro';
  const setBike = (id) => {
    kind = id === 'downhill' || id === 'hardtail' ? id : 'enduro';
    for (const part of downhill) part.visible = kind === 'downhill';
    for (const wheel of [wheelF, wheelR]) wheel.scale.x = kind === 'downhill' ? 1.45 : 1; // fat tyres
    for (const [mesh, full, slim] of tubes) mesh.geometry = kind === 'hardtail' ? slim : full;
  };
  setBike(kind);
  gltfLoader().load(`${MODELS}bike.glb`, (gltf) => {
    gltf.scene.updateMatrixWorld(true);
    gltf.scene.getObjectByName('frame').traverse((m) => {
      if (!m.isMesh) return;
      m.geometry = unpack(m.geometry);
      tubes.push([m, m.geometry, slimmed(m.geometry, m.matrixWorld)]);
    });
    setBike(kind);
    const into = (name, parent, pivot) => {
      const node = gltf.scene.getObjectByName(name);
      node.position.sub(pivot);
      if (!name.startsWith('wheel')) node.traverse((m) => { if (m.isMesh) paintFrame(m.material, look.frame); });
      dress(node);
      parent.add(node);
    };
    into('frame', body, V(0, 0, 0));
    into('front', steer, HEAD);
    into('crank', cranks, BB);
    into('wheelF', wheelF, V(0, WHEEL, -AXLE));
    into('wheelR', wheelR, V(0, WHEEL, AXLE));
  });
  return { bike, body, steer, cranks, wheelF, wheelR, setBike, get kind() { return kind; } };
}

// Middle joint of a two-bone limb, bent toward `pole`.
function joint(out, root, end, a, b, pole) {
  const dir = end.clone().sub(root);
  const len = THREE.MathUtils.clamp(dir.length(), 0.05, a + b - 0.002);
  dir.normalize();
  const along = (a * a - b * b + len * len) / (2 * len);
  const off = pole.clone().addScaledVector(dir, -pole.dot(dir)).normalize();
  return out.copy(root).addScaledVector(dir, along).addScaledVector(off, Math.sqrt(Math.max(a * a - along * along, 0)));
}

// Rotate `bone` so that its child points at the world position `target`.
const qa = new THREE.Quaternion(), qb = new THREE.Quaternion(), va = V(0, 0, 0), vb = V(0, 0, 0), vc = V(0, 0, 0);
function aim(bone, child, target) {
  bone.updateWorldMatrix(false, false);
  vc.setFromMatrixPosition(bone.matrixWorld);
  child.updateWorldMatrix(false, false);
  va.setFromMatrixPosition(child.matrixWorld).sub(vc).normalize();
  vb.copy(target).sub(vc).normalize();
  qa.setFromUnitVectors(va, vb).multiply(bone.getWorldQuaternion(qb));
  bone.quaternion.copy(bone.parent.getWorldQuaternion(qb).invert().multiply(qa));
  bone.updateMatrixWorld(true);
}

function buildRider(dress, look) {
  const rider = new THREE.Group(); // same space as the bike
  let rig = null;
  const loader = gltfLoader();
  loader.load(`${MODELS}rider.glb`, (gltf) => {
    const model = gltf.scene;
    const bones = [];
    model.traverse((o) => {
      if (o.isBone) bones.push(o);
      if (o.isMesh) { o.frustumCulled = false; paintJersey(o.material, look.jersey, look.armsOnly, look.mud); }
      if (o.isSkinnedMesh) glove(o);
    });
    const bone = (re) => bones.find((b) => re.test(b.name));
    const side = (s) => ({
      arm: bone(new RegExp(`${s}Arm_`)), fore: bone(new RegExp(`${s}ForeArm`)), hand: bone(new RegExp(`${s}Hand_`)),
      finger: bone(new RegExp(`${s}HandIndex1`)), curl: bones.filter((b) => new RegExp(`${s}HandIndex[1-3]_`).test(b.name)), up: bone(new RegExp(`${s}UpLeg`)), leg: bone(new RegExp(`${s}Leg_`)),
      foot: bone(new RegExp(`${s}Foot`)), toe: bone(new RegExp(`${s}ToeBase`)),
    });
    const r = { hips: bone(/Hips_/), neck: bone(/Neck_/), head: bone(/Head_/), top: bone(/HeadTop/), sides: [side('Left'), side('Right')] };
    const at = (b) => b.getWorldPosition(V(0, 0, 0));
    model.rotation.y = Math.PI; // authored facing +Z
    model.updateMatrixWorld(true);
    model.scale.setScalar(1.7 / (at(r.top).y - at(r.sides[0].toe).y));
    model.updateMatrixWorld(true);
    const len = (a, b) => at(a).distanceTo(at(b));
    const s = r.sides[0];
    Object.assign(r, { upperArm: len(s.arm, s.fore), foreArm: len(s.fore, s.hand), thigh: len(s.up, s.leg), shin: len(s.leg, s.foot) });
    r.rest = bones.map((b) => [b, b.quaternion.clone(), b.position.clone()]);
    dress(model);
    rider.add(model);

    loader.load(`${MODELS}helmet.glb`, (h) => {
      const helmet = new THREE.Group(), inner = h.scene;
      const box = new THREE.Box3().setFromObject(inner), size = box.getSize(V(0, 0, 0));
      inner.position.sub(box.getCenter(V(0, 0, 0)));
      helmet.add(inner);
      helmet.scale.setScalar(0.36 / size.z);
      helmet.rotation.y = Math.PI;
      dress(helmet);
      for (const [b, q, p] of r.rest) { b.quaternion.copy(q); b.position.copy(p); }
      r.head.scale.setScalar(0.82); // tuck the hair inside the shell
      rider.updateWorldMatrix(true, true);
      helmet.position.copy(rider.worldToLocal(at(r.head))).add(V(0, 0.08, -0.025));
      rider.add(helmet);
      rider.updateMatrixWorld(true);
      r.head.attach(helmet);
    });
    rig = r;
  });

  const w = V(0, 0, 0), knee = V(0, 0, 0), end = V(0, 0, 0), root = V(0, 0, 0), pole = V(0, 0, 0);
  const world = (v) => rider.localToWorld(w.copy(v));
  const dir = (x, y, z) => pole.set(x, y, z).applyQuaternion(rider.quaternion);
  // hip/neck/hands/feet are positions in the rider's (= bike's) space
  function pose(hip, neck, hands, feet, headless) {
    if (!rig) return;
    const r = rig;
    for (const [b, q, p] of r.rest) { b.quaternion.copy(q); b.position.copy(p); }
    rider.updateWorldMatrix(true, true);
    r.hips.position.copy(r.hips.parent.worldToLocal(world(hip)));
    r.hips.updateMatrixWorld(true);
    aim(r.hips, r.neck, world(neck));
    aim(r.neck, r.top, world(va.copy(neck).add(vb.set(0, 0.3, -0.1)))); // eyes up the trail
    r.neck.scale.setScalar(headless ? 0.001 : 1); // helmet cam sits where the head is
    r.sides.forEach((s, i) => {
      const x = i ? 1 : -1;
      root.setFromMatrixPosition(s.arm.matrixWorld);
      end.copy(world(va.copy(hands[i]).add(vb.set(0, 0.035, 0.065)))); // the wrist sits behind the grip, the palm on it
      joint(knee, root, end, r.upperArm, r.foreArm, dir(x, -0.25, 0.55));
      aim(s.arm, s.fore, knee);
      aim(s.fore, s.hand, end);
      aim(s.hand, s.finger, end.add(dir(-x * 0.03, -0.03, -0.08)));
      for (const f of s.curl) f.rotateX(0.8); // close the fist round the bar
      root.setFromMatrixPosition(s.up.matrixWorld);
      end.copy(world(feet[i]));
      joint(knee, root, end, r.thigh, r.shin, dir(x * 0.3, 0.25, -1));
      aim(s.up, s.leg, knee);
      aim(s.leg, s.foot, end);
      aim(s.foot, s.toe, end.add(dir(x * 0.01, -0.06, -0.14)));
    });
  }
  return { rider, pose };
}

// `ghost`: a material that replaces every surface, for the translucent best-run rider.
export function createBike(engine, ghost) {
  const look = { jersey: { value: new THREE.Vector4(0, 0, 0, 0) }, frame: { value: new THREE.Vector4(0, 0, 0, 0) }, armsOnly: { value: 0 }, mud: { value: 0 } };
  const dress = (o) => o.traverse((m) => {
    if (!m.isMesh) return;
    if (ghost) m.material = ghost;
    else m.castShadow = true;
  });
  const object = new THREE.Group(); // world space
  const root = new THREE.Group(); // the bike: follows the engine's pos + quat
  const b = buildBike(dress, look), r = buildRider(dress, look);
  const lean = new THREE.Group(); // tabletops and crashes
  lean.add(b.bike);
  root.add(lean);
  object.add(root, r.rider);

  const hip = V(0, 1.08, 0.2), neck = V(0, 1.45, -0.1);
  const hands = [V(0, 0, 0), V(0, 0, 0)], feet = [V(0, 0, 0), V(0, 0, 0)];
  const ease = { pop: 0, rock: 0, whip: 0, table: 0, nofoot: 0, nohand: 0, superman: 0, xup: 0, stop: 0, crouch: 0, squash: 0, squashV: 0, steer: 0, crash: 0, manual: 0, tuck: 0, foot: 0, cheer: 0, travelF: 0, travelR: 0 };
  const rag = { pos: V(0, 0, 0), vel: V(0, 0, 0), axis: V(1, 0, 0), angle: 0, spin: 0, start: new THREE.Quaternion() };
  const focus = V(0, 0, 0), tmp = V(0, 0, 0), RAG_HIP = V(0, 1.08, 0.2);
  let pedal = 0, wasAir = false, airFor = 0, t = 0, firstPerson = false;
  const BARS = V(0, 1, -0.3), kick = V(0, 0, 0); // whips and tabletops turn the bike about the bars
  const hit = { at: V(0, 0, 0), speed: 0 }; // the thrown rider's last bounce

  // How far a wheel must move (metres, + up) to sit on the ground under it.
  const travel = (z) => {
    tmp.set(0, WHEEL, z).applyQuaternion(root.quaternion).add(root.position);
    const more = b.kind === 'downhill' ? 1.5 : 1; // longer travel
    return THREE.MathUtils.clamp(engine.height(tmp.x, tmp.z) - (tmp.y - WHEEL), -0.07 * more, 0.1 * more);
  };

  function ragdoll(dt, s, fresh) {
    if (fresh) {
      rag.vel.fromArray(s.crashVel ?? s.vel).multiplyScalar(0.6);
      rag.down = false;
      rag.vel.y = Math.max(rag.vel.y, 0) + 3.5;
      rag.start.copy(root.quaternion);
      rag.pos.copy(RAG_HIP).applyQuaternion(rag.start).add(root.position);
      rag.axis.set(-1, 0, (Math.random() - 0.5) * 0.8).normalize().applyQuaternion(rag.start);
      rag.angle = 0;
      rag.spin = 4 + Math.min(rag.vel.length() * 0.35, 5);
      rag.sprawl = Array.from({ length: 4 }, () => V(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5)); // no two falls end alike
    }
    rag.vel.y -= 9.8 * dt;
    rag.pos.addScaledVector(rag.vel, dt);
    const floor = engine.height(rag.pos.x, rag.pos.z) + 0.22;
    // once down, stay down: on a steep course the body would otherwise skip off the slope again and again
    if (rag.pos.y <= floor || (rag.down && rag.vel.y < 1 && rag.pos.y - floor < 0.7)) {
      rag.down = true;
      rag.pos.y = floor;
      if (rag.vel.y < -2) { hit.at.copy(rag.pos).y -= 0.2; hit.speed = -rag.vel.y; }
      rag.vel.y = Math.abs(rag.vel.y) > 2 ? -rag.vel.y * 0.25 : 0;
      const drag = Math.exp(-3.5 * dt);
      rag.vel.x *= drag;
      rag.vel.z *= drag;
      // settle flat, face up or down, whichever is nearer
      const flat = Math.round((rag.angle - Math.PI / 2) / Math.PI) * Math.PI + Math.PI / 2;
      rag.angle += (flat - rag.angle) * (1 - Math.exp(-7 * dt));
      rag.spin *= Math.exp(-8 * dt);
    }
    rag.angle += rag.spin * dt;
    r.rider.quaternion.setFromAxisAngle(rag.axis, rag.angle).multiply(rag.start);
    r.rider.position.copy(rag.pos).sub(tmp.copy(RAG_HIP).applyQuaternion(r.rider.quaternion));
    // limbs flail, then go slack as the body slows
    const wild = Math.min(rag.vel.length() / 6, 1);
    hip.set(0, 1.08, 0.2);
    neck.set(Math.sin(t * 7) * 0.08 * wild, 1.55, 0.12);
    [-1, 1].forEach((side, i) => {
      hands[i].set(side * (0.55 + Math.sin(t * 11 + i * 2) * 0.15 * wild), 1.35 + Math.sin(t * 9 + i * 3) * 0.45 * wild, 0.05 + Math.cos(t * 8 + i) * 0.3 * wild).addScaledVector(rag.sprawl[i], 0.6);
      feet[i].set(side * 0.24, 0.35 + Math.max(0, Math.sin(t * 10 + i * 3.1)) * 0.35 * wild, 0.2 + Math.sin(t * 9 + i * 3.1) * 0.35 * wild).addScaledVector(rag.sprawl[i + 2], 0.35);
    });
    r.pose(hip, neck, hands, feet);
  }

  return {
    object,
    hit, // read and zeroed by the renderer
    focus, // what the camera should watch: the bike, or the rider mid-crash
    setHelmetCam(on) { firstPerson = on; look.armsOnly.value = on ? 1 : 0; },
    setBike: b.setBike, // 'enduro' | 'downhill' | 'hardtail'
    setLook(colours) { // {jersey, frame} as hex; leave one out for the authored colour
      for (const key of ['jersey', 'frame']) {
        const c = colours?.[key] == null ? null : new THREE.Color(colours[key]);
        look[key].value.set(c?.r ?? 0, c?.g ?? 0, c?.b ?? 0, c ? 1 : 0);
      }
    },
    update(dt, s) {
      t += dt;
      look.mud.value = engine.wet ? Math.min(s.progress ?? 0, 1) : 0;
      root.position.fromArray(s.pos);
      root.quaternion.fromArray(s.quat);
      const k = 1 - Math.exp(-10 * dt);
      const to = (name, v) => { ease[name] += (v - ease[name]) * k; };
      to('whip', s.airborne ? s.whip || 0 : 0); // -1..1, + kicks the tail to the rider's right
      to('table', s.grab === 'Tabletop' ? 1 : 0);
      to('nofoot', s.grab === 'No-Footer' ? 1 : 0);
      to('nohand', s.grab === 'No-Hander' ? 1 : 0);
      to('superman', s.grab === 'Superman' ? 1 : 0);
      to('xup', s.grab === 'X-up' ? 1 : 0);
      to('crouch', Math.max(s.charge || 0, s.airborne ? 0.35 : 0));
      to('steer', s.steer || 0);
      to('manual', s.manual > 0 && !s.airborne ? 1 : 0);
      to('tuck', !s.airborne && s.lean > 0 ? s.lean : 0);
      // a drift puts the inside foot out: -1 left, +1 right
      to('foot', !s.airborne && Math.abs(s.slip ?? 0) > 0.16 ? Math.sign(s.steer || 0) : 0);
      to('cheer', s.finished ? 1 : 0);
      to('stop', !s.airborne && !s.crashed && s.speed < 0.5 ? 1 : 0); // on the start line: off the saddle, left foot down
      const fresh = s.crashed && !ease.crash;
      ease.crash = s.crashed ? ease.crash + dt : 0;

      // landing spring
      if (s.airborne) airFor += dt;
      else if (wasAir) { ease.squashV = Math.min(airFor, 1.2) * 1.6; airFor = 0; }
      wasAir = s.airborne;
      const h = Math.min(dt, 1 / 30);
      ease.squashV += (-ease.squash * 160 - ease.squashV * 16) * h;
      ease.squash = THREE.MathUtils.clamp(ease.squash + ease.squashV * h, -0.03, 0.18); // long air folds the rider up

      // stand tall off the lip on the way up, gather the legs again on the way down
      to('pop', s.airborne ? THREE.MathUtils.clamp((s.vel[1] ?? 0) / 4, -0.4, 1) : 0);
      const pedalling = !s.airborne && s.speed > 0.5 && s.speed < 8;
      to('rock', pedalling ? 1 : 0); // the bike swings under a rider stamping on the pedals

      // suspension: each wheel follows the bumps, the body drops on landings
      const grounded = !s.airborne && !s.crashed;
      ease.travelF += ((grounded && !ease.manual ? travel(-AXLE) : -0.04) - ease.travelF) * (1 - Math.exp(-30 * dt));
      ease.travelR += ((grounded ? travel(AXLE) : -0.03) - ease.travelR) * (1 - Math.exp(-30 * dt));
      b.body.position.y = -ease.squash * 0.7;
      b.wheelF.position.y = WHEEL - HEAD.y + ease.travelF + ease.squash * 0.7;
      b.wheelR.position.y = WHEEL + ease.travelR;

      for (const w of [b.wheelF, b.wheelR]) w.rotation.x -= (s.speed * dt) / WHEEL;
      if (pedalling) pedal += dt * 6;
      else pedal += (Math.round(pedal / Math.PI) * Math.PI - pedal) * k; // level cranks to coast
      b.cranks.rotation.x = CRANK_LEVEL - pedal;
      b.steer.quaternion.setFromAxisAngle(STEER_AXIS, -ease.steer * (s.airborne ? 0.5 : 0.22) + ease.xup * 2.7); // X-up: bars well past 90 degrees, arms crossed
      const down = Math.min(ease.crash * 4, 1);
      // whip: tail swings out and the wheels kick up to the same side
      lean.rotation.set(0, ease.whip * 0.95, ease.table * 1.1 + ease.whip * 0.75 + down * 1.45);
      lean.position.copy(BARS).sub(kick.copy(BARS).applyEuler(lean.rotation)).multiplyScalar(Math.min(Math.abs(ease.whip) + ease.table, 1)); // tabletops too, or the bars leave the hands
      lean.position.y += down * 0.14;
      lean.rotation.z += Math.sin(pedal) * 0.09 * ease.rock + ease.stop * 0.08; // tipped onto the planted foot
      focus.copy(root.position);

      if (s.crashed) {
        ragdoll(Math.min(dt, 1 / 30), s, fresh);
        focus.copy(rag.pos).y -= 0.6;
        return;
      }
      r.rider.position.copy(root.position);
      r.rider.quaternion.copy(root.quaternion);

      const low = ease.crouch * 0.2 + ease.squash - ease.pop * 0.1; // deep preload, legs out on the pop
      // Body english: hips swing out, shoulders dip into the turn; back off the rear in a manual.
      const sway = s.airborne ? 0 : ease.steer;
      const bob = Math.sin(pedal * 2) * 0.03 * ease.rock;
      hip.set(ease.table * 0.22 - sway * 0.07 - Math.sin(pedal) * 0.03 * ease.rock, 1.08 - low + bob - ease.manual * 0.08 - ease.tuck * 0.06, 0.2 + ease.crouch * 0.09 + ease.manual * 0.2 + ease.tuck * 0.06 - ease.pop * 0.07);
      neck.set(ease.table * 0.05 + sway * 0.06, 1.45 - low * 1.2 + bob + ease.nohand * 0.12 - ease.tuck * 0.17 + ease.cheer * 0.1, -0.1 + ease.nohand * 0.14 + ease.manual * 0.14 - ease.tuck * 0.1 + ease.cheer * 0.1);
      // Superman: the body stretches out flat above the saddle. X-up: shoulders forward over the twisted bars.
      hip.lerp(tmp.set(0, 1.3, 0.45), ease.superman);
      neck.lerp(tmp.set(0, 1.34, -0.04), ease.superman).z -= ease.xup * 0.08;
      hip.x -= ease.stop * 0.13;
      hip.y -= ease.stop * 0.09;
      hip.z -= ease.stop * 0.14;
      neck.x -= ease.stop * 0.07;
      neck.y += ease.stop * 0.05;
      root.updateMatrixWorld(true);
      r.rider.updateMatrixWorld(true);
      [-1, 1].forEach((side, i) => {
        // grips and pedals are read from the bike, so steering and tabletops carry the limbs
        b.steer.localToWorld(hands[i].set(side * 0.33, 1.02, -0.3).sub(HEAD));
        r.rider.worldToLocal(hands[i]);
        hands[i].lerp(tmp.set(side * 0.8, 1.55, -0.05), ease.nohand);
        if (side > 0) hands[i].lerp(tmp.set(0.4, 2.05, 0), ease.cheer); // fist up over the line
        const a = -CRANK_LEVEL;
        b.cranks.localToWorld(feet[i].set(side * 0.12, Math.sin(a) * side * 0.165, Math.cos(a) * -side * 0.165));
        r.rider.worldToLocal(feet[i]).y += 0.095;
        feet[i].z += 0.07; // the ball of the foot, not the ankle, over the axle
        feet[i].lerp(tmp.set(side * 0.55, 0.75, 0.15), ease.nofoot);
        feet[i].lerp(tmp.set(side * 0.14, 1.34, 1.3), ease.superman); // legs thrown out behind
        feet[i].lerp(tmp.set(side * 0.46, 0.14, -0.2), Math.max(ease.foot * side, 0));
        if (side < 0) feet[i].lerp(tmp.set(-0.36, 0.1, 0.02), ease.stop);
      });
      r.pose(hip, neck, hands, feet, firstPerson);
    },
  };
}
