// sceneHub.js — รวมฉากหลายชนิด (ช้าง, ตะกอง ฯลฯ) ให้ main.js เรียกผ่านทางเดียว
// แต่ละฉากต้องมี: has(id) nameOf(id) animalsOf(id) show hide hideKeepPlace update rareMoment activeId shown targetWorld
// (ไม่บังคับ) needsTap/tap, spraying, info, lockPlace
export function createHub(impls) {
  const owner = (id) => impls.find((i) => i.has(id));
  const active = () => impls.find((i) => i.activeId());
  return {
    has: (id) => !!id && !!owner(id),
    nameOf: (id) => owner(id).nameOf(id),
    animalsOf: (id) => owner(id).animalsOf(id),
    show: (id, reuse) => owner(id).show(id, reuse),
    lockPlace: (id) => { const o = owner(id); if (o.lockPlace) o.lockPlace(id); },
    hide: () => impls.forEach((i) => i.hide()),
    hideKeepPlace: () => impls.forEach((i) => i.activeId() && i.hideKeepPlace()),
    update: (dt, t) => impls.forEach((i) => i.update(dt, t)),
    rareMoment: () => { for (const i of impls) { const r = i.rareMoment(); if (r) return r; } return null; },
    activeId: () => { const a = active(); return a ? a.activeId() : null; },
    shown: () => impls.some((i) => i.shown()),
    spraying: () => impls.some((i) => i.spraying && i.spraying()),
    targetWorld: (out) => { const a = impls.find((i) => i.shown()); return a ? a.targetWorld(out) : out.set(0, 0, 0); },
    needsTap: () => impls.some((i) => i.needsTap && i.needsTap()),
    tap: () => { const a = impls.find((i) => i.needsTap && i.needsTap()); return a ? a.tap() : false; },
    info: () => { const a = active(); return a && a.info ? a.info() : []; },
    impl: (pred) => impls.find(pred),
    subjects: () => { const a = impls.find((i) => i.shown() && i.subjects); return a ? a.subjects() : null; },   // สัตว์ที่มองเห็นในฉากแบบหลายตัว ({ id, box })
  };
}
