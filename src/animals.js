// รายชื่อสัตว์ — เพิ่มสัตว์ตัวใหม่: วางไฟล์ public/models/<สัตว์>_cute.glb และ <สัตว์>_real.glb
// แล้วเพิ่มบล็อกใหม่ในรายการ ANIMALS ด้านล่าง (ไม่ต้องแก้ main.js)
//
//   height : ความสูงตัวสัตว์ในโลกจริง (เมตร) — ใช้ย่อ/ขยายโมเดลให้พอดี
//   motion : ชื่อท่าทางใน MOTIONS ด้านล่าง

export const STYLES = ['cute', 'real'];
export const STYLE_LABEL = { cute: 'น่ารัก', real: 'สมจริง' };

export const ANIMALS = {
  hornbill: {
    name: 'นกกก',
    styles: {
      cute: { file: 'hornbill_cute.glb', height: 0.9, motion: 'bouncy' },
      real: { file: 'hornbill_real.glb', height: 0.8, motion: 'calm' },
    },
  },
  // ตัวอย่างสัตว์ตัวถัดไป:
  // gaur: { name: 'กระทิง', styles: { cute: { file: 'gaur_cute.glb', height: 1.2, motion: 'bouncy' }, real: { ... } } },
};

// ท่าทางด้วยโค้ด (โมเดลไม่มีกระดูก) — pivot คือกลุ่มที่ห่อโมเดล, t คือเวลาเป็นวินาที
export const MOTIONS = {
  // แบบน่ารัก: โยกตัว + กระโดดดึ๋งทุก 3 วินาที
  bouncy(pivot, t) {
    pivot.rotation.z = Math.sin(t * 1.2) * 0.06;
    pivot.rotation.y = Math.sin(t * 0.6) * 0.15;
    const ph = (t % 3) / 3;
    pivot.position.y = ph < 0.2 ? Math.sin((ph / 0.2) * Math.PI) * 0.25 : 0;
    pivot.scale.setScalar(1);
  },
  // แบบสมจริง: นิ่งกว่า โยกเบาๆ หันหัวช้าๆ เป็นช่วงๆ ไม่กระโดด
  calm(pivot, t) {
    pivot.rotation.z = Math.sin(t * 0.8) * 0.02;
    // หันตัวไปมาช้าๆ แล้วหยุดนิ่งช่วงหนึ่ง (smoothstep บนคลื่นช้า)
    const w = Math.sin(t * 0.35);
    const hold = Math.max(-1, Math.min(1, w * 2.2));
    pivot.rotation.y = hold * 0.4;
    pivot.position.y = 0;
    pivot.scale.setScalar(1 + Math.sin(t * 1.6) * 0.006); // หายใจเบาๆ
  },
};
