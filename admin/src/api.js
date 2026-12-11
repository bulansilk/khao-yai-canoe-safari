// เรียก API แอดมิน (same-origin + cookie) — ทุกคำขอแนบ X-Requested-With กัน CSRF
export async function api(method, path, body) {
  const r = await fetch('/api/admin' + path, { method, headers: { 'content-type': 'application/json', 'x-requested-with': 'kyc-admin' }, body: body === undefined ? undefined : JSON.stringify(body) });
  let j = null; try { j = await r.json(); } catch { /* ไม่มีเนื้อหา */ }
  if (!r.ok) { const e = new Error((j && (j.details ? j.details.join('\n') : j.error)) || r.status); e.status = r.status; e.body = j; throw e; }
  return j;
}
