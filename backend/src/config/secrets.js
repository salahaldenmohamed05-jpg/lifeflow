/**
 * Secrets — one place that decides whether a signing secret is real
 * =================================================================
 * The app used to fall back to the literal string 'lifeflow_secret' when
 * JWT_SECRET was missing, which meant anyone could sign their own token and
 * act as any user. There is no fallback any more: a missing, too-short or
 * placeholder secret is treated as "not configured".
 *
 * `assertSecrets()` runs at boot and stops the server with a readable message.
 */

'use strict';

const MIN_LENGTH = 32;

// Values that ship in the example files or were hardcoded in older builds.
const PLACEHOLDERS = new Set([
  'lifeflow_secret',
  'lifeflow_refresh',
  'your-secret-key',
  'generate_a_64_char_hex_string_here',
  'generate_another_64_char_hex_string_here',
  'CHANGE_ME_LONG_RANDOM_SECRET_256_BITS',
  'CHANGE_ME_ANOTHER_LONG_RANDOM_SECRET',
  'CHANGE_ME_STRONG_PASSWORD',
]);

const DEFS = {
  JWT_SECRET: {
    label: 'JWT_SECRET',
    fallbackEnv: null,
  },
  JWT_REFRESH_SECRET: {
    label: 'JWT_REFRESH_SECRET',
    fallbackEnv: 'JWT_SECRET',
  },
};

function isUsable(value) {
  if (!value || typeof value !== 'string') return false;
  const v = value.trim();
  if (v.length < MIN_LENGTH) return false;
  if (PLACEHOLDERS.has(v)) return false;
  if (/^(change|replace|your|generate)[_ -]?me/i.test(v)) return false;
  return true;
}

/**
 * Read a signing secret, or throw a message that says how to create one.
 * Never returns a fallback value.
 */
function requireSecret(name) {
  const def = DEFS[name];
  const raw = process.env[name];
  if (isUsable(raw)) return raw.trim();

  const alt = def?.fallbackEnv ? process.env[def.fallbackEnv] : null;
  if (alt && isUsable(alt)) return alt.trim();

  const err = new Error(
    `${name} غير مضبوط أو قصير جداً (${String(raw || '').length} حرف). ` +
    `لازم سر عشوائي 64 حرف على الأقل. ` +
    `شغّل: node -e "console.log(require('crypto').randomBytes(64).toString('hex'))" ` +
    `وحطه في backend/.env`
  );
  err.code = 'SECRET_MISSING';
  throw err;
}

/** Names of the secrets that are not usable right now. */
function missingSecrets() {
  const missing = [];
  for (const name of Object.keys(DEFS)) {
    const raw = process.env[name];
    const alt = DEFS[name].fallbackEnv ? process.env[DEFS[name].fallbackEnv] : null;
    if (!isUsable(raw) && !isUsable(alt)) missing.push(name);
  }
  return missing;
}

/** Throws if the app cannot sign tokens safely. Called once at boot. */
function assertSecrets() {
  const missing = missingSecrets();
  if (missing.length === 0) {
    if (process.env.JWT_SECRET && process.env.JWT_REFRESH_SECRET &&
        process.env.JWT_SECRET === process.env.JWT_REFRESH_SECRET) {
      // Not fatal, but refresh tokens would be usable as access tokens.
      return { warnings: ['JWT_SECRET و JWT_REFRESH_SECRET نفس القيمة — يفضل قيمة مختلفة لكل واحد'] };
    }
    return { warnings: [] };
  }
  const err = new Error(
    `مش هنشتغل بدون سر توقيع حقيقي. ناقص: ${missing.join(', ')}. ` +
    `اعمل سر بـ: node -e "console.log(require('crypto').randomBytes(64).toString('hex'))" ` +
    `وحطه في backend/.env`
  );
  err.code = 'SECRET_MISSING';
  err.missing = missing;
  throw err;
}

module.exports = { requireSecret, assertSecrets, missingSecrets, isUsable, MIN_LENGTH };
