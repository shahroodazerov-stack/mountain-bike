import * as THREE from 'three';
import { deckTest } from './features.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const MAX = 700;

// Dirt kicked up by the rear wheel, with bursts on landing and crashing.
// `water`: the same particles as spray off a wet tyre: finer, thrown higher, and wood throws it too.
export function createDust(dirt = 0x9a7b5c, water = false) {
  const pos = new Float32Array(MAX * 3), vel = new Float32Array(MAX * 3);
  const size = new Float32Array(MAX), alpha = new Float32Array(MAX), age = new Float32Array(MAX).fill(9);
  const geo = new THREE.BufferGeometry();
  const attr = (name, array, n) => geo.setAttribute(name, new THREE.BufferAttribute(array, n).setUsage(THREE.DynamicDrawUsage));
  attr('position', pos, 3);
  attr('aSize', size, 1);
  attr('aAlpha', alpha, 1);
  const material = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false,
    uniforms: { scale: { value: 500 }, colour: { value: new THREE.Color(dirt) }, pale: { value: water ? 0 : 0.3 } },
    // every particle gets its own random number: ragged puffs of differing size, and (off a dry tyre) some flying clods
    vertexShader: `attribute float aSize; attribute float aAlpha; uniform float scale, pale; varying float vA, vR, vClod;
      void main() { vR = fract(sin(float(gl_VertexID) * 12.9898) * 43758.5453);
        vClod = pale > 0.0 && vR > 0.82 ? 1.0 : 0.0;
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        float size = aSize * mix(0.65 + vR * 0.8, 0.14, vClod);
        vA = vClod > 0.5 ? min(aAlpha * 2.2, 1.0) : aAlpha * (1.4 - vR * 0.8);
        mv.y += aSize * 0.22; // sit on the ground instead of being cut in half by it
        gl_PointSize = size * scale / -mv.z; gl_Position = projectionMatrix * mv; }`,
    fragmentShader: `uniform vec3 colour; uniform float pale; varying float vA, vR, vClod;
      void main() { vec2 p = (gl_PointCoord - 0.5) * 2.0;
        float d = length(p) + 0.22 * sin(p.x * 5.0 + vR * 40.0) * sin(p.y * 6.0 + vR * 70.0);
        vec3 lit = mix(colour, vec3(1.0, 0.9, 0.75), pale * step(0.05, colour.r)); // airborne dust catches the light; not at night
        gl_FragColor = vec4(mix(lit, colour * 0.5, vClod), vA * smoothstep(1.0, mix(0.2, 0.7, vClod), d));
        #include <colorspace_fragment>
      }`,
  });
  const points = new THREE.Points(geo, material);
  points.frustumCulled = false;
  let next = 0, carry = 0;
  const at = new THREE.Vector3(), q = new THREE.Quaternion();
  // `back`: seconds of travel to string the particles along, so a fast bike leaves a trail and not beads
  const emit = (n, spread, up, v, back = 0) => {
    for (let i = 0; i < n; i++, next = (next + 1) % MAX) {
      const t = Math.random() * back;
      pos.set([at.x + (Math.random() - 0.5) * 0.2 - v[0] * t, at.y, at.z + (Math.random() - 0.5) * 0.2 - v[2] * t], next * 3);
      vel.set([v[0] * 0.25 + (Math.random() - 0.5) * spread, Math.random() * up, v[2] * 0.25 + (Math.random() - 0.5) * spread], next * 3);
      age[next] = 0;
    }
  };
  return {
    object: points,
    burst(where, n) { // crash impacts
      at.copy(where);
      emit(n, 6, 2.6, [0, 0, 0]);
    },
    land(s, hit) { // thrown wider and higher the harder the wheels come down (hit in m/s)
      if (s.surface === 'wood' && !water) return;
      at.fromArray(s.pos).y += 0.1;
      emit(Math.min(Math.round(hit * (water ? 6 : 10)), 110), 2 + hit * 0.4, 0.6 + hit * 0.24, s.vel);
    },
    update(dt, s, viewportHeight) {
      material.uniforms.scale.value = viewportHeight;
      at.set(0, 0.08, 0.6).applyQuaternion(q.fromArray(s.quat)).add({ x: s.pos[0], y: s.pos[1], z: s.pos[2] });
      // wood throws nothing up, grass little and greener; a drift sprays more
      const wood = s.surface === 'wood' && !water;
      material.uniforms.colour.value.setHex(s.surface === 'grass' && dirt === 0x9a7b5c ? 0x7d7f4e : dirt);
      if (!s.airborne && !wood && s.speed > 3) {
        carry += dt * Math.min(s.speed, 20) * (water ? 11 : s.surface === 'grass' ? 2 : 9) * (1 + Math.min(Math.abs(s.slip ?? 0) * 6, 3));
        emit(carry | 0, water ? 0.9 : 1.4, water ? 2.6 : 1.6, s.vel, dt);
        carry %= 1;
      }
      for (let i = 0; i < MAX; i++) {
        age[i] += dt;
        const life = age[i] / (water ? 0.55 : 0.9);
        alpha[i] = life < 1 ? (water ? 0.7 : 0.55) * (1 - life) : 0;
        size[i] = water ? 0.06 + life * 0.16 : 0.32 + life * 1.0;
        for (let k = 0; k < 3; k++) pos[i * 3 + k] += vel[i * 3 + k] * dt;
        vel[i * 3 + 1] -= (water ? 8 : 2.5) * dt;
      }
      for (const a of Object.values(geo.attributes)) a.needsUpdate = true;
    },
  };
}

