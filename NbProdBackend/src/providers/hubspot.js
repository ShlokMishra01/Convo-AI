/**
 * HubSpot Provider Adapter
 * All HubSpot API calls in one place. Uses fetchWithTimeout for 30s default timeout.
 */

const fetchWithTimeout = require("../utils/fetchWithTimeout");
const { encrypt, decrypt } = require("../utils/encryption");

const HUBSPOT_API = "https://api.hubapi.com";
const BATCH_SIZE = 100; // HubSpot batch limit

// --- Internal helper ---

async function hubspotRequest(method, url, credentials, data = null) {
  const headers = {
    Authorization: `Bearer ${credentials.accessToken}`,
    "Content-Type": "application/json",
  };

  const options = { method, headers };
  if (data && (method === "POST" || method === "PUT" || method === "PATCH")) {
    options.body = JSON.stringify(data);
  }

  const response = await fetchWithTimeout(url, options);

  // Handle 429 rate limit — single retry after delay
  if (response.status === 429) {
    const retryAfter = parseInt(response.headers.get("retry-after") || "10", 10);
    await new Promise((r) => setTimeout(r, retryAfter * 1000));
    const retryResponse = await fetchWithTimeout(url, options);
    if (!retryResponse.ok) {
      const errBody = await retryResponse.text();
      throw new Error(
        `HubSpot API ${method} ${url} failed after retry: ${retryResponse.status} — ${errBody}`
      );
    }
    return retryResponse.json().catch(() => null);
  }

  if (!response.ok) {
    const errBody = await response.text();
    throw new Error(
      `HubSpot API ${method} ${url} failed: ${response.status} — ${errBody}`
    );
  }

  // Some endpoints return 204 No Content
  if (response.status === 204) return null;
  return response.json().catch(() => null);
}

// --- OAuth ---

function generateAuthUrl(userId, agencyId, frontendOrigin) {
  const clientId = process.env.HUBSPOT_CLIENT_ID;
  const redirectUrl = process.env.HUBSPOT_REDIRECT_URL;
  const scopes = [
    "crm.objects.contacts.read",
    "crm.objects.contacts.write",
    "crm.lists.read",
    "crm.lists.write",
    "crm.objects.deals.read",
    "crm.objects.deals.write",
    "crm.schemas.contacts.read",
  ].join(" ");

  const { encrypt } = require("../utils/encryption");
  const state = encrypt(JSON.stringify({ userId, agencyId, frontendOrigin }));

  return (
    `https://app.hubspot.com/oauth/authorize?` +
    `client_id=${clientId}` +
    `&redirect_uri=${encodeURIComponent(redirectUrl)}` +
    `&scope=${encodeURIComponent(scopes)}` +
    `&state=${state}`
  );
}

async function exchangeCode(code) {
  const response = await fetchWithTimeout(
    `${HUBSPOT_API}/oauth/v1/token`,
    {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        grant_type: "authorization_code",
        client_id: process.env.HUBSPOT_CLIENT_ID,
        client_secret: process.env.HUBSPOT_CLIENT_SECRET,
        redirect_uri: process.env.HUBSPOT_REDIRECT_URL,
        code,
      }).toString(),
    }
  );

  if (!response.ok) {
    const errBody = await response.text();
    throw new Error(`HubSpot token exchange failed: ${response.status} — ${errBody}`);
  }

  return response.json();
}

async function refreshToken(refreshTokenValue) {
  const response = await fetchWithTimeout(
    `${HUBSPOT_API}/oauth/v1/token`,
    {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        grant_type: "refresh_token",
        client_id: process.env.HUBSPOT_CLIENT_ID,
        client_secret: process.env.HUBSPOT_CLIENT_SECRET,
        refresh_token: refreshTokenValue,
      }).toString(),
    }
  );

  if (!response.ok) {
    const errBody = await response.text();
    throw new Error(`HubSpot token refresh failed: ${response.status} — ${errBody}`);
  }

  return response.json();
}

/**
 * Ensure the access token is valid. If expired, refresh and return new credentials.
 * Returns { credentials, refreshed } — credentials may have new accessToken/expiresAt.
 */
