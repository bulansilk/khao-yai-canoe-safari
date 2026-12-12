// สร้าง docs/BL-Khaoyai-Game-Summary.html จากโค้ดเกมจริง (ตัวเลขแต้ม/ภารกิจ/ตรา/ไอเทมดึงจาก src/progress.js, src/collection.js, src/cards.js)
// ใช้: node docs/build-game-summary.mjs   (รันซ้ำทุกครั้งที่แก้ตัวเลขกติกา)
import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
globalThis.localStorage = { getItem: () => null, setItem() {}, removeItem() {} };
const P = await import('../src/progress.js'); const C = await import('../src/collection.js'); const K = await import('../src/cards.js'); const F = await import('../src/features.js');
const sp = JSON.parse(fs.readFileSync(path.join(root, 'public/data/checkpoints.json'), 'utf8')).checkpoints;
const S = P.SCORING, esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;');
const nameOf = (kind, id) => { const l = kind === 'reward' ? C.REWARDS : kind === 'zone' ? C.ZONE_ITEMS : C.STAMPS; return (l.find((x) => x.id === id) || {}).name || id; };
const HOW = { binoculars: 'ถ่ายรูปสัตว์ใบแรก', hat: 'เริ่มทริปครั้งแรก', paddle: 'ไปถึงจุดครบ 3 จุด', lantern: 'ถ่ายสัตว์หลัง 17:00 (ยามเย็น)', tent: 'ถ่ายสัตว์ได้ 5 ชนิด', journal: 'เจอสัตว์ 4 ชนิด', medal: 'ได้ภาพ ★★★ รวม 3 ใบ', hornbill_trophy: 'ภาพหายากรวม 5 ใบ' };
const itemRows = P.ITEM_RULES.map((r) => {
  const how = r.kind === 'reward' ? HOW[r.id] : r.id === 'paddle' ? 'จบทริป' : r.id === 'feather' ? 'ภาพหายากครบ 7 ชนิด หรือสุ่มได้ (' + Math.round(S.featherChance * 100) + '%) ตอนได้ภาพหายาก' : r.id === 'canoe' ? 'จบทริป' : r.id === 'all' ? 'ได้แสตมป์ครบทั้ง 5 โซน' : '';
  return `<tr><td>${esc(nameOf(r.kind, r.id))}</td><td>${{ reward: 'ของสะสม', zone: 'ไอเทมโซน', stamp: 'แสตมป์' }[r.kind]}</td><td>${esc(how)}</td></tr>`;
}).join('');
const claimRows = Object.entries(P.CLAIMS).map(([code, c]) => `<tr><td>${esc(c.name)}</td><td><code>?claim=${code}</code></td><td>${c.items.map(([k, i]) => esc(nameOf(k, i))).join(' · ')}</td></tr>`).join('');
const missionRows = P.MISSIONS.map((m) => `<tr><td>${m.icon}</td><td>${esc(P.missionName(m))}</td></tr>`).join('');
const badgeRows = P.BADGES.map((b) => `<tr><td>${b.icon} <b>${esc(b.name)}</b></td><td>${esc(b.how)}</td></tr>`).join('');
const levelRows = P.LEVELS.map((l) => `<tr><td>${l.n}</td><td>${esc(l.name)}</td><td>${l.at}</td></tr>`).join('');
const featRows = F.FEATURE_DEFS.map((f) => `<tr><td>${esc(f.name)}</td><td>${f.default ? 'เปิด' : '<b>ปิด</b>'}</td></tr>`).join('');
const secrets = sp.filter((c) => c.chance != null).map((c) => `${esc(c.name)}: โอกาส ${Math.round(c.chance * 100)}% ช่วง ${c.hours[0]}:00–${c.hours[1]}:00`).join(' · ');
const NAME = { elephant: 'ช้างป่า', gaur: 'กระทิง', tiger: 'เสือโคร่ง', hornbill: 'นกกก', deer: 'กวางม้า', macaque: 'ลิงกัง', takong: 'ตะกอง', gibbon: 'ชะนี' };
const cardRows2 = Object.entries(K.CARDS).map(([id, c]) => `<tr><td><b>${NAME[id] || id}</b></td><td>${c.power}</td><td>${c.speed}</td><td>${c.brain}</td><td>${c.rarity}</td><td><b>${esc(c.special)}</b> — ${esc(c.text)}</td></tr>`).join('');
const img = (n) => { const f = path.join(root, 'docs/assets', `power-card-${n}.png`); return fs.existsSync(f) ? 'data:image/png;base64,' + fs.readFileSync(f).toString('base64') : ''; };
const date = new Date().toLocaleDateString('th-TH', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Asia/Bangkok' });
const html = `<!doctype html><html lang="th"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>สรุปวิธีเล่น — Khaoyai Canoe Safari</title>
<link href="https://fonts.googleapis.com/css2?family=Mitr:wght@400;500;600&family=Noto+Sans+Thai:wght@400;600;700&display=swap" rel="stylesheet">
<style>:root{--cream:#fbf3da;--paper:#fffaf0;--ink:#3b2a1a;--brown:#5a3a22;--wood:#8a5a2b;--green:#2f6b3a;--leaf:#7cb342;--orange:#e8833a;--gold:#f2b632;--red:#d1493f;--line:#e4d3a8}
*{box-sizing:border-box}body{margin:0;font-family:'Noto Sans Thai',system-ui,sans-serif;color:var(--ink);background:var(--cream);line-height:1.7}h1,h2,h3{font-family:Mitr,'Noto Sans Thai',sans-serif;font-weight:600}
.wrap{max-width:980px;margin:0 auto;padding:0 20px}header{background:linear-gradient(135deg,#1f4d2b,#2f6b3a);color:#fff;padding:44px 0 36px;text-align:center}header h1{margin:0 0 6px;font-size:clamp(1.6rem,4.5vw,2.4rem)}header p{margin:0;opacity:.9}
nav{position:sticky;top:0;background:rgba(251,243,218,.95);backdrop-filter:blur(8px);border-bottom:2px solid var(--line);z-index:5}nav .wrap{display:flex;gap:4px;overflow-x:auto;padding:8px 20px}nav a{flex:none;text-decoration:none;color:var(--brown);font:600 .88rem Mitr,sans-serif;padding:5px 12px;border-radius:99px;white-space:nowrap}nav a:hover{background:#f1dfae}
section{padding:36px 0 6px}h2{color:var(--green);font-size:1.7rem;margin:.1em 0 .3em}h3{color:var(--brown);margin:1.2em 0 .3em}.eyebrow{font:600 .8rem Mitr,sans-serif;color:var(--orange);letter-spacing:2px}
.steps{counter-reset:s;display:grid;gap:10px;padding:0;list-style:none}.steps li{position:relative;background:var(--paper);border:2.5px solid var(--line);border-radius:16px;padding:12px 14px 12px 62px}.steps li::before{counter-increment:s;content:counter(s);position:absolute;left:12px;top:10px;width:40px;height:40px;border-radius:50%;background:linear-gradient(#ffd24a,#f0a81c);border:3px solid var(--wood);display:grid;place-items:center;font:600 1.1rem Mitr,sans-serif;color:var(--brown)}
table{width:100%;border-collapse:separate;border-spacing:0;background:var(--paper);border:2.5px solid var(--line);border-radius:14px;overflow:hidden;font-size:.93rem;margin:8px 0}th{background:#f1dfae;font:600 .85rem Mitr,sans-serif;text-align:left;padding:9px 12px}td{padding:8px 12px;border-top:1px solid var(--line);vertical-align:top}.scroll{overflow-x:auto}
.grid{display:grid;gap:14px;grid-template-columns:repeat(auto-fit,minmax(260px,1fr))}.card{background:var(--paper);border:2.5px solid var(--line);border-radius:18px;padding:14px 16px}.card h3{margin:0 0 4px}
.note{background:#fff3cf;border-left:6px solid var(--gold);padding:12px 16px;border-radius:10px;margin:14px 0}.warn{background:#fde7e3;border-left:6px solid var(--red);padding:12px 16px;border-radius:10px;margin:14px 0}.ok{background:#e9f6df;border-left:6px solid var(--leaf);padding:12px 16px;border-radius:10px;margin:14px 0}
code{background:#f0e2b7;border-radius:6px;padding:1px 6px;font-size:.88em}footer{margin:50px 0 0;background:#2c4a2e;color:#e8dfc4;padding:22px 0;text-align:center;font-size:.9rem}
@media print{nav{display:none}header{background:#2f6b3a!important;-webkit-print-color-adjust:exact;print-color-adjust:exact}section{break-inside:avoid-page}body{background:#fff}}</style></head><body>
<header><div class="wrap"><h1>🛶 Khaoyai Canoe Safari</h1><p>สรุปวิธีเล่นเกม คะแนน รางวัล และการดูแลระบบ · ข้อมูล ณ ${date}</p></div></header>
<nav><div class="wrap"><a href="#play">วิธีเล่น</a><a href="#score">คะแนน</a><a href="#rewards">รางวัล</a><a href="#cards">การ์ดพลัง</a><a href="#safety">ความปลอดภัย</a><a href="#ops">ฝั่งผู้ให้บริการ</a><a href="#status">สถานะ</a></div></nav>
<main class="wrap">

<section id="play"><div class="eyebrow">HOW TO PLAY</div><h2>เล่นอย่างไร</h2>
<p>นักท่องเที่ยวพายเรือแคนูไปตามเส้นทางในเขาใหญ่ ยกมือถือขึ้นตามหาสัตว์ป่าเสมือน 3 มิติที่ซ่อนอยู่ริมตลิ่ง ถ่ายรูป สะสมคะแนน ตราและไอเทม เหมาะกับครอบครัว เล่นบนเว็บ ไม่ต้องลงแอป</p>
<ol class="steps">
<li><b>สแกน QR เปิดเกม</b> ที่ท่าเรือ (ถ้าสแกน QR ที่ติดเรือด้วย เกมจะจำว่านั่งลำไหน)</li>
<li><b>กด "เริ่มผจญภัย"</b> อนุญาตกล้องและเซนเซอร์หมุน — เกมสุ่ม <b>ภารกิจ 5 ข้อ</b> ให้ทริปนี้ และให้หมวกนักสำรวจเป็นของขวัญใบแรก</li>
<li><b>วางนกนำทาง "แฮ็คส์โก้"</b> — ก้มกล้องมองพื้น แตะวางนกกกที่หัวเรือ</li>
<li><b>พายเรือไปตามเส้นทาง</b> — GPS แจ้งเตือนเมื่อใกล้จุด เช่น "ชู่!! เงียบๆ นะ แม่ช้างกำลังกินกล้วยป่า"</li>
<li><b>ถึงจุด → สัตว์ปรากฏ</b> หันมือถือหาสัตว์ตามทิศ: ช้างกินกล้วย/เล่นน้ำ, กวางม้า, ลิงกังหาเหา, ตะกองผึ่งแดดบนขอนไม้ ฯลฯ</li>
<li><b>แตะที่ตัวสัตว์</b> → ค้นพบ ได้คะแนนพร้อม <b>การ์ดพลัง</b> และข้อมูลสัตว์ (การ์ดในสมุดภาคสนามปลดล็อกทันที)</li>
<li><b>กดชัตเตอร์ถ่ายรูป</b> → ได้ดาว 1–3 ถ้าถ่ายตอนสัตว์ทำท่าพิเศษ = <b>ภาพหายาก</b> แต่งรูปด้วยกรอบและสติกเกอร์แล้วแชร์ได้</li>
<li><b>จบทริป</b> — ถึงจุดสิ้นสุดก่อนกลับเรือ ชม <b>ฉาก AR สัตว์ทั้งหมด</b> แล้วเข้า <b>โชว์อำลาบนเวที 40 วินาที</b> สัตว์ทุกตัวเต้นตามเพลง และถ่ายรูปหมู่ ได้สรุปทริป โปสการ์ด และใบประกาศนียบัตร</li></ol>
<h3>สมุดภาคสนาม (อัตโนมัติ)</h3><p>การ์ดสัตว์ปลดล็อกเองเมื่อผู้เล่น <b>แตะที่ตัวสัตว์</b> หรือ <b>ถ่ายรูปสัตว์ตัวนั้น</b> เกมเก็บรูปที่ดีที่สุดของแต่ละชนิดให้เอง (ภาพหายากได้การ์ดสีทอง) แถบความคืบหน้าเดินเอง สัตว์ที่เพิ่มใหม่ในแอดมินจะขึ้นต่อท้ายสมุดเองโดยไม่ต้องแก้โค้ด (เกิน 9 ตัวจะมีปุ่มพลิกหน้า) — รูปและสมุดเก็บในมือถือเครื่องนั้นเท่านั้น</p><h3>สัตว์ลับ</h3><p>${secrets}</p>
<div class="note"><b>เสียง:</b> เมื่อสัตว์ปรากฏจะมีเสียงของสัตว์ตัวนั้น (ช้างเป็นเสียงจริง ตัวอื่นเป็นเสียงสังเคราะห์แบบการ์ตูน) · <b>ดาวที่ได้จากรูป:</b> ★ สัตว์อยู่ในกรอบอย่างน้อย 70% · ★★ ใกล้กลางจอและตัวใหญ่พอ · ★★★ ถ่ายตอนทำท่าพิเศษ (เช่น ช้างพ่นน้ำ เสือตื่นมองกล้อง กวางเงยหน้าระวังภัย)</div></section>

<section id="score"><div class="eyebrow">SCORING</div><h2>การให้คะแนน</h2>
<div class="scroll"><table><tr><th>เหตุการณ์</th><th>แต้ม</th></tr>
<tr><td>ถ่ายรูปได้ ★ / ★★ / ★★★</td><td>${S.photo[1]} / ${S.photo[2]} / ${S.photo[3]}</td></tr>
<tr><td>โบนัสภาพหายาก (เพิ่มจาก ★★★)</td><td>+${S.rareBonus}</td></tr>
<tr><td>ค้นพบสัตว์ชนิดใหม่ (แตะที่ตัวสัตว์ หรือถ่ายรูป ครั้งแรก)</td><td>+${S.newSpecies}</td></tr>
<tr><td>ค้นพบสัตว์ลับ (เสือ/ชะนี) ครั้งแรก</td><td>+${S.newSecret}</td></tr>
<tr><td>ถึงจุดเช็คพอยต์ใหม่ (ต่อจุด)</td><td>+${S.arrive}</td></tr>
<tr><td>ถ่ายสัตว์ชนิดเดิมซ้ำในทริปเดียว</td><td>ครั้งที่ 2 ได้ ${Math.round(S.repeat[1] * 100)}% · ครั้งที่ 3 ขึ้นไป ${Math.round(S.repeat[2] * 100)}% (กันถ่ายรัว)</td></tr>
<tr><td>ภารกิจสำเร็จ 1 ข้อ / ครบทุกข้อ</td><td>+${S.mission} / +${S.missionAll}</td></tr>
<tr><td>ถ่ายรูปหมู่ในโชว์อำลา</td><td>+${S.groupPhoto}</td></tr>
<tr><td>จบทริป (ดูโชว์อำลาจบ)</td><td>+${S.finish}</td></tr>
<tr><td>สแกน QR โซนอื่น (ครั้งแรกของแต่ละโซน)</td><td>+${S.claim}</td></tr></table></div>
<p>ไม่มีแต้มให้กับความเร็วหรือการถ่ายรัว — ให้กับคุณภาพ ความหลากหลาย และการค้นพบ ทริปที่เล่นดีครบ 8 ชนิดได้ราว 700 แต้ม ทริปที่เจอสัตว์ลับด้วยได้ 900 แต้มขึ้นไป</p>
<h3>ระดับนักสำรวจ</h3><div class="scroll"><table><tr><th>ระดับ</th><th>ชื่อ</th><th>แต้มสะสมที่ต้องใช้</th></tr>${levelRows}</table></div>
<h3>ภารกิจประจำทริป (สุ่ม 5 ข้อจาก ${P.MISSIONS.length} ข้อ คนละกลุ่มกัน)</h3><div class="scroll"><table>${missionRows}</table></div></section>

<section id="rewards"><div class="eyebrow">REWARDS</div><h2>รางวัล</h2>
<div class="ok">รางวัลมีเฉพาะในเกม (ไอเทม แสตมป์ ตรา ระดับ) — ไม่มีรางวัลจริงที่หน้างาน และไม่มีกระดานคะแนนเทียบกัน</div>
<h3>ตราสัญลักษณ์ ${P.BADGES.length} แบบ</h3><div class="scroll"><table><tr><th>ตรา</th><th>เงื่อนไข</th></tr>${badgeRows}</table></div>
<h3>ไอเทมและแสตมป์ที่ได้จากการเล่น</h3><div class="scroll"><table><tr><th>ของที่ได้</th><th>ประเภท</th><th>ได้เมื่อ</th></tr>${itemRows}</table></div>
<h3>โซนอื่น: สแกน QR ที่หน้างาน</h3><p>ติด QR ไว้ที่โซนนั้น (เช่น เคาน์เตอร์คาเฟ่) ผู้เล่นสแกนแล้วเกมเปิดและให้ของทันที (รับได้ครั้งเดียวต่อโซนต่อมือถือ)</p><div class="scroll"><table><tr><th>โซน</th><th>พารามิเตอร์ในลิงก์</th><th>ได้</th></tr>${claimRows}</table></div></section>

<section id="cards"><div class="eyebrow">POWER CARDS</div><h2>การ์ดพลังของสัตว์</h2>
<p>แตะที่ตัวสัตว์ในเกมจะขึ้นการ์ดพลัง (ค่า 1–5) เป็นความสนุกแบบเกมสะสมการ์ด ไม่ใช่ข้อมูลวิชาการ — <b>ข้อความ "พลังพิเศษ" ควรให้ผู้เชี่ยวชาญอุทยานตรวจก่อนเผยแพร่จริง</b></p>
<h3>ตัวอย่างการ์ดในเกม (ภาพจริงจากเกม)</h3><div class="grid" style="grid-template-columns:repeat(auto-fit,minmax(220px,1fr))">${['elephant', 'tiger', 'gibbon'].map((n) => `<div class="card" style="text-align:center"><img src="${img(n)}" alt="การ์ดพลัง ${n}" style="width:100%;max-width:300px;border-radius:14px"><div style="font-size:.85rem;color:#7a6446">${{ elephant: 'ช้างป่า', tiger: 'เสือโคร่ง (สัตว์ลับ)', gibbon: 'ชะนี (สัตว์ลับ)' }[n]}</div></div>`).join('')}</div>
<p>แตะที่ตัวสัตว์ในเกม (หรือแตะการ์ดในสมุดภาคสนามแล้วกด "การ์ดพลัง") การ์ด (ทำด้วยชุด powercard.js) แสดงเลขที่ ชื่อไทย/อังกฤษ ความหายาก ถิ่นที่อยู่ รูปสัตว์ ค่าพลัง 4 ด้าน พลังพิเศษ ข้อความความรู้ และระดับของผู้เล่น สีกรอบเปลี่ยนตามความหายาก (สัตว์ลับ = ทองประกายรุ้ง) แตะการ์ดเพื่อพลิกดูด้านหลัง · ตอนเจอสัตว์ตัวใหม่เป็นหน้าต่าง "การ์ดใหม่!" พร้อมแอนิเมชันเปิดการ์ด · <b>ในแอดมิน แท็บ "สัตว์" แก้ค่าการ์ด ชื่ออังกฤษ ถิ่นที่อยู่ เลขที่ สัตว์ลับ และดูตัวอย่างการ์ดสดได้ (ตัวเดียวกับที่เกมใช้)</b> · สัตว์ที่เพิ่มใหม่ในแอดมินก็มีการ์ดแบบเดียวกัน</p>
<div class="scroll"><table><tr><th>สัตว์</th><th>💪 กาย</th><th>⚡ ไว</th><th>🧠 ฉลาด</th><th>💎 หายาก</th><th>พลังพิเศษ</th></tr>${cardRows2}</table></div></section>

<section id="safety"><div class="eyebrow">SAFETY</div><h2>ความปลอดภัย</h2>
<div class="warn"><b>ล็อกชัตเตอร์เมื่อเรือเร็วกว่า 3 กม./ชม.</b> เกมวัดความเร็วจาก GPS แล้วขึ้น "หยุดพายก่อนถ่ายนะ" และถ่ายรูปไม่ได้จนกว่าเรือจะช้าลงหรือหยุด (ปลดล็อกเมื่อต่ำกว่า 2 กม./ชม. หรือ GPS เงียบเกิน 10 วินาที) — ปิดจากหน้าแอดมินไม่ได้ ต้องจูนเกณฑ์กับการพายจริงในการทดสอบภาคสนาม</div>
<ul><li>ไม่มีจุดไหนให้ขึ้นฝั่ง ทุกฉากถ่ายจากเรือ</li><li>เขตช่องแคบหัวมุด: เกมปิดกล้องและแจ้ง "เก็บมือถือ ก้มหัว ลอดผ่าน" (ระบบกันไม่ให้ตั้งจุดถ่ายสัตว์ทับเขตนี้)</li><li>สัตว์ในเกมเป็นของเสมือน มีการ์ดความปลอดภัย 6 ใบในเมนูแผนที่</li></ul></section>

<section id="ops"><div class="eyebrow">FOR OPERATORS</div><h2>ฝั่งผู้ให้บริการเรือและทีมงาน</h2>
<div class="grid">
<div class="card"><h3>🛶 QR เรือ</h3><p>ตั้งเรือ 10–20 ลำในแอดมิน แต่ละลำมี <b>QR ผู้โดยสาร</b> (ติดที่เรือ — เกมจำรหัสเรือ) และ <b>QR ลูกเรือ</b> (ความลับ)</p></div>
<div class="card"><h3>👷 หน้าลูกเรือ</h3><p>สแกน QR ลูกเรือ → กรอกจำนวนผู้โดยสาร → "ออกเรือ" → "ถึงท่าแล้ว" ลืมกด ระบบปิดรอบให้หลัง 10 ชั่วโมง</p></div>
<div class="card"><h3>📊 ภาพรวมวันนี้</h3><p>เรือกี่ลำออก ผู้โดยสารบนน้ำ มือถือที่กำลังเล่น และเรือแต่ละลำถึงจุดไหนล่าสุด (รีเฟรชทุก 30 วินาที ดูย้อนหลังได้)</p></div>
<div class="card"><h3>👥 สิทธิ์ผู้ใช้</h3><p><b>เจ้าของ</b> ทำได้ทุกอย่าง · <b>ผู้แก้ไข</b> แก้ฉบับร่างแต่เผยแพร่ไม่ได้ · <b>ผู้ดู</b> เห็นเฉพาะภาพรวมวันนี้ (พนักงานท่าเรือ)</p></div>
<div class="card"><h3>🎛 ตั้งค่าเกมโดยไม่แก้โค้ด</h3><p>พิกัดจุด ลำดับ สัตว์ (ขนาด ท่า เสียง) ไอเทม โซน ค่าคะแนน ภารกิจ ตรา และสวิตช์ฟีเจอร์ — แก้เป็นฉบับร่าง ตรวจ แล้วเผยแพร่ ย้อนกลับเวอร์ชันได้</p></div>
<div class="card"><h3>🔒 ความเป็นส่วนตัว</h3><p>ข้อมูลทริปจากมือถือเป็นแบบนิรนาม (ไม่มีชื่อ พิกัด รูป) เฉพาะผู้ที่ติ๊กยินยอม ลบอัตโนมัติเมื่อเกิน 90 วัน · ตอนนี้ฟีเจอร์นี้ปิดอยู่จนกว่าทนายตรวจข้อความ</p></div></div>
<h3>สวิตช์ฟีเจอร์ (ค่าเริ่มต้น)</h3><div class="scroll"><table><tr><th>ฟีเจอร์</th><th>ค่าเริ่มต้น</th></tr>${featRows}</table></div>
<div class="note"><b>ข้อจำกัดของภาพรวมวันนี้:</b> เห็น "จุดล่าสุดที่เรือไปถึง" ไม่ใช่ตำแหน่งสด (กลางป่าสัญญาณขาดๆ หายๆ) · จำนวนผู้โดยสารมาจากที่ลูกเรือกรอก ส่วนจำนวนมือถือนับเฉพาะคนที่ยินยอม · <b>ไม่ใช่ระบบความปลอดภัยทางน้ำ</b> ใช้วิทยุ/โทรศัพท์ตามปกติ</div></section>

<section id="status"><div class="eyebrow">STATUS</div><h2>สถานะตอนนี้</h2>
<div class="ok"><b>ทำแล้วและทดสอบในเบราว์เซอร์จำลอง:</b> วงจรการเล่นทั้งหมด คะแนน ระดับ ภารกิจ ตรา การ์ดพลัง QR โซน ล็อกชัตเตอร์ โชว์อำลา แอดมินครบ (จุด สัตว์ ไอเทม โซน คะแนน สวิตช์ เรือ ภาพรวมวันนี้ ผู้ใช้) · เกมอยู่บน GitHub Pages · แอดมินอยู่บน Railway</div>
<div class="warn"><b>ยังไม่ได้ทำ/ต้องทำก่อนเปิดให้นักท่องเที่ยว:</b>
<ul><li>ทดสอบบน iPhone และบนเรือจริง (โดยเฉพาะล็อกชัตเตอร์ การแตะโดนสัตว์ ความเร็วโหลด)</li><li>ใส่พิกัดจริงของทุกจุดในแอดมิน แล้วกดเผยแพร่เวอร์ชันแรก (ตอนนี้ทุกจุดยังไม่มีพิกัด)</li><li>เพิ่ม Volume เก็บไฟล์บน Railway, ตั้งสำรองฐานข้อมูล</li><li>เสียงสัตว์: ช้างเป็นเสียงจริง (CC0) ที่เหลือเป็นเสียงสังเคราะห์แบบการ์ตูน — เปลี่ยนเป็นเสียงจริงที่ใช้เชิงพาณิชย์ได้ผ่านแอดมิน (ดู docs/sound-credits.md)</li><li>ที่ปรึกษากฎหมายตรวจข้อความยินยอมข้อมูลนิรนาม · ผู้เชี่ยวชาญอุทยานตรวจข้อความการ์ดพลัง · ขออนุญาตอุทยานก่อนติด QR/ทำเส้นทางจริง</li><li>พิมพ์ QR เรือและ QR โซนอื่น ติดตั้ง และฝึกลูกเรือใช้หน้าออกเรือ/ถึงท่า</li></ul></div></section>
</main><footer><div class="wrap">Khao Yai Canoe Safari · สร้างโดย BL ร่วมกับ Claude · สรุป ${date} · สร้างอัตโนมัติจากโค้ดเกม (docs/build-game-summary.mjs)</div></footer></body></html>`;
fs.writeFileSync(path.join(root, 'docs', 'BL-Khaoyai-Game-Summary.html'), html);
console.log('wrote docs/BL-Khaoyai-Game-Summary.html', html.length, 'bytes');