// Start and finish arches, posts well clear of the trail.
export function createGates(engine, night) {
  const group = new THREE.Group();
  const bulbs = []; // strung along the arches after dark
  const boss = (engine.features ?? []).find((f) => f.boss);
  const half = engine.trackHalfWidth + 1.4;
  const post = new THREE.MeshStandardMaterial({ color: 0x1b1d22, roughness: 0.5 });
  const gates = [[0.006, 'RIDGEFALL'], [1, 'FINISH']];
  if (boss) gates.push([(boss.s - 30) / engine.length, 'BOSS JUMP', '#15161a', '#ffd21a']);
  for (const [t, label, back = '#e8481c', ink = '#fff'] of gates) {
    const [x, , z] = engine.trackPoint(t);
    const ys = [-half, half].map((dx) => engine.height(x + dx, z));
    const top = Math.max(...ys) + 4.6;
    [-half, half].forEach((dx, i) => {
      const m = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.18, top - ys[i] + 0.4, 10), post);
      m.position.set(x + dx, (top + ys[i]) / 2, z);
      m.castShadow = true;
      group.add(m);
    });
    const c = document.createElement('canvas');
    c.width = 1024; c.height = 96;
    const g = c.getContext('2d');
    g.fillStyle = back; g.fillRect(0, 0, 1024, 96);
    g.fillStyle = ink; g.font = 'italic 900 64px system-ui, sans-serif';
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(label, 512, 52);
    const map = new THREE.CanvasTexture(c);
    map.colorSpace = THREE.SRGBColorSpace;
    const banner = new THREE.Mesh(new THREE.BoxGeometry(half * 2, 1.1, 0.12),
      [post, post, post, post, ...[0, 1].map(() => new THREE.MeshBasicMaterial({ map }))]);
    banner.position.set(x, top, z);
    banner.castShadow = true;
    group.add(banner);
    for (let dx = -half; dx <= half; dx += 0.6) for (const dy of [-0.7, 0.66]) bulbs.push(x + dx, top + dy - (dy < 0 ? Math.sin((dx / 1.2) * Math.PI) ** 2 * 0.12 : 0), z + 0.1);
  }
  if (night) { // a hot centre and a halo, so they read as lamps and not squares
    const glow = radial([[0, 'rgba(255,250,225,1)'], [0.2, 'rgba(255,215,130,0.95)'], [0.45, 'rgba(255,160,60,0.22)'], [1, 'rgba(255,140,40,0)']]);
    glow.colorSpace = THREE.SRGBColorSpace;
    group.add(new THREE.Points(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(bulbs, 3)),
      new THREE.PointsMaterial({ map: glow, size: 0.6, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false })));
  }
  return group;
}

