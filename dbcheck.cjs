const { Client } = require('pg');
const fs = require('fs');
const env = JSON.parse(fs.readFileSync('/tmp/env.json','utf8'));
const url = env.envs.find(e=>e.key==='DATABASE_URL').value;
(async () => {
  const c = new Client({ connectionString: url, ssl: { rejectUnauthorized: false } });
  await c.connect();
  const t = await c.query(`select table_name, column_name from information_schema.columns
     where table_schema='public' and column_name in ('user_id') order by table_name`);
  const tables = t.rows.map(r=>r.table_name);
  const users = await c.query(`select id, email, created_at from users where email like 'trial-%@lifeflow.app' or email like 'demo@%' or email ilike '%salah%' order by created_at desc limit 10`);
  console.log('USER_ID_TABLES', tables.length, tables.join(','));
  console.log('CANDIDATE_USERS', JSON.stringify(users.rows));
  await c.end();
})().catch(e=>{ console.error('ERR', e.message); process.exit(1); });
