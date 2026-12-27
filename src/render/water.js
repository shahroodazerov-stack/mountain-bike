// Waterfalls down the face of a crag: a ribbon fitted to the rock by raycasting, with streaks that pour.
import * as THREE from 'three';

const ROWS = 18, COLS = 6;

// `rock` is the placed crag, `time` the shared wind clock. Returns the meshes to add (none if the ray misses).
export function waterfall(rock, ground, time, night) {
  const { x, z } = rock.position, r = rock.scale.x, width = r * 0.32;
  // the face the rider sees coming down: toward the trail (+x of these crags) and uphill (+z)
  const out = new THREE.Vector3(1, 0, 1).normalize(), along = new THREE.Vector3(out.z, 0, -out.x);
  const ray = new THREE.Raycaster(), back = out.clone().negate(), p = new THREE.Vector3();
  // how far the rock sticks out from the crag's centre at height y, `u` metres along the face
  const face = (y, u) => {
    ray.set(p.set(x, y, z).addScaledVector(along, u).addScaledVector(out, 40), back);
    const hit = ray.intersectObject(rock)[0];
    return hit && 40 - hit.distance;
  };
  const foot = ground(x + r * 0.7, z + r * 0.7);
  let top = rock.position.y + rock.geometry.boundingBox.max.y * rock.scale.y;
  while (top > foot + 3 && face(top, 0) === undefined) top -= 0.5;
  if (top <= foot + 5) return [];
  const geo = new THREE.PlaneGeometry(1, 1, COLS, ROWS);
  const pos = geo.attributes.position, uv = geo.attributes.uv, depth = new Array(COLS + 1).fill(face(top, 0));
  for (let j = 0; j <= ROWS; j++) for (let i = 0; i <= COLS; i++) { // rows run from the lip down
    const n = j * (COLS + 1) + i, t = j / ROWS, y = top - (top - foot) * t;
    const u = (i / COLS - 0.5) * width * (1 + t * 0.6); // spreads as it falls
    const hit = face(y, u);
    // water never tucks back in under an overhang: it falls clear
    if (hit !== undefined) depth[i] = Math.max(hit + 0.4, depth[i]);
    p.set(x, y, z).addScaledVector(along, u).addScaledVector(out, depth[i]);
    pos.setXYZ(n, p.x, p.y, p.z);
    uv.setY(n, (top - foot) * (1 - t) / 8);
  }
  geo.computeVertexNormals();
  geo.computeBoundingSphere();
  const mat = new THREE.MeshLambertMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true, emissive: night ? 0x0a121c : 0x35505e });
  mat.onBeforeCompile = (s) => {
    s.uniforms.uTime = time;
    s.vertexShader = 'varying vec2 vFlow;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n vFlow = uv;');
    s.fragmentShader = `uniform float uTime; varying vec2 vFlow;
      float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float noise(vec2 p) {
        vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
        return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + 1.0), f.x), f.y);
      }\n` + s.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
        float streak = noise(vec2(vFlow.x * 14.0, vFlow.y * 3.0 + uTime * 2.6)) * 0.65 + noise(vec2(vFlow.x * 31.0, vFlow.y * 9.0 + uTime * 5.0)) * 0.35;
        diffuseColor.rgb = mix(vec3(0.45, 0.68, 0.8), vec3(1.0), smoothstep(0.35, 0.75, streak));
        diffuseColor.a = smoothstep(0.0, 0.25, vFlow.x) * smoothstep(1.0, 0.75, vFlow.x) * (0.55 + 0.45 * smoothstep(0.3, 0.7, streak));`);
  };
  // spray where it lands
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d'), soft = g.createRadialGradient(32, 32, 4, 32, 32, 31);
  soft.addColorStop(0, 'rgba(255,255,255,0.8)');
  soft.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = soft;
  g.fillRect(0, 0, 64, 64);
  const mist = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false, color: night ? 0x1c2a3a : 0xffffff }));
  mist.position.set(x, foot + 1.2, z).addScaledVector(out, depth[COLS / 2] + 1);
  mist.scale.set(width * 3, width * 1.6, 1);
  const fall = new THREE.Mesh(geo, mat);
  for (const m of [fall, mist]) m.userData.range = 430;
  fall.boundingSphere = geo.boundingSphere;
  mist.boundingSphere = new THREE.Sphere(mist.position, width * 3);
  return [fall, mist];
}
