const asyncHandler = require("express-async-handler");
const { setupDomain, removeDomain } = require("../utils/domainAutomation.js");
const Agency = require("../models/agencyModel.js");
const Partner = require("../models/partnerModel.js");
const { isFeatureEnabled } = require("../utils/featureFlags.js");

// @desc Setup domain (nginx + SSL)
// @route POST /api/domain/setup
// @access Super Admin only
const setupDomainEndpoint = asyncHandler(async (req, res) => {
  const { role, isSuperAdmin } = req.body.user;

  if (!isSuperAdmin || role !== "super_admin") {
    return res.status(403).json({ 
      message: "Super admin access required" 
    });
  }

  const { domain, requestSSL = true } = req.body;

  if (!domain) {
    return res.status(400).json({ 
      message: "Domain is required" 
    });
  }

  try {
    // Check if agency with this domain exists
    const agency = await Agency.findOne({ "domains.domain": domain });
    if (!agency) {
      return res.status(404).json({ 
        message: "Agency with this domain not found" 
      });
    }

    /*
     * White-label is a Partner-tier capability.
     *
     * Direct SME/Enterprise customers run on the platform's own domain and
     * branding — that is the product decision, and it also keeps them away from
     * the nginx/certbot automation entirely. Only a workspace belonging to a
     * partner with whiteLabelEnabled may attach a custom domain.
     */
    if (!(await isFeatureEnabled("partnerTier"))) {
      return res.status(403).json({
        message: "Custom domains are not available on this plan.",
      });
    }
    if (!agency.partnerId) {
      return res.status(403).json({
        message:
          "Custom domains are available on the Partner plan. This workspace runs on the platform domain.",
      });
    }
    const partner = await Partner.findById(agency.partnerId).select("whiteLabelEnabled status").lean();
    if (!partner || partner.status !== "active" || !partner.whiteLabelEnabled) {
      return res.status(403).json({
        message: "White-label is not enabled for this partner account.",
      });
    }

    // Setup domain (nginx + SSL)
    const result = await setupDomain(domain, requestSSL);

    if (!result.success) {
      return res.status(500).json({ 
        message: "Failed to setup domain", 
        error: result.error 
      });
    }

    // Update agency domain status
    const domainObj = agency.domains.find(d => d.domain === domain);
    if (domainObj) {
      domainObj.isActive = true;
      domainObj.isVerified = true;
      domainObj.sslStatus = result.sslStatus || 'pending';
      await agency.save();
    }

    return res.status(200).json({
      message: "Domain setup completed successfully",
      domain,
      sslStatus: result.sslStatus,
    });
  } catch (error) {
    console.error("Error setting up domain:", error);
    return res.status(500).json({ 
      message: "Error setting up domain", 
      error: error.message 
    });
  }
});

// @desc Remove domain configuration
// @route DELETE /api/domain/remove/:domain
// @access Super Admin only
const removeDomainEndpoint = asyncHandler(async (req, res) => {
  const { role, isSuperAdmin } = req.body.user;

  if (!isSuperAdmin || role !== "super_admin") {
    return res.status(403).json({ 
      message: "Super admin access required" 
    });
  }

  const { domain } = req.params;

  if (!domain) {
    return res.status(400).json({ 
      message: "Domain is required" 
    });
  }

  try {
    // Remove domain configuration
    const result = await removeDomain(domain);

    if (!result) {
      return res.status(500).json({ 
        message: "Failed to remove domain configuration" 
      });
    }

    // Update agency domain status
    const agency = await Agency.findOne({ "domains.domain": domain });
    if (agency) {
      const domainObj = agency.domains.find(d => d.domain === domain);
      if (domainObj) {
        domainObj.isActive = false;
        await agency.save();
      }
    }

    return res.status(200).json({
      message: "Domain configuration removed successfully",
      domain,
    });
  } catch (error) {
    console.error("Error removing domain:", error);
    return res.status(500).json({ 
      message: "Error removing domain", 
      error: error.message 
    });
  }
});

module.exports = {
  setupDomainEndpoint,
  removeDomainEndpoint,
};


