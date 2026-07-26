/**
 * Facebook Lead Ads Provider Adapter
 * All Facebook Graph API calls in one place.
 * Uses fetchWithTimeout for 30s default timeout.
 *
 * Key differences from HubSpot:
 * - No token refresh endpoint — long-lived tokens last 60 days
 * - Page access tokens are separate from user token (each page has its own token)
 * - Leads come as field_data arrays, not flat property objects
 * - Incremental sync via cursor pagination + ExternalLeadMapping dedup (not time filter)
 */

const fetchWithTimeout = require("../utils/fetchWithTimeout");
const crypto = require("crypto");
const { encrypt, decrypt } = require("../utils/encryption");

const FB_API = "https://graph.facebook.com/v23.0";

// ─── Internal helper ──────────────────────────────────────────────────────────

/**
 * Make a Facebook Graph API request.
 * Handles non-OK responses with descriptive errors including FB error codes.
 */
async function fbRequest(method, url, params = {}, body = null) {
  let fullUrl = url;

  if (Object.keys(params).length > 0) {
    const qs = new URLSearchParams(params).toString();
    fullUrl = `${url}?${qs}`;
  }

  const options = { method };
  if (body && (method === "POST" || method === "DELETE")) {
    options.headers = { "Content-Type": "application/json" };
    options.body = JSON.stringify(body);
  }

  const response = await fetchWithTimeout(fullUrl, options);

  if (!response.ok) {
    let errBody;
    try {
      errBody = await response.json();
    } catch {
      errBody = { message: await response.text() };
    }

    // Facebook error code 190 = token expired / revoked
    if (errBody?.error?.code === 190) {
      const err = new Error(
        `Facebook access token has expired or been revoked. Please reconnect. (FB code 190)`
      );
      err.fbCode = 190;
      throw err;
    }

    // Facebook error code 200 = permissions issue
    if (errBody?.error?.code === 200) {
      const err = new Error(
        `Missing Facebook permission: ${errBody?.error?.message || "insufficient permissions"}. Please reconnect with required permissions.`
      );
      err.fbCode = 200;
      throw err;
    }

    throw new Error(
      `Facebook API ${method} ${url} failed: ${response.status} — ${errBody?.error?.message || JSON.stringify(errBody)}`
    );
  }

  if (response.status === 204) return null;
  return response.json().catch(() => null);
}

// ─── OAuth ────────────────────────────────────────────────────────────────────

/**
 * Generate the Facebook OAuth URL.
 * State is AES-encrypted so frontendOrigin cannot be forged (open-redirect prevention).
 * On the callback, decrypt(state) gives back the trusted { userId, agencyId, frontendOrigin }.
 */
function generateAuthUrl(userId, agencyId, frontendOrigin) {
  const state = encrypt(JSON.stringify({ userId, agencyId, frontendOrigin }));

  const params = new URLSearchParams({
    client_id: process.env.FACEBOOK_APP_ID,
    redirect_uri: process.env.FACEBOOK_REDIRECT_URI,
    response_type: "code",
    state,
    config_id: process.env.FACEBOOK_CONFIG_ID,
  });

  return `https://www.facebook.com/v23.0/dialog/oauth?${params.toString()}`;
}

/**
 * Decode the encrypted OAuth state produced by generateAuthUrl.
 * Returns { userId, agencyId, frontendOrigin } or throws on tampered/invalid state.
 */
function decodeState(state) {
  return JSON.parse(decrypt(state));
}

/**
 * Exchange authorization code for a short-lived user access token.
 * @returns {{ access_token, expires_in, token_type }}
 */
async function exchangeCode(code) {
  const response = await fetchWithTimeout(
    `${FB_API}/oauth/access_token?${new URLSearchParams({
      client_id: process.env.FACEBOOK_APP_ID,
      client_secret: process.env.FACEBOOK_APP_SECRET,
      redirect_uri: process.env.FACEBOOK_REDIRECT_URI,
      code,
    }).toString()}`
  );

  if (!response.ok) {
    const err = await response.text();
    throw new Error(`Facebook code exchange failed: ${response.status} — ${err}`);
  }

  return response.json();
}

/**
 * Exchange a short-lived token for a long-lived token (~60 days).
 * @returns {{ access_token, expires_in, token_type }}
 */