// Wind streaks rushing past the camera at speed. Lives in camera space.
export function createStreaks() {
  const COUNT = 60;
  const data = Array.from({ length: COUNT }, () => ({ a: Math.random() * Math.PI * 2, r: 0.55 + Math.random() * 0.6, z: Math.random() }));
  const pos = new Float32Array(COUNT * 6);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage));
  const material = new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, depthTest: false, fog: false });
  const lines = new THREE.LineSegments(geo, material);
  lines.frustumCulled = false;
  return {
    object: lines,
    update(dt, speed, camera) {
      const k = THREE.MathUtils.smoothstep(speed, 9, 23);
      material.opacity = k * 0.4;
      lines.visible = k > 0;
      lines.position.copy(camera.position);
      lines.quaternion.copy(camera.quaternion);
      const half = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
      data.forEach((d, i) => {
        d.z += dt * speed * 0.12;
        if (d.z > 1) { d.z -= 1; d.a = Math.random() * Math.PI * 2; }
        const depth = 3, spread = half * depth * d.r * (0.7 + d.z * 0.6);
        const x = Math.cos(d.a) * spread * camera.aspect, y = Math.sin(d.a) * spread;
        pos.set([x, y, -depth, x * (1 + 0.09 * k), y * (1 + 0.09 * k), -depth], i * 6);
      });
      geo.attributes.position.needsUpdate = true;
    },
  };
}

// Frame-rate guard: drop render resolution when frames keep running long, so slow GPUs stay smooth.
// Frame times are judged a second at a time, so a very slow GPU is helped as quickly as a nearly-fine one.
export function createResolutionGuard(gl) {
  let top = Math.min(devicePixelRatio, 1.5), ratio = top, time = 0, frames = 0, warmup = 2, slow = 0, fast = 0;
  let before = 0, futile = false; // frame time before the first drop; true once dropping proved useless
  gl.setPixelRatio(ratio);
  const guard = (dt) => {
    time += Math.min(dt, 0.1); // a one-off stall (tab switch) counts as no more than one bad frame
    frames++;
    if (time < 1) return false;
    const avg = time / frames;
    time = frames = 0;
    if (warmup > 0) { warmup--; return false; } // still loading
    slow = avg > 0.021 ? slow + 1 : 0;
    fast = avg < 0.0175 ? fast + 1 : 0;
    let next = ratio;
    const floor = Math.min(0.7, top);
    if (slow >= 2 && !futile) {
      before ||= avg;
      next = Math.max(floor, ratio - 0.15);
      // at the floor and no faster: not the pixels (a 30 Hz power saver, or a busy CPU), so stay sharp
      if (ratio === floor && avg > before * 0.9) { futile = true; next = top; }
    } else if (fast >= 5) next = Math.min(top, ratio + 0.1); // slow to climb, so it doesn't see-saw
    if (next === ratio) return false;
    slow = fast = 0;
    gl.setPixelRatio(ratio = next);
    return true; // caller resizes the drawing buffer
  };
  guard.cap = (max) => { // quality presets; the caller resizes the drawing buffer
    top = Math.min(devicePixelRatio, max);
    before = 0; futile = false;
    gl.setPixelRatio(ratio = top);
  };
  return guard;
}

// Orange chevrons painted on the run-in to every sharp drop (kicker, gap or ledge), since the lip hides it.
export function createLipMarkers(engine) {
  const c = document.createElement('canvas');
  c.width = 256; c.height = 128;
  const g = c.getContext('2d');
  g.strokeStyle = '#ff6a1a'; g.lineWidth = 26;
  g.beginPath(); g.moveTo(16, 108); g.lineTo(128, 30); g.lineTo(240, 108); g.stroke(); // canvas top = downhill
  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  const material = new THREE.MeshLambertMaterial({ map, transparent: true, opacity: 0.85, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4 });
  const chevrons = [];
  const at = (s) => engine.trackPoint(s / engine.length);
  for (let s = 40; s < engine.length - 5; s += 0.5) {
    if (at(s + 1.2)[1] - at(s)[1] > -0.85) continue;
    for (const back of [13, 9, 5]) {
      const [x, , z] = at(s - back);
      const geo = new THREE.PlaneGeometry(3, 1.6, 6, 6).rotateX(-Math.PI / 2).translate(x, 0, z);
      const p = geo.attributes.position;
      for (let i = 0; i < p.count; i++) p.setY(i, engine.height(p.getX(i), p.getZ(i)) + 0.04);
      geo.computeVertexNormals();
      chevrons.push(geo);
    }
    s += 20;
  }
  // one mesh for them all: one draw call
  return chevrons.length ? new THREE.Mesh(mergeGeometries(chevrons), material) : new THREE.Group();
}

