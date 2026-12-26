// Renderer. Owner: graphics thread. Contract: createRenderer(canvas, engine) -> { draw(dt, state) }.
import * as THREE from 'three';
import { createTerrain, cullTerrain, trailIndex } from './terrain.js';
import { createEnvironment } from './environment.js';
import { createChaseCamera } from './camera.js';
import { createScenery } from './scenery.js';
import { createFeatures } from './features.js';
import { createBike } from './bike.js';
import { createDust, createGates, createStreaks, createResolutionGuard, createLipMarkers, createLandingShadow } from './effects.js';

export function createRenderer(canvas, engine) {
  const gl = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  const guard = createResolutionGuard(gl);
  gl.shadowMap.enabled = true;
  gl.shadowMap.type = THREE.PCFShadowMap;
  gl.toneMapping = THREE.ACESFilmicToneMapping;

  const scene = new THREE.Scene();
  const env = createEnvironment(scene, engine.style);
  const chase = createChaseCamera(engine);
  const trail = trailIndex(engine);
  const terrain = createTerrain(engine, trail, gl.capabilities.getMaxAnisotropy());
  scene.add(terrain);
  scene.add(createFeatures(engine, gl.capabilities.getMaxAnisotropy()));
  const scenery = createScenery(engine, trail);
  scene.add(scenery);

  const bike = createBike(engine), dust = createDust(), streaks = createStreaks(), landing = createLandingShadow(engine);
  scene.add(bike.object, dust.object, streaks.object, createGates(engine), createLipMarkers(engine), landing.object);
  gl.toneMappingExposure = 0.95;

  let width = 0, height = 0;
  return {
    draw(dt, s) {
      const w = canvas.clientWidth, h = canvas.clientHeight;
      if (guard(dt) || w !== width || h !== height) {
        gl.setSize(width = w, height = h, false);
        chase.camera.aspect = w / h;
        chase.camera.updateProjectionMatrix();
      }
      bike.update(dt, s);
      landing.update(s);
      dust.update(dt, s, height * gl.getPixelRatio() * 0.8);
      chase.update(dt, s.crashed ? { ...s, pos: bike.focus.toArray() } : s); // follow the thrown rider
      streaks.update(dt, s.speed, chase.camera);
      env.update(bike.focus, chase.camera);
      scenery.userData.cull(chase.camera.position);
      cullTerrain(terrain, chase.camera.position);
      gl.render(scene, chase.camera);
    },
  };
}
