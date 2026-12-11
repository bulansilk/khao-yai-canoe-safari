const express = require('express'); const bcrypt = require('bcryptjs'); const jwt = require('jsonwebtoken');
const pool = require('../db'); const { requireAdmin, cookieOpts } = require('../auth');
const { hitExceeds, isBlocked, clear, secondsLeft } = require('../lib/rate-limit');
const r = express.Router();
const WIN = 15 * 60 * 1000, EMAIL_MAX = 8, IP_MAX = 20;
const DUMMY = bcrypt.hashSync('not-a-real-password', 10);       // เทียบเวลาเท่ากันแม้ไม่มีอีเมลนี้ (ไม่เผยว่ามีบัญชีไหม)
r.post('/login', async (req, res) => {
  const { email, password } = req.body || {};
  if (typeof email !== 'string' || typeof password !== 'string' || !email || !password) return res.status(400).json({ error: 'invalid_payload' });
  const ek = 'e:' + email.trim().toLowerCase(), ik = 'i:' + req.ip;
  if (isBlocked(ek, EMAIL_MAX) || isBlocked(ik, IP_MAX)) { res.setHeader('Retry-After', Math.max(secondsLeft(ek), secondsLeft(ik))); return res.status(429).json({ error: 'too_many_attempts' }); }
  const a = (await pool.query('SELECT * FROM admins WHERE email=$1', [email.trim().toLowerCase()])).rows[0];
  if (!(await bcrypt.compare(password, a ? a.password_hash : DUMMY)) || !a) { hitExceeds(ek, EMAIL_MAX, WIN); hitExceeds(ik, IP_MAX, WIN); return res.status(401).json({ error: 'invalid_credentials' }); }
  clear(ek);
  const token = jwt.sign({ type: 'admin', adminId: a.admin_id, role: a.role, name: a.name }, process.env.JWT_SECRET, { expiresIn: '12h' });
  res.cookie('kyc_admin', token, cookieOpts(12 * 3600 * 1000));
  res.json({ role: a.role, name: a.name, email: a.email });
});
r.post('/logout', (req, res) => { res.clearCookie('kyc_admin', cookieOpts()); res.json({ ok: true }); });
r.get('/me', requireAdmin, (req, res) => res.json({ adminId: req.admin.adminId, role: req.admin.role, name: req.admin.name }));
module.exports = r;
