# LifeFlow on Vercel — deploy state (resume notes)

## What is live
- Project: Vercel `lifeflow` (id `prj_VzxMjnNC68R5f2AYLkjPNVZDuxLD`), account `sm0952081-6285`
  (email sm0952081@gmail.com — his second address).
- Production URL: **https://lifeflow-psi-sage.vercel.app** (also lifeflow-sm0952081-6285.vercel.app).
- The Next frontend builds and serves fine. `/` and `/login` return the app.
- The API half (`/api/v1/*`) is served by `src/pages/api/[...path].js`, which delegates to the
  Express app in `backend/src/index.js`.

## Blocking bug (in progress)
`GET /api/v1/health` → `{"errorCode":"API_BOOT_FAILED","message":"Please install pg package manually"}`
Sequelize resolves its dialect with a runtime `require('pg')`; inside the Vercel function it fails.

Already fixed on the way here (keep these):
1. `backend/src/utils/logger.js` — `mkdir logs` crashed the function on a read-only FS. Now guarded
   (`canWriteLogFiles`), console transport only on serverless.
2. `next.config.js` — server webpack externals for every npm dependency (so sequelize loads pg from
   node_modules instead of a bundle it cannot see).
3. `.npmrc` `legacy-peer-deps=true` (redis 4 vs bullmq peer redis>=5) + `installCommand` in vercel.json.
4. `vercel.json` functions key must be `src/pages/api/[...path].js` (not `api/[...path].js`; the
   Next preset ignores a root `api/` dir and rejects an unmatched pattern).

Next options if pg still fails:
- `experimental.outputFileTracingIncludes: { '/api/[...path]': ['./backend/**/*','./node_modules/pg/**/*','./node_modules/pg-*/*','./node_modules/sequelize/**/*'] }`.
- Or stop bundling the backend at all: `const p = require('path').join(process.cwd(),'backend/src/index.js'); require(p)` plus tracing includes for `./backend/**/*` and `./node_modules/**/*` (watch the 250 MB function cap).
- Or set `DEMO_MODE`/`DB_SSL` aside and first prove the function boots by pointing DATABASE_URL at nothing (health does not touch the DB, so a boot that reaches JSON means the module graph is fixed).

## Deploy mechanics (works)
`python3 /tmp/vdeploy.py deploy` — reads the token from
`/home/sandbox/.vercel.vault`-style path `/home/sandbox/.vault/vercel-access-token-27b10d/password`,
upserts env vars, uploads every file by sha to `/v2/files`, creates a production deployment and
records the id in `/tmp/vdeploy-last.json`. `python3 /tmp/vdeploy.py wait` polls it.
Build takes ~2-4 min; redeploy of an unchanged tree ~25 s to launch.

Env vars already set on the project: DATABASE_URL, JWT_SECRET, JWT_REFRESH_SECRET,
VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT, NODE_ENV=production, DB_SSL=true,
NEXT_PUBLIC_REALTIME=off. **GEMINI_API_KEY is still missing** — the key I had is invalid (Google
400) and the real one is only in the vault ("LifeFlow AI key (Gemini)"), limited to
render.com/huggingface.co, so it needs a vault fill on vercel.com (approval link) or an env paste
through the dashboard.

## Known gaps on this host (tell the parent)
- No background scheduler: the app's cron never ticks, so reminders need an external ping
  (GitHub Action every 15 min hitting a tick endpoint that does not exist yet).
- Socket.IO is off (`NEXT_PUBLIC_REALTIME=off`): the UI polls instead, no failed requests.
- Neon free tier auto-suspends when idle; first request after idle is slow (cold start + wake).
