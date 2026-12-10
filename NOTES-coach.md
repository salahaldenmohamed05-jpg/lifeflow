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

## Time awareness (added 2026-12-10, parent request at 14:13)

New file `backend/src/services/time.context.service.js` — the one place that answers
"what time is it for this person":

- Reads `timezone`, `sleep_time`, `work_start_time`, `work_end_time` from the `users`
  row (all four already exist with defaults Africa/Cairo, 23:00, 09:00, 17:00). Nothing
  is hardcoded: an unknown or bad timezone falls back to Africa/Cairo and says so
  (`timezone_source`: profile | request | fallback).
- Produces local time, Arabic date and weekday, part of day (صباحاً / بعد الظهر / مساءً /
  بالليل / آخر الليل), whether he is inside working hours, minutes until bedtime,
  minutes left today, and minutes left before he should be asleep.
- `prioritiesFor()` adds what is actually pressing: overdue, due today, high priority,
  and the single most important task.
- `promptBlock()` renders both into the prompt plus explicit rules: a plan must fit the
  minutes actually left, no long work after bedtime or late at night, no "good morning"
  at night, don't talk as if he is at work when he is not.

Wired into:
- `aiOrchestrator.buildContextPrompt` (every assistant reply, including the model path).
- `coach.service.weeklyReview` and `goalQuestion` (the "step for tomorrow" must fit his day).
- New route `GET /api/v1/coach/time` returns the context, the priorities and the exact
  prompt block, so the behaviour can be checked without guessing.

Verified locally against the live database and the real model (2026-12-10 14:14 EET):
- Cairo: `14:14`, الخميس 10 ديسمبر 2026, بعد الظهر, inside working hours, bedtime in 526 min.
- Same person simulated at 01:14 (Pacific/Auckland): آخر الليل, `past_bedtime: true`,
  `awake_minutes_left: 0`.
- Asked the model "الساعة كام دلوقتي وإيه اللي ينفع أعمله في الوقت اللي فاضل من يومي؟"
  with that prompt: answered «الساعة دلوقتي 14:14 بعد الظهر… معاك 586 دقيقة لحد آخر اليوم،
  منها 526 دقيقة قبل ما تنام», and the plan it produced ends at 23:00. Provider: groq.
- Same question at 01:14: answered «الساعة دلوقتي 01:14 صباحًا، الجمعة 11 ديسمبر… بره ساعات
  شغلك وفات موعد نومك، فالأحسن إنك تسترخي» — no work plan.
- Bugs found and fixed while testing: `date_ar` used a 0-based month (said نوفمبر instead
  of ديسمبر), and a missing sleep_time produced NaN minutes instead of the 23:00 default.


## 2026-12-10 14:24 — weekly review fix + clarify bug fixes (NOT DEPLOYED)

Deploy blocked: Vercel `api-upload-free` quota is at 0/5000 for the account; new-content
uploads return 429 until ~2026-12-11 14:21 Cairo (rolling window). Re-uploading an
existing digest still returns 200, so only previously uploaded files can be referenced.
The live site therefore still runs dpl_ECHM8ZA4aQG9QnYkrPGx6BRWDdcm.

Fixed locally and verified (not live yet):
1. `coach.service.js` — `reviewPrompt(stats, userName)` referenced `timeCtx`/`priorities`
   that only existed in `weeklyReview`, so every weekly review threw
   "timeCtx is not defined" and fell back to local text. Now passed in as arguments.
   Verified: `provider=gemini`, real numbers, no fallback.
2. `coach.service.js` — the weekly `provider` label now only trusts a route entry that is
   less than 2 minutes old (it could report a provider from an earlier request).
3. `time.context.service.js` — explicit greeting windows for the model: صباح الخير until
   12:00, نهارك سعيد 12:00-17:00, مساء الخير after 17:00. It used to say مساء الخير at 14:20.
4. `ai.command.engine.js` — the clarify answer now actually sets the time:
   - `detectDueFromText(text, timezone)` is timezone-aware (it used process-local time)
     and reads day + clock from the same sentence: بكرة الساعة 5 -> tomorrow 17:00,
     النهاردة 8 بالليل -> today 20:00, بكرة الصبح -> tomorrow 10:00, bare numbers too.
   - a bare hour 1-6 with no ص/م means the evening (the hours a person is awake).
   - `formatWhenAr()` renders «بكرة 5:00 م» instead of the English "Friday 12:00".
   - a placeholder title (مهمة) becomes «مهمة جديدة» and the reply says the name is
     temporary and offers to rename it, instead of silently keeping "مهمة".
   Tested against the real DB; test tasks created during the test were deleted (18 tasks
   remain, his real ones).

Live state kept clean without a deploy: the stored weekly review row
(notifications, type=coach_weekly_review) was regenerated from his real data and saved,
so the dashboard coach card shows the model review now (screenshot 14:24, provider Gemini).
