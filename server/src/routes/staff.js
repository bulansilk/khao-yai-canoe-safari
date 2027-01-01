// สตาฟรอบทริป (สาธารณะ แต่ต้องมีรหัสลับในลิงก์): สตาฟนำ = ออกเดินทาง/แก้จำนวน/ถึงท่า · สตาฟปิดท้าย = ดูรอบที่ออกอยู่ + ยืนยัน "ถึงท่าครบ"
const express = require('express'); const crypto = require('crypto');
const pool = require('../db'); const rl = require('../lib/rate-limit');
const r = express.Router();
const newToken = () => crypto.randomBytes(16).toString('base64url');
const limited = (req, res, key, max) => { if (rl.hitExceeds(key + req.ip, max, 60000)) { res.status(429).json({ error: 'too_many_requests' }); return true; } return false; };

async function ensureTokens() { for (const role of ['lead', 'sweep']) await pool.query('INSERT INTO staff_tokens(role, token) VALUES($1,$2) ON CONFLICT DO NOTHING', [role, newToken()]); }
const ready = ensureTokens().catch((e) => console.error('[staff] สร้างรหัสสตาฟไม่ได้', e.message));

async function roleOf(token) { await ready; return typeof token === 'string' && /^[\w-]{16,40}$/.test(token) ? ((await pool.query('SELECT role FROM staff_tokens WHERE token=$1', [token])).rows[0] || {}).role || null : null; }
async function state(role) {
  const open = (await pool.query('SELECT trip_id, started_at, kayaks, people FROM trips WHERE returned_at IS NULL ORDER BY started_at')).rows;
  const today = (await pool.query("SELECT COUNT(*)::int AS n, COALESCE(SUM(people),0)::int AS p FROM trips WHERE started_at >= date_trunc('day', now() AT TIME ZONE 'Asia/Bangkok') AT TIME ZONE 'Asia/Bangkok'")).rows[0];
  return { role, open: open.map((t) => ({ id: t.trip_id, startedAt: t.started_at, kayaks: t.kayaks, people: t.people })), todayTrips: today.n, todayPeople: today.p };
}
const num = (v, lo, hi) => (Number.isInteger(v) && v >= lo && v <= hi ? v : null);
const bad = (res, m) => res.status(400).json({ error: 'invalid', details: [m] });
const guard = async (req, res, need) => {
  if (limited(req, res, 'staff:', 60)) return null;
  const role = await roleOf(req.params.token); if (!role) { res.status(404).json({ error: 'not_found' }); return null; }
  if (need && role !== need) { res.status(403).json({ error: 'forbidden', details: ['ปุ่มนี้ใช้ได้เฉพาะสตาฟนำ'] }); return null; }
  return role;
};
r.get('/api/staff/:token', async (req, res) => { const role = await guard(req, res); if (role) res.json(await state(role)); });
r.post('/api/staff/:token/start', express.json({ limit: '2kb' }), async (req, res) => {
  const role = await guard(req, res, 'lead'); if (!role) return;
  const k = num(req.body.kayaks, 1, 40), p = num(req.body.people, 1, 100);
  if (k == null || p == null) return bad(res, 'กรอกจำนวนคายัค (1–40) และจำนวนคน (1–100)');
  if (p > k * 2) return bad(res, `คายัคนั่งได้ลำละ 2 คน — ${k} ลำ รับได้ไม่เกิน ${k * 2} คน`);
  await pool.query('INSERT INTO trips(kayaks, people) VALUES($1,$2)', [k, p]); res.json(await state(role));
});
r.post('/api/staff/:token/edit', express.json({ limit: '2kb' }), async (req, res) => {
  const role = await guard(req, res, 'lead'); if (!role) return;
  const id = num(req.body.id, 1, 2147483647), k = num(req.body.kayaks, 1, 40), p = num(req.body.people, 1, 100);
  if (id == null || k == null || p == null || p > k * 2) return bad(res, 'จำนวนไม่ถูกต้อง (คายัคลำละ 2 คน)');
  await pool.query('UPDATE trips SET kayaks=$2, people=$3 WHERE trip_id=$1 AND returned_at IS NULL', [id, k, p]); res.json(await state(role));
});
r.post('/api/staff/:token/close', express.json({ limit: '2kb' }), async (req, res) => {
  const role = await guard(req, res); if (!role) return;
  const id = num(req.body.id, 1, 2147483647); if (id == null) return bad(res, 'ไม่พบรอบ');
  await pool.query('UPDATE trips SET returned_at=now(), closed_by=$2 WHERE trip_id=$1 AND returned_at IS NULL', [id, role]); res.json(await state(role));
});
r.get('/staff/:token', (req, res) => { res.setHeader('Cache-Control', 'no-store'); res.setHeader('Referrer-Policy', 'no-referrer'); res.type('html').send(STAFF_HTML); });

