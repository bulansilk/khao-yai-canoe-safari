// ส่วนสาธารณะ: (1) ลูกเรือสแกน QR → หน้ากรอกจำนวนผู้โดยสาร/ออกเรือ/ถึงท่า  (2) มือถือผู้เล่นส่งเหตุการณ์ทริปแบบนิรนาม
const express = require('express'); const crypto = require('crypto'); const cors = require('cors');
const pool = require('./../db'); const rl = require('../lib/rate-limit');
const r = express.Router();
const STALE_H = 10;                     // รอบที่เปิดค้างเกินนี้ถือว่าลืมกดถึงท่า → ปิดให้เอง
async function sweep() { await pool.query(`UPDATE trips SET returned_at = started_at + interval '${STALE_H} hours', closed_by='auto' WHERE returned_at IS NULL AND started_at < now() - interval '${STALE_H} hours'`); await pool.query(`UPDATE boat_runs SET returned_at = departed_at + interval '${STALE_H} hours', closed_by='auto' WHERE returned_at IS NULL AND departed_at < now() - interval '${STALE_H} hours'`); }
const limited = (req, res, key, max) => { if (rl.hitExceeds(key + req.ip, max, 60000)) { res.status(429).json({ error: 'too_many_requests' }); return true; } return false; };

// ---------- ลูกเรือ ----------
async function boatOf(token) { return typeof token === 'string' && /^[\w-]{16,40}$/.test(token) ? (await pool.query('SELECT * FROM boats WHERE crew_token=$1 AND active', [token])).rows[0] : null; }
async function state(b) {
  await sweep();
  const run = (await pool.query('SELECT run_id, departed_at, passengers FROM boat_runs WHERE boat_id=$1 AND returned_at IS NULL ORDER BY departed_at DESC LIMIT 1', [b.boat_id])).rows[0];
  return { id: b.boat_id, name: b.name, capacity: b.capacity, state: run ? 'out' : 'pier', run: run ? { departedAt: run.departed_at, passengers: run.passengers } : null };
}
const pax = (v) => (Number.isInteger(v) && v >= 0 && v <= 100 ? v : null);
r.get('/api/crew/:token', async (req, res) => { if (limited(req, res, 'crewget:', 60)) return; const b = await boatOf(req.params.token); if (!b) return res.status(404).json({ error: 'not_found' }); res.json(await state(b)); });
r.post('/api/crew/:token/depart', express.json({ limit: '2kb' }), async (req, res) => {
  if (limited(req, res, 'crewpost:', 30)) return; const b = await boatOf(req.params.token); if (!b) return res.status(404).json({ error: 'not_found' });
  const n = pax(req.body.passengers); if (n == null || n < 1) return res.status(400).json({ error: 'invalid', details: ['กรอกจำนวนผู้โดยสาร 1–100 คน'] });
  if ((await state(b)).state === 'out') return res.status(409).json({ error: 'already_out' });
  await pool.query('INSERT INTO boat_runs(boat_id, passengers) VALUES($1,$2)', [b.boat_id, n]); res.json(await state(b));
});
r.post('/api/crew/:token/passengers', express.json({ limit: '2kb' }), async (req, res) => {       // แก้จำนวนคนของรอบที่ออกอยู่
  if (limited(req, res, 'crewpost:', 30)) return; const b = await boatOf(req.params.token); if (!b) return res.status(404).json({ error: 'not_found' });
  const n = pax(req.body.passengers); if (n == null || n < 1) return res.status(400).json({ error: 'invalid', details: ['จำนวนไม่ถูกต้อง'] });
  await pool.query('UPDATE boat_runs SET passengers=$2 WHERE boat_id=$1 AND returned_at IS NULL', [b.boat_id, n]); res.json(await state(b));
});
r.post('/api/crew/:token/return', express.json({ limit: '2kb' }), async (req, res) => {
  if (limited(req, res, 'crewpost:', 30)) return; const b = await boatOf(req.params.token); if (!b) return res.status(404).json({ error: 'not_found' });
  await pool.query("UPDATE boat_runs SET returned_at=now(), closed_by='crew' WHERE boat_id=$1 AND returned_at IS NULL", [b.boat_id]); res.json(await state(b));
});
r.get('/crew/:token', (req, res) => { res.setHeader('Cache-Control', 'no-store'); res.setHeader('Referrer-Policy', 'no-referrer'); res.type('html').send(CREW_HTML); });

