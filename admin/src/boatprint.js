// boatprint.js — หน้าพิมพ์ "สติกเกอร์ติดหัวเรือ" (QR ผู้โดยสาร) + "บัตรแขวนลูกเรือ" (QR ลูกเรือ) — เปิดในแท็บใหม่ แล้วกดพิมพ์
// ขนาด: สติกเกอร์ 13×17.5 ซม. 1 ใบ/หน้า A4 · บัตรลูกเรือ 6×9.5 ซม. 6 ใบ/หน้า A4 (มีเส้นตัด + ช่องรูแขวน)
import QRCode from 'qrcode';

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const qr = (url) => QRCode.toDataURL(url, { margin: 1, width: 900, errorCorrectionLevel: 'M', color: { dark: '#1d2b22', light: '#ffffff' } });
const LEAF = '<svg viewBox="0 0 60 60" class="leaf"><path d="M6 54C6 26 24 8 54 6c-2 30-20 48-48 48z" fill="currentColor"/><path d="M8 52C22 36 36 22 50 10" stroke="#fff8" stroke-width="2" fill="none"/></svg>';

export async function printBoats(boats, game, server, staff) {
  const w = window.open('', '_blank'); if (!w) { alert('เบราว์เซอร์บล็อกหน้าต่างใหม่ — อนุญาต pop-up แล้วลองอีกครั้ง'); return; }
  w.document.write('<p style="font:16px sans-serif">กำลังสร้างไฟล์พิมพ์…</p>');
  const logo = game + 'ui/logo.png';
  const items = await Promise.all(boats.map(async (b) => ({ b, pass: await qr(game + '?boat=' + b.id) })));
  const roles = [{ k: 'lead', t: 'สตาฟนำ', en: 'LEAD', d: 'สแกนเพื่อ <b>ออกเดินทาง</b><br/>ใส่จำนวนคายัค/จำนวนคน', c: '#1b5e3f' }, { k: 'sweep', t: 'สตาฟปิดท้าย', en: 'SWEEP', d: 'สแกนเพื่อ <b>ยืนยันถึงท่าครบ</b><br/>นับคายัคให้ครบก่อนกด', c: '#1f5f8a' }];
  const staffItems = staff ? await Promise.all(roles.map(async (r) => ({ ...r, qr: await qr(server + '/staff/' + staff[r.k]) }))) : [];
  const stickers = items.map(({ b, pass }) => `
    <section class="page"><div class="sticker">
      <div class="top"><img src="${logo}" alt="Khao Yai Kayak Safari" /></div>
      <div class="plank">เรือหมายเลข <b>${esc(b.id)}</b></div>
      <div class="qrbox"><img src="${pass}" alt="QR" /><i class="c tl"></i><i class="c tr"></i><i class="c bl"></i><i class="c br"></i></div>
      <h2>สแกนเพื่อเริ่มผจญภัย!</h2>
      <p>เปิดกล้องมือถือส่องที่ QR · เล่นได้เลยไม่ต้องโหลดแอป<br/>ตามหาสัตว์ป่าเขาใหญ่ระหว่างพายเรือ</p>
      <div class="foot"><span>หยุดพายก่อนถ่ายรูปนะ</span></div>
      ${LEAF.replace('class="leaf"', 'class="leaf l1"')}${LEAF.replace('class="leaf"', 'class="leaf l2"')}
    </div><div class="cut">เส้นประ = แนวตัด</div></section>`).join('');
  const badges = staffItems.length ? [`<section class="page badges">${staffItems.map((r) => `
      <div class="badge"><div class="hole"></div>
        <div class="bh" style="background:${r.c}">${r.t} · ${r.en}</div>
        <div class="bid" style="color:${r.c}">${r.k === 'lead' ? '🚩' : '🏁'}</div>
        <div class="bq"><img src="${r.qr}" alt="QR ${r.t}" /></div>
        <div class="bt">${r.d}</div>
        <div class="bw">ใช้เฉพาะสตาฟ · ห้ามแจกจ่าย</div>
      </div>`).join('')}</section>`] : [];
  w.document.open();
  w.document.write(`<!doctype html><html lang="th"><head><meta charset="utf-8"><title>พิมพ์สติกเกอร์และบัตรลูกเรือ</title>
<link href="https://fonts.googleapis.com/css2?family=Mitr:wght@500;600&family=Noto+Sans+Thai:wght@400;600&display=swap" rel="stylesheet">
<style>
@page { size: A4; margin: 0 }
* { box-sizing: border-box; -webkit-print-color-adjust: exact; print-color-adjust: exact }
body { margin: 0; background: #ddd; font-family: 'Noto Sans Thai', 'Leelawadee UI', Tahoma, sans-serif; color: #3a2614 }
.bar { position: sticky; top: 0; background: #1b5e3f; color: #fff; padding: 10px 16px; font: 600 15px Mitr, sans-serif; display: flex; gap: 12px; align-items: center; z-index: 9 }
.bar button { font: inherit; padding: 6px 16px; border-radius: 99px; border: 0; background: #ffb941; cursor: pointer }
.page { width: 210mm; height: 297mm; margin: 12px auto; background: #fff; position: relative; overflow: hidden; page-break-after: always; display: grid; place-items: center }
.cut { position: absolute; bottom: 8mm; font-size: 9pt; color: #999 }
.sticker { width: 130mm; height: 194mm; border: 1.2mm dashed #888; border-radius: 9mm; padding: 2.5mm; position: relative }
.sticker::before { content: ''; position: absolute; inset: 2.5mm; border-radius: 6.5mm; background: #fff8ea; border: 1.6mm solid #5a3a22 }
.sticker > * { position: relative }
.top { margin: 5mm 8mm 0; height: 38mm; border-radius: 5mm 5mm 14mm 14mm; background: linear-gradient(#2f8a55, #1b5e3f); display: grid; place-items: center; overflow: hidden }
.top img { height: 34mm }
.plank { width: 70mm; margin: -4mm auto 0; padding: 2mm 0; text-align: center; background: linear-gradient(#c8924f, #9a6a35); border: .9mm solid #5a3a22; border-radius: 3mm; color: #fff; font: 500 14pt Mitr, sans-serif; text-shadow: 0 .4mm 0 #5a3a22 }
.plank b { font-size: 19pt }
.qrbox { width: 74mm; height: 74mm; margin: 6mm auto 0; background: #fff; border: 1mm solid #5a3a22; border-radius: 5mm; padding: 4mm; position: relative; box-shadow: 1.2mm 1.2mm 0 #5a3a22 }
.qrbox img { width: 100%; height: 100% }
.c { position: absolute; width: 9mm; height: 9mm; border: 1.4mm solid #2f8a55 }
.tl { left: -2.5mm; top: -2.5mm; border-right: 0; border-bottom: 0; border-radius: 4mm 0 0 0 } .tr { right: -2.5mm; top: -2.5mm; border-left: 0; border-bottom: 0; border-radius: 0 4mm 0 0 }
.bl { left: -2.5mm; bottom: -2.5mm; border-right: 0; border-top: 0; border-radius: 0 0 0 4mm } .br { right: -2.5mm; bottom: -2.5mm; border-left: 0; border-top: 0; border-radius: 0 0 4mm 0 }
h2 { margin: 5mm 0 0; text-align: center; font: 600 19pt Mitr, sans-serif; color: #1b5e3f }
.sticker p { margin: 2mm 8mm 0; text-align: center; font-size: 10.5pt; line-height: 1.5 }
.foot { position: absolute; left: 0; right: 0; bottom: 8mm; text-align: center } .foot span { background: #ffb941; border: .6mm solid #a85d0a; border-radius: 99px; padding: 1mm 5mm; font: 500 10pt Mitr, sans-serif }
.leaf { position: absolute; width: 15mm; color: #4e9a4a } .l1 { left: 8mm; bottom: 8mm; transform: rotate(-20deg) } .l2 { right: 8mm; bottom: 8mm; transform: scaleX(-1) rotate(-20deg); color: #7cc652 }
.badges { grid-template-columns: repeat(3, 64mm); grid-template-rows: repeat(2, 100mm); gap: 6mm; align-content: center; justify-content: center }
.badge { width: 60mm; height: 95mm; border: .3mm dashed #888; border-radius: 4mm; position: relative; background: #fff8ea; overflow: hidden; display: flex; flex-direction: column; align-items: center; justify-self: center }
.badge::after { content: ''; position: absolute; inset: 1.4mm; border: .9mm solid #5a3a22; border-radius: 3mm; pointer-events: none }
.hole { width: 14mm; height: 3mm; border-radius: 2mm; border: .4mm solid #888; background: #fff; margin-top: 4mm }
.bh { margin-top: 3mm; width: 100%; background: linear-gradient(#2f8a55, #1b5e3f); color: #fff; text-align: center; padding: 2mm 0 1.6mm; font: 600 10.5pt Mitr, sans-serif; letter-spacing: .5mm }
.bid { margin-top: 2mm; font: 600 22pt Mitr, sans-serif; line-height: 1; color: #5a3a22 }
.bq { margin-top: 2mm; width: 40mm; height: 40mm; background: #fff; border: .7mm solid #5a3a22; border-radius: 3mm; padding: 1.8mm; box-shadow: .8mm .8mm 0 #5a3a22 } .bq img { width: 100%; height: 100% }
.bt { margin-top: 3.5mm; text-align: center; font-size: 8.5pt; line-height: 1.45 }
.bw { position: absolute; bottom: 3.2mm; left: 3mm; right: 3mm; text-align: center; font-size: 7pt; color: #fff; background: #b3402a; border-radius: 99px; padding: .8mm 0 }
@media print { body { background: #fff } .bar { display: none } .page { margin: 0; box-shadow: none } }
</style></head><body>
<div class="bar">พร้อมพิมพ์ ${items.length} ลำ · ตั้งค่าพิมพ์: A4, สเกล 100%, ไม่มีหัวท้ายกระดาษ <button onclick="print()">🖨 พิมพ์</button></div>
${stickers}${badges.join('')}</body></html>`);
  w.document.close();
}
