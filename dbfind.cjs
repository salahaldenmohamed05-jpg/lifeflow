const { Client } = require('pg');
const fs = require('fs');
const url = JSON.parse(fs.readFileSync('/tmp/env1.json','utf8')).value;
(async () => {
  const c = new Client({ connectionString: url, ssl: { rejectUnauthorized: false } });
  await c.connect();
  const u = await c.query(`select id, email, name, "createdAt" from users where email not like 'trial-%' order by "createdAt" asc limit 5`);
  console.log('REAL_USERS', JSON.stringify(u.rows.map(r=>({id:r.id, email:r.email, name:r.name}))));
  await c.end();
})().catch(e=>{ console.error('ERR', e.message); process.exit(1); });
