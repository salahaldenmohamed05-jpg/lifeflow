/**
 * Jest config — `npm test` runs the real smoke suite only.
 *
 * The files in tests/ that are not *.smoke.test.js are older standalone scripts:
 * they print pass/fail themselves, need a server on :5000, and call process.exit,
 * so they cannot run inside jest. They are left in place (nothing deleted) and are
 * not part of `npm test`. See tests/LEGACY.md.
 */
module.exports = {
  testEnvironment: 'node',
  rootDir: __dirname,
  testMatch: ['<rootDir>/tests/**/*.smoke.test.js'],
  testTimeout: 30000,
  verbose: true,
};
