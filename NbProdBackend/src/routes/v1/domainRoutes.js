const express = require("express");
const router = express.Router();
const tokenHandler = require("../../middlewares/validateTokenHandler.js");
const { requireSuperAdmin } = require("../../middlewares/requireRole.js");
const {
  setupDomainEndpoint,
  removeDomainEndpoint,
} = require("../../controllers/domainController.js");

// All routes require authentication
router.post("/setup", tokenHandler, requireSuperAdmin, setupDomainEndpoint);
router.delete("/remove/:domain", tokenHandler, requireSuperAdmin, removeDomainEndpoint);

module.exports = router;
