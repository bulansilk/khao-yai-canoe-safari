// ทดสอบสวิตช์ฟีเจอร์: node test/features.test.mjs
import assert from 'node:assert/strict';
const F = await import('../src/features.js');
assert.equal(F.feature('telemetry'), false, 'ส่งข้อมูลนิรนามปิดเป็นค่าเริ่มต้น'); assert.equal(F.feature('scoring'), true); assert.equal(F.feature('nope'), false);
assert.equal(F.validateFeatures({ nope: true }), null); assert.equal(F.validateFeatures({ scoring: 1 }), null); assert.equal(F.validateFeatures([]), null);
assert.deepEqual(F.validateFeatures({ scoring: false }), { scoring: false });
assert(F.applyFeatures({ telemetry: true, claims: false })); assert.equal(F.feature('telemetry'), true); assert.equal(F.feature('claims'), false); assert.equal(F.feature('boatCode'), true, 'ที่ไม่ได้ระบุคงค่าเดิม');
assert.equal(F.applyFeatures({ bad: 1 }), false); assert.equal(F.feature('telemetry'), true, 'config เสียไม่ทำให้ค่าเปลี่ยน');
console.log('features: ผ่านทั้งหมด ✓');
