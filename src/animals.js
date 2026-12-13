// รายชื่อสัตว์ — เพิ่มสัตว์ตัวใหม่: วางไฟล์ public/models/<สัตว์>_cute.glb และ <สัตว์>_real.glb
// แล้วเพิ่มบล็อกใหม่ในรายการ ANIMALS ด้านล่าง (ไม่ต้องแก้ main.js)
//
//   height : ความสูงตัวสัตว์ในโลกจริง (เมตร) — ใช้ย่อ/ขยายโมเดลให้พอดี
//   motion : ชื่อท่าทางใน MOTIONS ด้านล่าง
//   fly    : (ไม่บังคับ) { file, frames? } โมเดลท่าบิน ใช้สเกลเดียวกับท่ายืน — มีแล้วสัตว์จะบินเข้ามาลงเกาะตอนถึงจุด
//            file = ท่ากางปีกท่าเดียว (ไม่มีกระดูก) — ปีกกระพือด้วย WingFlapper (src/wings.js) ดัด vertex
//            wings.params = ค่าที่คัดลอกจากหน้าทดสอบ แยก cute / real ({} = ค่าเริ่มต้น + เดาแกนปีกอัตโนมัติ)
//   drink  : (ไม่บังคับ) { params } สัตว์สี่ขาท่ากินน้ำด้วย QuadrupedAnimator (src/drink.js) — params = ค่าที่คัดลอกจากหน้าทดสอบ แยก cute / real
//   sounds : (ไม่บังคับ) ที่ระดับสัตว์ { call, land } ชื่อไฟล์เสียงใน public/sounds/ (mp3 หรือ m4a) ไม่มีไฟล์ = เงียบ

import { HEKZGO_FLY } from './wings.js';      // พารามิเตอร์ปีกของแฮ็คส์โก้ (BL จูนใน wings.js)

export const STYLES = ['cute', 'real'];
export const STYLE_LABEL = { cute: 'น่ารัก', real: 'สมจริง' };

// พารามิเตอร์ TigerScene แยกไว้ให้ BL จูน (ดูค่าทั้งหมดและความหมายที่ TIGER_DEFAULTS ใน src/tiger.js)
// cute: ค่าจากหน้าทดสอบของ BL ; real: ยังไม่ได้จูน = ค่าเริ่มต้น ; sleepTurn / alertTurn (องศา) แก้ทิศถ้าหันผิดตอนเปลี่ยนเป็นท่านอน
// (lickHead ของเวอร์ชันเก่าเลิกใช้แล้ว — เวอร์ชันใหม่ใช้ lieHead ซึ่งเป็นตำแหน่งหัวของโมเดลตื่น ใช้ค่าเริ่มต้นไปก่อน)
export const TIGER_PARAMS = {
  cute: { legTop: 0.38, headStart: 0.7, walkSpeed: 0.45 },
  real: {},
};