// ---------- เหตุการณ์ทริปนิรนามจากมือถือผู้เล่น ----------
// ส่งเป็น text/plain (ไม่ต้อง preflight) · ไม่รับชื่อ/พิกัด/รูป · รหัสเครื่องถูกแฮชด้วยความลับของเซิร์ฟเวอร์ก่อนเก็บ
let boatSet = { t: 0, ids: new Set() };
async function knownBoats() { if (Date.now() - boatSet.t > 60000) { boatSet = { t: Date.now(), ids: new Set((await pool.query('SELECT upper(boat_id) AS id FROM boats').then((x) => x.rows)).map((x) => x.id)) }; } return boatSet.ids; }
r.post('/api/t', cors({ origin: true, methods: ['POST'], maxAge: 600 }), express.text({ type: '*/*', limit: '8kb' }), async (req, res) => {
  if (limited(req, res, 'tel:', 120)) return;
  let body; try { body = JSON.parse(req.body); } catch { return res.status(400).json({ error: 'bad_json' }); }
  const did = String(body.did || ''); if (!/^[\w-]{8,64}$/.test(did) || !Array.isArray(body.events) || !body.events.length || body.events.length > 20) return res.status(400).json({ error: 'invalid' });
  const device = crypto.createHash('sha256').update(did + process.env.JWT_SECRET).digest('hex').slice(0, 16), boats = await knownBoats(), now = Date.now();
  let saved = 0;
  for (const e of body.events) {
    if (!e || !/^[\w-]{8,40}$/.test(String(e.id)) || !['start', 'arrive', 'finish', 'ping'].includes(e.type)) continue;
    const cp = e.cp != null && /^[a-z0-9_]{1,40}$/.test(String(e.cp)) ? String(e.cp) : null;
    const boat = e.boat != null && boats.has(String(e.boat).toUpperCase()) ? String(e.boat).toUpperCase() : null;
    const t = Number(e.t), at = Number.isFinite(t) && t > now - 24 * 3600e3 && t < now + 5 * 60e3 ? new Date(t) : new Date(now);    // เวลาจากมือถือที่ส่งช้า (ออฟไลน์) รับได้ไม่เกิน 24 ชม.
    saved += (await pool.query('INSERT INTO telemetry_events(evt_id,device,trip,boat,type,cp,at) VALUES($1,$2,$3,$4,$5,$6,$7) ON CONFLICT DO NOTHING', [String(e.id), device, e.trip ? String(e.trip).slice(0, 20) : null, boat, e.type, cp, at])).rowCount;
  }
  res.json({ saved });
});

// ลบข้อมูลเหตุการณ์เก่า (ความเป็นส่วนตัว: เก็บ 90 วัน) — รันตอนเริ่มและทุก 24 ชม.
const RETAIN_DAYS = 90;
async function purge() { try { const d = await pool.query(`DELETE FROM telemetry_events WHERE at < now() - interval '${RETAIN_DAYS} days'`); if (d.rowCount) console.log('[retention] ลบเหตุการณ์เก่า', d.rowCount, 'แถว'); } catch (e) { console.error('[retention]', e.message); } }
purge(); setInterval(purge, 24 * 3600e3).unref();

