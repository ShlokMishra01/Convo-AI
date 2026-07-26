const Agency = require("../models/agencyModel");
const { decrypt } = require("./encryption");

/**
 * Resolve the OpenAI API key to use for a workspace's AI features
 * (post-call analysis, outcome mapping, and any future CRM AI usage).
 *
 * Precedence:
 *   1. The workspace's own key, set in the CRM under Settings → AI Analysis.
 *      Stored encrypted at rest (see utils/encryption.js) and decrypted here
 *      only at the moment of use.
 *   2. OPENAI_API_KEY from the environment — a deployment-wide fallback that
 *      suits a single-tenant self-host who would rather set one key in .env
 *      than fill it in per workspace.
 *
 * Returns null when neither is set, so callers can fail with a clear,
 * actionable message ("add a key in Settings → AI Analysis") instead of
 * constructing a client that 401s on every call.
 *
 * NOTE: no key is ever bundled with this open-source release. Each deployment
 * brings its own — either per workspace in the UI, or via the env fallback.
 */
async function resolveOpenAiKey(agencyId) {
  if (agencyId) {
    try {
      const agency = await Agency.findById(agencyId).select("openaiApiKey").lean();
      const stored = agency?.openaiApiKey;
      if (stored) {
        const key = decrypt(stored);
        if (key) return key;
      }
    } catch (err) {
      // A bad/rotated ENCRYPTION_KEY makes stored keys undecryptable — log and
      // fall through to the env key rather than taking analysis down entirely.
      console.error("[aiKey] Could not read workspace OpenAI key:", err.message);
    }
  }
  return process.env.OPENAI_API_KEY || null;
}

module.exports = { resolveOpenAiKey };
