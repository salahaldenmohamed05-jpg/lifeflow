/**
 * Logger Utility - Winston
 * =========================
 * نظام تسجيل الأحداث
 *
 * Why the wrapper below exists:
 * Winston turns a second string argument into "meta" and, when that meta is a
 * plain string, it ends up rendered one key per character:
 *
 *   logger.error('[GOALS] createGoal error:', error.message)
 *   → {"0":"S","1":"Q","2":"L","3":"I","4":"T","5":"E", ... }
 *
 * That made every real error unreadable in the logs. The exported object
 * normalises arguments first, so:
 *   - extra strings are appended to the message
 *   - Errors become their message (with the stack kept as meta)
 *   - plain objects still go through as meta
 */

const { createLogger, format, transports } = require('winston');

const base = createLogger({
  level: process.env.NODE_ENV === 'production' ? 'info' : 'debug',
  format: format.combine(
    format.timestamp({ format: 'YYYY-MM-DD HH:mm:ss' }),
    format.errors({ stack: true }),
    format.json()
  ),
  transports: [
    new transports.Console({
      format: format.combine(
        format.colorize(),
        format.simple(),
        format.printf(({ timestamp, level, message, ...meta }) => {
          const metaStr = Object.keys(meta).length ? JSON.stringify(meta, null, 2) : '';
          return `[${timestamp}] ${level}: ${message} ${metaStr}`;
        })
      ),
    }),
  ],
});

// Add file transports in production, but only where the filesystem is writable.
// Serverless hosts (Vercel) mount the code read-only, and an mkdir here used to
// crash the whole API at boot. When the folder cannot be created we simply keep
// the console transport, which is where those hosts collect logs anyway.
const canWriteLogFiles = (() => {
  if (process.env.LOG_TO_FILES === 'false') return false;
  try {
    require('fs').mkdirSync(process.env.LOG_DIR || 'logs', { recursive: true });
    return true;
  } catch (e) {
    return false;
  }
})();

if (process.env.NODE_ENV === 'production' && canWriteLogFiles) {
  base.add(new transports.File({ filename: 'logs/error.log', level: 'error' }));
  base.add(new transports.File({ filename: 'logs/combined.log' }));
}

/** Collapse (message, ...rest) into winston-friendly arguments. */
function normalise(args) {
  if (args.length <= 1) return args;

  const [first, ...rest] = args;
  const parts = [];
  const meta = {};

  for (const arg of rest) {
    if (arg === undefined || arg === null) continue;
    if (arg instanceof Error) {
      parts.push(arg.message);
      if (arg.stack) meta.stack = arg.stack;
    } else if (typeof arg === 'string' || typeof arg === 'number' || typeof arg === 'boolean') {
      parts.push(String(arg));
    } else if (typeof arg === 'object') {
      Object.assign(meta, arg);
    } else {
      parts.push(String(arg));
    }
  }

  const message = parts.length ? `${first} ${parts.join(' ')}` : first;
  return Object.keys(meta).length ? [message, meta] : [message];
}

const logger = {};
for (const level of ['error', 'warn', 'info', 'http', 'verbose', 'debug', 'silly']) {
  logger[level] = (...args) => base.log(level, ...normalise(args));
}
logger.log = (...args) => base.log(...normalise(args));
logger.add = (...args) => base.add(...args);
logger.child = (...args) => base.child(...args);

module.exports = logger;
