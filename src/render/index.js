// Renderer. Owner: graphics thread. Contract: createRenderer(canvas, engine) -> { draw(dt, state) }.
import * as THREE from 'three';
import { createTerrain, trailIndex } from './terrain.js';
import { createEnvironment } from './environment.js';
import { createChaseCamera } from './camera.js';
import { createScenery } from './scenery.js';

export function createRenderer(canvas, engine) {
  const gl = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  gl.setPixelRatio(Math.min(devicePixelRatio, 1.5));
  gl.shadowMap.enabled = true;
  gl.shadowMap.type = THREE.PCFShadowMap;
  gl.toneMapping = THREE.ACESFilmicToneMapping;

  const scene = new THREE.Scene();
  const env = createEnvironment(scene);
  const chase = createChaseCamera(engine);
  const trail = trailIndex(engine);
  scene.add(createTerrain(engine, trail, gl.capabilities.getMaxAnisotropy()));
  scene.add(createScenery(engine, trail));

  const bike = new THREE.Mesh(new THREE.BoxGeometry(0.4, 1.2, 1.6).translate(0, 0.6, 0),
    new THREE.MeshStandardMaterial({ color: 0xdd5522 }));
  bike.castShadow = true;
  scene.add(bike);

  let width = 0, height = 0;
  return {
    draw(dt, s) {
      const w = canvas.clientWidth, h = canvas.clientHeight;
      if (w !== width || h !== height) {
        gl.setSize(width = w, height = h, false);
        chase.camera.aspect = w / h;
        chase.camera.updateProjectionMatrix();
      }
      bike.position.fromArray(s.pos);
      bike.quaternion.fromArray(s.quat);
      chase.update(dt, s);
      env.update(bike.position, chase.camera);
      gl.render(scene, chase.camera);
    },
  };
}