async function getLongLivedToken(shortLivedToken) {
  const response = await fetchWithTimeout(
    `${FB_API}/oauth/access_token?${new URLSearchParams({
      grant_type: "fb_exchange_token",
      client_id: process.env.FACEBOOK_APP_ID,
      client_secret: process.env.FACEBOOK_APP_SECRET,
      fb_exchange_token: shortLivedToken,
    }).toString()}`
  );

  if (!response.ok) {
    const err = await response.text();
    throw new Error(`Facebook long-lived token exchange failed: ${response.status} — ${err}`);
  }

  return response.json();
}

/**
 * Inspect a token via the debug endpoint.
 * Useful for verifying validity and getting scopes.
 * @returns {{ is_valid, expires_at, scopes, user_id, app_id }}
 */
async function debugToken(accessToken) {
  const response = await fetchWithTimeout(
    `${FB_API}/debug_token?${new URLSearchParams({
      input_token: accessToken,
      access_token: `${process.env.FACEBOOK_APP_ID}|${process.env.FACEBOOK_APP_SECRET}`,
    }).toString()}`
  );

  if (!response.ok) {
    const err = await response.text();
    throw new Error(`Facebook token debug failed: ${response.status} — ${err}`);
  }

  const result = await response.json();
  return result.data;
}

/**
 * Check token expiry from stored credentials.
 * Facebook tokens cannot be refreshed — only reconnect can reset them.
 * @returns {{ valid: boolean, daysRemaining: number|null, warning: boolean }}
 */
function checkTokenExpiry(credentials) {
  if (!credentials.expiresAt) {
    return { valid: true, daysRemaining: null, warning: false };
  }

  const msRemaining = credentials.expiresAt - Date.now();
  const daysRemaining = Math.floor(msRemaining / (1000 * 60 * 60 * 24));

  return {
    valid: msRemaining > 0,
    daysRemaining,
    warning: daysRemaining >= 0 && daysRemaining < 7,
  };
}

// ─── Pages & Forms ────────────────────────────────────────────────────────────

/**
 * Fetch all Facebook Pages the user manages.
 * Returns each page with its own page-level access_token.
 * @returns {{ data: [{ id, name, category, access_token, picture }] }}
 */
async function getUserPages(userAccessToken) {
  return fbRequest("GET", `${FB_API}/me/accounts`, {
    access_token: userAccessToken,
    fields: "id,name,category,access_token,picture{url}",
    limit: 100,
  });
}

/**
 * Fetch lead gen forms on a specific page.
 * @returns {{ data: [{ id, name, status, leads_count, created_time }] }}
 */
async function getPageForms(pageId, pageAccessToken) {
  return fbRequest("GET", `${FB_API}/${pageId}/leadgen_forms`, {
    access_token: pageAccessToken,
    fields: "id,name,status,leads_count,created_time",
    limit: 100,
  });
}

/**
 * Fetch form field definitions (questions) for a specific form.
 * Returns normalized { key, label, type } objects.
 * @returns {Array<{ key: string, label: string, type: string }>}
 */
async function getFormFields(formId, pageAccessToken) {
  const result = await fbRequest("GET", `${FB_API}/${formId}`, {
    access_token: pageAccessToken,
    fields: "id,name,questions",
  });

  const questions = result?.questions || [];

  return questions.map((q) => ({
    key: q.key,
    label: q.label || q.key,
    type: q.type || "text",
  }));
}

// ─── Leads ────────────────────────────────────────────────────────────────────

/**
 * Fetch a page of leads from a form.
 * Uses cursor-based pagination. Pass `after` for next page.
 *
 * NOTE: We deliberately do NOT use time_created filtering for incremental sync
 * because it is unreliable across Facebook API versions. Instead we rely on
 * ExternalLeadMapping deduplication in the sync service.
 *
 * @param {string} formId
 * @param {string} pageAccessToken
 * @param {{ after?: string }} options
 * @returns {{ data: Lead[], paging: { cursors, next } }}
 */
async function getFormLeads(formId, pageAccessToken, { after = null } = {}) {
  const params = {
    access_token: pageAccessToken,
    fields: "id,created_time,field_data,ad_id,ad_name",
    limit: 100,
  };

  if (after) params.after = after;

  return fbRequest("GET", `${FB_API}/${formId}/leads`, params);
}