const STAFF_HTML = `<!doctype html><html lang="th"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1"><title>สตาฟ — Khaoyai Kayak Safari</title>
<style>*{box-sizing:border-box}body{margin:0;font-family:system-ui,'Noto Sans Thai',sans-serif;background:#0f1a14;color:#e8f0ea;min-height:100vh;padding:14px;display:grid;place-items:start center}
.c{width:min(100%,440px)}.card{background:#17261d;border:2px solid #2a4033;border-radius:20px;padding:18px;margin-bottom:12px;text-align:center}h1{margin:0 0 2px;font-size:1.5rem}.sub{color:#8fa797;margin-bottom:10px}
.n{display:flex;align-items:center;justify-content:center;gap:12px;margin:8px 0}.n button{width:58px;height:58px;font-size:1.9rem;border-radius:16px;border:2px solid #2a4033;background:#1f3a29;color:#fff}.n b{font-size:2.6rem;min-width:70px}
.big{width:100%;padding:16px;font-size:1.25rem;font-weight:700;border:0;border-radius:16px;margin-top:8px;color:#06210f;background:#6fcf8a}.big.red{background:#ffb4a8;color:#4a0f08}.big.ghost{background:#24382c;color:#e8f0ea;font-size:1rem;padding:10px}.big:disabled{opacity:.5}
.err{color:#ff7a6b;min-height:1.3em}small{color:#8fa797}.trip{text-align:left}.trip b{font-size:1.15rem}.lbl{color:#8fa797;font-size:.9rem}</style></head><body><div class="c" id="app"><p>กำลังโหลด…</p></div>
<script>
const tok=location.pathname.split('/').pop(),app=document.getElementById('app');let S=null,k=10,p=20,editing=null,msg='';
const api=(path,body)=>fetch('/api/staff/'+tok+path,body?{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body)}:{}).then(async r=>{const j=await r.json().catch(()=>({}));if(!r.ok)throw new Error((j.details&&j.details[0])||j.error||r.status);return j});
const hm=t=>new Date(t).toLocaleTimeString('th-TH',{hour:'2-digit',minute:'2-digit',timeZone:'Asia/Bangkok'});
const mins=t=>Math.max(0,Math.round((Date.now()-new Date(t))/60000));
function stepper(id,v,lo,hi){return '<div class="n"><button data-s="'+id+'-1">−</button><b id="'+id+'">'+v+'</b><button data-s="'+id+'1">+</button></div>'}
function draw(){
  if(!S){app.innerHTML='<div class="card"><h1>ลิงก์ไม่ถูกต้อง</h1><div class="sub">ขอลิงก์ใหม่จากผู้ดูแลระบบ</div></div>';return}
  const lead=S.role==='lead';let h='<div class="card"><h1>'+(lead?'🚩 สตาฟนำ':'🏁 สตาฟปิดท้าย')+'</h1><div class="sub">วันนี้ออกมาแล้ว '+S.todayTrips+' รอบ · '+S.todayPeople+' คน</div></div>';
  if(lead){
    h+='<div class="card"><div class="lbl">ออกเดินทางรอบใหม่</div><div>จำนวนคายัค (ลำ)</div>'+stepper('k',k)+'<div>จำนวนคน (นั่งได้ลำละ 2)</div>'+stepper('p',p)+'<button class="big" id="go">ออกเดินทาง</button></div>';
  }
  if(S.open.length){h+='<div class="lbl" style="margin:6px 4px">รอบที่อยู่บนน้ำ ('+S.open.length+')</div>';
    for(const t of S.open){
      h+='<div class="card trip"><div>ออก <b>'+hm(t.startedAt)+'</b> ('+mins(t.startedAt)+' นาทีที่แล้ว)</div><div><b>'+t.kayaks+'</b> ลำ · <b>'+t.people+'</b> คน</div>'
       +(lead?'<button class="big ghost" data-e="'+t.id+'">แก้จำนวน</button>':'')
       +'<button class="big red" data-c="'+t.id+'" data-k="'+t.kayaks+'">'+(lead?'ถึงท่าแล้ว (จบรอบ)':'ถึงท่าครบแล้ว — ยืนยันนับคายัคครบ')+'</button></div>'}
  } else h+='<div class="card"><div class="sub">ตอนนี้ไม่มีรอบบนน้ำ</div></div>';
  h+='<div class="err">'+msg+'</div><small>กรอกตามจริงเพื่อความปลอดภัย · ไม่ต้องใส่ชื่อผู้โดยสาร</small>';
  app.innerHTML=h;
}
function fix(){if(p>k*2)p=k*2;if(p<k)p=k}
app.addEventListener('click',async e=>{
  const b=e.target.closest('button');if(!b)return;msg='';
  if(b.dataset.s){const [id,d]=[b.dataset.s[0],+b.dataset.s.slice(1)];if(editing){if(id==='k')editing.k=Math.min(40,Math.max(1,editing.k+d));else editing.p=Math.min(editing.k*2,Math.max(1,editing.p+d))}else{if(id==='k'){k=Math.min(40,Math.max(1,k+d));p=Math.min(p+(d>0?2:0),k*2);fix()}else p=Math.min(k*2,Math.max(1,p+d))}draw();return}
  try{
    if(b.id==='go'){if(confirm('ออกเดินทาง '+k+' ลำ '+p+' คน?'))S=await api('/start',{kayaks:k,people:p})}
    else if(b.dataset.c){if(confirm(S.role==='lead'?'ทุกลำถึงท่าแล้ว จบรอบนี้?':'นับคายัคครบ '+b.dataset.k+' ลำแล้ว และถึงท่าครบ?'))S=await api('/close',{id:+b.dataset.c})}
    else if(b.dataset.e){const t=S.open.find(x=>x.id==+b.dataset.e);k=t.kayaks;p=t.people;editing=null;const n1=prompt('จำนวนคายัค (ลำ)',t.kayaks);if(n1===null)return;const n2=prompt('จำนวนคน',t.people);if(n2===null)return;S=await api('/edit',{id:t.id,kayaks:+n1,people:+n2});k=10;p=20}
  }catch(er){msg='ไม่สำเร็จ: '+er.message}
  draw();
});
const load=()=>api('').then(s=>{S=s;if(!document.activeElement.closest||true)draw()}).catch(()=>{S=null;draw()});
load();setInterval(()=>{if(document.visibilityState==='visible')api('').then(s=>{if(JSON.stringify(s)!==JSON.stringify(S)){S=s;draw()}}).catch(()=>{})},10000);
</script></body></html>`;
module.exports = { router: r };
