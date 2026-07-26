const express = require("express");
const tokenHandler = require("../../middlewares/validateTokenHandler.js");

const router = express.Router();

/*
 * Which lead sources this deployment can actually offer.
 *
 * The catalogue used to be a hardcoded `available: true/false` list in the
 * frontend, which drifted from reality in both directions: Zoho was shipped
 * complete — OAuth, field mapping, sync, its own UI pages — and still showed
 * "Coming Soon" because nobody flipped the boolean.
 *
 * Availability is now derived from whether the credentials are present, so a
 * provider appears the moment it is configured and disappears if its keys are
 * pulled. `configured` means the server holds the client credentials; it does
 * NOT mean this workspace has connected an account — that is the separate
 * per-provider status endpoint the page already calls.
 */

/*
 * Providers with a real implementation, and their two independent capabilities:
 *
 *   requires      — env vars WITHOUT which the provider cannot be used at all.
 *                   Empty for HubSpot and Zoho because each has a bring-your-own
 *                   path (private app token / Self Client) that needs no
 *                   platform config.
 *
 *   oauthRequires — env vars for the ONE-CLICK "Sign in with X" button only.
 *                   When these are missing the provider still works via its
 *                   bring-your-own path; only the OAuth button is unavailable,
 *                   so the frontend hides it rather than offering a button that
 *                   errors on click.
 */
const PROVIDERS = [
  {
    id: "hubspot",
    requires: [],
    oauthRequires: ["HUBSPOT_CLIENT_ID", "HUBSPOT_CLIENT_SECRET"],
  },
  {
    id: "facebook",
    /*
     * Facebook has no bring-your-own path, so its OAuth app IS the requirement —
     * and Facebook Login for Business needs all four: the app id/secret, the
     * redirect URI (strict-matched by Facebook), and the Login Configuration id.
     * Missing any one makes the connect flow fail, so all four gate availability.
     */
    requires: ["FACEBOOK_APP_ID", "FACEBOOK_APP_SECRET", "FACEBOOK_REDIRECT_URI", "FACEBOOK_CONFIG_ID"],
    oauthRequires: ["FACEBOOK_APP_ID", "FACEBOOK_APP_SECRET", "FACEBOOK_REDIRECT_URI", "FACEBOOK_CONFIG_ID"],
  },
  {
    id: "zoho",
    requires: [],
    oauthRequires: ["ZOHO_CLIENT_ID", "ZOHO_CLIENT_SECRET"],
  },
  {
    // Self-hosted: nothing to configure, the URL is generated per workspace.
    id: "webhook",
    requires: [],
    oauthRequires: [],
  },
];

router.get("/", tokenHandler, (req, res) => {
  const catalog = PROVIDERS.map(({ id, requires, oauthRequires }) => {
    const missing = requires.filter((key) => !process.env[key]);
    const oauthMissing = (oauthRequires || []).filter((key) => !process.env[key]);
    return {
      id,
      configured: missing.length === 0,
      // Whether the one-click OAuth button can work on this deployment.
      oauthConfigured: oauthMissing.length === 0,
      /*
       * Returned so an operator can see WHY something is unavailable without
       * reading the source. Only variable names are exposed — never values.
       */
      missing,
    };
  });

  return res.status(200).json({ providers: catalog });
});

module.exports = router;