export const ANIMALS = {
  hornbill: {
    name: 'นกกก',
    sounds: { call: 'hornbill_call.mp3', land: 'hornbill_land.mp3', voice: 'hornbill_call.mp3' },
    styles: {
      // นกนำทาง "แฮ็คส์โก้" (hekzgo.glb: นกกกใส่สายกล้อง) = ท่าเกาะที่หัวเรือ ใช้ทั้งสองสไตล์
      //   ท่าบินยังเป็นนกกกเดิม (hornbill_*_fly.glb กางปีกสำหรับ WingFlapper) แล้วค่อยๆ จางสลับเป็นแฮ็คส์โก้ตอนลงเกาะ (main.js: landSwap)
      //   ถ้ามีโมเดลแฮ็คส์โก้กางปีก ให้เปลี่ยน fly.file เป็นไฟล์นั้น (ตัวสลับจะไม่เห็นรอยต่อ)
      cute: { file: 'hekzgo.glb', height: 0.65, motion: 'bouncy',
        // wings: หัวของนกน่ารักกว้าง ~27% ของครึ่งปีก ค่าเริ่มต้น shoulder 0.16 จึงดึงหัวยืดตอนกระพือ → เลื่อนจุดเริ่มปีกออกไป 0.32
        fly: { file: 'hekzgo_fly.glb', wings: { params: HEKZGO_FLY } },
        flock: { file: 'hornbill_cute_fly.glb', wings: { params: { shoulder: 0.32, elbow: 0.62 } } } },
      real: { file: 'hekzgo.glb', height: 0.7, motion: 'calm', fly: { file: 'hekzgo_fly.glb', wings: { params: HEKZGO_FLY } }, flock: { file: 'hornbill_real_fly.glb', wings: { params: {} } } },
    },
  },
  // กวางม้า (Sambar) กินน้ำ (QuadrupedAnimator ผ่าน drink.js) + ท่าเงยหัวหูตั้งระวังภัยเป็นระยะ (src/alert.js) ใช้กับ checkpoint {"animal":"deer"}
  //   drink.axis: บังคับแกนลำตัว (ตัวน่ารักหูกางกว้างกว่าลำตัว animator เลือกแกนผิด) ; headMinY: ตัวกรองความสูงของหัว (กันขาหน้าถูกดัดตามหัว)
  //   drink.sink:'muzzle' = ยืนจมลงจนจมูกแตะผิวน้ำตอนก้มสุด (หัวสูงเกินกว่าจะก้มถึงพื้น) ; muzzleYMax: จมูกอยู่ต่ำกว่าระดับนี้ (สัดส่วนความสูง) ; dist: ระยะวาง (ม.)
  //   drink.ears: ส่วนที่เป็นหู (สัดส่วนของตัว) สำหรับท่าหูตั้ง ; drink.alert: จังหวะและท่าระวังภัย
  //   height = ความสูงรวมเขา/หู: กวางม้าจริงสูงที่ไหล่ ~1.3 ม. (รวมเขา ~1.9 ม.) ค่าเป็นประมาณ
  deer: {
    name: 'กวางม้า',
    sounds: { voice: 'deer_voice.mp3' },     // เสียงตอนสัตว์ปรากฏ (สังเคราะห์เอง; ช้าง = เสียงจริง CC0 — ดู docs/sound-credits.md)
    styles: {
      cute: { file: 'deer_cute.glb', height: 1.1, motion: 'still',
        drink: { axis: 'z', headMinY: 0.47, sink: 'muzzle', muzzleYMax: 0.66, dist: 8,
          params: { neckStart: 0.42, neckEnd: 0.62, pivotY: 0.55, maxPitch: 55 },
          ears: { tMin: 0.4, latMin: 0.35, latMax: 1, yMin: 0.76, yMax: 1, roll: 34, swivel: 12 },
          alert: { upPitch: 14, scanYaw: 28 } } },
      real: { file: 'deer_real.glb', height: 1.8, motion: 'still',
        drink: { sink: 'muzzle', muzzleYMax: 0.72, dist: 8,
          params: { neckStart: 0.64, neckEnd: 0.84, pivotY: 0.58, maxPitch: 70 },
          ears: { tMin: 0.8, latMin: 0.34, latMax: 1, yMin: 0.66, yMax: 0.75, roll: 30, swivel: 14 },
          alert: { upPitch: 16, scanYaw: 28 } } },
    },
  },
  // ลิงกัง: แม่ลิงหาเหาให้ลูก (แม่+ลูกในโมเดลเดียว) — ตัวขยับ src/macaque.js, ฉาก src/macaqueScene.js (checkpoint {"scene":"macaque_family"})
  //   params = MacaqueFamily (ดู MACAQUE_DEFAULTS ใน macaque.js): พิกัดในพิกัดดิบของไฟล์ GLB (กึ่งกลาง 0,0,0 ; +Z หน้า) วัดจากภาพเรนเดอร์ ไม่ใช่ค่าจากหน้าทดสอบของ BL
  //   momSeeds/babySeeds/handSeeds = จุดตั้งต้นแบ่งแม่/ลูกตามระยะผิว (ตาข่ายหลอมเป็นชิ้นเดียว) ; reach/eatBow/eatTurn = ท่ากินเหา (ยกมือพอประมาณ + แม่ก้มหน้ามารับ)
  //   height = ความสูงตอนนั่ง (เมตร) ค่าประมาณ ; dist = ระยะวาง (เมตร)
  macaque: {
    name: 'ลิงกัง',
    sounds: { voice: 'macaque_voice.mp3' },     // เสียงตอนสัตว์ปรากฏ (สังเคราะห์เอง; ช้าง = เสียงจริง CC0 — ดู docs/sound-credits.md)
    styles: {
      cute: { file: 'macaque_grooming_cute.glb', height: 1.3, dist: 5, motion: 'still',
        macaque: { params: { momSeeds: [[0, -0.5, -0.35], [0, 0.4, -0.1]], babySeeds: [[0, -0.7, 0.45], [0, -0.32, 0.41], [0, -0.1, 0.55], [0.18, -0.2, 0.42], [-0.18, -0.2, 0.42]],
          shoulder: [0.38, -0.07, -0.22], elbow: [0.4, -0.4, -0.1], hand: [0.22, -0.13, 0.33], handSeeds: [[0.1, -0.05, 0.38], [0.28, -0.08, 0.3]], handSeedUp: 0.06,
          mouth: [0, 0.07, 0.3], armRad: 0.13, neck: [0, -0.02, -0.15], neckY: -0.02, headMaxX: 0.8, breathOrigin: [0, -0.95, 0.45], reach: 0.28, eatBow: 17, eatTurn: 10 } } },
      real: { file: 'macaque_grooming_real.glb', height: 1.1, dist: 5, motion: 'still',
        macaque: { params: { momSeeds: [[0, -0.1, -0.35], [0, 0.6, -0.1]], babySeeds: [[0, -0.55, 0.35], [0, -0.2, 0.52], [0.14, -0.12, 0.42], [-0.14, -0.12, 0.42]],
          shoulder: [0.43, 0.45, -0.2], elbow: [0.5, -0.11, -0.26], hand: [0.19, 0.03, 0.42], handSeeds: [[0.07, 0.07, 0.46], [0.28, 0.05, 0.38]], handSeedUp: 0.06,
          mouth: [0, 0.36, 0.34], armRad: 0.17, neck: [0, 0.3, -0.12], neckY: 0.3, headMaxX: 0.42, breathOrigin: [0, -0.95, 0.4], reach: 0.24, eatBow: 25, eatTurn: 10 } } },
    },
  },
  // เสือโคร่ง (จุดลับรอยเท้าเสือ ตอนเย็น-ค่ำ): เดินจากตลิ่งมานอนหลับ — ผู้เล่นเข้าใกล้ (GPS) แล้วตื่นขึ้นมามองกล้อง
  //   คลาส TigerScene ใน src/tiger.js (BL), ฉากใน src/tigerScene.js
  //   file = โมเดลเดิน (ยืน), sleep.file = นอนหลับ, alert.file = นอนเงยหน้าตื่น (สลับตามสไตล์) ; length = ความยาวแนวนอนของทั้งสามโมเดล (เมตร) normalize ให้เท่ากัน
  //   wakeRadius / sleepRadius = ระยะ GPS (ม.) ที่เสือตื่น / กลับไปหลับ (sleepRadius > wakeRadius กันกระพริบ)
  //   params = TIGER_PARAMS ด้านบน (แยกไว้ให้ BL จูน) ; ถ้าเสือหันผิดทางตอนเปลี่ยนเป็นท่านอน ปรับ lieTurn (องศา)
  tiger: {
    name: 'เสือโคร่ง',
    sounds: { voice: 'tiger_voice.mp3' },     // เสียงตอนสัตว์ปรากฏ (สังเคราะห์เอง; ช้าง = เสียงจริง CC0 — ดู docs/sound-credits.md)
    styles: {
      cute: { file: 'tiger_cute.glb', sleep: { file: 'tiger_sleep_cute.glb' }, alert: { file: 'tiger_alert_cute.glb' }, length: 1.7, motion: 'still', tiger: { params: TIGER_PARAMS.cute, wakeRadius: 15, sleepRadius: 23 } },
      real: { file: 'tiger_real.glb', sleep: { file: 'tiger_sleep_real.glb' }, alert: { file: 'tiger_alert_real.glb' }, length: 2.6, motion: 'still', tiger: { params: TIGER_PARAMS.real, wakeRadius: 15, sleepRadius: 23 } },
    },
  },
  // ชะนี (สัตว์ลับ จุดที่ 9 gibbon_secret): ห้อยโหนกิ่งไม้เหนือน้ำ — GibbonRig (src/gibbon.js ดัด vertex ไม่มีกระดูก) · ฉากใน src/gibbonScene.js
  //   height = ความสูงตอนยืนตรง (เมตร) ค่าประมาณ ; gibbon.params = ค่าแยกแขน/ขา/หัวเป็นสัดส่วนของตัว (ดู GIBBON_DEFAULTS) ; ดูผลด้วย node tools/gibbon-preview.mjs
  gibbon: {
    name: 'ชะนี',
    sounds: { voice: 'gibbon_voice.mp3' },     // เสียงตอนสัตว์ปรากฏ (สังเคราะห์เอง; ช้าง = เสียงจริง CC0 — ดู docs/sound-credits.md)
    styles: {
      cute: { file: 'gibbon_cute.glb', height: 1.7, motion: 'still', gibbon: { params: {} } },
      real: { file: 'gibbon_real.glb', height: 1.6, motion: 'still', gibbon: { params: {} } },
    },
  },
  // ตะกอง (Chinese water dragon): ตัวขยับ src/takong.js (ผงกหัว หางกระดิก ด้วยการดัด vertex) — ฉากอยู่ที่ src/takongScene.js
  //   length = ความยาวตัวจริงตามแนวนอนสุดท้าย (เมตร) ใช้แทน height เพราะตัวแบน ; tint = คูณสีพื้นผิว (สมจริง: เขียวเข้มขึ้นเล็กน้อย)
  takong: {
    name: 'ตะกอง',
    sounds: { voice: 'takong_voice.mp3' },     // เสียงตอนสัตว์ปรากฏ (สังเคราะห์เอง; ช้าง = เสียงจริง CC0 — ดู docs/sound-credits.md)
    styles: {
      cute: { file: 'takong_cute.glb', length: 1.0, motion: 'still',
        takong: { params: { headStart: 0.62, headEnd: 0.78, neckY: 0.55, headMinY: 0.35, tailRootT: 0.3, tailAmp: 0.11, bobPitch: 13 } } },
      real: { file: 'takong_real.glb', length: 0.8, motion: 'still', tint: 0xc7e6be,
        takong: { params: { tailAmp: 0.08, headStart: 0.8, headEnd: 0.91 } } },
    },
  },
  // ช้าง: แม่ + ลูก (2 สไตล์) ใช้ ElephantAnimator (src/elephant.js) — ดูฉากใน src/elephantScenes.js
  // TODO(BL): วางค่า params จากหน้าทดสอบที่ ele.params (แยก แม่/ลูก × cute/real) — {} = ใช้ค่าเริ่มต้น + เดางวงอัตโนมัติ
  // height ยังเป็นค่าประมาณ (ช้างเอเชียตัวเมียสูงที่ไหล่ ~2.2–2.5 ม., ลูก ~1.1–1.4 ม.)
  // ไฟล์: แม่ = elephant_mom_cute / elephant_real, ลูก = elephant_cute / elephant_calf_real (ผมตีความตามชื่อไฟล์ ถ้าสลับให้แก้ตรงนี้)
  elephant: {
    name: 'ช้างป่า',
    sounds: { voice: 'elephant_voice.mp3' },     // เสียงตอนสัตว์ปรากฏ (สังเคราะห์เอง; ช้าง = เสียงจริง CC0 — ดู docs/sound-credits.md)
    styles: {
      cute: { file: 'elephant_mom_cute.glb', height: 2.0, motion: 'still', ele: { params: {} } },
      real: { file: 'elephant_real.glb', height: 2.6, motion: 'still', ele: { params: {} } },
    },
  },
  elephant_calf: {
    name: 'ลูกช้าง',
    styles: {
      cute: { file: 'elephant_cute.glb', height: 1.2, motion: 'still', ele: { params: {} } },
      real: { file: 'elephant_calf_real.glb', height: 1.4, motion: 'still', ele: { params: {} } },
    },
  },
  // ของประกอบฉาก (ไม่ใช่สัตว์): กอกล้วยป่า 3 ต้น กว้าง ≈ 2.07 เท่าของความสูง
  wild_banana: {
    name: 'กอกล้วยป่า',
    styles: {
      cute: { file: 'wild_banana.glb', height: 2.0, motion: 'still' },
      real: { file: 'wild_banana.glb', height: 2.0, motion: 'still' },
    },
  },
  gaur: {
    name: 'กระทิง',
    sounds: { voice: 'gaur_voice.mp3' },     // เสียงตอนสัตว์ปรากฏ (สังเคราะห์เอง; ช้าง = เสียงจริง CC0 — ดู docs/sound-credits.md)
    styles: {
      // TODO(BL): วางค่า params จากหน้าทดสอบที่นี่ (แยก cute / real) — {} = ใช้ค่าเริ่มต้นของ DEFAULTS ใน drink.js ซึ่งอาจดัดคอไม่ตรงจุด
      // height = ความสูงตัวในโลกจริง (เมตร) ยังเป็นค่าประมาณ: กระทิงจริงสูงที่ไหล่ราว 1.6–1.9 ม.
      cute: { file: 'gaur_cute.glb', height: 1.3, motion: 'still', drink: { params: {} } },
      real: { file: 'gaur_real.glb', height: 1.7, motion: 'still', drink: { params: {} } },
    },
  },
};

// ท่าทางด้วยโค้ด (โมเดลไม่มีกระดูก) — pivot คือกลุ่มที่ห่อโมเดล, t คือเวลาเป็นวินาที
export const MOTIONS = {
  // ไม่ขยับ (สัตว์ที่ใช้ QuadrupedAnimator ขยับเองอยู่แล้ว)
  still(pivot) { pivot.rotation.set(0, 0, 0); pivot.position.y = 0; pivot.scale.setScalar(1); },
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