// Arrow boards round the outside of the sharpest turns, as a downhill course has, pointing the way it goes.
export function createCornerSigns(engine) {
  const c = document.createElement('canvas');
  c.width = 128; c.height = 80;
  const g = c.getContext('2d');
  g.fillStyle = '#f4f1e8'; g.fillRect(0, 0, 128, 80);
  g.strokeStyle = '#c8261c'; g.lineWidth = 16;
  for (const x of [30, 70]) { g.beginPath(); g.moveTo(x, 8); g.lineTo(x + 30, 40); g.lineTo(x, 72); g.stroke(); } // points right
  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  const at = (s) => engine.trackPoint(s / engine.length);
  const heading = (s) => Math.atan((at(s + 2)[0] - at(s - 2)[0]) / 4); // to the right of straight downhill
  const boards = [], posts = [], onDeck = deckTest(engine);
  for (let s = 40; s < engine.length - 60; s += 3) {
    const turn = heading(s + 14) - heading(s - 4);
    if (Math.abs(turn) < 0.36) continue;
    for (const k of [3, 7, 11]) {
      const x = at(s + k)[0] - Math.sign(turn) * (engine.trackHalfWidth + 1.3), z = -(s + k), y = engine.height(x, z);
      if (onDeck(x, z)) continue; // a wall ride stands there
      if ((engine.lines ?? []).some((l) => s + k > l.from && s + k < l.to && Math.abs(l.x(s + k) - x) < l.halfWidth + 1)) continue;
      if ((engine.obstacles ?? []).some((o) => Math.hypot(o.x - x, o.z - z) < o.radius + 0.8)) continue;
      const board = new THREE.PlaneGeometry(1.4, 0.9);
      if (turn < 0) board.attributes.uv.array.forEach((u, i, uv) => { if (i % 2 === 0) uv[i] = 1 - u; });
      boards.push(board.rotateY(-heading(s - 8)).translate(x, y + 1.15, z)); // faces the rider on the way in
      posts.push(new THREE.BoxGeometry(0.09, 1, 0.09).translate(x, y + 0.4, z - 0.06));
    }
    s += 60;
  }
  const group = new THREE.Group();
  if (!boards.length) return group;
  group.add(new THREE.Mesh(mergeGeometries(boards), new THREE.MeshLambertMaterial({ map, emissive: 0xffffff, emissiveMap: map, emissiveIntensity: 0.2, side: THREE.DoubleSide })),
    new THREE.Mesh(mergeGeometries(posts), new THREE.MeshLambertMaterial({ color: 0x4a3524 })));
  return group;
}

// A round gradient, white to clear at its edge unless told otherwise.
function radial(stops) {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  const fade = g.createRadialGradient(32, 32, 1, 32, 32, 31);
  for (const [at, colour] of stops) fade.addColorStop(at, colour);
  g.fillStyle = fade;
  g.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
}

// A soft black spot, for shade where something meets the ground.
const blob = () => radial([[0.1, 'rgba(0,0,0,0.65)'], [1, 'rgba(0,0,0,0)']]);

// Contact shade under trees, rocks and props: one instanced draw for the whole course.
export function createContacts(engine, night = false) {
  const geo = new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2);
  const mesh = new THREE.InstancedMesh(geo, new THREE.MeshBasicMaterial({
    map: blob(), transparent: true, opacity: night ? 0.5 : 0.8, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4,
  }), 4000);
  mesh.count = 0;
  mesh.frustumCulled = false;
  const o = new THREE.Object3D(), up = new THREE.Vector3(0, 1, 0), n = new THREE.Vector3(), yaw = new THREE.Quaternion();
  return {
    object: mesh,
    add(x, z, rx, rz = rx, turn = 0) {
      if (mesh.count === 4000) return;
      const h = (dx, dz) => engine.height(x + dx, z + dz);
      n.set(h(-0.5, 0) - h(0.5, 0), 1, h(0, -0.5) - h(0, 0.5)).normalize(); // lie along the slope
      o.quaternion.setFromUnitVectors(up, n).multiply(yaw.setFromAxisAngle(up, turn));
      o.position.set(x, h(0, 0) + 0.05, z);
      o.scale.set(rx, 1, rz);
      o.updateMatrix();
      mesh.setMatrixAt(mesh.count++, o.matrix);
      mesh.instanceMatrix.needsUpdate = true;
    },
  };
}

