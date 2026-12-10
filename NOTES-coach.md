# Coach phase — state and how to finish it

Written 2026-12-10 ~12:50 EET, before this task agent expires (23:50 EET).

## What is already live

- https://lifeflow-psi-sage.vercel.app (Vercel Hobby, free, no card), project `lifeflow`,
  id `prj_VzxMjnNC68R5f2AYLkjPNVZDuxLD`, account `sm0952081-6285`.
- Router phase: verified. The assistant answers from a model and the message bubble names
  the provider (screenshot 2026-12-10 10:30). `ai_route_log` in Neon has the rows.
- Dashboard header fix: verified (screenshot 2026-12-10 10:35).
- Coach backend files ARE on the serverless function (deployment dpl_ETTDWNiti4bhsmMVQueMdFwec4vw)
  but the endpoints error: `Cannot read properties of undefined (reading 'findAll')`.
  Cause: `Task`, `Goal`, `User` models export the class itself (`module.exports = Task`),
  and coach.service.js destructured them. Fixed in the working tree, not deployed.

## The blocker

Vercel free tier: 5,000 uploaded files per 24h, exhausted at 2026-12-10 12:46 EET.
Resets 2026-12-11 ~13:30 EET. Every deploy uploads the whole app again (~255 files),
so a few deploys a day exhaust it.

Durable fix (needs one browser step by the user): connect GitHub to the Vercel account
(Vercel → account settings → login connections → GitHub). Then link the project to
`salahaldenmohamed05-jpg/lifeflow` and every push builds server-side, no uploads.
I tried `POST /v9/projects/<id>/link` and Vercel refused: "You need to add a Login
Connection to your GitHub account first."

## How to finish (after the quota resets)

1. `cd /tmp/vercel-app` (build tree; persists in the sandbox).
2. Confirm the fix is present: `grep -n "module.exports = Task" -n backend/src/models/task.model.js`
   and that `backend/src/services/coach.service.js` uses `const Task = require('../models/task.model');`.
3. Deploy: `python3 /tmp/vdeploy.py deploy` (writes the id to `/tmp/vdeploy-last.json`),
   then poll `/v13/deployments/<id>` until READY.
4. Verify with Salah's app token (`/tmp/token.txt` holds one; refresh it from the browser's
   `localStorage.lifeflow_token` if it expired):
   - `GET /api/v1/coach/slips` → `{success:true, data:{slips:[...]}}`
   - `GET /api/v1/coach/goal-question` → a question and a provider
   - `GET /api/v1/coach/weekly?refresh=1` → review text plus `provider`
   - `POST /api/v1/internal/tick` → `coachTick` must appear under `ran`, not `failed`
5. Open the dashboard at phone width (390x844): the «المدرب» card sits under the streak strip.
   Screenshot it, check the provider chip and that «راجع تاني» rewrites the review.
6. Report to the parent with the screenshot.

## What the coach does (for the changelog)

- Weekly review: last 7 days of tasks, habits and goals → five short lines in Egyptian
  Arabic and one step for tomorrow. Numbers come from the DB only; if the model is off,
  the text says so and still shows the real numbers.
- Slip notices, once a day: a habit streak ≥2 with no log today or yesterday, a goal
  inside 14 days with under 50% progress, tasks more than 3 days late.
- Goal question: one question about the goal with the least progress, so goals get set
  with him. Routed as `coach_reasoning` (Gemini, Groq as fallback).
- All of it rides the existing GitHub heartbeat (`/api/v1/internal/tick`, every 5 min);
  the weekly review is written on Friday. Nothing paid.

## Files touched this run

- `backend/src/services/coach.service.js` (new)
- `backend/src/routes/coach.routes.js` (new)
- `backend/src/index.js` (mounts `/api/v1/coach`)
- `backend/src/routes/internal.routes.js` (adds `coachTick` to the heartbeat)
- `src/components/coach/CoachCard.jsx` (new)
- `src/components/dashboard/DashboardHome.jsx` (renders `<CoachCard />`)
- `src/utils/api.js` (`coachAPI`)

All of the above is committed to `salahaldenmohamed05-jpg/lifeflow` on branch
`genspark_ai_developer`, commit `d75e868385`.

## Polish sweep — what I saw at 390px (no defects fixed yet)

- المهام: fine. Empty state for today, «7 مهام في الباكلوج», completed section, no console errors.
- العادات: fine. 9 habits, progress bar, streak chip, «سجّل الإنجاز» on each card. Minor: the streak renders as `1 🔥` (number before the flame), which reads oddly in Arabic.
- الأهداف: fine. Empty state with a clear «إنشاء هدف» button, header shows 0 هدف / 0 مكتمل / متوسط التقدم 0%.
- No console errors on any of the three screens (`window.__errs` stayed empty).
- Worth checking next: المزاج, التحليل, المزيد, and the assistant screen at 390px, plus every screen's loading and error states by throttling.

Note: he has zero goals recorded, so the coach's goal question currently falls back to «مفيش هدف نشط — نبدأ بهدف واحد؟». That is the right behaviour, but the coach phase is also the moment to help him create the first goal.
