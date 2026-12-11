const fs = require('fs'); const path = require('path'); const pool = require('./db');
(async () => {
  await pool.query('CREATE TABLE IF NOT EXISTS schema_migrations (filename TEXT PRIMARY KEY, applied_at TIMESTAMPTZ NOT NULL DEFAULT now())');
  const dir = path.join(__dirname, '..', 'migrations');
  for (const f of fs.readdirSync(dir).filter((x) => x.endsWith('.sql')).sort()) {
    if ((await pool.query('SELECT 1 FROM schema_migrations WHERE filename=$1', [f])).rows.length) continue;
    console.log('Applying', f);
    await pool.query('BEGIN');
    try { await pool.query(fs.readFileSync(path.join(dir, f), 'utf8')); await pool.query('INSERT INTO schema_migrations(filename) VALUES($1)', [f]); await pool.query('COMMIT'); }
    catch (e) { await pool.query('ROLLBACK'); console.error('Migration failed:', f, e); process.exit(1); }
  }
  console.log('Migrations up to date.'); process.exit(0);
})();
