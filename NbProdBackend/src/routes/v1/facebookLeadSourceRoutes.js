const express = require("express");
const router = express.Router();
const tokenHandler = require("../../middlewares/validateTokenHandler");
const {
  initiateAuth,
  handleCallback,
  disconnect,
  getStatus,
  fetchPages,
  fetchForms,
  fetchFormFields,
  previewLeads,
  createSyncConfig,
  quickImport,
  updateSyncConfig,
  deleteSyncConfig,
  getSyncConfigs,
  syncNow,
  getSyncLogs,
  verifyWebhook,
  handleWebhook,
} = require("../../controllers/facebookLeadSourceController");

// ── Unprotected routes ────────────────────────────────────────────────────────

// OAuth callback — Facebook redirects here with ?code=...&state=...
router.get("/callback", handleCallback);

// Webhook — Facebook sends verification (GET) and lead events (POST)
// Must be unprotected (Facebook cannot provide user auth tokens)
router.get("/webhook", verifyWebhook);
router.post("/webhook", handleWebhook);

// ── Protected routes ──────────────────────────────────────────────────────────

// OAuth
router.post("/authorize", tokenHandler, initiateAuth);
router.post("/disconnect", tokenHandler, disconnect);
router.get("/status", tokenHandler, getStatus);

// Facebook data fetching (for sync config wizard)
router.get("/pages", tokenHandler, fetchPages);
router.get("/pages/:pageId/forms", tokenHandler, fetchForms);
router.get("/forms/:formId/fields", tokenHandler, fetchFormFields);
router.get("/preview", tokenHandler, previewLeads);

// Sync config CRUD
router.post("/sync-configs", tokenHandler, createSyncConfig);
router.post("/quick-import", tokenHandler, quickImport);
router.put("/sync-configs/:syncConfigId", tokenHandler, updateSyncConfig);
router.delete("/sync-configs/:syncConfigId", tokenHandler, deleteSyncConfig);
router.get("/sync-configs", tokenHandler, getSyncConfigs);

// Sync operations
router.post("/sync-configs/:syncConfigId/sync-now", tokenHandler, syncNow);
router.get("/sync-configs/:syncConfigId/logs", tokenHandler, getSyncLogs);

module.exports = router;
