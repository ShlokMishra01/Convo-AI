/**
 * Tenant scoping.
 *
 * Replaces the ~40-line block that every controller re-implemented to work out
 * "whose data am I allowed to read". That block had three problems this fixes:
 *
 *   1. It read `req.headers.email` as an identity source, so a client-supplied
 *      header could select a different acting user inside the same agency.
 *   2. It appended `agencyId` to the query only when truthy, so a null scope
 *      silently produced a cross-tenant query.
 *   3. It was copy-pasted, so every new endpoint re-derived the rules and could
 *      get them subtly wrong.
 *
 * Identity here comes from the verified JWT only (`req.user`, populated by
 * validateTokenHandler). Nothing a caller can set is trusted.
 */

const User = require("../models/userModel.js");
const Agency = require("../models/agencyModel.js");

/** Thrown for scope failures so callers can map them to a status code. */
class ScopeError extends Error {
  constructor(status, message) {
    super(message);
    this.name = "ScopeError";
    this.status = status;
  }
}

/**
 * Work out the acting user and the agency their data lives in.
 *
 * @param {object} req
 * @param {object} [opts]
 * @param {boolean} [opts.allowPlatformWide=false]
 *        A super admin who has not switched into an agency has no agency scope.
 *        That is legitimate for the platform console (list all agencies) and
 *        wrong for everything else, so it must be requested explicitly. When
 *        false and no agency is in scope, this throws rather than returning an
 *        unfiltered query.
 *
 * @returns {Promise<{actingUser: object|null, userId: any, agencyId: any, platformWide: boolean, role: string, isSuperAdmin: boolean}>}
 */
async function resolveTenantScope(req, { allowPlatformWide = false } = {}) {
  // req.user is set from the verified token. Deliberately NOT req.body.user,
  // which multer and client payloads can both reach.
  const claims = req.user || {};
  const { email, role, agencyId, partnerId, activeAgencyId, activeUserId, isSuperAdmin } = claims;

  if (!email || !role) {
    throw new ScopeError(401, "Not authenticated");
  }

  const isPartnerStaff = role === "partner_owner" || role === "partner_admin";

  /*
   * Partner staff act on a client workspace by switching into it. Ownership is
   * re-verified HERE on every request, not just at switch time — otherwise a
   * token minted while the partner owned a workspace would keep working after
   * that workspace was reassigned or moved to direct billing.
   */
  if (isPartnerStaff) {
    if (!activeAgencyId) {
      throw new ScopeError(400, "Select a client workspace before viewing this data");
    }
    const clientAgency = await Agency.findById(activeAgencyId).select("partnerId").lean();
    if (!clientAgency) throw new ScopeError(404, "Client workspace not found");
    if (String(clientAgency.partnerId) !== String(partnerId)) {
      throw new ScopeError(403, "That workspace does not belong to your partner account");
    }

    // Inside a client workspace a partner acts as its owner, unless they have
    // switched to a specific user within it.
    const target = activeUserId
      ? await User.findOne({ _id: activeUserId, agencyId: activeAgencyId })
      : await User.findOne({ agencyId: activeAgencyId, role: "agency_owner" });

    if (!target) throw new ScopeError(404, "No user found in that workspace");

    return {
      actingUser: target,
      userId: target._id,
      agencyId: activeAgencyId,
      platformWide: false,
      role,
      isSuperAdmin: false,
      partnerId,
    };
  }

  let actingUser = null;
  let scopedAgencyId = null;

  if (activeUserId && (role === "agency_owner" || isSuperAdmin)) {
    // Impersonating a specific user.
    actingUser = await User.findById(activeUserId);
    if (!actingUser) throw new ScopeError(404, "Target user not found");

    // An agency owner may only impersonate inside their own agency.
    if (
      role === "agency_owner" &&
      actingUser.agencyId &&
      String(actingUser.agencyId) !== String(agencyId)
    ) {
      throw new ScopeError(403, "That user belongs to a different agency");
    }

    scopedAgencyId = isSuperAdmin ? activeAgencyId || actingUser.agencyId : agencyId;
  } else if (isSuperAdmin && activeAgencyId) {
    // Switched into an agency but not a specific user — act as its owner.
    actingUser = await User.findOne({ agencyId: activeAgencyId, role: "agency_owner" });
    if (!actingUser) throw new ScopeError(404, "That agency has no owner account");
    scopedAgencyId = activeAgencyId;
  } else if (isSuperAdmin) {
    // Platform console: no agency in scope.
    if (!allowPlatformWide) {
      throw new ScopeError(
        400,
        "Select an agency before viewing this data"
      );
    }
    return {
      actingUser: null,
      userId: null,
      agencyId: null,
      platformWide: true,
      role,
      isSuperAdmin: true,
    };
  } else {
    // Ordinary user acting as themselves. Looked up by the token's email —
    // never a header.
    actingUser = await User.findOne({ email });
    if (!actingUser) throw new ScopeError(404, "User not found");
    scopedAgencyId = agencyId;
  }

  if (!scopedAgencyId) {
    // Fail closed. Previously this fell through to a query with no agency
    // filter at all.
    throw new ScopeError(403, "No agency in scope for this request");
  }

  return {
    actingUser,
    userId: actingUser._id,
    agencyId: scopedAgencyId,
    platformWide: false,
    role,
    isSuperAdmin: Boolean(isSuperAdmin),
    // Whether this request is deliberately viewing as someone else. A manager
    // who has switched into a user's view should see what that user sees, not
    // the whole workspace — see leadScopedFilter.
    impersonating: Boolean(activeUserId),
  };
}

