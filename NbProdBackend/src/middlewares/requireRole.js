/**
 * Role guards.
 *
 * Authorization used to live inside each handler as a repeated
 * `if (!isSuperAdmin || role !== "super_admin") return 403`. That is fail-OPEN:
 * a handler added without the boilerplate is reachable by any authenticated
 * user, and nothing complains. These middlewares move the decision onto the
 * route, where a missing guard is visible in one place.
 *
 * Must be mounted AFTER validateTokenHandler, which populates req.user.
 */

const asyncHandler = require("express-async-handler");

/** Every role the system recognises. Mirrors the enum on userModel. */
const ROLES = Object.freeze({
  SUPER_ADMIN: "super_admin",
  AGENCY_OWNER: "agency_owner",
  AGENCY_USER: "agency_user",
});

/**
 * requireRole("agency_owner", "super_admin")
 *
 * Denies unless req.user.role is one of the listed roles. Super admins are NOT
 * implicitly allowed — list them explicitly where they should pass, so reading
 * the route tells you exactly who can reach it.
 */
const requireRole = (...allowed) => {
  if (allowed.length === 0) {
    // A guard that allows everyone is almost certainly a mistake; fail at boot
    // rather than silently permitting the route.
    throw new Error("requireRole() needs at least one role");
  }

  return asyncHandler(async (req, res, next) => {
    const user = req.user;

    if (!user || !user.role) {
      return res.status(401).json({ message: "Not authenticated" });
    }

    if (!allowed.includes(user.role)) {
      return res.status(403).json({
        message: "You do not have permission to perform this action",
      });
    }

    return next();
  });
};

/**
 * Super-admin-only routes. Checks the role AND the isSuperAdmin claim, because
 * both are carried in the token and both were checked by the old inline guards.
 */
const requireSuperAdmin = asyncHandler(async (req, res, next) => {
  const user = req.user;

  if (!user || !user.role) {
    return res.status(401).json({ message: "Not authenticated" });
  }

  if (!user.isSuperAdmin || user.role !== ROLES.SUPER_ADMIN) {
    return res.status(403).json({ message: "Super admin access required" });
  }

  return next();
});

/**
 * Routes that manage an agency's own configuration: its owner, or a super admin
 * who has switched into that agency.
 */
const requireAgencyOwner = requireRole(ROLES.AGENCY_OWNER, ROLES.SUPER_ADMIN);

module.exports = { requireRole, requireSuperAdmin, requireAgencyOwner, ROLES };
