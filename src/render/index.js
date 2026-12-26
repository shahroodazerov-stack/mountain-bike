// Renderer. Owner: graphics thread. Contract: createRenderer(canvas, engine) -> { draw(dt, state) }.
import * as THREE from 'three';
import { createTerrain, trailIndex } from './terrain.js';
import { createEnvironment } from './environment.js';
import { createChaseCamera } from './camera.js';
import { createScenery } from './scenery.js';
import { createBike } from './bike.js';
import { createDust, createGates } from './effects.js';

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

  const bike = createBike(), dust = createDust();
  scene.add(bike.object, dust.object, createGates(engine));
  gl.toneMappingExposure = 0.95;

  let width = 0, height = 0;
  return {
    draw(dt, s) {
      const w = canvas.clientWidth, h = canvas.clientHeight;
      if (w !== width || h !== height) {
        gl.setSize(width = w, height = h, false);
        chase.camera.aspect = w / h;
        chase.camera.updateProjectionMatrix();
      }
      bike.update(dt, s);
      dust.update(dt, s, height * gl.getPixelRatio() * 0.8);
      chase.update(dt, s);
      env.update(bike.object.position, chase.camera);
      gl.render(scene, chase.camera);
    },
  };
}