export function createLandingShadow(engine) {
  const geo = new THREE.PlaneGeometry(1.1, 2, 4, 6).rotateX(-Math.PI / 2);
  const flat = geo.attributes.position.array.slice();
  const mesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({
    map: blob(), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -6,
  }));
  mesh.frustumCulled = false;
  const fwd = new THREE.Vector3(), q = new THREE.Quaternion();
  return {
    object: mesh,
    update(s) {
      // in the air it shows where you will land; on the ground it is a tight shade under the tyres
      mesh.visible = !s.crashed;
      if (!mesh.visible) return;
      const wide = s.airborne ? 1 : 0.55, long = s.airborne ? 1 : 0.85;
      fwd.set(0, 0, -1).applyQuaternion(q.fromArray(s.quat));
      const yaw = Math.atan2(fwd.x, fwd.z), sin = Math.sin(yaw), cos = Math.cos(yaw);
      const p = geo.attributes.position;
      for (let i = 0; i < p.count; i++) { // drape over the ground under the bike
        const lx = flat[i * 3] * wide, lz = flat[i * 3 + 2] * long;
        const x = s.pos[0] + lx * cos + lz * sin, z = s.pos[2] - lx * sin + lz * cos;
        p.setXYZ(i, x, engine.height(x, z) + 0.05, z);
      }
      p.needsUpdate = true;
    },
  };
}

// The line left by the tyres, darker where the bike drifts: a ring buffer of short strips, one draw call.
export function createTracks(engine) {
  const SEGMENTS = 700, pos = new Float32Array(SEGMENTS * 12), shade = new Float32Array(SEGMENTS * 16), index = [];
  for (let i = 0; i < SEGMENTS; i++) index.push(...[0, 1, 2, 2, 1, 3].map((k) => i * 4 + k));
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage));
  geo.setAttribute('color', new THREE.BufferAttribute(shade, 4).setUsage(THREE.DynamicDrawUsage));
  geo.setIndex(index);
  const mesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({
    color: 0x1d130a, vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true,
    polygonOffset: true, polygonOffsetFactor: -4,
  }));
  mesh.frustumCulled = false;
  const rear = new THREE.Vector3(), last = new THREE.Vector3(), across = new THREE.Vector3(), q = new THREE.Quaternion();
  let next = 0, drawing = false;
  return {
    object: mesh,
    update(s) {
      const on = !s.airborne && !s.crashed && s.speed > 1 && s.surface !== 'wood';
      if (!on) { drawing = false; return; }
      rear.set(0, 0, 0.55).applyQuaternion(q.fromArray(s.quat)).add({ x: s.pos[0], y: s.pos[1], z: s.pos[2] });
      const gap = last.distanceTo(rear);
      if (!drawing || gap > 3) { last.copy(rear); drawing = true; return; }
      if (gap < 0.35) return;
      const drift = s.speed > 4 && Math.abs(s.slip ?? 0) > 0.12;
      across.set(rear.z - last.z, 0, last.x - rear.x).normalize().multiplyScalar(drift ? 0.06 : 0.04);
      let o = next * 12;
      for (const p of [last, rear]) for (const side of [1, -1]) {
        const x = p.x + across.x * side, z = p.z + across.z * side;
        pos.set([x, engine.height(x, z) + 0.02, z], o);
        o += 3;
      }
      for (let k = 0; k < 4; k++) shade.set([1, 1, 1, drift ? 0.42 : 0.16], next * 16 + k * 4);
      next = (next + 1) % SEGMENTS;
      for (const a of Object.values(geo.attributes)) a.needsUpdate = true;
      last.copy(rear);
    },
  };
}

