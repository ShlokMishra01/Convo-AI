const SystemConfig = require("../models/systemConfigModel");

/**
 * Platform feature flags.
 *
 * Lets a whole product tier ship in the codebase while staying switched off,
 * so it can be enabled later without a deploy. The Partner (reseller) tier is
 * built and tested but off by default — the platform launches as a single
 * self-serve CRM for direct customers.
 *
 * Flags live in one SystemConfig document (`configType: "feature_flags"`) and
 * are cached briefly: they are read on nearly every partner request and change
 * perhaps twice a year.
 */

const DEFAULT_FLAGS = Object.freeze({
  /*
   * The reseller product: Partner accounts, client workspaces, partner-tier
   * white-label. OFF until the agency product is launched.
   *
   * When off:
   *   - /api/partner/* returns 404 (not 403 — an unlaunched product should not
   *     advertise that it exists)
   *   - partner staff cannot sign in
   *   - custom domains stay unavailable, since white-label is partner-only
   * Existing Partner records and their client workspaces are untouched.
   */
  partnerTier: false,
});

const CACHE_MS = 30_000;
let cache = null;
let cachedAt = 0;

/** All flags, defaults merged with whatever is stored. */
async function getFeatureFlags({ fresh = false } = {}) {
  if (!fresh && cache && Date.now() - cachedAt < CACHE_MS) return cache;

  let stored = {};
  try {
    const doc = await SystemConfig.findOne({ configType: "feature_flags" }).lean();
    stored = doc?.configData || {};
  } catch (error) {
    // A database blip must not silently switch a tier ON. Falling back to the
    // defaults keeps unlaunched products closed.
    console.error("Could not read feature flags, using defaults:", error.message);
  }

  cache = { ...DEFAULT_FLAGS, ...stored };
  cachedAt = Date.now();
  return cache;
}

async function isFeatureEnabled(name) {
  const flags = await getFeatureFlags();
  return Boolean(flags[name]);
}

/** Persist a flag. Only known flags are writable. */
async function setFeatureFlag(name, enabled) {
  if (!(name in DEFAULT_FLAGS)) {
    throw new Error(`Unknown feature flag: ${name}`);
  }
  const doc = await SystemConfig.findOneAndUpdate(
    { configType: "feature_flags" },
    { $set: { [`configData.${name}`]: Boolean(enabled) } },
    { new: true, upsert: true }
  );
  cache = null; // next read reflects the change immediately
  return { ...DEFAULT_FLAGS, ...(doc?.configData || {}) };
}

/**
 * Express guard. Mount on routes belonging to a switchable tier.
 *
 * Responds 404 rather than 403: a product that has not launched should look
 * absent, not forbidden.
 */
const requireFeature = (name) => async (req, res, next) => {
  if (await isFeatureEnabled(name)) return next();
  return res.status(404).json({ message: "Not found" });
};

module.exports = {
  DEFAULT_FLAGS,
  getFeatureFlags,
  isFeatureEnabled,
  setFeatureFlag,
  requireFeature,
};
