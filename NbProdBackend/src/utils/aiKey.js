const Agency = require("../models/agencyModel");
const { decrypt } = require("./encryption");

/**
 * Resolve workspace AI credentials. Workspace keys are encrypted at rest;
 * environment keys provide deployment-wide fallbacks.
 * (post-call analysis, outcome mapping, and any future CRM AI usage).
 *
 * Precedence:
 *   1. The workspace's own key, set in the CRM under Settings → AI Analysis.
 *      Stored encrypted at rest (see utils/encryption.js) and decrypted here
 *      only at the moment of use.
 * Groq is primary; Gemini is the fallback. No key is bundled with the app.
 */
async function resolveAiCredentials(agencyId) {
  const credentials = { groq: null, gemini: null };
  if (agencyId) {
    try {
      const agency = await Agency.findById(agencyId)
        .select("+groqApiKey +geminiApiKey").lean();
      for (const provider of ["groq", "gemini"]) {
        const stored = agency?.[`${provider}ApiKey`];
        if (stored) credentials[provider] = decrypt(stored);
      }
    } catch (err) {
      console.error("[aiKey] Could not read workspace AI credentials:", err.message);
    }
  }
  return {
    groq: credentials.groq || process.env.GROQ_API_KEY || null,
    gemini: credentials.gemini || process.env.GEMINI_API_KEY || null,
  };
}

module.exports = { resolveAiCredentials };
