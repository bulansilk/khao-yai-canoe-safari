// ตัวดูโมเดล 3D สำหรับหน้าสัตว์ — ขนาดจริงเทียบคนสูง 1.7 ม. + เล่นท่า (MOTIONS ตัวเดียวกับเกม)
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MOTIONS } from '../../src/animals.js';

export function createViewer(host) {
  const renderer = new THREE.WebGLRenderer({ antialias: true }); renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  host.append(renderer.domElement); renderer.domElement.style.cssText = 'width:100%;height:100%;display:block';
  const scene = new THREE.Scene(); scene.background = new THREE.Color(0x0b130e);
  const cam = new THREE.PerspectiveCamera(40, 1, 0.05, 200);
  scene.add(new THREE.HemisphereLight(0xffffff, 0x445544, 1.6)); const sun = new THREE.DirectionalLight(0xffffff, 2); sun.position.set(3, 6, 4); scene.add(sun);
  scene.add(new THREE.GridHelper(10, 20, 0x35523f, 0x1d3526));
  // คนอ้างอิง 1.7 ม.
  const human = new THREE.Group();
  const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.22, 1.1, 4, 10), new THREE.MeshStandardMaterial({ color: 0x6a7a70, transparent: true, opacity: 0.55 })); body.position.y = 0.8;
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.12, 12, 10), body.material); head.position.y = 1.58; human.add(body, head); scene.add(human);
  const pivot = new THREE.Group(); scene.add(pivot);       // MOTIONS ขยับกลุ่มนี้ (เหมือน pivot ในเกม)
  const holder = new THREE.Group(); pivot.add(holder);
  let model = null, motion = 'still', height = 1, token = 0, t0 = performance.now(), spin = 0.3;
  const state = { size: null };

  function frame() { const h = Math.max(height, 1.7); cam.position.set(h * 1.4, h * 0.9, h * 2.2); cam.lookAt(0, h * 0.45, 0); }
  function resize() { const w = host.clientWidth || 300, h = host.clientHeight || 300; renderer.setSize(w, h, false); cam.aspect = w / h; cam.updateProjectionMatrix(); }
  new ResizeObserver(resize).observe(host); resize(); frame();

  function fit() {                                          // ย่อ/ขยายให้สูง = height (เมตร) วางบนพื้น กลางตัว
    if (!model) return;
    const ry = holder.rotation.y; holder.rotation.y = 0; pivot.rotation.set(0, 0, 0); pivot.position.set(0, 0, 0); pivot.scale.setScalar(1);   // วัดตอนไม่หมุน/ไม่ขยับ
    model.scale.setScalar(1); model.position.set(0, 0, 0); pivot.updateMatrixWorld(true);
    const b = new THREE.Box3().setFromObject(model), sz = b.getSize(new THREE.Vector3()); holder.rotation.y = ry;
    const k = height / (sz.y || 1); model.scale.setScalar(k);
    model.position.set(-(b.min.x + sz.x / 2) * k, -b.min.y * k, -(b.min.z + sz.z / 2) * k);
    state.size = { w: sz.x * k, d: sz.z * k, h: sz.y * k };
    human.position.set(-(sz.x * k) / 2 - 0.9, 0, 0); frame();
  }
  let raf = 0;
  const loop = () => { if (!host.isConnected) { renderer.dispose(); return; } api.tick(); raf = requestAnimationFrame(loop); };
  const api = {
    state,
    async load(url) {
      const my = ++token;
      try {
        const gltf = await new GLTFLoader().loadAsync(url);
        if (my !== token) return true;
        if (model) holder.remove(model);
        model = gltf.scene; holder.add(model); fit(); return true;
      } catch { if (my === token) { if (model) holder.remove(model); model = null; state.size = null; } return false; }
    },
    setHeight(h) { height = h > 0 ? h : 1; fit(); },
    setMotion(m) { motion = MOTIONS[m] ? m : 'still'; },
    tick() {
      const t = (performance.now() - t0) / 1000;
      holder.rotation.y = t * spin; MOTIONS[motion](pivot, t);
      renderer.render(scene, cam);
    },
    dispose() { cancelAnimationFrame(raf); renderer.dispose(); renderer.domElement.remove(); },
  };
  raf = requestAnimationFrame(loop);
  return api;
}