// Raindrops on the goggles: they land, hang, then run off. Placed straight in screen space, all in one shader.
export function createDrops() {
  const COUNT = 28;
  const geo = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(
    Array.from({ length: COUNT * 3 }, (_, i) => (i % 3 ? 0 : i / 3 + 1)), 3));
  const uniforms = { time: { value: 0 }, scale: { value: 500 } };
  const points = new THREE.Points(geo, new THREE.ShaderMaterial({
    transparent: true, depthTest: false, depthWrite: false, uniforms,
    vertexShader: `uniform float time, scale; varying float vA;
      float hash(float n) { return fract(sin(n) * 43758.5453); }
      void main() {
        float clock = time * (0.18 + hash(position.x) * 0.2) + hash(position.x * 7.0);
        float life = fract(clock), who = position.x * 13.0 + mod(floor(clock), 64.0);
        float run = smoothstep(0.55, 1.0, life);
        vec2 at = vec2(hash(who), hash(who + 0.5)) * 2.0 - 1.0;
        at *= max(1.0, 0.6 / max(length(at), 0.001)); // the middle of the view stays clear
        at.y -= run * run * 0.35;
        vA = smoothstep(0.0, 0.04, life) * (1.0 - smoothstep(0.75, 1.0, life));
        gl_PointSize = (0.018 + hash(who + 0.25) * 0.032) * scale;
        gl_Position = vec4(at, 0.0, 1.0);
      }`,
    fragmentShader: `varying float vA;
      void main() {
        vec2 p = (gl_PointCoord - 0.5) * 2.0;
        p.x *= 1.25;
        float d = length(p);
        float rim = smoothstep(0.55, 0.85, d) * (1.0 - smoothstep(0.85, 1.0, d));
        float glint = 1.0 - smoothstep(0.0, 0.35, length(p - vec2(-0.3, -0.35)));
        float body = 1.0 - smoothstep(0.85, 1.0, d);
        gl_FragColor = vec4(mix(vec3(0.75, 0.8, 0.86), vec3(0.12, 0.15, 0.2), rim * smoothstep(-0.2, 0.6, p.y)) + glint * 0.6,
          vA * (body * 0.16 + rim * 0.3 + glint * 0.6));
      }`,
  }));
  points.frustumCulled = false;
  points.renderOrder = 10;
  return {
    object: points,
    update(dt, viewportHeight) {
      uniforms.time.value += dt;
      uniforms.scale.value = viewportHeight;
    },
  };
}

// Snow, pollen or grit drifting in a box that travels with the camera.
export function createAir({ count, colour, size, fall }) {
  const pos = new Float32Array(count * 3);
  for (let i = 0; i < pos.length; i++) pos[i] = Math.random();
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const uniforms = { time: { value: 0 }, eye: { value: new THREE.Vector3() }, scale: { value: 500 }, colour: { value: new THREE.Color(colour) } };
  const points = new THREE.Points(geo, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, uniforms,
    vertexShader: `uniform float time, scale; uniform vec3 eye; varying float vA;
      void main() {
        vec3 box = vec3(36.0, 14.0, 36.0);
        vec3 p = position * box + vec3(sin(time * 0.7 + position.y * 40.0) * 0.6 + time * 0.5, -time * ${fall.toFixed(2)}, cos(time * 0.5 + position.x * 40.0) * 0.6);
        p = mod(p - eye + box * 0.5, box) - box * 0.5 + eye;
        vec4 mv = viewMatrix * vec4(p, 1.0);
        vA = smoothstep(0.6, 2.5, -mv.z) * (1.0 - smoothstep(12.0, 18.0, -mv.z));
        gl_PointSize = ${size.toFixed(3)} * scale / -mv.z;
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: `uniform vec3 colour; varying float vA;
      void main() { float d = length(gl_PointCoord - 0.5) * 2.0;
        gl_FragColor = vec4(colour, vA * 0.8 * smoothstep(1.0, 0.3, d));
        #include <colorspace_fragment>
      }`,
  }));
  points.frustumCulled = false;
  return {
    object: points,
    update(dt, camera, viewportHeight) {
      uniforms.time.value += dt;
      uniforms.eye.value.copy(camera.position);
      uniforms.scale.value = viewportHeight;
    },
  };
}

// A few birds wheeling high over the course: two triangles each, flapping in the vertex shader.
export function createBirds() {
  const geo = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(
    [0, 0, -0.25, 0, 0, 0.2, -1, 0, 0.1, 0, 0, 0.2, 0, 0, -0.25, 1, 0, 0.1], 3));
  const time = { value: 0 };
  const material = new THREE.MeshBasicMaterial({ color: 0x1b1d22, side: THREE.DoubleSide });
  material.onBeforeCompile = (s) => {
    s.uniforms.uTime = time;
    s.vertexShader = 'uniform float uTime;\n' + s.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
      // wingtips beat, with spells of gliding
      float who = float(gl_InstanceID);
      transformed.y += abs(position.x) * sin(uTime * 7.0 + who * 2.3) * (sin(uTime * 0.9 + who) > 0.0 ? 0.55 : 0.1);`);
  };
  const mesh = new THREE.InstancedMesh(geo, material, 14);
  mesh.frustumCulled = false;
  const o = new THREE.Object3D();
  return {
    object: mesh,
    update(dt, focus) {
      time.value += dt;
      const t = time.value;
      for (let i = 0; i < mesh.count; i++) {
        const a = t * (0.12 + (i % 3) * 0.02) + i * 0.7, r = 26 + (i % 5) * 7;
        o.position.set(focus.x + 20 + Math.cos(a) * r, focus.y + 22 + (i % 4) * 4 + Math.sin(t * 0.6 + i), focus.z - 100 + Math.sin(a) * r);
        o.rotation.set(0, -a, 0);
        o.updateMatrix();
        mesh.setMatrixAt(i, o.matrix);
      }
      mesh.instanceMatrix.needsUpdate = true;
    },
  };
}

