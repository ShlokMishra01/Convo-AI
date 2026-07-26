const express = require("express");
const router = express.Router();
const tokenHandler = require("../../middlewares/validateTokenHandler.js");
const { requireRole } = require("../../middlewares/requireRole.js");
const { requireFeature } = require("../../utils/featureFlags.js");
const {
  getPartner,
  listClients,
  createClient,
  switchClient,
  resetClientView,
  allocateCreditsToClient,
} = require("../../controllers/partnerController.js");

/*
 * Partner console. Every route is partner staff only — the guard is mounted
 * here rather than repeated inside each handler, so a route added without
 * authorization is visible in one place instead of failing open.
 *
 * partner_admin can run the day-to-day console; commercial actions that move
 * money or create billable workspaces are restricted to partner_owner.
 */
// The whole reseller tier is behind a flag the platform admin controls. While
// it is off every route here 404s, as though the product does not exist.
const tierEnabled = requireFeature("partnerTier");
const partnerStaff = requireRole("partner_owner", "partner_admin");
const partnerOwnerOnly = requireRole("partner_owner");

router.get("/me", tierEnabled, tokenHandler, partnerStaff, getPartner);
router.get("/clients", tierEnabled, tokenHandler, partnerStaff, listClients);
router.post("/switch-client", tierEnabled, tokenHandler, partnerStaff, switchClient);
router.post("/reset-view", tierEnabled, tokenHandler, partnerStaff, resetClientView);

router.post("/clients", tierEnabled, tokenHandler, partnerOwnerOnly, createClient);
router.post("/clients/:id/allocate-credits", tierEnabled, tokenHandler, partnerOwnerOnly, allocateCreditsToClient);

module.exports = router;
