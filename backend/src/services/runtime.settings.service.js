/**
 * Runtime settings — values saved in the database that the app needs as if they
 * were environment variables (today: the AI key).
 *
 * Why: a hosted deployment cannot change its own environment variables, so the
 * key has to be storable from inside the app. On boot each setting is copied
 * into process.env, which is where the AI client already looks.
 */
const AppSetting = require('../models/app_setting.model');
const logger = require('../utils/logger');

let loaded = false;

async function initRuntimeSettings() {
  if (loaded) return;
  loaded = true;
  try {
    const rows = await AppSetting.findAll();
    let applied = 0;
    for (const row of rows) {
      if (row.key && row.value && !process.env[row.key]) {
        process.env[row.key] = row.value;
        applied++;
      }
    }
    if (applied) logger.info(`[SETTINGS] Loaded ${applied} runtime setting(s) from the database`);
  } catch (err) {
    loaded = false; // let the next request try again (table may not exist yet)
    logger.warn('[SETTINGS] Could not load runtime settings:', err.message);
  }
}

async function setSetting(key, value) {
  await AppSetting.upsert({ key, value });
  process.env[key] = value;
  return true;
}

async function getSetting(key) {
  try {
    const row = await AppSetting.findOne({ where: { key } });
    return row ? row.value : null;
  } catch (e) {
    return null;
  }
}

module.exports = { initRuntimeSettings, setSetting, getSetting };
