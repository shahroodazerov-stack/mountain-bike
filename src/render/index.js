// Placeholder renderer. Owner: graphics thread.
import * as THREE from 'three';

export function createRenderer(canvas, engine) {
  const gl = new THREE.WebGLRenderer({ canvas, antialias: true });
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x9cc4e4);
  const camera = new THREE.PerspectiveCamera(70, 1, 0.1, 2000);
  scene.add(new THREE.HemisphereLight(0xffffff, 0x445533, 2.5));

  const geo = new THREE.PlaneGeometry(200, 1700, 100, 850).rotateX(-Math.PI / 2).translate(0, 0, -800);
  const a = geo.attributes.position;
  for (let i = 0; i < a.count; i++) a.setY(i, engine.height(a.getX(i), a.getZ(i)));
  geo.computeVertexNormals();
  scene.add(new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ color: 0x6b8f3a })));

  const bike = new THREE.Mesh(new THREE.BoxGeometry(0.4, 1.2, 1.6).translate(0, 0.6, 0),
    new THREE.MeshLambertMaterial({ color: 0xdd5522 }));
  scene.add(bike);

  return {
    draw(dt, s) {
      const w = canvas.clientWidth, h = canvas.clientHeight;
      if (canvas.width !== w || canvas.height !== h) {
        gl.setSize(w, h, false);
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
      }
      bike.position.fromArray(s.pos);
      bike.quaternion.fromArray(s.quat);
      camera.position.set(0, 2.5, 6).applyQuaternion(bike.quaternion).add(bike.position);
      camera.lookAt(s.pos[0], s.pos[1] + 1, s.pos[2]);
      gl.render(scene, camera);
    },
  };
}
