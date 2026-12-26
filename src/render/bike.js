import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const UP = V(0, 1, 0);
const WHEEL = 0.36; // tyre radius; axles sit at z = ±0.55 (bike forward is -Z)

const mat = (color, roughness = 0.6, metalness = 0) => new THREE.MeshStandardMaterial({ color, roughness, metalness });
const M = {
  frame: mat(0xe8481c, 0.3, 0.5), black: mat(0x131316, 0.55), rubber: mat(0x0c0c0d, 0.95),
  metal: mat(0xb9bec4, 0.3, 0.9), gold: mat(0xc99a3b, 0.25, 0.9), jersey: mat(0x1677a8, 0.8),
  stripe: mat(0xf2c230, 0.7), pants: mat(0x23262e, 0.85), skin: mat(0xb98263, 0.7),
  visor: mat(0x20323f, 0.08, 0.8), shell: mat(0xf4f4f0, 0.25, 0.1),
};

function add(parent, geometry, material, x = 0, y = 0, z = 0) {
  const m = new THREE.Mesh(geometry, material);
  m.position.set(x, y, z);
  m.castShadow = true;
  parent.add(m);
  return m;
}

// A cylinder that can be re-stretched between two points each frame.
const unit = new THREE.CylinderGeometry(1, 1, 1, 10, 1);
const ball = new THREE.SphereGeometry(1, 12, 10);
const d = new THREE.Vector3();
function span(mesh, a, b, r0) {
  d.subVectors(b, a);
  const len = d.length();
  mesh.position.addVectors(a, b).multiplyScalar(0.5);
  mesh.quaternion.setFromUnitVectors(UP, d.divideScalar(len || 1));
  mesh.scale.set(r0, len, r0);
}
function tube(parent, a, b, r, material) {
  const m = add(parent, unit, material);
  span(m, a, b, r);
  return m;
}

function wheel(parent, z) {
  const g = new THREE.Group();
  g.position.set(0, WHEEL, z);
  parent.add(g);
  add(g, new THREE.TorusGeometry(WHEEL - 0.045, 0.045, 10, 40).rotateY(Math.PI / 2), M.rubber);
  add(g, new THREE.TorusGeometry(WHEEL - 0.095, 0.016, 6, 40).rotateY(Math.PI / 2), M.black);
  // tread knobs, so the spin reads
  const knob = new THREE.BoxGeometry(0.075, 0.018, 0.028);
  for (let i = 0; i < 30; i++) {
    const a = (i / 30) * Math.PI * 2;
    add(g, knob, M.rubber, 0, Math.cos(a) * WHEEL, Math.sin(a) * WHEEL).rotation.x = a;
  }
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    tube(g, V((i % 2 ? 1 : -1) * 0.035, 0, 0), V(0, Math.cos(a) * (WHEEL - 0.1), Math.sin(a) * (WHEEL - 0.1)), 0.0035, M.metal);
  }
  add(g, new THREE.CylinderGeometry(0.028, 0.028, 0.12, 12).rotateZ(Math.PI / 2), M.gold);
  add(g, new THREE.RingGeometry(0.05, 0.11, 24).rotateY(-Math.PI / 2), M.metal, -0.05).material.side = THREE.DoubleSide;
  return g;
}