/**
 * Build a query filter from a resolved scope.
 *
 * @param {object} scope   result of resolveTenantScope
 * @param {object} [extra] additional filter clauses
 * @param {object} [opts]
 * @param {boolean} [opts.byUser=true]
 *        Most records belong to a single user. Set false for agency-wide
 *        collections (voice agents, workflows) that any member should see.
 */
function scopedFilter(scope, extra = {}, { byUser = true } = {}) {
  if (scope.platformWide) return { ...extra };

  const filter = { agencyId: scope.agencyId, ...extra };
  if (byUser) filter.user = scope.userId;
  return filter;
}

/**
 * Who can act on a workspace's leads as a whole.
 *
 * Deliberately false while impersonating: a manager who has switched into a
 * member's view is asking "what does this person see", and answering with the
 * whole workspace would make that view useless.
 */
function isWorkspaceManager(scope) {
  if (scope.impersonating) return false;
  return (
    scope.isSuperAdmin ||
    scope.role === "agency_owner" ||
    scope.role === "partner_owner" ||
    scope.role === "partner_admin"
  );
}

/**
 * Lead visibility, which is not the same rule as everything else.
 *
 * Ordinary records belong to whoever created them, and `scopedFilter` says so.
 * Leads get handed around: a manager assigns one to a rep, reps transfer between
 * themselves. So a lead is visible to the person who owns it AND to whoever it
 * is currently assigned to, and a manager sees the whole workspace — otherwise
 * there is no vantage point from which leads can be assigned at all.
 *
 * `agencyId` is applied unconditionally either way, so this widens visibility
 * only within one workspace and never across tenants.
 */
function leadScopedFilter(scope, extra = {}) {
  if (scope.platformWide) return { ...extra };

  const filter = { agencyId: scope.agencyId, ...extra };
  if (isWorkspaceManager(scope)) return filter;

  /*
   * Composed as $and rather than a top-level $or so it cannot be clobbered by —
   * or silently clobber — an $or that the caller already put in `extra`, which
   * the lead list does for its search box.
   */
  filter.$and = [
    ...(filter.$and || []),
    { $or: [{ user: scope.userId }, { assignedTo: scope.userId }] },
  ];
  return filter;
}

/** Express helper: turn a ScopeError into its status, rethrow anything else. */
function handleScopeError(error, res) {
  if (error instanceof ScopeError) {
    return res.status(error.status).json({ message: error.message });
  }
  throw error;
}

module.exports = {
  resolveTenantScope,
  scopedFilter,
  leadScopedFilter,
  isWorkspaceManager,
  handleScopeError,
  ScopeError,
};
