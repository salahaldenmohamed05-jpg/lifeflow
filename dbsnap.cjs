const { Client } = require('pg');
const fs = require('fs');
const url = JSON.parse(fs.readFileSync('/tmp/env1.json','utf8')).value;
const ids = process.argv.slice(2);
(async () => {
  const c = new Client({ connectionString: url, ssl: { rejectUnauthorized: false } });
  await c.connect();
  const users = await c.query(`select id, email, "createdAt" from users order by "createdAt" desc limit 8`);
  console.log('USERS', JSON.stringify(users.rows.map(r=>({id:r.id.slice(0,8), email:r.email, at:r.createdAt}))));
  const cols = await c.query(`select table_name from information_schema.columns where table_schema='public' and column_name='user_id' order by table_name`);
  const tables = cols.rows.map(r=>r.table_name);
  console.log('TABLES_WITH_USER_ID', tables.length);
  for (const id of ids) {
    const counts = {};
    for (const t of tables) {
      try { const r = await c.query(`select count(*)::int n from "${t}" where user_id = $1`, [id]); if (r.rows[0].n) counts[t]=r.rows[0].n; } catch(e) { counts[t]='ERR:'+e.message.slice(0,40); }
    }
    console.log('USER', id.slice(0,8), JSON.stringify(counts));
  }
  await c.end();
})().catch(e=>{ console.error('ERR', e.message); process.exit(1); });