const CREW_HTML = `<!doctype html><html lang="th"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1"><title>ลูกเรือ — Khaoyai Kayak Safari</title>
<style>*{box-sizing:border-box}body{margin:0;font-family:system-ui,'Noto Sans Thai',sans-serif;background:#0f1a14;color:#e8f0ea;min-height:100vh;display:grid;place-items:center;padding:16px}
.c{width:min(100%,420px);background:#17261d;border:2px solid #2a4033;border-radius:20px;padding:22px;text-align:center}h1{margin:0 0 4px;font-size:1.5rem}.sub{color:#8fa797;margin-bottom:16px}
.n{display:flex;align-items:center;justify-content:center;gap:14px;margin:14px 0}.n button{width:64px;height:64px;font-size:2rem;border-radius:16px;border:2px solid #2a4033;background:#1f3a29;color:#fff}.n b{font-size:3rem;min-width:80px}
.big{width:100%;padding:18px;font-size:1.4rem;font-weight:700;border:0;border-radius:16px;margin-top:8px;color:#06210f;background:#6fcf8a}.big.red{background:#ffb4a8;color:#4a0f08}.big:disabled{opacity:.5}
.st{margin:10px 0;padding:10px;border-radius:12px;background:#0d1711}.err{color:#ff7a6b;min-height:1.4em}small{color:#8fa797}</style></head><body><div class="c" id="app"><p>กำลังโหลด…</p></div>
<script>
const tok=location.pathname.split('/').pop(),app=document.getElementById('app');let S=null,n=1;
const api=(p,b)=>fetch('/api/crew/'+tok+p,b?{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(b)}:{}).then(async r=>{const j=await r.json().catch(()=>({}));if(!r.ok)throw Object.assign(new Error((j.details&&j.details[0])||j.error||r.status),{status:r.status});return j});
const hm=t=>new Date(t).toLocaleTimeString('th-TH',{hour:'2-digit',minute:'2-digit',timeZone:'Asia/Bangkok'});
function el(h){const d=document.createElement('div');d.innerHTML=h;return d}
function draw(msg){
  if(!S){app.innerHTML='<h1>ลิงก์ไม่ถูกต้อง</h1><p class="sub">ขอลิงก์ใหม่จากผู้ดูแลระบบ</p>';return}
  const out=S.state==='out';if(out)n=S.run.passengers;
  app.innerHTML='<h1>🛶 '+S.name+'</h1><div class="sub">รหัสเรือ '+S.id+' · นั่งได้ '+S.capacity+' คน</div>'
   +(out?'<div class="st">ออกเรือแล้ว เวลา <b>'+hm(S.run.departedAt)+'</b><br>ผู้โดยสาร <b id="pn">'+S.run.passengers+'</b> คน</div>':'<div class="st">เรืออยู่ที่ท่า</div>')
   +'<div>'+(out?'แก้จำนวนผู้โดยสาร':'จำนวนผู้โดยสารรอบนี้')+'</div><div class="n"><button id="m">−</button><b id="v">'+n+'</b><button id="p">+</button></div>'
   +(out?'<button class="big" id="upd">บันทึกจำนวนคน</button><button class="big red" id="ret">ถึงท่าแล้ว (จบรอบ)</button>':'<button class="big" id="go">ออกเรือ</button>')
   +'<div class="err" id="e">'+(msg||'')+'</div><small>กรอกตามจริงเพื่อความปลอดภัย · ไม่ต้องใส่ชื่อผู้โดยสาร</small>';
  const v=document.getElementById('v');document.getElementById('m').onclick=()=>{n=Math.max(1,n-1);v.textContent=n};document.getElementById('p').onclick=()=>{n=Math.min(100,n+1);v.textContent=n};
  const run=(p,b,ok)=>async()=>{document.querySelectorAll('.big').forEach(x=>x.disabled=true);try{S=await api(p,b===undefined?{}:{passengers:n});draw(ok)}catch(e){draw('ไม่สำเร็จ: '+e.message)}};
  if(out){document.getElementById('upd').onclick=run('/passengers',1,'บันทึกแล้ว ✓');document.getElementById('ret').onclick=()=>{if(confirm('เรือถึงท่าแล้วใช่ไหม?'))run('/return',undefined,'จบรอบแล้ว ✓')()}}
  else document.getElementById('go').onclick=()=>{if(confirm('ออกเรือพร้อมผู้โดยสาร '+n+' คน?'))run('/depart',1,'ออกเรือแล้ว ✓ เดินทางปลอดภัย')()};
}
api('').then(s=>{S=s;draw()}).catch(()=>{S=null;draw()});setInterval(()=>api('').then(s=>{if(JSON.stringify(s)!==JSON.stringify(S)&&!document.activeElement.classList.contains('big')){S=s;draw()}}).catch(()=>{}),20000);
</script></body></html>`;
module.exports = { router: r, sweep };