// Hot air balloons drifting far down the valley: a landmark that says "resort", for three draw calls.
export function createBalloons() {
  const profile = [[1.6, -9], [2.4, -8], [6, -3], [8, 2], [7.4, 6], [5, 9], [0, 10.5]].map(([x, y]) => new THREE.Vector2(x, y));
  const group = new THREE.Group();
  const basket = new THREE.Mesh(new THREE.BoxGeometry(2.6, 2, 2.6).translate(0, -11.5, 0), new THREE.MeshLambertMaterial({ color: 0x6a4a2c, fog: false }));
  const material = new THREE.MeshLambertMaterial({ vertexColors: true, fog: false, emissive: 0x222a33 }); // a touch of haze
  const balloons = [[0xd8342c, 0xf4ead8, -70, 62, -250], [0x2c6bd8, 0xf2b01e, 95, 80, -330], [0xf2b01e, 0x8a3fc0, 30, 48, -420]].map(([a, b, x, y, z]) => {
    const geo = new THREE.LatheGeometry(profile, 24).toNonIndexed();
    const at = geo.attributes.position, colours = [], gore = [new THREE.Color(a), new THREE.Color(b)];
    for (let i = 0; i < at.count; i += 3) { // one colour per face, alternating gores
      const cx = at.getX(i) + at.getX(i + 1) + at.getX(i + 2), cz = at.getZ(i) + at.getZ(i + 1) + at.getZ(i + 2);
      const c = gore[Math.floor((Math.atan2(cx, cz) / (Math.PI * 2) + 1) * 12) % 2];
      for (let j = 0; j < 3; j++) colours.push(c.r, c.g, c.b);
    }
    geo.setAttribute('color', new THREE.Float32BufferAttribute(colours, 3));
    const balloon = new THREE.Mesh(geo, material);
    balloon.add(basket.clone());
    group.add(balloon);
    return { balloon, x, y, z };
  });
  let t = 0;
  return {
    object: group,
    update(dt, focus) {
      t += dt;
      balloons.forEach(({ balloon, x, y, z }, i) =>
        balloon.position.set(focus.x + x + Math.sin(t * 0.03 + i) * 14, focus.y + y + Math.sin(t * 0.2 + i * 2) * 2, focus.z + z));
    },
  };
}

