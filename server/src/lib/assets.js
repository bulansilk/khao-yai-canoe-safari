// ตรวจไฟล์ที่อัปโหลด: ชนิด/ขนาด/magic bytes (ไม่เชื่อนามสกุลหรือ content-type ที่ client ส่งมา)
const crypto = require('crypto');
const RULES = {
  model: { ext: ['glb'], max: 15 * 1024 * 1024 },
  sound: { ext: ['mp3', 'm4a'], max: 6 * 1024 * 1024 },
  image: { ext: ['png', 'jpg', 'webp'], max: 3 * 1024 * 1024 },
};
const slug = (n) => n.toLowerCase().replace(/\.[^.]+$/, '').replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 40) || 'file';

function inspectGlb(buf) {
  if (buf.length < 20 || buf.toString('latin1', 0, 4) !== 'glTF') throw new Error('ไม่ใช่ไฟล์ GLB (header ไม่ถูกต้อง)');
  if (buf.readUInt32LE(4) !== 2) throw new Error('รองรับ glTF 2.0 เท่านั้น');
  if (buf.readUInt32LE(8) !== buf.length) throw new Error('ไฟล์ GLB ไม่สมบูรณ์ (ขนาดไม่ตรง header)');
  const jl = buf.readUInt32LE(12);
  if (buf.toString('latin1', 16, 20) !== 'JSON' || 20 + jl > buf.length) throw new Error('GLB ไม่มี JSON chunk');
  let j; try { j = JSON.parse(buf.toString('utf8', 20, 20 + jl)); } catch { throw new Error('JSON ใน GLB อ่านไม่ได้'); }
  if (j.buffers && j.buffers.some((b) => b.uri)) throw new Error('GLB ต้องฝังข้อมูลในไฟล์ (ห้ามอ้างไฟล์ภายนอก)');
  if (j.images && j.images.some((i) => i.uri)) throw new Error('GLB ต้องฝังรูปในไฟล์ (ห้ามอ้างไฟล์ภายนอก)');
  const tris = (j.meshes || []).reduce((n, m) => n + m.primitives.reduce((k, p) => {
    const idx = p.indices != null ? j.accessors[p.indices] : null; const pos = j.accessors[p.attributes.POSITION];
    return k + Math.floor(((idx || pos || {}).count || 0) / 3);
  }, 0), 0);
  const warnings = [];
  if (tris > 60000) warnings.push(`โพลิกอนเยอะ (~${tris.toLocaleString()} สามเหลี่ยม) — มือถืออาจช้า ควรลดให้ต่ำกว่า 60,000`);
  if (buf.length > 8 * 1024 * 1024) warnings.push('ไฟล์ใหญ่กว่า 8 MB — โหลดนานบนสัญญาณป่า แนะนำบีบอัดก่อน (gltf-transform optimize)');
  if ((j.skins || []).length) warnings.push('มี skin/กระดูก — ท่าทางในเกมใช้โค้ดขยับทั้งตัว ไม่ใช้แอนิเมชันในไฟล์');
  return { meshes: (j.meshes || []).length, materials: (j.materials || []).length, textures: (j.textures || []).length, triangles: tris, warnings };
}
function inspect(kind, ext, buf) {
  if (kind === 'model') return inspectGlb(buf);
  if (kind === 'sound') {
    const mp3 = buf.toString('latin1', 0, 3) === 'ID3' || (buf[0] === 0xff && (buf[1] & 0xe0) === 0xe0);
    const m4a = buf.toString('latin1', 4, 8) === 'ftyp';
    if (ext === 'mp3' ? !mp3 : !m4a) throw new Error('ไฟล์เสียงไม่ตรงกับนามสกุล .' + ext);
    return { warnings: [] };
  }
  const png = buf.slice(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
  const jpg = buf[0] === 0xff && buf[1] === 0xd8;
  const webp = buf.toString('latin1', 0, 4) === 'RIFF' && buf.toString('latin1', 8, 12) === 'WEBP';
  if (!(ext === 'png' ? png : ext === 'jpg' ? jpg : webp)) throw new Error('ไฟล์รูปไม่ตรงกับนามสกุล .' + ext);
  return { warnings: [] };
}
function prepare(kind, originalName, buf) {
  const rule = RULES[kind]; if (!rule) throw new Error('ชนิดไฟล์ไม่ถูกต้อง');
  const ext = (String(originalName).match(/\.([A-Za-z0-9]+)$/) || [])[1]?.toLowerCase();
  if (!rule.ext.includes(ext)) throw new Error(`ชนิด ${kind} รับเฉพาะ .${rule.ext.join(' .')}`);
  if (!buf.length) throw new Error('ไฟล์ว่าง');
  if (buf.length > rule.max) throw new Error(`ไฟล์ใหญ่เกิน ${rule.max / 1024 / 1024} MB`);
  const info = inspect(kind, ext, buf);
  const sha = crypto.createHash('sha256').update(buf).digest('hex');
  return { filename: `${sha.slice(0, 8)}-${slug(originalName)}.${ext}`, sha, info, ext };
}
module.exports = { prepare, RULES };
