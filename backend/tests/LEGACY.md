# Legacy test scripts (kept, not part of `npm test`)

The files in this folder that are **not** named `*.smoke.test.js` are older
standalone scripts (`auth_and_fixes.test.js`, `phase9_intelligence.test.js`,
`phase10_14_integration.test.js`, `unit_*.test.js`, ...).

They are **not** jest tests:

* they print their own `✅ / ❌` lines and call `process.exit()`, so jest reports
  `Your test suite must contain at least one test`;
* several of them need a live server on `http://localhost:5000`;
* some assertions are static checks ("does this source file contain this string")
  rather than behaviour checks.

Because of that, `npm test` now runs only the real smoke suite
(`core.smoke.test.js` + `payments.smoke.test.js`), which boots the Express app and
asserts HTTP responses.

To run a legacy script by hand:

```bash
cd backend
node src/index.js &          # server must be up
node tests/phase12_brain_test.js
```

Nothing here was deleted — these files are kept for reference.
