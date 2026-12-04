const express = require("express");
const router = express.Router();
const tokenHandler = require("../../middlewares/validateTokenHandler.js");
const {
  getAgencyByDomain,
  getAgencyDetails,
  switchUser,
  resetUserView,
  getAgencyUsers,
  createAgencyUser,
  updateAgencyUser,
  toggleUserStatus,
  deleteAgencyUser,
  allocateCreditsToUser,
  updateAgencyToken,
  getWorkspaceUsage,
  getAiKeyStatus,
  updateAiKey,
  deleteAiKey,
} = require("../../controllers/agencyController.js");

// Public route - no authentication required
router.get("/by-domain", getAgencyByDomain);

// Public: plan catalogue for the pricing page. Static reference data.
const { listPlans } = require("../../config/plans.js");
router.get("/plans", (req, res) => res.status(200).json({ plans: listPlans() }));

// All routes below require authentication
router.get("/details", tokenHandler, getAgencyDetails);
router.get("/usage", tokenHandler, getWorkspaceUsage);
router.post("/switch-user", tokenHandler, switchUser);
router.post("/reset-view", tokenHandler, resetUserView);

// User management routes
router.get("/users", tokenHandler, getAgencyUsers);
router.post("/users", tokenHandler, createAgencyUser);
router.put("/users/:id", tokenHandler, updateAgencyUser);
router.patch("/users/:id/activate", tokenHandler, toggleUserStatus);
router.delete("/users/:id", tokenHandler, deleteAgencyUser);
router.post("/users/:id/allocate-credits", tokenHandler, allocateCreditsToUser);

// Calling provider token management
router.put("/calling-token", tokenHandler, updateAgencyToken);

// AI Analysis (Groq/Gemini) keys — bring your own, encrypted at rest
router.get("/ai-key", tokenHandler, getAiKeyStatus);
router.put("/ai-key", tokenHandler, updateAiKey);
router.delete("/ai-key", tokenHandler, deleteAiKey);

module.exports = router;
