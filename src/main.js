// Placeholder loop. Owner: gameplay thread.
import { createEngine } from './engine.js';
import { createRenderer } from './render/index.js';

const engine = await createEngine(1);
const renderer = createRenderer(document.getElementById('game'), engine);
const keys = new Set();
addEventListener('keydown', (e) => { keys.add(e.code); if (e.code === 'KeyR') engine.reset(); });
addEventListener('keyup', (e) => keys.delete(e.code));
const k = (c) => (keys.has(c) ? 1 : 0);

let last = performance.now();
function frame(now) {
  const dt = Math.min((now - last) / 1000, 0.05);
  last = now;
  engine.step(dt, {
    steer: k('KeyD') - k('KeyA'), throttle: k('KeyW'), brake: k('KeyS'),
    jump: keys.has('Space'), lean: k('ArrowUp') - k('ArrowDown'),
  });
  renderer.draw(dt, engine.state());
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
