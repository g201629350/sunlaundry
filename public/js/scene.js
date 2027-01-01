import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

// 座標：x 東、y 高、-z 北
export function createScene(el) {
  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.shadowMap.enabled = true;
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  el.appendChild(renderer.domElement);
  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#e8f1ee');
  const camera = new THREE.PerspectiveCamera(50, 1, 1, 3000);
  camera.position.set(0, 220, 260);
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.maxPolarAngle = Math.PI / 2.05;

  const ground = new THREE.Mesh(new THREE.PlaneGeometry(800, 800), new THREE.MeshLambertMaterial({ color: '#cfdcd3' }));
  ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true; scene.add(ground);
  scene.add(new THREE.AmbientLight('#ffffff', 0.9));
  const light = new THREE.DirectionalLight('#fff1c4', 2);
  light.castShadow = true; light.shadow.mapSize.set(2048, 2048);
  Object.assign(light.shadow.camera, { left: -400, right: 400, top: 400, bottom: -400, near: 1, far: 1500 });
  scene.add(light);
  const sun = new THREE.Mesh(new THREE.SphereGeometry(5, 16, 16), new THREE.MeshBasicMaterial({ color: '#ffb300' }));
  const me = new THREE.Mesh(new THREE.SphereGeometry(3, 16, 16), new THREE.MeshBasicMaterial({ color: '#e0005a' }));
  const group = new THREE.Group();
  scene.add(sun, me, group);

  let path = [], index = 0, last = 0;
  const vec = (az, alt, r) => {
    const a = az * Math.PI / 180, h = alt * Math.PI / 180;
    return new THREE.Vector3(Math.sin(a) * Math.cos(h) * r, Math.sin(h) * r, -Math.cos(a) * Math.cos(h) * r);
  };
  const place = () => {
    const p = path[index];
    sun.visible = !!p; light.visible = !!p;
    if (!p) return;
    sun.position.copy(vec(p.az, p.alt, 200));
    light.position.copy(vec(p.az, p.alt, 600));
    sun.material.color.set(p.lit ? '#ffb300' : '#8a8f98');
  };
  renderer.setAnimationLoop(time => {
    const w = el.clientWidth, h = el.clientHeight;
    if (!w || !h) return;
    if (renderer.domElement.width !== Math.floor(w * renderer.getPixelRatio())) {
      renderer.setSize(w, h); camera.aspect = w / h; camera.updateProjectionMatrix();
    }
    if (path.length && time - last > 200) { last = time; index = (index + 1) % path.length; place(); }
    renderer.render(scene, camera);
  });

  return {
    update(buildings, profile, height) {
      group.children.forEach(m => { m.geometry.dispose(); m.material.dispose(); });
      group.clear();
      for (const b of buildings) {
        const shape = new THREE.Shape(b.pts.map(([x, y]) => new THREE.Vector2(x, y)));
        const geo = new THREE.ExtrudeGeometry(shape, { depth: b.h, bevelEnabled: false });
        geo.rotateX(-Math.PI / 2);
        const mesh = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ color: b.estimated ? '#9fb8b2' : '#2f6f66' }));
        mesh.castShadow = mesh.receiveShadow = true;
        group.add(mesh);
      }
      me.position.set(0, height, 0);
      path = profile; index = Math.floor(profile.length / 2); place();
    }
  };
}
