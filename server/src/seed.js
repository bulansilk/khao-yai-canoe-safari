// ใส่ค่าปัจจุบันของเกม (checkpoints.json + รายการไอเทม/แสตมป์ใน collection.js) เข้าฐานข้อมูล — รันซ้ำได้ ไม่ทับของที่แก้แล้ว
require('dotenv').config();
const fs = require('fs'); const path = require('path'); const pool = require('./db');
const root = path.join(__dirname, '..', '..');

function readArray(src, name) {                       // ดึงอาร์เรย์ `export const NAME = [ … ];` ออกมาจากซอร์ส ES module
  const m = src.match(new RegExp('export const ' + name + ' = (\\[[\\s\\S]*?\\n\\]);'));
  if (!m) throw new Error('หา ' + name + ' ใน collection.js ไม่เจอ');
  return new Function('return ' + m[1])();
}
async function seed() {
  const cps = JSON.parse(fs.readFileSync(path.join(root, 'public/data/checkpoints.json'), 'utf8')).checkpoints;
  await pool.query(`INSERT INTO zones(zone_id,name,sort_no,status) VALUES('kaoyai_1','เขาใหญ่ — โซนคายัค',1,'open') ON CONFLICT DO NOTHING`);
  let n = 0;
  for (const [i, c] of cps.entries()) {
    const { id, ...data } = c;
    n += (await pool.query(`INSERT INTO checkpoints(checkpoint_id,zone_id,sort_no,data) VALUES($1,'kaoyai_1',$2,$3) ON CONFLICT DO NOTHING`, [id, i, data])).rowCount;
  }
  const col = fs.readFileSync(path.join(root, 'src/collection.js'), 'utf8');
  let m = 0;
  for (const [kind, name] of [['reward', 'REWARDS'], ['zoneItem', 'ZONE_ITEMS'], ['stamp', 'STAMPS']]) {
    for (const [i, it] of readArray(col, name).entries()) {
      const { id, ...data } = it;
      m += (await pool.query('INSERT INTO items(kind,item_id,sort_no,data) VALUES($1,$2,$3,$4) ON CONFLICT DO NOTHING', [kind, id, i, data])).rowCount;
    }
  }
  console.log(`seed: จุดใหม่ ${n}, ไอเทมใหม่ ${m}`);
}
module.exports = { seed };
if (require.main === module) seed().then(() => process.exit(0), (e) => { console.error(e); process.exit(1); });