function buildBike() {
  const bike = new THREE.Group();
  const bb = V(0, 0.36, 0.08), headTop = V(0, 0.99, -0.29), headLow = V(0, 0.8, -0.36);
  const seatTop = V(0, 0.8, 0.22), rear = V(0, WHEEL, 0.55);
  tube(bike, headTop, headLow, 0.038, M.frame);
  tube(bike, headLow, bb, 0.042, M.frame);
  tube(bike, V(0, 0.9, -0.32), V(0, 0.72, 0.19), 0.028, M.frame);
  tube(bike, bb, seatTop, 0.028, M.frame);
  for (const x of [-0.055, 0.055]) {
    tube(bike, V(x, bb.y, bb.z), V(x, rear.y, rear.z), 0.018, M.black);
    tube(bike, V(x, rear.y, rear.z), V(x, 0.68, 0.17), 0.016, M.black);
  }
  tube(bike, V(0, 0.46, -0.04), V(0, 0.67, 0.14), 0.032, M.gold); // rear shock
  tube(bike, seatTop, V(0, 0.86, 0.26), 0.016, M.metal);
  add(bike, new THREE.BoxGeometry(0.11, 0.045, 0.27), M.black, 0, 0.88, 0.29);
  const wheels = [wheel(bike, 0.55)];

  // Front end turns about the head tube.
  const steer = new THREE.Group();
  const pivot = headLow.clone();
  steer.position.copy(pivot);
  const front = new THREE.Group();
  front.position.copy(pivot).negate();
  steer.add(front);
  bike.add(steer);
  for (const x of [-0.075, 0.075]) {
    const crown = V(x, 0.77, -0.37), axle = V(x, WHEEL, -0.55), mid = crown.clone().lerp(axle, 0.5);
    tube(front, crown, mid, 0.022, M.gold);
    tube(front, mid, axle, 0.031, M.black);
    tube(front, crown, V(x, 1.03, -0.27), 0.022, M.gold);
  }
  add(front, new THREE.BoxGeometry(0.2, 0.035, 0.07), M.black, 0, 0.77, -0.37);
  add(front, new THREE.BoxGeometry(0.2, 0.035, 0.07), M.black, 0, 1.03, -0.28);
  tube(front, V(-0.39, 1.08, -0.25), V(0.39, 1.08, -0.25), 0.014, M.black);
  for (const x of [-0.34, 0.34]) tube(front, V(x - 0.055, 1.08, -0.25), V(x + 0.055, 1.08, -0.25), 0.022, M.rubber);
  add(front, new THREE.BoxGeometry(0.16, 0.13, 0.012), M.shell, 0, 0.99, -0.36); // number plate
  wheels.push(wheel(front, -0.55));

  const cranks = new THREE.Group();
  cranks.position.copy(bb);
  bike.add(cranks);
  add(cranks, new THREE.TorusGeometry(0.095, 0.012, 6, 30).rotateY(Math.PI / 2), M.black, 0.065);
  const pedals = [-1, 1].map((side) => {
    tube(cranks, V(side * 0.08, 0, 0), V(side * 0.1, 0, side * 0.17), 0.016, M.metal);
    return add(cranks, new THREE.BoxGeometry(0.1, 0.025, 0.09), M.black, side * 0.14, 0, side * 0.17);
  });
  return { bike, steer, wheels, cranks, pedals };
}

// Middle joint of a two-bone limb, bent toward `pole`.
function joint(out, root, end, a, b, pole) {
  const dir = end.clone().sub(root);
  const len = THREE.MathUtils.clamp(dir.length(), 0.05, a + b - 0.001);
  dir.normalize();
  const along = (a * a - b * b + len * len) / (2 * len);
  const off = pole.clone().addScaledVector(dir, -pole.dot(dir)).normalize();
  return out.copy(root).addScaledVector(dir, along).addScaledVector(off, Math.sqrt(Math.max(a * a - along * along, 0)));
}

