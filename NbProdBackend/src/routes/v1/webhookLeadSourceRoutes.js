const express = require("express");
const router = express.Router();
const tokenHandler = require("../../middlewares/validateTokenHandler");
const {
  create,
  update,
  remove,
  getStatus,
  getDetails,
  regenerateSecret,
  toggle,
  getLogs,
  test,
  getSamplePayload,
  ingest,
} = require("../../controllers/webhookLeadSourceController");

// ── Unprotected: the actual ingest endpoint (third-party systems call this) ──
router.post("/ingest/:webhookToken", ingest);

// ── Protected: management endpoints ──
router.post("/create", tokenHandler, create);
router.put("/:syncConfigId/update", tokenHandler, update);
router.delete("/:syncConfigId", tokenHandler, remove);
router.get("/status", tokenHandler, getStatus);
router.get("/:syncConfigId/details", tokenHandler, getDetails);
router.post("/:syncConfigId/regenerate-secret", tokenHandler, regenerateSecret);
router.post("/:syncConfigId/toggle", tokenHandler, toggle);
router.get("/:syncConfigId/logs", tokenHandler, getLogs);
router.post("/:syncConfigId/test", tokenHandler, test);
router.get("/:syncConfigId/sample-payload", tokenHandler, getSamplePayload);

module.exports = router;