// Rain: short falling streaks in a box that follows the camera. One draw call.
export function createRain(night) {
  const DROPS = 2200, pos = new Float32Array(DROPS * 6), tail = new Float32Array(DROPS * 2);
  for (let i = 0; i < DROPS; i++) {
    const p = [Math.random(), Math.random(), Math.random()];
    pos.set([...p, ...p], i * 6);
    tail[i * 2 + 1] = 1;
  }
  const geo = new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(pos, 3)).setAttribute('tail', new THREE.BufferAttribute(tail, 1));
  const uniforms = { time: { value: 0 }, eye: { value: new THREE.Vector3() }, colour: { value: new THREE.Color(night ? 0x5a6a80 : 0xc4d2e0) } };
  const lines = new THREE.LineSegments(geo, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, uniforms,
    vertexShader: `uniform float time; uniform vec3 eye; attribute float tail; varying float vA;
      void main() {
        vec3 box = vec3(30.0, 16.0, 30.0);
        vec3 p = position * box + vec3(0.0, -time * (14.0 + position.x * 5.0), 0.0);
        p = mod(p - eye + box * 0.5, box) - box * 0.5 + eye;
        p += vec3(-0.06, 0.55, 0.0) * tail; // slanted by the wind
        vec4 mv = viewMatrix * vec4(p, 1.0);
        vA = (1.0 - tail * 0.8) * smoothstep(0.8, 2.0, -mv.z) * (1.0 - smoothstep(9.0, 15.0, -mv.z));
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: `uniform vec3 colour; varying float vA;
      void main() { gl_FragColor = vec4(colour, vA * 0.55);
        #include <colorspace_fragment>
      }`,
  }));
  lines.frustumCulled = false;
  return {
    object: lines,
    update(dt, camera) { uniforms.time.value += dt; uniforms.eye.value.copy(camera.position); },
  };
}

// Two confetti cannons just ahead of the rider as they cross the finish line. One draw call.
export function createConfetti() {
  const N = 500, pos = new Float32Array(N * 3), col = new Float32Array(N * 3), vel = new Float32Array(N * 3);
  const paint = new THREE.Color();
  for (let i = 0; i < N; i++) paint.setHex([0xff4d2e, 0xffd21a, 0x2ec4ff, 0x5ae06a, 0xffffff, 0xd36bff][i % 6]).toArray(col, i * 3);
  const geo = new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage)).setAttribute('color', new THREE.BufferAttribute(col, 3));
  const points = new THREE.Points(geo, new THREE.PointsMaterial({ size: 0.14, vertexColors: true, toneMapped: false }));
  points.frustumCulled = points.visible = false;
  const fwd = new THREE.Vector3(), q = new THREE.Quaternion();
  let age = 0, was = false, floor = 0;
  return {
    object: points,
    update(dt, s) {
      if (s.finished && !was) {
        fwd.set(0, 0, -1).applyQuaternion(q.fromArray(s.quat)).setY(0).normalize();
        floor = s.pos[1] - 2;
        for (let i = 0; i < N; i++) {
          const side = i % 12 < 6 ? 1 : -1, x = -fwd.z * side, z = fwd.x * side; // right of the rider, mirrored
          const inward = Math.random() * 10 - 1, up = 2 + Math.random() * 9, on = 2 + Math.random() * 12;
          const j = () => (Math.random() - 0.5) * 1.6; // a cloud from the first frame, not a lump
          pos.set([s.pos[0] + fwd.x * 6 + x * 3 + j(), s.pos[1] + j(), s.pos[2] + fwd.z * 6 + z * 3 + j()], i * 3);
          vel.set([fwd.x * on - x * inward, up, fwd.z * on - z * inward], i * 3);
        }
        age = 0;
      }
      was = !!s.finished;
      age += dt;
      points.visible = was && age < 7;
      if (!points.visible) return;
      const drag = Math.exp(-2.2 * dt);
      for (let i = 0, k = 0; i < N; i++, k += 3) {
        if (pos[k + 1] <= floor) continue; // settled
        vel[k] *= drag;
        vel[k + 2] *= drag;
        vel[k + 1] = Math.max(vel[k + 1] - 9 * dt, -1.3); // paper falls slowly
        pos[k] += (vel[k] + Math.sin(age * 5 + i) * 0.5) * dt;
        pos[k + 1] += vel[k + 1] * dt;
        pos[k + 2] += (vel[k + 2] + Math.cos(age * 4 + i * 1.7) * 0.5) * dt;
      }
      geo.attributes.position.needsUpdate = true;
    },
  };
}