function numberPlate() {
  const c = document.createElement('canvas');
  c.width = 128; c.height = 96;
  const g = c.getContext('2d');
  g.fillStyle = '#f4f4f0'; g.fillRect(0, 0, 128, 96);
  g.fillStyle = '#111'; g.font = '900 68px system-ui, sans-serif';
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText('27', 64, 52);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function buildRider() {
  const rider = new THREE.Group();
  const part = (material, geometry = unit) => add(rider, geometry, material);
  const sphere = (material, r) => { const m = part(material, ball); m.scale.setScalar(r); return m; };
  const limb = (upper, lower, r1, r2) => ({
    upper: part(upper), lower: part(lower), mid: sphere(upper, r1), root: sphere(upper, r1 * 1.15), r1, r2,
    end: new THREE.Vector3(), elbow: new THREE.Vector3(),
  });
  const torso = part(M.jersey, new THREE.CapsuleGeometry(0.16, 0.3, 6, 14));
  const pack = part(M.stripe, new THREE.CapsuleGeometry(0.09, 0.2, 4, 10));
  const hips = sphere(M.pants, 0.135);
  const plate = part(new THREE.MeshStandardMaterial({ map: numberPlate(), roughness: 0.8 }), new THREE.PlaneGeometry(0.2, 0.15));
  const pads = [0, 1, 2, 3].map(() => sphere(M.black, 0.07)); // knees, then elbows
  const arms = [limb(M.jersey, M.skin, 0.062, 0.042), limb(M.jersey, M.skin, 0.062, 0.042)];
  const legs = [limb(M.pants, M.pants, 0.082, 0.056), limb(M.pants, M.pants, 0.082, 0.056)];
  const gloves = [sphere(M.black, 0.048), sphere(M.black, 0.048)];
  const shoes = [0, 1].map(() => part(M.black, new THREE.BoxGeometry(0.11, 0.08, 0.24)));

  const head = new THREE.Group();
  rider.add(head);
  add(head, new THREE.SphereGeometry(0.15, 20, 16), M.shell).scale.set(1, 0.98, 1.12);
  add(head, new THREE.TorusGeometry(0.149, 0.017, 6, 30).rotateY(Math.PI / 2), M.frame);
  add(head, new THREE.BoxGeometry(0.2, 0.018, 0.13), M.black, 0, 0.095, -0.17).rotation.x = -0.15; // peak
  add(head, new THREE.BoxGeometry(0.21, 0.075, 0.05), M.visor, 0, 0.01, -0.155); // goggles
  add(head, new THREE.BoxGeometry(0.17, 0.06, 0.09), M.shell, 0, -0.095, -0.12); // chin guard

  const hipP = V(0, 1.07, 0.2), shoulderP = V(0, 1.44, -0.06), tmp = new THREE.Vector3();
  const place = (l, root, end, a, b, pole) => {
    joint(l.elbow, root, end, a, b, pole);
    span(l.upper, root, l.elbow, l.r1);
    span(l.lower, l.elbow, end, l.r2);
    l.mid.position.copy(l.elbow);
    l.root.position.copy(root);
  };

  // hands/feet are targets in the rider's (= bike's) space
  function pose(hip, shoulder, hands, feet) {
    hipP.copy(hip);
    shoulderP.copy(shoulder);
    hips.position.copy(hipP);
    span(torso, hipP, shoulderP, 1);
    torso.scale.set(1.08, hipP.distanceTo(shoulderP) / 0.5, 0.82);
    torso.position.lerpVectors(hipP, shoulderP, 0.56);
    pack.position.copy(torso.position).add(tmp.set(0, 0.07, 0.11));
    pack.quaternion.copy(torso.quaternion);
    // race number on the pack
    plate.quaternion.copy(torso.quaternion);
    plate.position.set(0, 0, 0.096).applyQuaternion(torso.quaternion).add(pack.position);
    head.position.copy(shoulderP).add(tmp.set(0, 0.21, -0.11));
    [-1, 1].forEach((side, i) => {
      place(arms[i], tmp.clone().copy(shoulderP).add(V(side * 0.19, -0.03, 0)), hands[i], 0.3, 0.3, V(side, -0.3, 0.5));
      gloves[i].position.copy(hands[i]);
      place(legs[i], tmp.clone().copy(hipP).add(V(side * 0.11, -0.03, 0)), feet[i], 0.43, 0.43, V(side * 0.25, 0.2, -1));
      shoes[i].position.copy(feet[i]).add(tmp.set(0, -0.01, -0.03));
      pads[i].position.copy(legs[i].elbow).z -= 0.025;
      pads[i + 2].position.copy(arms[i].elbow);
      pads[i + 2].scale.setScalar(0.052);
    });
  }
  return { rider, pose };
}

// One draw call per material per moving group instead of one per part (each is drawn twice: view + shadow).
function mergeStatic(group, keep = []) {
  const byMaterial = new Map();
  for (const m of [...group.children]) {
    if (!m.isMesh || keep.includes(m)) continue;
    m.updateMatrix();
    const geo = (m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone()).applyMatrix4(m.matrix);
    if (!byMaterial.has(m.material)) byMaterial.set(m.material, []);
    byMaterial.get(m.material).push(geo);
    group.remove(m);
  }
  for (const [material, list] of byMaterial) add(group, mergeGeometries(list), material);
}

export function createBike() {
  const root = new THREE.Group(); // follows the engine: pos + quat
  const b = buildBike(), r = buildRider();
  [b.bike, b.steer.children[0], ...b.wheels].forEach((g) => mergeStatic(g));
  mergeStatic(b.cranks, b.pedals);
  const lean = new THREE.Group(); // bike only, for tabletops and crashes
  lean.add(b.bike);
  root.add(lean, r.rider);

  const hip = V(0, 1.07, 0.2), shoulder = V(0, 1.44, -0.06);
  const hands = [V(0, 0, 0), V(0, 0, 0)], feet = [V(0, 0, 0), V(0, 0, 0)];
  const ease = { table: 0, nofoot: 0, nohand: 0, crouch: 0, squash: 0, squashV: 0, steer: 0, crash: 0 };
  const pivot = V(0, 0, 0);
  let pedal = 0, wasAir = false, airFor = 0;

  return {
    object: root,
    update(dt, s) {
      root.position.fromArray(s.pos);
      root.quaternion.fromArray(s.quat);
      const k = 1 - Math.exp(-10 * dt);
      const to = (name, v) => { ease[name] += (v - ease[name]) * k; };
      to('table', s.grab === 'Tabletop' ? 1 : 0);
      to('nofoot', s.grab === 'No-Footer' ? 1 : 0);
      to('nohand', s.grab === 'No-Hander' ? 1 : 0);
      to('crouch', Math.max(s.charge || 0, s.airborne ? 0.35 : 0));
      to('steer', s.steer || 0);
      ease.crash = s.crashed ? ease.crash + dt : 0;

      // landing spring
      if (s.airborne) airFor += dt;
      else if (wasAir) { ease.squashV = Math.min(airFor, 1.2) * 1.6; airFor = 0; }
      wasAir = s.airborne;
      ease.squashV += (-ease.squash * 160 - ease.squashV * 16) * dt;
      ease.squash = THREE.MathUtils.clamp(ease.squash + ease.squashV * dt, -0.08, 0.2);

      for (const w of b.wheels) w.rotation.x -= (s.speed * dt) / WHEEL;
      if (!s.airborne && s.speed > 0.5 && s.speed < 8) pedal += dt * 6;
      else pedal += (Math.round(pedal / Math.PI) * Math.PI - pedal) * k; // level cranks to coast
      b.cranks.rotation.x = -pedal;
      b.steer.rotation.set(0, 0, 0);
      b.steer.rotateOnAxis(V(0, 0.93, 0.37), -ease.steer * (s.airborne ? 0.5 : 0.22));
      lean.rotation.z = ease.table * 1.1 + Math.min(ease.crash * 4, 1) * 1.45;
      lean.position.y = Math.min(ease.crash * 4, 1) * 0.12;

      const low = ease.crouch * 0.16 + ease.squash;
      // Body english: hips swing out, shoulders dip into the turn; a slight bob while pedalling.
      const sway = s.airborne ? 0 : ease.steer;
      const bob = !s.airborne && s.speed > 0.5 && s.speed < 8 ? Math.sin(pedal * 2) * 0.015 : 0;
      hip.set(-ease.table * 0.25 - sway * 0.07, 1.07 - low + bob, 0.2 + ease.crouch * 0.06);
      shoulder.set(-ease.table * 0.12 + sway * 0.06, 1.44 - low * 1.2 + bob + ease.nohand * 0.12, -0.08 + ease.nohand * 0.14);
      lean.updateMatrixWorld(true);
      b.bike.updateMatrixWorld(true);
      [-1, 1].forEach((side, i) => {
        // grip and pedal positions, taken from the bike so steering/tabletop carry the limbs
        b.steer.localToWorld(hands[i].set(side * 0.34, 1.08 - 0.8, -0.25 + 0.36));
        root.worldToLocal(hands[i]);
        hands[i].lerp(V(side * 0.85, 1.55, -0.05), ease.nohand);
        b.pedals[i].getWorldPosition(feet[i]);
        root.worldToLocal(feet[i]).y += 0.055;
        feet[i].lerp(V(side * 0.6, 0.75, 0.15), ease.nofoot);
      });
      r.pose(hip, shoulder, hands, feet);

      // thrown over the bars: tumble about the hips and land face down
      const t = Math.min(ease.crash, 0.9);
      r.rider.rotation.set(-Math.min(ease.crash * 3, 1.55), 0, t * 0.5);
      r.rider.position.set(0, 0, 0);
      if (ease.crash) {
        r.rider.position.set(t * 0.9, Math.max(1.07 + t * 2.6 - t * t * 4.4, 0.22), -t * 2.2)
          .sub(pivot.set(0, 1.07, 0.2).applyEuler(r.rider.rotation));
      }
    },
  };
}
