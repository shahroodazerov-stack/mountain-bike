import * as THREE from 'three';

const MAX = 700;

// Dirt kicked up by the rear wheel, with bursts on landing and crashing.
export function createDust() {
  const pos = new Float32Array(MAX * 3), vel = new Float32Array(MAX * 3);
  const size = new Float32Array(MAX), alpha = new Float32Array(MAX), age = new Float32Array(MAX).fill(9);
  const geo = new THREE.BufferGeometry();
  const attr = (name, array, n) => geo.setAttribute(name, new THREE.BufferAttribute(array, n).setUsage(THREE.DynamicDrawUsage));
  attr('position', pos, 3);
  attr('aSize', size, 1);
  attr('aAlpha', alpha, 1);
  const material = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false,
    uniforms: { scale: { value: 500 }, colour: { value: new THREE.Color(0x9a7b5c) } },
    vertexShader: `attribute float aSize; attribute float aAlpha; uniform float scale; varying float vA;
      void main() { vA = aAlpha; vec4 mv = modelViewMatrix * vec4(position, 1.0);
        gl_PointSize = aSize * scale / -mv.z; gl_Position = projectionMatrix * mv; }`,
    fragmentShader: `uniform vec3 colour; varying float vA;
      void main() { float d = length(gl_PointCoord - 0.5) * 2.0;
        gl_FragColor = vec4(colour, vA * smoothstep(1.0, 0.2, d));
        #include <colorspace_fragment>
      }`,
  });
  const points = new THREE.Points(geo, material);
  points.frustumCulled = false;
  let next = 0, carry = 0, wasAir = false;
  const at = new THREE.Vector3(), q = new THREE.Quaternion();
  const emit = (n, spread, up, v) => {
    for (let i = 0; i < n; i++, next = (next + 1) % MAX) {
      pos.set([at.x + (Math.random() - 0.5) * 0.2, at.y, at.z + (Math.random() - 0.5) * 0.2], next * 3);
      vel.set([v[0] * 0.25 + (Math.random() - 0.5) * spread, Math.random() * up, v[2] * 0.25 + (Math.random() - 0.5) * spread], next * 3);
      age[next] = 0;
    }
  };
  return {
    object: points,
    update(dt, s, viewportHeight) {
      material.uniforms.scale.value = viewportHeight;
      at.set(0, 0.08, 0.6).applyQuaternion(q.fromArray(s.quat)).add({ x: s.pos[0], y: s.pos[1], z: s.pos[2] });
      if (!s.airborne && s.speed > 3) {
        carry += dt * Math.min(s.speed, 20) * 5;
        emit(carry | 0, 1.4, 1.6, s.vel);
        carry %= 1;
      }
      if (wasAir && !s.airborne) emit(60, 5, 2.2, s.vel);
      wasAir = s.airborne;
      for (let i = 0; i < MAX; i++) {
        age[i] += dt;
        const life = age[i] / 0.9;
        alpha[i] = life < 1 ? 0.45 * (1 - life) : 0;
        size[i] = 0.12 + life * 0.7;
        for (let k = 0; k < 3; k++) pos[i * 3 + k] += vel[i * 3 + k] * dt;
        vel[i * 3 + 1] -= 2.5 * dt;
      }
      for (const a of Object.values(geo.attributes)) a.needsUpdate = true;
    },
  };
}

// Start and finish arches, posts well clear of the trail.
export function createGates(engine) {
  const group = new THREE.Group();
  const half = engine.trackHalfWidth + 1.4;
  const post = new THREE.MeshStandardMaterial({ color: 0x1b1d22, roughness: 0.5 });
  for (const [t, label] of [[0.006, 'RIDGEFALL'], [1, 'FINISH']]) {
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
    g.fillStyle = '#e8481c'; g.fillRect(0, 0, 1024, 96);
    g.fillStyle = '#fff'; g.font = 'italic 900 64px system-ui, sans-serif';
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(label, 512, 52);
    const map = new THREE.CanvasTexture(c);
    map.colorSpace = THREE.SRGBColorSpace;
    const banner = new THREE.Mesh(new THREE.BoxGeometry(half * 2, 1.1, 0.12),
      [post, post, post, post, ...[0, 1].map(() => new THREE.MeshBasicMaterial({ map }))]);
    banner.position.set(x, top, z);
    banner.castShadow = true;
    group.add(banner);
  }
  return group;
}
