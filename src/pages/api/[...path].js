// Every /api/* request is handed to the LifeFlow Express app.
// The app does not open a listener when imported, so it runs as a function.
// Static require so Vercel's file tracer ships the Postgres driver with this
// function. Sequelize loads its dialect with require(variable), which the tracer
// cannot follow, so without this line the function boots and then dies with
// "Please install pg package manually".
try { require('pg'); } catch (e) { /* reported by the boot error below */ }

// Serverless never runs the server's boot sequence, so nothing registered the
// Sequelize models. Routes that reach them through sequelize.models.X (the chat
// routes, for example) then answer "Chat not ready". Registering them here is
// just a set of requires — no database connection is opened.
try {
  require('../../../backend/src/config/database.js').registerModels();
} catch (e) {
  console.error('model registration failed:', e.message);
}

let app = null;
let bootError = null;
try {
  app = require('../../../backend/src/index.js').app;
} catch (e) {
  bootError = e;
}

export const config = {
  api: {
    bodyParser: false,      // Express parses the body itself
    externalResolver: true, // Express sends the response, not Next
  },
};

// Columns that were added to the models after their tables already existed.
// connectDB() (which runs the migrations) is never called on this host, so the
// function applies them itself on the first request. Cached per instance.
let schemaPromise = null;
function ensureSchema() {
  if (!schemaPromise) {
    try {
      schemaPromise = require('../../../backend/src/config/database.js')
        .ensureSchemaColumns()
        .catch(() => {});
    } catch (e) {
      schemaPromise = Promise.resolve();
    }
  }
  return schemaPromise;
}

let settingsPromise = null;
function ensureSettings() {
  if (!settingsPromise) {
    try {
      const { initRuntimeSettings } = require('../../../backend/src/services/runtime.settings.service');
      settingsPromise = initRuntimeSettings().catch(() => {});
    } catch (e) {
      settingsPromise = Promise.resolve();
    }
  }
  return settingsPromise;
}

export default async function handler(req, res) {
  await ensureSchema();
  await ensureSettings();
  if (bootError) {
    return res.status(500).json({
      success: false,
      errorCode: 'API_BOOT_FAILED',
      message: String(bootError && bootError.message || bootError),
      code: String(bootError && bootError.code || ''),
      where: String((bootError && bootError.stack || '').split('\n')[1] || '').trim().slice(0, 200),
    });
  }
  return app(req, res);
}
