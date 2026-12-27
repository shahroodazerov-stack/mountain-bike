// Renderer. Owner: graphics thread.
// Contract: createRenderer(canvas, engine, {jersey, frame, quality, night, bike}?) -> { draw(dt, state), setLook({jersey, frame}),
// setBike('enduro' | 'downhill' | 'hardtail') (the ids engine.setBike takes; also the ghost's),
// setQuality('high' | 'low'), setCamera('chase' | 'helmet'), setShake(boolean, default true) }. 'low' is for weak GPUs: no shadows, 1x pixels, no
// anti-aliasing (if chosen at load), no trail detail, shorter scenery distance.
// Optional state: ghost {pos, quat} | null
//   photo {yaw, pitch, dist, shift?} | null: freezes the scene and orbits the rider
//   view {yaw, pitch, dist} | null: replay camera, framed like photo but everything keeps moving
import * as THREE from 'three';
import { createTerrain, cullTerrain, trailIndex } from './terrain.js';
import { createEnvironment } from './environment.js';
import { createChaseCamera } from './camera.js';
import { createScenery } from './scenery.js';
import { createFeatures } from './features.js';
import { createBike } from './bike.js';
import { biomeOf } from './biome.js';
import { createLift } from './lift.js';
import { createBoss } from './boss.js';
import { createProps } from './props.js';
import { createDust, createGates, createStreaks, createResolutionGuard, createLipMarkers, createCornerSigns, createLandingShadow, createContacts, createTracks, createDrops, createAir, createBirds, createBalloons, createRain, createConfetti } from './effects.js';

// The grade rides on three's custom tone mapping, so it costs no extra pass and shows in saved photos.
const TONE_CHUNK = THREE.ShaderChunk.tonemapping_pars_fragment;
function gradeTones([exposure, saturation, contrast, ...tint]) {
  const n = (v) => v.toFixed(3);
  THREE.ShaderChunk.tonemapping_pars_fragment = TONE_CHUNK.replace('vec3 CustomToneMapping( vec3 color ) { return color; }',
    `vec3 CustomToneMapping( vec3 color ) {
      color = ACESFilmicToneMapping( color );
      color = mix( vec3( dot( color, vec3( 0.2126, 0.7152, 0.0722 ) ) ), color, ${n(saturation)} );
      color = mix( color, color * color * ( 3.0 - 2.0 * color ), ${n(contrast)} );
      return saturate( color * vec3( ${tint.map(n).join(', ')} ) );
    }`);
  return exposure;
}

