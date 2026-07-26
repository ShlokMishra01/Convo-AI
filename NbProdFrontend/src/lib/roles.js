/**
 * Role display names — the single source of truth for the UI.
 *
 * The stored role VALUES (`agency_owner`, `agency_user`, …) are part of the API
 * contract, live in JWTs and in every user document, so they are not renamed.
 * What a person reads is decided here.
 *
 * "Agency" was leaking into the interface everywhere — an enterprise customer
 * running their own sales team is not an agency and should never see the word.
 * A workspace has an Owner, Admins and Members. "Partner" only appears for
 * resellers, who genuinely are one.
 */

export const ROLE_LABELS = {
  super_admin: "Platform Admin",
  partner_owner: "Partner Owner",
  partner_admin: "Partner Admin",
  agency_owner: "Owner",
  agency_user: "Member",
}

/** Human label for a stored role value. Falls back to something readable. */
export function roleLabel(role) {
  if (!role) return "Member"
  return ROLE_LABELS[role] ?? String(role).replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase())
}

/** One line explaining what a role can do, for pickers and summaries. */
export const ROLE_DESCRIPTIONS = {
  agency_owner: "Full access — billing, API key, team and all leads",
  agency_user: "Works their own leads; cannot change workspace settings",
  partner_owner: "Manages client workspaces, credits and rates",
  partner_admin: "Manages client workspaces day to day",
  super_admin: "Platform-wide access across every workspace",
}

export const isPartnerRole = (role) => role === "partner_owner" || role === "partner_admin"
export const isWorkspaceOwner = (role) => role === "agency_owner"