async function ensureValidToken(credentials) {
  // Refresh if token expires within 5 minutes
  if (credentials.expiresAt && credentials.expiresAt < Date.now() + 5 * 60 * 1000) {
    const tokenData = await refreshToken(credentials.refreshToken);
    const newCredentials = {
      ...credentials,
      accessToken: tokenData.access_token,
      refreshToken: tokenData.refresh_token || credentials.refreshToken,
      expiresAt: Date.now() + tokenData.expires_in * 1000,
    };
    return { credentials: newCredentials, refreshed: true };
  }
  return { credentials, refreshed: false };
}

/**
 * Get HubSpot account info (portal ID, etc.)
 */
async function getAccountInfo(credentials) {
  return hubspotRequest(
    "GET",
    `${HUBSPOT_API}/oauth/v1/access-tokens/${credentials.accessToken}`,
    credentials
  );
}

// --- Contacts ---

async function fetchProperties(credentials) {
  const result = await hubspotRequest(
    "GET",
    `${HUBSPOT_API}/crm/v3/properties/contacts`,
    credentials
  );

  // Filter to user-facing properties only
  // Since we READ from HubSpot, readOnlyValue properties are fine (they have data).
  // We exclude: hidden, calculated, formula fields, internal types, system groups.
  const filtered = (result?.results || []).filter((p) => {
    if (p.hidden) return false;
    if (p.calculated) return false;
    if (p.fieldType === "calculation_equation") return false;
    // Exclude internal-only data types
    if (p.type === "object_coordinates" || p.type === "json") return false;
    // Exclude legacy association field (use Associations API instead)
    if (p.name === "associatedcompanyid") return false;
    // Exclude system/analytics groups that don't contain user data
    const excludedGroups = [
      "emailinformation",
      "analyticsinformation",
      "conversioninformation",
      "contact_activity",
      "salesforceinformation",
    ];
    if (excludedGroups.includes(p.groupName)) return false;
    return true;
  });

  // Sort alphabetically by label for better UX
  filtered.sort((a, b) => (a.label || "").localeCompare(b.label || ""));

  return { results: filtered };
}

/**
 * Fetch ALL contact properties (unfiltered) — for preview/column detection.
 * Returns raw property definitions so preview can show everything with data.
 */
async function fetchAllProperties(credentials) {
  const result = await hubspotRequest(
    "GET",
    `${HUBSPOT_API}/crm/v3/properties/contacts`,
    credentials
  );
  return result?.results || [];
}

async function fetchLists(credentials) {
  // HubSpot v3 Lists API — POST search to get all lists
  const result = await hubspotRequest(
    "POST",
    `${HUBSPOT_API}/crm/v3/lists/search`,
    credentials,
    {
      listIds: [],
      offset: 0,
      count: 250,
      additionalProperties: ["hs_list_size"],
    }
  );
  return result;
}

async function fetchListMembers(credentials, listId, after = null) {
  let url = `${HUBSPOT_API}/crm/v3/lists/${listId}/memberships/join-order?limit=${BATCH_SIZE}`;
  if (after) url += `&after=${after}`;
  const result = await hubspotRequest("GET", url, credentials);
  console.log(`[HubSpot] fetchListMembers for ${listId}:`, JSON.stringify(result).slice(0, 500));
  return result;
}

async function batchReadContacts(credentials, contactIds, properties = []) {
  if (!contactIds || contactIds.length === 0) return { results: [] };

  // HubSpot batch read accepts max 100 IDs
  const ids = contactIds.slice(0, BATCH_SIZE).map((id) => ({ id: String(id) }));

  return hubspotRequest(
    "POST",
    `${HUBSPOT_API}/crm/v3/objects/contacts/batch/read`,
    credentials,
    {
      inputs: ids,
      properties: properties.length > 0 ? properties : undefined,
    }
  );
}

async function getAllContacts(credentials, properties = [], after = null) {
  let url = `${HUBSPOT_API}/crm/v3/objects/contacts?limit=${BATCH_SIZE}`;
  if (properties.length > 0) {
    url += `&properties=${properties.join(",")}`;
  }
  if (after) url += `&after=${after}`;
  return hubspotRequest("GET", url, credentials);
}

/**
 * Search contacts modified after a given date. Uses HubSpot Search API.
 * Returns one page at a time ({ results, paging, total }).
 * @param {Object} credentials
 * @param {string[]} properties - property names to include
 * @param {string} modifiedAfter - ISO date string (e.g. "2026-03-22T00:00:00Z")
 * @param {number} after - pagination cursor (offset-based for search API)
 */
