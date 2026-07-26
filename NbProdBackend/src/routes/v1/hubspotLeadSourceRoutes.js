const express = require("express");
const router = express.Router();
const tokenHandler = require("../../middlewares/validateTokenHandler");
const {
  initiateAuth,
  connectWithToken,
  handleCallback,
  disconnect,
  getStatus,
  fetchLists,
  fetchProperties,
  previewContacts,
  debugDump,
  createSyncConfig,
  quickImport,
  updateSyncConfig,
  deleteSyncConfig,
  getSyncConfigs,
  syncNow,
  getSyncLogs,
  testPushBack,
} = require("../../controllers/hubspotLeadSourceController");

// Unprotected — OAuth callback (HubSpot redirects here, no token)
router.get("/callback", handleCallback);

// Protected routes
router.post("/authorize", tokenHandler, initiateAuth);
router.post("/connect-token", tokenHandler, connectWithToken);
router.post("/disconnect", tokenHandler, disconnect);
router.get("/status", tokenHandler, getStatus);

// HubSpot data fetching
router.get("/lists", tokenHandler, fetchLists);
router.get("/properties", tokenHandler, fetchProperties);
router.get("/preview", tokenHandler, previewContacts);
router.get("/debug-dump", tokenHandler, debugDump);

// Sync config CRUD
router.post("/sync-configs", tokenHandler, createSyncConfig);
router.post("/quick-import", tokenHandler, quickImport);
router.put("/sync-configs/:syncConfigId", tokenHandler, updateSyncConfig);
router.delete("/sync-configs/:syncConfigId", tokenHandler, deleteSyncConfig);
router.get("/sync-configs", tokenHandler, getSyncConfigs);

// Sync operations
router.post("/sync-configs/:syncConfigId/sync-now", tokenHandler, syncNow);
router.get("/sync-configs/:syncConfigId/logs", tokenHandler, getSyncLogs);
router.post("/sync-configs/:syncConfigId/test-push-back", tokenHandler, testPushBack);

module.exports = router;