/**
 * Fetch a single lead directly by its Facebook leadgen ID.
 * This is the correct way to fetch a lead from a webhook event —
 * Facebook gives you the leadgen_id, and you call GET /{leadgen_id}.
 * @param {string} leadgenId - The lead ID from the webhook event
 * @param {string} pageAccessToken
 * @returns {{ id, created_time, field_data, ad_id, ad_name }}
 */
async function getLeadById(leadgenId, pageAccessToken) {
  return fbRequest("GET", `${FB_API}/${leadgenId}`, {
    access_token: pageAccessToken,
    fields: "id,created_time,field_data,ad_id,ad_name,form_id",
  });
}

// ─── Webhooks ────────────────────────────────────────────────────────────────

/**
 * Subscribe a Facebook app to a page's leadgen webhook events.
 * Must be called after the user selects a page/form.
 * @param {string} pageId
 * @param {string} pageAccessToken
 */
async function subscribePageToWebhook(pageId, pageAccessToken) {
  // access_token must be a query param — Facebook rejects it in the JSON body
  return fbRequest(
    "POST",
    `${FB_API}/${pageId}/subscribed_apps`,
    { access_token: pageAccessToken },  // query param
    { subscribed_fields: ["leadgen"] }   // JSON body
  );
}

/**
 * Validate a Facebook webhook signature (x-hub-signature-256 header).
 * Must be called on every incoming webhook POST.
 * @param {string|Buffer} rawBody - The raw request body bytes
 * @param {string} signatureHeader - Value of x-hub-signature-256 header
 * @returns {boolean}
 */
function validateWebhookSignature(rawBody, signatureHeader) {
  if (!signatureHeader) return false;

  const appSecret = process.env.FACEBOOK_APP_SECRET;
  if (!appSecret) return false;

  const expectedSignature =
    "sha256=" +
    crypto
      .createHmac("sha256", appSecret)
      .update(rawBody)
      .digest("hex");

  // Use timingSafeEqual to prevent timing attacks
  try {
    return crypto.timingSafeEqual(
      Buffer.from(signatureHeader),
      Buffer.from(expectedSignature)
    );
  } catch {
    return false;
  }
}

// ─── Data helpers ─────────────────────────────────────────────────────────────

/**
 * Flatten Facebook's field_data array into a plain key-value object.
 * Also handles common field name normalization.
 *
 * Facebook field_data format:
 *   [{ name: "full_name", values: ["John Smith"] }, ...]
 *
 * Output:
 *   { full_name: "John Smith", first_name: "John", last_name: "Smith",
 *     email: "...", phone_number: "...", phone: "..." }
 *
 * The resulting object keys are the Facebook form question keys,
 * ready to be processed by mapFields() from leadIngestionService.
 */
function flattenFieldData(fieldData = []) {
  const result = {};

  for (const field of fieldData) {
    if (!field.name) continue;
    const key = field.name.toLowerCase().replace(/\s+/g, "_");
    const value = Array.isArray(field.values)
      ? field.values.join(", ")
      : field.values || "";
    result[key] = value;
  }

  // Split full_name into first_name + last_name if needed
  if (result.full_name && !result.first_name) {
    const parts = result.full_name.trim().split(/\s+/);
    result.first_name = parts[0] || "";
    result.last_name = parts.slice(1).join(" ") || "";
  }

  // Alias phone_number → phone so auto-mapping works regardless of field name
  if (result.phone_number && !result.phone) {
    result.phone = result.phone_number;
  }

  // Alias email_address → email
  if (result.email_address && !result.email) {
    result.email = result.email_address;
  }

  return result;
}

module.exports = {
  // OAuth
  generateAuthUrl,
  decodeState,
  exchangeCode,
  getLongLivedToken,
  debugToken,
  checkTokenExpiry,
  // Pages & Forms
  getUserPages,
  getPageForms,
  getFormFields,
  // Leads
  getFormLeads,
  getLeadById,
  // Webhooks
  subscribePageToWebhook,
  validateWebhookSignature,
  // Data helpers
  flattenFieldData,
};