async function searchContactsModifiedAfter(credentials, properties = [], modifiedAfter, after = 0) {
  const body = {
    filterGroups: [
      {
        filters: [
          {
            propertyName: "lastmodifieddate",
            operator: "GTE",
            value: new Date(modifiedAfter).getTime(), // HubSpot expects Unix ms
          },
        ],
      },
    ],
    sorts: [{ propertyName: "lastmodifieddate", direction: "ASCENDING" }],
    properties,
    limit: BATCH_SIZE,
    after,
  };

  return hubspotRequest(
    "POST",
    `${HUBSPOT_API}/crm/v3/objects/contacts/search`,
    credentials,
    body
  );
}

async function updateContact(credentials, contactId, properties) {
  return hubspotRequest(
    "PATCH",
    `${HUBSPOT_API}/crm/v3/objects/contacts/${contactId}`,
    credentials,
    { properties }
  );
}

// --- Properties ---

async function createProperty(credentials, { name, label, type, fieldType, groupName }) {
  return hubspotRequest(
    "POST",
    `${HUBSPOT_API}/crm/v3/properties/contacts`,
    credentials,
    {
      name,
      label,
      type: type || "string",
      fieldType: fieldType || "text",
      groupName: groupName || "contactinformation",
    }
  );
}

// --- Calls (Timeline Engagements) ---

async function createCallEngagement(
  credentials,
  { contactId, timestamp, direction, body, duration, recordingUrl, status }
) {
  // Create the call object
  const callData = await hubspotRequest(
    "POST",
    `${HUBSPOT_API}/crm/v3/objects/calls`,
    credentials,
    {
      properties: {
        hs_timestamp: timestamp || new Date().toISOString(),
        hs_call_direction: direction || "OUTBOUND",
        hs_call_body: body || "",
        hs_call_duration: String(duration || 0),
        hs_call_recording_url: recordingUrl || "",
        hs_call_status: status || "COMPLETED",
      },
    }
  );

  if (callData && callData.id) {
    // Associate call with contact (type 194 = call-to-contact)
    await hubspotRequest(
      "PUT",
      `${HUBSPOT_API}/crm/v4/objects/calls/${callData.id}/associations/contacts/${contactId}`,
      credentials,
      [{ associationCategory: "HUBSPOT_DEFINED", associationTypeId: 194 }]
    );
  }

  return callData;
}

// --- Deals ---

async function createDeal(
  credentials,
  { dealname, pipeline, dealstage, contactId, properties }
) {
  const dealData = await hubspotRequest(
    "POST",
    `${HUBSPOT_API}/crm/v3/objects/deals`,
    credentials,
    {
      properties: {
        dealname,
        pipeline: pipeline || "default",
        dealstage: dealstage || "appointmentscheduled",
        ...properties,
      },
    }
  );

  if (dealData && dealData.id && contactId) {
    // Associate deal with contact (type 3 = deal-to-contact)
    await hubspotRequest(
      "PUT",
      `${HUBSPOT_API}/crm/v4/objects/deals/${dealData.id}/associations/contacts/${contactId}`,
      credentials,
      [{ associationCategory: "HUBSPOT_DEFINED", associationTypeId: 3 }]
    );
  }

  return dealData;
}

// --- Lists ---

async function addContactToList(credentials, listId, contactId) {
  return hubspotRequest(
    "PUT",
    `${HUBSPOT_API}/crm/v3/lists/${listId}/memberships/add`,
    credentials,
    [contactId]
  );
}

async function removeContactFromList(credentials, listId, contactId) {
  return hubspotRequest(
    "PUT",
    `${HUBSPOT_API}/crm/v3/lists/${listId}/memberships/remove`,
    credentials,
    [contactId]
  );
}

module.exports = {
  // OAuth
  generateAuthUrl,
  exchangeCode,
  refreshToken,
  ensureValidToken,
  getAccountInfo,
  // Contacts
  fetchProperties,
  fetchAllProperties,
  fetchLists,
  fetchListMembers,
  batchReadContacts,
  getAllContacts,
  searchContactsModifiedAfter,
  updateContact,
  // Properties
  createProperty,
  // Calls
  createCallEngagement,
  // Deals
  createDeal,
  // Lists
  addContactToList,
  removeContactFromList,
};
