const asyncHandler = require("express-async-handler");
const jwt = require("jsonwebtoken");
const Agency = require("../models/agencyModel.js");
const Partner = require("../models/partnerModel.js");

const tokenHandler = asyncHandler(async (req, res, next) => {
  const authHeader = req.headers.authorization || req.headers.Authorization;
  const token = authHeader?.split(" ")[1];

  if (!token) {
    return res.status(401).send("User is not authorized or token is missing");
  }

  try {
    const decoded = jwt.verify(token, process.env.ACCESS_TOKEN);
    const { email, role, agencyId, partnerId, activeAgencyId, activeUserId, isSuperAdmin } = decoded.user;

    // ===== SUPER ADMIN =====
    if (isSuperAdmin && role === "super_admin") {
      const userInfo = {
        email,
        role,
        agencyId: null,
        partnerId: null,
        activeAgencyId: activeAgencyId || null,
        activeUserId: activeUserId || null,
        isSuperAdmin: true,
      };
      req.user = userInfo; // Set on req.user (won't be overwritten by multer)
      req.body.user = userInfo; // Also set on req.body.user for backward compatibility
      // For super admin, use activeAgencyId if set, otherwise no filter
      req.agencyId = activeAgencyId || null;
      return next();
    }

    // ===== PARTNER STAFF =====
    // Partner users do not belong to a workspace; they act on a client's
    // workspace by switching into it, which puts activeAgencyId in the token.
    // Ownership of that workspace is verified when the switch happens and again
    // in resolveTenantScope, so a stale token cannot reach a workspace the
    // partner no longer owns.
    if (role === "partner_owner" || role === "partner_admin") {
      if (!partnerId) {
        return res.status(403).json({ message: "User is not assigned to a partner" });
      }

      const partner = await Partner.findById(partnerId);
      if (!partner) {
        return res.status(403).json({ message: "Partner not found" });
      }
      if (partner.status !== "active") {
        return res.status(403).json({ message: "Partner account is suspended" });
      }

      const userInfo = {
        email,
        role,
        agencyId: null,
        partnerId: partnerId,
        activeAgencyId: activeAgencyId || null,
        activeUserId: activeUserId || null,
        isSuperAdmin: false,
      };
      req.user = userInfo;
      req.body.user = userInfo;
      req.agencyId = activeAgencyId || null;
      return next();
    }

    // ===== AGENCY USER =====
    // Verify agencyId exists
    if (!agencyId) {
      return res.status(403).json({ 
        message: "User is not assigned to an agency" 
      });
    }

    // Verify agency is active
    const agency = await Agency.findById(agencyId);
    if (!agency) {
      return res.status(403).json({ 
        message: "Agency not found" 
      });
    }

    if (agency.status !== "active") {
      return res.status(403).json({ 
        message: "Agency is suspended or inactive" 
      });
    }

    // Attach user info to request (set on both req.user and req.body.user for compatibility)
    const userInfo = {
      email,
      role,
      agencyId: agencyId,
      partnerId: null, // agency users never act on behalf of a partner
      activeAgencyId: null, // Not applicable for agency users
      activeUserId: activeUserId || null,
      isSuperAdmin: false,
    };
    req.user = userInfo; // Set on req.user (won't be overwritten by multer)
    req.body.user = userInfo; // Also set on req.body.user for backward compatibility

    // Set agencyId for query filtering
    req.agencyId = agencyId;

    next();
  } catch (error) {
    if (error.name === "TokenExpiredError") {
      console.error("Token expired:", error);
      return res
        .status(401)
        .json({ message: "Token has expired. Please refresh your token." });
    } else {
      console.error("Error verifying token:", error);
      return res.status(403).json({ message: "Forbidden" });
    }
  }
});

module.exports = tokenHandler;