export function createRenderer(canvas, engine, colours) {
  // anti-aliasing is fixed once the context exists, so a mid-session switch of preset leaves it as it was
  const gl = new THREE.WebGLRenderer({ canvas, antialias: colours?.quality !== 'low', powerPreference: 'high-performance' });
  const guard = createResolutionGuard(gl);
  gl.shadowMap.enabled = true;
  gl.shadowMap.type = THREE.PCFShadowMap;
  gl.toneMapping = THREE.CustomToneMapping;

  const scene = new THREE.Scene();
  const env = createEnvironment(scene, engine.style, colours?.night, engine.wet, engine.seed);
  // night rides: a helmet lamp that looks where the bike points
  const lamp = colours?.night ? new THREE.SpotLight(0xfff0d0, 320, 80, 0.9, 0.75, 1.4) : null;
  if (lamp) scene.add(lamp, lamp.target);
  const ahead = new THREE.Vector3(), heading = new THREE.Quaternion();
  const chase = createChaseCamera(engine);
  const trail = trailIndex(engine);
  const terrain = createTerrain(engine, trail, gl.capabilities.getMaxAnisotropy());
  scene.add(terrain);
  scene.add(createFeatures(engine, gl.capabilities.getMaxAnisotropy()));
  const contacts = createContacts(engine, colours?.night);
  scene.add(contacts.object);
  const scenery = createScenery(engine, trail, colours?.night, contacts);
  scene.add(scenery);
  const props = createProps(engine, trail, engine.style, colours?.night, contacts);
  scene.add(props);

  const bike = createBike(engine), dust = createDust(colours?.night ? 0x2a2622 : engine.wet ? 0x4a3828 : biomeOf(engine).dust), streaks = createStreaks(), landing = createLandingShadow(engine), tracks = createTracks(engine);
  const spray = engine.wet ? createDust(colours?.night ? 0x8a9ab0 : 0xe4eef8, true) : null;
  if (spray) scene.add(spray.object);
  scene.add(tracks.object, bike.object, dust.object, streaks.object, createGates(engine, colours?.night), createLipMarkers(engine), createCornerSigns(engine), landing.object, createBoss(engine));
  gl.toneMappingExposure = gradeTones(env.grade);
  bike.setLook(colours);
  bike.setBike(colours?.bike);

  const ghost = createBike(engine, new THREE.MeshBasicMaterial({ color: 0x8fd6ff, transparent: true, opacity: 0.4, depthWrite: false, toneMapped: false }));
  ghost.object.visible = false;
  ghost.setBike(colours?.bike);
  scene.add(ghost.object);
  const last = new THREE.Vector3(), here = new THREE.Vector3(), still = [0, 0, 0];
  let ghostSpeed = 0;
  function drawGhost(dt, g, rider) {
    // hidden while it would sit inside the rider, as at the start line
    ghost.object.visible = !!g && here.fromArray(g.pos).distanceTo(rider) > 1.2;
    if (!g) return;
    here.fromArray(g.pos);
    if (dt > 0) ghostSpeed = Math.min(last.distanceTo(here) / dt, 30);
    last.copy(here);
    const airborne = g.pos[1] - engine.height(g.pos[0], g.pos[2]) > 0.9;
    ghost.update(dt, { pos: g.pos, quat: g.quat, vel: still, speed: ghostSpeed, airborne });
  }

  const air = engine.wet ? createRain(colours?.night) : createAir(biomeOf(engine).air);
  scene.add(air.object);
  const birds = createBirds();
  if (!colours?.night && !engine.wet) scene.add(birds.object);
  const lift = engine.style === 2 ? null : createLift(engine, trail); // no resort out in the canyon
  if (lift) scene.add(lift.object);
  const drops = engine.wet ? createDrops() : null;
  if (drops) scene.add(drops.object);
  const confetti = createConfetti();
  scene.add(confetti.object);
  const balloons = createBalloons();
  if (!colours?.night && !engine.wet && engine.style !== 1) scene.add(balloons.object); // grounded in bad weather
  let width = 0, height = 0, reach = 1, helmetCam = false;
  const trunks = engine.obstacles.filter((o) => o.type === 'tree');
  // 0 in the open, 1 once the lens or the line to the rider is under a tree's branches
  const among = (a, b) => {
    // squared distances: Math.hypot over every trunk allocates each frame
    const mx = (a.x + b.x) / 2, mz = (a.z + b.z) / 2;
    let near = 1e9;
    for (const o of trunks) near = Math.min(near, (o.x - a.x) ** 2 + (o.z - a.z) ** 2, (o.x - mx) ** 2 + (o.z - mz) ** 2);
    return THREE.MathUtils.clamp((5.5 - Math.sqrt(near)) / 2, 0, 1);
  };
  let airVy = null; // vertical speed on the last airborne frame, to size the landing
  let slowing = 0, was = 0; // m/s² of speed being lost: the engine doesn't report the brake lever
  function setQuality(quality) {
    const low = quality === 'low';
    env.sun.castShadow = !low;
    terrain.userData.detail.value = low ? 0 : 1;
    guard.cap(low ? 1 : 1.5);
    reach = low ? 0.6 : 1;
    width = 0; // resize on the next frame
  }
  setQuality(colours?.quality);
  // shaders and textures go to the GPU while the menu is up, not on first sight mid-run
  const warm = () => {
    scene.traverse((o) => [o.material ?? []].flat().forEach((m) => Object.values(m).forEach((v) => v?.isTexture && v.image && gl.initTexture(v))));
    gl.compileAsync(scene, chase.camera);
  };
  THREE.DefaultLoadingManager.onLoad = warm; // the models arrive after this
  warm();
  return {
    setLook: bike.setLook,
    setBike(id) { bike.setBike(id); ghost.setBike(id); },
    setQuality,
    setCamera(mode) { helmetCam = mode === 'helmet'; },
    setShake(on) { chase.setShake(on); },
    draw(dt, s) {
      const w = canvas.clientWidth, h = canvas.clientHeight;
      if (guard(dt) || w !== width || h !== height) {
        gl.setSize(width = w, height = h, false);
        chase.camera.aspect = w / h;
        chase.camera.updateProjectionMatrix();
      }
      if (s.photo) {
        bike.setHelmetCam(false);
        // Pose the rider even here: the menus' turntable may be the first thing to draw them, and without
        // this their arms stick straight out. Frozen mid-ride; a stopped rider may still settle onto a foot.
        bike.update(s.speed < 0.5 && !s.airborne && !s.crashed ? dt : 0, s);
        landing.update(s);
        chase.orbit(bike.focus, s.quat, s.photo); // nothing else moves
      }
      else {
        const first = helmetCam && !s.view && !s.crashed; // a crash is watched from outside
        bike.setHelmetCam(first);
        bike.update(dt, s);
        if (bike.hit.speed) {
          dust.burst(bike.hit.at, Math.min(90, bike.hit.speed * 14));
          chase.thump(Math.min(bike.hit.speed, 7));
          bike.hit.speed = 0;
        }
        // a landing: how much downward speed the ground just took away (not a restart, which jumps across the map)
        if (airVy && !s.airborne && !s.crashed && Math.hypot(s.pos[0] - airVy[1], s.pos[2] - airVy[2]) < 3) {
          const hit = s.vel[1] - airVy[0];
          if (hit > 1.5) {
            chase.thump(Math.min(hit, 10));
            dust.land(s, hit);
            spray?.land(s, hit);
          }
        }
        airVy = s.airborne && !s.crashed ? [s.vel[1], s.pos[0], s.pos[2]] : null;
        drawGhost(dt, s.ghost, bike.focus);
        landing.update(s);
        if (dt > 0) slowing += ((was - s.speed) / dt - slowing) * Math.min(dt * 12, 1);
        was = s.speed;
        // hard on the brakes: the tyres bite like in a drift, with a dark mark and more dirt thrown up
        const tyre = slowing > 4.5 && !s.airborne && !s.crashed ? { ...s, slip: 0.2 } : s;
        tracks.update(tyre);
        confetti.update(dt, s);
        dust.update(dt, tyre, height * gl.getPixelRatio() * 0.8);
        spray?.update(dt, tyre, height * gl.getPixelRatio() * 0.8);
        if (s.view) chase.orbit(bike.focus, s.quat, s.view);
        else chase.update(dt, s.crashed ? { ...s, pos: bike.focus.toArray() } : s, first); // follow the thrown rider
        streaks.update(dt, s.speed, chase.camera);
      }
      streaks.object.visible = !s.photo && !s.view;
      if (drops) {
        drops.object.visible = helmetCam && !s.photo && !s.view && !s.crashed;
        drops.update(dt, height * gl.getPixelRatio());
      }
      env.update(bike.focus, chase.camera);
      // a rider lying under a tree after a crash, or framed by a replay or photo camera: see through the foliage up to them
      // riding among trees does the same, fading in by how deep under the branches the camera is
      const past = Math.max(0, chase.camera.position.distanceTo(bike.focus) + 1.5 - 3.5);
      scenery.userData.clear.value = 3.5 + past * (s.crashed || s.view || s.photo ? 1 : among(chase.camera.position, bike.focus));
      // Stepped by nothing in a photo, not skipped: a scene first drawn that way (the menus' turntable) would
      // otherwise show the birds and balloons heaped on the start line, as black shards under the bike.
      const step = s.photo ? 0 : dt;
      air.update(step, chase.camera, height * gl.getPixelRatio() * 0.8);
      birds.update(step, bike.focus);
      balloons.update(step, bike.focus);
      lift?.update(step);
      scenery.userData.wind.value += step;
      props.userData.time.value += step;
      props.userData.rider.copy(bike.focus);
      terrain.userData.time.value += step;
      if (lamp) {
        ahead.set(0, 0, -1).applyQuaternion(heading.fromArray(s.quat)).setY(0).normalize();
        lamp.position.copy(bike.focus).addScaledVector(ahead, 0.25).y += 1.9;
        lamp.target.position.copy(bike.focus).addScaledVector(ahead, 11);
      }
      scenery.userData.cull(chase.camera.position, reach);
      props.userData.cull(chase.camera.position, reach);
      cullTerrain(terrain, chase.camera.position);
      gl.render(scene, chase.camera);
    },
  };
}
