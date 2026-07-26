const express = require("express");
const router = express.Router();
const tokenHandler = require("../../middlewares/validateTokenHandler.js");
const { requireSuperAdmin } = require("../../middlewares/requireRole.js");
const upload = require("../../middlewares/uploadMiddleware.js");
const {
  switchAgency,
  switchAgencyAndUser,
  resetAgencyView,
  createAgency,
  getAllAgencies,
  getAgencyById,
  updateAgency,
  deleteAgency,
  uploadLogo,
  retryDomainSetup,
  toggleAgencyStatus,
  getDefaultOutcomeSchema,
  updateDefaultOutcomeSchema,
  getDefaultLeadSchema,
  updateDefaultLeadSchema,
  initializeDefaultSchemas: initializeDefaultSchemasHandler,
  getPlatformBranding,
  getFeatureFlagsHandler,
  updateFeatureFlagHandler,
  updatePlatformBranding,
} = require("../../controllers/superAdminController.js");

/*
 * Every route in this file is super-admin only. The guard is mounted here rather
 * than repeated inside each handler, so adding a route without authorization is
 * visible in one place instead of failing open.
 */
router.post("/switch-agency", tokenHandler, requireSuperAdmin, switchAgency);
router.post("/switch-agency-user", tokenHandler, requireSuperAdmin, switchAgencyAndUser);
router.post("/reset-view", tokenHandler, requireSuperAdmin, resetAgencyView);

// Agency CRUD
router.post("/agencies", tokenHandler, requireSuperAdmin, createAgency);
router.get("/agencies", tokenHandler, requireSuperAdmin, getAllAgencies);
router.get("/agencies/:id", tokenHandler, requireSuperAdmin, getAgencyById);
router.put("/agencies/:id", tokenHandler, requireSuperAdmin, updateAgency);
router.patch("/agencies/:id/activate", tokenHandler, requireSuperAdmin, toggleAgencyStatus);
router.delete("/agencies/:id", tokenHandler, requireSuperAdmin, deleteAgency);
router.post("/agencies/:id/retry-domain", tokenHandler, requireSuperAdmin, retryDomainSetup);

// Logo upload - tokenHandler must come before multer to set req.body.user
// But multer overwrites req.body, so we preserve user data in req.user
router.post("/upload-logo", tokenHandler, requireSuperAdmin, (req, res, next) => {
  // Preserve user data before multer overwrites req.body
  // tokenHandler sets req.body.user, so we copy it to req.user
  if (req.body && req.body.user) {
    req.user = req.body.user;
  }
  next();
}, upload.single("logo"), (req, res, next) => {
  // Verify super admin after file upload
  // Use req.user instead of req.body.user since multer overwrote req.body
  const { role, isSuperAdmin } = req.user || {};
  if (!isSuperAdmin || role !== "super_admin") {
    return res.status(403).json({ 
      message: "Super admin access required" 
    });
  }
  
  // Check if file was uploaded
  if (!req.file) {
    // Check if request was sent as JSON instead of FormData
    const contentType = req.headers['content-type'] || '';
    if (contentType.includes('application/json')) {
      return res.status(400).json({ 
        message: "File uploads must be sent as multipart/form-data, not JSON. Please use FormData with the field name 'logo'." 
      });
    }
    return res.status(400).json({ 
      message: "No file uploaded. Please ensure you're sending a file with the field name 'logo' as multipart/form-data." 
    });
  }
  
  next();
}, uploadLogo);

// Platform Branding
router.get("/platform-branding", tokenHandler, requireSuperAdmin, getPlatformBranding);
router.put("/platform-branding", tokenHandler, requireSuperAdmin, updatePlatformBranding);

// Default Schema Management
router.get("/default-schemas/outcomes", tokenHandler, requireSuperAdmin, getDefaultOutcomeSchema);
router.put("/default-schemas/outcomes", tokenHandler, requireSuperAdmin, updateDefaultOutcomeSchema);
router.get("/default-schemas/lead-fields", tokenHandler, requireSuperAdmin, getDefaultLeadSchema);
router.put("/default-schemas/lead-fields", tokenHandler, requireSuperAdmin, updateDefaultLeadSchema);
router.post("/default-schemas/initialize", tokenHandler, requireSuperAdmin, initializeDefaultSchemasHandler);

// Platform feature flags — switch whole product tiers on or off.
router.get("/feature-flags", tokenHandler, requireSuperAdmin, getFeatureFlagsHandler);
router.put("/feature-flags", tokenHandler, requireSuperAdmin, updateFeatureFlagHandler);

module.exports = router;
