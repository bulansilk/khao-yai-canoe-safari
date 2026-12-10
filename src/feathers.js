// feathers.js — ขนนกฟุ้งตอนนกลงเกาะ (burst เดียว ใช้ซ้ำได้)
// ใช้: const feathers = createFeathers(scene); feathers.burst(pos); feathers.update(dt) ทุกเฟรม
import * as THREE from 'three';

export function createFeathers(scene, { count = 22 } = {}) {
  // ขนนกรูปวงรีเรียว (ด้านยาว = แกน Y) สีตามนกกก: ดำ / ครีม / เหลืองนิดหน่อย
  const sh = new THREE.Shape(); sh.absellipse(0, 0, 0.048, 0.17, 0, Math.PI * 2, false);
  const geo = new THREE.ShapeGeometry(sh, 10);
  const colors = [0x1d1d1f, 0x1d1d1f, 0xf0e6c9, 0xf0e6c9, 0xe3b53f];
  const items = [];
  for (let i = 0; i < count; i++) {
    const mat = new THREE.MeshBasicMaterial({ color: colors[i % colors.length], side: THREE.DoubleSide, transparent: true, opacity: 0, depthWrite: false });
    const mesh = new THREE.Mesh(geo, mat); mesh.visible = false; mesh.frustumCulled = false; scene.add(mesh);
    items.push({ mesh, vel: new THREE.Vector3(), spin: new THREE.Vector3(), life: 0, seed: Math.random() * 6 });
  }
  return {
    burst(pos, k = 1) {
      for (const it of items) {
        it.mesh.position.set(pos.x + (Math.random() - 0.5) * 0.25, pos.y + (Math.random() - 0.3) * 0.2, pos.z + (Math.random() - 0.5) * 0.25);
        const a = Math.random() * Math.PI * 2, r = (0.5 + Math.random() * 1.4) * k;
        it.vel.set(Math.cos(a) * r, 0.7 + Math.random() * 1.3, Math.sin(a) * r);
        it.spin.set((Math.random() - 0.5) * 8, (Math.random() - 0.5) * 8, (Math.random() - 0.5) * 8);
        it.mesh.rotation.set(Math.random() * 6, Math.random() * 6, Math.random() * 6);
        it.life = 1.5 + Math.random() * 0.9; it.mesh.visible = true;
      }
    },
    update(dt) {
      for (const it of items) {
        if (it.life <= 0) continue;
        it.life -= dt;
        if (it.life <= 0) { it.mesh.visible = false; continue; }
        it.vel.multiplyScalar(Math.max(0, 1 - 2.2 * dt));      // แรงต้านอากาศ ช้าลงเร็ว
        it.vel.y -= 0.7 * dt;                                    // ร่วงช้าๆ แบบขนนก
        it.mesh.position.addScaledVector(it.vel, dt);
        it.mesh.position.x += Math.sin(it.life * 5 + it.seed) * 0.15 * dt;   // ส่ายซ้ายขวาตอนร่วง
        it.mesh.rotation.x += it.spin.x * dt; it.mesh.rotation.y += it.spin.y * dt; it.mesh.rotation.z += it.spin.z * dt;
        it.mesh.material.opacity = Math.min(1, it.life / 0.7);
      }
    },
    active: () => items.filter((i) => i.life > 0).length,
  };
}
