/**
 * Facebook Lead Ads — Lead Source Controller
 * Handles OAuth, page/form data fetching, sync config CRUD, sync triggers, webhook.
 *
 * Follows the same patterns as hubspotLeadSourceController.js.
 * Key Facebook differences:
 * - No token refresh (long-lived tokens, ~60 days)
 * - Credentials store page access tokens: credentials.pages = { pageId: pageToken }
 * - sourceType is always "form"
 * - pageId stored in syncConfig.fieldMapping.pageId
 * - Webhook with HMAC-SHA256 signature validation
 */

const asyncHandler = require("express-async-handler");
const LeadSourceConnection = require("../models/leadSourceConnectionModel");
const ExternalLeadMapping = require("../models/externalLeadMappingModel");
const User = require("../models/userModel");
const Agency = require("../models/agencyModel");
const Category = require("../models/categoryModel");
const facebook = require("../providers/facebook");
const { encrypt, decrypt } = require("../utils/encryption");
const { decryptCredentials } = require("../services/facebookSyncService");
const {
  mapFields,
  applyTransformations,
  createLeadFromSource,
} = require("../services/leadIngestionService");

// ─── Helper: resolve target user (agency_owner / super_admin pattern) ─────────

async function resolveTargetUser(reqUser) {
  const { email, agencyId, activeUserId, activeAgencyId, role, isSuperAdmin } =
    reqUser;

  let targetUser;
  if (activeUserId && (role === "agency_owner" || role === "super_admin")) {
    targetUser = await User.findById(activeUserId);
  } else if (isSuperAdmin && activeAgencyId) {
    targetUser = await User.findOne({
      agencyId: activeAgencyId,
      role: "agency_owner",
    });
  } else {
    targetUser = await User.findOne({ email });
  }

  const targetAgencyId =
    isSuperAdmin && activeAgencyId
      ? activeAgencyId
      : agencyId || targetUser?.agencyId;

  return { targetUser, targetAgencyId };
}

// ─── Helper: get + validate decrypted credentials ─────────────────────────────

function getCredentials(connection) {
  const credentials = decryptCredentials(connection);
  const { warning, daysRemaining } = facebook.checkTokenExpiry(credentials);
  if (warning) {
    console.warn(
      `[Facebook] Token expiring in ${daysRemaining} day(s) for connection ${connection._id}`
    );
  }
  return credentials;
}

// ==================== OAuth ====================

/**
 * Initiate Facebook OAuth
 * @route POST /api/lead-sources/facebook/authorize
 */
const initiateAuth = asyncHandler(async (req, res) => {
  const { targetUser, targetAgencyId } = await resolveTargetUser(req.body.user);
  if (!targetUser) return res.status(404).json({ message: "User not found" });
  if (!targetAgencyId) return res.status(400).json({ message: "Agency not found" });

  if (
    !process.env.FACEBOOK_APP_ID ||
    !process.env.FACEBOOK_APP_SECRET ||
    !process.env.FACEBOOK_REDIRECT_URI
  ) {
    return res.status(500).json({
      message:
        "Facebook is not configured. Set FACEBOOK_APP_ID, FACEBOOK_APP_SECRET, FACEBOOK_REDIRECT_URI, and FACEBOOK_CONFIG_ID.",
    });
  }

  const frontendOrigin =
    req.body.frontendOrigin ||
    req.headers.origin ||
    req.headers.referer?.replace(/\/[^/]*$/, "") ||
    process.env.FRONTEND_URL ||
    "http://localhost:3000";

  const authUrl = facebook.generateAuthUrl(
    targetUser._id.toString(),
    targetAgencyId.toString(),
    frontendOrigin
  );

  res.status(200).json({ authUrl });
});

/**
 * Facebook OAuth callback — exchange code, store connection, redirect to frontend.
 * @route GET /api/lead-sources/facebook/callback   (unprotected)
 */
const handleCallback = asyncHandler(async (req, res) => {
  const { code, state } = req.query;

  // Default fallback — overridden by the encrypted state below
  let frontendBase = process.env.FRONTEND_URL || "http://localhost:3000";

  if (!code) {
    return res.redirect(
      `${frontendBase}/dashboard/lead-sources/facebook?facebook=error&message=missing_code`
    );
  }

  // Decrypt state — AES-encrypted by generateAuthUrl, so frontendOrigin is trusted
  // without any domain allowlist. Works for any agency on any custom domain.
  let userId, agencyId, frontendOrigin;
  try {
    ({ userId, agencyId, frontendOrigin } = facebook.decodeState(state || ""));
  } catch {
    return res.redirect(
      `${frontendBase}/dashboard/lead-sources/facebook?facebook=error&message=invalid_state`
    );
  }

  if (!userId || !agencyId) {
    return res.redirect(
      `${frontendBase}/dashboard/lead-sources/facebook?facebook=error&message=invalid_state`
    );
  }

  // Trust frontendOrigin from the encrypted state — no domain DB lookup needed
  if (frontendOrigin) {
    frontendBase = frontendOrigin;
  }

  try {
    // Exchange code → short-lived token → long-lived token
    const shortLived = await facebook.exchangeCode(code);
    const longLived = await facebook.getLongLivedToken(shortLived.access_token);

    const userAccessToken = longLived.access_token;
    const expiresAt =
      longLived.expires_in
        ? Date.now() + longLived.expires_in * 1000
        : Date.now() + 60 * 24 * 60 * 60 * 1000; // 60-day fallback

    // Fetch user's pages to build the pages token map
    const pagesResult = await facebook.getUserPages(userAccessToken);
    const pages = pagesResult?.data || [];

    const pagesMap = {};
    for (const page of pages) {
      if (page.id && page.access_token) {
        pagesMap[page.id] = page.access_token;
      }
    }

    const credentials = {
      accessToken: userAccessToken,
      expiresAt,
      pages: pagesMap,
    };

    const encryptedCreds = encrypt(JSON.stringify(credentials));

    // Upsert connection — preserve existing syncConfigs on reconnect
    const existing = await LeadSourceConnection.findOne({
      userId,
      provider: "facebook",
    });

    if (existing) {
      const wasError = existing.status === "error";
      existing.credentials = encryptedCreds;
      existing.status = "connected";
      existing.connectedAt = new Date();
      existing.agencyId = agencyId;
      // Reactivate sync configs that were disabled due to token expiry
      // Must capture wasError BEFORE changing status — otherwise the check is always false
      if (wasError) {
        for (const sc of existing.syncConfigs) sc.isActive = true;
      }
      await existing.save();
    } else {
      await LeadSourceConnection.create({
        userId,
        agencyId,
        provider: "facebook",
        displayName: "Facebook Lead Ads",
        status: "connected",
        credentials: encryptedCreds,
        connectedAt: new Date(),
      });
    }

    return res.redirect(
      `${frontendBase}/dashboard/lead-sources/facebook?facebook=success`
    );
  } catch (err) {
    console.error("[Facebook OAuth] Callback error:", err.message);
    return res.redirect(
      `${frontendBase}/dashboard/lead-sources/facebook?facebook=error&message=${encodeURIComponent(
        err.message
      )}`
    );
  }
});

/**
 * Disconnect Facebook
 * @route POST /api/lead-sources/facebook/disconnect
 */
const disconnect = asyncHandler(async (req, res) => {
  const { targetUser } = await resolveTargetUser(req.body.user);
  if (!targetUser) return res.status(404).json({ message: "User not found" });

  const connection = await LeadSourceConnection.findOne({
    userId: targetUser._id,
    provider: "facebook",
  });

  if (!connection) {
    return res.status(404).json({ message: "Facebook connection not found" });
  }

  connection.credentials = null;
  connection.status = "disconnected";

  // Cancel all Agenda polling jobs before deactivating configs
  const { scheduleFacebookPolling } = require("../services/queueService");
  for (const sc of connection.syncConfigs) {
    sc.isActive = false;
    if (sc.syncMode === "polling") {
      await scheduleFacebookPolling(
        connection._id.toString(),
        sc._id.toString(),
        "manual",
        0
      );
    }
  }

  await connection.save();

  res.status(200).json({ message: "Facebook disconnected successfully" });
});

// ==================== Status ====================

/**
 * Get Facebook connection status
 * Includes tokenWarning so the UI can show a reconnect banner.
 * @route GET /api/lead-sources/facebook/status
 */
const getStatus = asyncHandler(async (req, res) => {
  const { targetUser } = await resolveTargetUser(req.body.user);
  if (!targetUser) return res.status(404).json({ message: "User not found" });

  const connection = await LeadSourceConnection.findOne({
    userId: targetUser._id,
    provider: "facebook",
  }).lean();

  if (!connection) {
    return res.status(200).json({ connected: false });
  }

  const { credentials, ...safeConnection } = connection;

  // Compute token warning from decrypted credentials
  let tokenWarning = null;
  if (credentials && connection.status === "connected") {
    try {
      const creds = JSON.parse(decrypt(credentials));
      tokenWarning = facebook.checkTokenExpiry(creds);
    } catch {
      // If decrypt fails, don't crash — just omit warning
    }
  }

  res.status(200).json({
    connected: connection.status === "connected",
    connection: safeConnection,
    tokenWarning,
  });
});

// ==================== Facebook Data Fetching ====================

/**
 * Fetch user's Facebook pages (for sync config wizard Step 1)
 * Also refreshes credentials.pages map with latest page tokens.
 * @route GET /api/lead-sources/facebook/pages
 */
const fetchPages = asyncHandler(async (req, res) => {
  const { targetUser } = await resolveTargetUser(req.body.user);
  if (!targetUser) return res.status(404).json({ message: "User not found" });

  const connection = await LeadSourceConnection.findOne({
    userId: targetUser._id,
    provider: "facebook",
    status: "connected",
  });
  if (!connection) {
    return res.status(404).json({ message: "Facebook not connected" });
  }

  const credentials = getCredentials(connection);
  const pagesResult = await facebook.getUserPages(credentials.accessToken);
  const pages = pagesResult?.data || [];

  // Refresh pages map in credentials (picks up newly added pages)
  const updatedPages = { ...credentials.pages };
  for (const page of pages) {
    if (page.id && page.access_token) {
      updatedPages[page.id] = page.access_token;
    }
  }

  if (JSON.stringify(updatedPages) !== JSON.stringify(credentials.pages)) {
    credentials.pages = updatedPages;
    connection.credentials = encrypt(JSON.stringify(credentials));
    await connection.save();
  }

  // Return pages without exposing access tokens to frontend
  const safePage = pages.map(({ access_token, ...rest }) => rest);
  res.status(200).json({ pages: safePage });
});

/**
 * Fetch lead gen forms on a specific page
 * @route GET /api/lead-sources/facebook/pages/:pageId/forms
 */
const fetchForms = asyncHandler(async (req, res) => {
  const { targetUser } = await resolveTargetUser(req.body.user);
  if (!targetUser) return res.status(404).json({ message: "User not found" });

  const connection = await LeadSourceConnection.findOne({
    userId: targetUser._id,
    provider: "facebook",
    status: "connected",
  });
  if (!connection) {
    return res.status(404).json({ message: "Facebook not connected" });
  }

  const credentials = getCredentials(connection);
  const { pageId } = req.params;

  const pageAccessToken = credentials.pages?.[pageId];
  if (!pageAccessToken) {
    return res.status(404).json({
      message:
        "Page token not found. Please go back and refresh your pages list, or reconnect Facebook.",
    });
  }

  const formsResult = await facebook.getPageForms(pageId, pageAccessToken);
  res.status(200).json({ forms: formsResult?.data || [] });
});

/**
 * Fetch form field definitions (for field mapping wizard Step 3)
 * @route GET /api/lead-sources/facebook/forms/:formId/fields?pageId=xxx
 */
const fetchFormFields = asyncHandler(async (req, res) => {
  const { targetUser } = await resolveTargetUser(req.body.user);
  if (!targetUser) return res.status(404).json({ message: "User not found" });

  const connection = await LeadSourceConnection.findOne({
    userId: targetUser._id,
    provider: "facebook",
    status: "connected",
  });
  if (!connection) {
    return res.status(404).json({ message: "Facebook not connected" });
  }

  const credentials = getCredentials(connection);
  const { formId } = req.params;
  const { pageId } = req.query;

  if (!pageId) {
    return res.status(400).json({ message: "pageId query param is required" });
  }

  const pageAccessToken = credentials.pages?.[pageId];
  if (!pageAccessToken) {
    return res.status(404).json({
      message: "Page token not found. Please reconnect Facebook.",
    });
  }

  const fields = await facebook.getFormFields(formId, pageAccessToken);
  res.status(200).json({ fields });
});

/**
 * Preview leads from a form (for column selection in Step 1)
 * Returns up to 10 leads with flattened field data + column suggestions.
 * @route GET /api/lead-sources/facebook/preview?formId=xxx&pageId=xxx
 */
const previewLeads = asyncHandler(async (req, res) => {
  const { targetUser } = await resolveTargetUser(req.body.user);
  if (!targetUser) return res.status(404).json({ message: "User not found" });

  const connection = await LeadSourceConnection.findOne({
    userId: targetUser._id,
    provider: "facebook",
    status: "connected",
  });
  if (!connection) {
    return res.status(404).json({ message: "Facebook not connected" });
  }

  const { formId, pageId } = req.query;
  if (!formId || !pageId) {
    return res.status(400).json({ message: "formId and pageId are required" });
  }

  const credentials = getCredentials(connection);
  const pageAccessToken = credentials.pages?.[pageId];
  if (!pageAccessToken) {
    return res.status(404).json({
      message: "Page token not found. Please reconnect Facebook.",
    });
  }

  // Fetch first page of leads (up to 10 for preview)
  const leadsResult = await facebook.getFormLeads(formId, pageAccessToken);
  const leads = (leadsResult?.data || []).slice(0, 10);

  // Flatten each lead's field_data
  const rows = leads.map((lead) => ({
    id: lead.id,
    created_time: lead.created_time,
    ...facebook.flattenFieldData(lead.field_data || []),
  }));

  // Build column list from the union of all keys
  const columnSet = new Set();
  for (const row of rows) {
    for (const key of Object.keys(row)) {
      if (!key.startsWith("_fb_")) columnSet.add(key);
    }
  }

  // Also get form field definitions for label lookup
  let formFields = [];
  try {
    formFields = await facebook.getFormFields(formId, pageAccessToken);
  } catch {
    // Non-fatal — columns still work without labels
  }

  const fieldLabels = {};
  for (const f of formFields) {
    fieldLabels[f.key] = f.label;
  }

  const columns = Array.from(columnSet).map((key) => ({
    key,
    label: fieldLabels[key] || key,
    hasData: rows.some((r) => r[key] !== undefined && r[key] !== ""),
  }));

  res.status(200).json({
    columns,
    rows,
    formFields,
    totalInPage: leadsResult?.data?.length || 0,
  });
});

// ==================== Sync Config CRUD ====================

/**
 * Create a new sync config
 * @route POST /api/lead-sources/facebook/sync-configs
 */
const createSyncConfig = asyncHandler(async (req, res) => {
  const { targetUser, targetAgencyId } = await resolveTargetUser(req.body.user);
  if (!targetUser) return res.status(404).json({ message: "User not found" });

  const connection = await LeadSourceConnection.findOne({
    userId: targetUser._id,
    provider: "facebook",
    status: "connected",
  });
  if (!connection) {
    return res.status(404).json({ message: "Facebook not connected" });
  }

  const {
    name,
    formId,       // Facebook form ID → externalSourceId
    formName,     // Human-readable form name → externalSourceName
    pageId,       // Facebook page this form belongs to
    categoryId,
    fieldMapping, // { field_map: { crmField: fbFieldKey }, pageId }
    syncMode,
    pollingInterval,
    skipDuplicates,
    autoAddToQueue,
    selectedColumns,
  } = req.body;

  if (!formId || !pageId) {
    return res.status(400).json({ message: "formId and pageId are required" });
  }

  // Validate category belongs to this agency
  const category = await Category.findById(categoryId);
  if (!category) {
    return res.status(400).json({ message: "Voice agent not found" });
  }
  if (category.agencyId.toString() !== targetAgencyId.toString()) {
    return res.status(403).json({
      message: "Voice agent does not belong to this agency",
    });
  }

  // Embed pageId inside fieldMapping so the sync service can find the page token
  const finalFieldMapping = {
    ...(fieldMapping || {}),
    pageId, // Critical: used by facebookSyncService to look up page access token
  };

  connection.syncConfigs.push({
    name:
      name ||
      `${formName || "Form"} → ${category.category || category.name}`,
    sourceType: "form",
    externalSourceId: formId,
    externalSourceName: formName || formId,
    categoryId,
    fieldMapping: finalFieldMapping,
    selectedColumns: selectedColumns || [],
    syncMode: syncMode || "manual",
    pollingInterval: pollingInterval || 15,
    skipDuplicates: skipDuplicates !== false,
    autoAddToQueue: autoAddToQueue !== false,
    isActive: true,
  });

  await connection.save();

  const newConfig = connection.syncConfigs[connection.syncConfigs.length - 1];

  // Subscribe the Facebook app to this page's leadgen events (for webhooks)
  try {
    const credentials = getCredentials(connection);
    const pageAccessToken = credentials.pages?.[pageId];
    if (pageAccessToken) {
      await facebook.subscribePageToWebhook(pageId, pageAccessToken);
      console.log(`[Facebook] Subscribed to leadgen events on page ${pageId}`);
    }
  } catch (err) {
    // Non-fatal — polling will still work even without webhook
    console.warn(`[Facebook] Webhook subscription failed for page ${pageId}:`, err.message);
  }

  // Schedule polling if enabled
  const { scheduleFacebookPolling } = require("../services/queueService");
  await scheduleFacebookPolling(
    connection._id.toString(),
    newConfig._id.toString(),
    newConfig.syncMode,
    newConfig.pollingInterval
  );

  res.status(201).json({ syncConfig: newConfig });
});

/*
 * Facebook lead-form fields, keyed by the CRM lead-field they map to. These are
 * the normalised keys `flattenFieldData` guarantees for a standard form
 * (full_name → first_name/last_name, phone_number → phone, email_address →
 * email), so the map works without inspecting the form's exact question names.
 */
const FB_STANDARD_FIELDS = {
  firstname: "first_name",
  lastname: "last_name",
  email: "email",
  phone: "phone",
  city: "city",
  company: "company_name",
  jobtitle: "job_title",
};

/**
 * One-click import — connect, pick a form, pick a voice agent, done.
 * @route POST /api/lead-sources/facebook/quick-import
 *
 * The Facebook equivalent of HubSpot's quick-import. Facebook has no
 * "all contacts" — leads live per form — so this still needs a page + form,
 * but everything else is defaulted: field mapping auto-built and phone
 * guaranteed, webhook subscribed, polling on, auto-queue on, and an immediate
 * sync kicked off so leads appear without waiting for the first poll or the
 * next form submission.
 */
const quickImport = asyncHandler(async (req, res) => {
  const { targetUser, targetAgencyId } = await resolveTargetUser(req.body.user);
  if (!targetUser) return res.status(404).json({ message: "User not found" });

  const { categoryId, pageId, formId, formName } = req.body;
  if (!categoryId) return res.status(400).json({ message: "Choose a voice agent to import into" });
  if (!pageId || !formId) return res.status(400).json({ message: "Choose a Facebook page and form" });

  const connection = await LeadSourceConnection.findOne({
    userId: targetUser._id,
    provider: "facebook",
    status: "connected",
  });
  if (!connection) return res.status(404).json({ message: "Facebook is not connected" });

  const category = await Category.findById(categoryId).populate("fieldSchema");
  if (!category) return res.status(400).json({ message: "Voice agent not found" });
  if (category.agencyId.toString() !== targetAgencyId.toString()) {
    return res.status(403).json({ message: "Voice agent does not belong to this workspace" });
  }

  const credentials = getCredentials(connection);
  const pageAccessToken = credentials.pages?.[pageId];
  if (!pageAccessToken) {
    return res.status(400).json({ message: "That Facebook page is no longer connected. Reconnect Facebook and try again." });
  }

  /*
   * Confirm the form actually collects a phone number before creating anything
   * — an unmapped phone fails every lead at ingest, so refuse early and send the
   * user to the full setup rather than build a config that imports nothing.
   */
  let formFields = [];
  try {
    formFields = await facebook.getFormFields(formId, pageAccessToken);
  } catch (err) {
    return res.status(400).json({ message: `Could not read that form from Facebook: ${err.message}` });
  }
  const hasPhone = formFields.some(
    (f) => /phone/i.test(f.key || "") || /phone/i.test(f.label || "") || String(f.type).toUpperCase() === "PHONE"
  );
  if (!hasPhone) {
    return res.status(422).json({
      message: "This form does not collect a phone number, which is required to call the lead.",
      code: "PHONE_UNMAPPABLE",
    });
  }

  // Build the field map from the category's own schema against Facebook's
  // standard normalised keys.
  const schemaFields = category.fieldSchema?.fieldConfigurations?.length
    ? category.fieldSchema.fieldConfigurations.map((f) => f.fieldName)
    : ["firstName", "lastName", "email", "phone"];

  const field_map = {};
  for (const crmField of schemaFields) {
    const key = crmField.toLowerCase().replace(/[^a-z]/g, "");
    if (FB_STANDARD_FIELDS[key]) field_map[crmField] = FB_STANDARD_FIELDS[key];
  }
  if (!Object.values(field_map).includes("phone")) {
    return res.status(422).json({
      message: "This voice agent has no standard phone field, so it needs the full setup to map the phone column.",
      code: "PHONE_UNMAPPABLE",
    });
  }

  connection.syncConfigs.push({
    name: `${formName || "Facebook form"} → ${category.category || category.name}`,
    sourceType: "form",
    externalSourceId: formId,
    externalSourceName: formName || formId,
    categoryId,
    fieldMapping: { field_map, pageId }, // pageId embedded for token lookup
    syncMode: "polling",
    pollingInterval: 15,
    skipDuplicates: true,
    autoAddToQueue: true,
    isActive: true,
  });
  await connection.save();
  const newConfig = connection.syncConfigs[connection.syncConfigs.length - 1];

  // Real-time via webhook — best-effort, polling covers it either way.
  try {
    await facebook.subscribePageToWebhook(pageId, pageAccessToken);
  } catch (err) {
    console.warn(`[Facebook quickImport] Webhook subscribe failed for page ${pageId}:`, err.message);
  }

  const { scheduleFacebookPolling } = require("../services/queueService");
  await scheduleFacebookPolling(connection._id.toString(), newConfig._id.toString(), "polling", 15);

  // Pull existing leads now, don't wait for the first poll.
  try {
    const { agenda } = require("../services/queueService");
    await agenda.now("facebook-pull-sync", {
      connectionId: connection._id.toString(),
      syncConfigId: newConfig._id.toString(),
    });
  } catch (err) {
    console.warn("[Facebook quickImport] Could not start immediate sync:", err.message);
  }

  return res.status(201).json({
    message: `Importing leads from ${formName || "your form"} into ${category.category || category.name}`,
    syncConfig: newConfig,
    mappedFields: Object.keys(field_map),
  });
});

/**
 * Update a sync config
 * @route PUT /api/lead-sources/facebook/sync-configs/:syncConfigId
 */
const updateSyncConfig = asyncHandler(async (req, res) => {
  const { targetUser } = await resolveTargetUser(req.body.user);
  if (!targetUser) return res.status(404).json({ message: "User not found" });

  const connection = await LeadSourceConnection.findOne({
    userId: targetUser._id,
    provider: "facebook",
    status: "connected",
  });
  if (!connection) {
    return res.status(404).json({ message: "Facebook not connected" });
  }

  const syncConfig = connection.syncConfigs.id(req.params.syncConfigId);
  if (!syncConfig) {
    return res.status(404).json({ message: "Sync config not found" });
  }

  const allowedFields = [
    "name",
    "fieldMapping",
    "selectedColumns",
    "syncMode",
    "pollingInterval",
    "skipDuplicates",
    "autoAddToQueue",
    "isActive",
  ];

  for (const field of allowedFields) {
    if (req.body[field] !== undefined) {
      syncConfig[field] = req.body[field];
    }
  }

  // If fieldMapping is being updated, preserve pageId
  if (req.body.fieldMapping && req.body.pageId) {
    syncConfig.fieldMapping = {
      ...req.body.fieldMapping,
      pageId: req.body.pageId,
    };
  }

  await connection.save();

  const { scheduleFacebookPolling } = require("../services/queueService");
  await scheduleFacebookPolling(
    connection._id.toString(),
    syncConfig._id.toString(),
    syncConfig.isActive ? syncConfig.syncMode : "manual",
    syncConfig.pollingInterval
  );

  res.status(200).json({ syncConfig });
});

/**
 * Delete a sync config
 * @route DELETE /api/lead-sources/facebook/sync-configs/:syncConfigId
 */
const deleteSyncConfig = asyncHandler(async (req, res) => {
  const { targetUser } = await resolveTargetUser(req.body.user);
  if (!targetUser) return res.status(404).json({ message: "User not found" });

  const connection = await LeadSourceConnection.findOne({
    userId: targetUser._id,
    provider: "facebook",
  });
  if (!connection) {
    return res.status(404).json({ message: "Facebook connection not found" });
  }

  const syncConfig = connection.syncConfigs.id(req.params.syncConfigId);
  if (!syncConfig) {
    return res.status(404).json({ message: "Sync config not found" });
  }

  const { scheduleFacebookPolling } = require("../services/queueService");
  await scheduleFacebookPolling(
    connection._id.toString(),
    syncConfig._id.toString(),
    "manual",
    0
  );

  syncConfig.deleteOne();
  await connection.save();

  res.status(200).json({ message: "Sync config deleted" });
});

/**
 * Get all sync configs
 * @route GET /api/lead-sources/facebook/sync-configs
 */
const getSyncConfigs = asyncHandler(async (req, res) => {
  const { targetUser } = await resolveTargetUser(req.body.user);
  if (!targetUser) return res.status(404).json({ message: "User not found" });

  const connection = await LeadSourceConnection.findOne({
    userId: targetUser._id,
    provider: "facebook",
  }).lean();

  if (!connection) {
    return res.status(200).json({ syncConfigs: [] });
  }

  res.status(200).json({ syncConfigs: connection.syncConfigs || [] });
});

// ==================== Sync Operations ====================

/**
 * Trigger manual sync
 * @route POST /api/lead-sources/facebook/sync-configs/:syncConfigId/sync-now
 */
const syncNow = asyncHandler(async (req, res) => {
  const { targetUser } = await resolveTargetUser(req.body.user);
  if (!targetUser) return res.status(404).json({ message: "User not found" });

  const connection = await LeadSourceConnection.findOne({
    userId: targetUser._id,
    provider: "facebook",
    status: "connected",
  });
  if (!connection) {
    return res.status(404).json({ message: "Facebook not connected" });
  }

  const syncConfig = connection.syncConfigs.id(req.params.syncConfigId);
  if (!syncConfig) {
    return res.status(404).json({ message: "Sync config not found" });
  }

  const { agenda } = require("../services/queueService");
  await agenda.now("facebook-pull-sync", {
    connectionId: connection._id.toString(),
    syncConfigId: syncConfig._id.toString(),
  });

  res.status(200).json({
    message: "Sync job queued",
    syncConfigId: syncConfig._id,
  });
});

/**
 * Get sync run history for a sync config
 * @route GET /api/lead-sources/facebook/sync-configs/:syncConfigId/logs
 */
const getSyncLogs = asyncHandler(async (req, res) => {
  const { targetUser } = await resolveTargetUser(req.body.user);
  if (!targetUser) return res.status(404).json({ message: "User not found" });

  const connection = await LeadSourceConnection.findOne({
    userId: targetUser._id,
    provider: "facebook",
  });
  if (!connection) {
    return res.status(200).json({ runs: [], total: 0 });
  }

  const SyncRunLog = require("../models/syncRunLogModel");
  const page = parseInt(req.query.page) || 1;
  const limit = parseInt(req.query.limit) || 20;
  const skip = (page - 1) * limit;

  const runQuery = {
    syncConfigId: req.params.syncConfigId,
    connectionId: connection._id,
  };

  const [runs, totalRuns] = await Promise.all([
    SyncRunLog.find(runQuery)
      .sort({ startedAt: -1 })
      .skip(skip)
      .limit(limit)
      .lean(),
    SyncRunLog.countDocuments(runQuery),
  ]);

  res.status(200).json({
    runs,
    total: totalRuns,
    page,
    totalPages: Math.ceil(totalRuns / limit),
  });
});

// ==================== Webhook ====================

/**
 * Facebook webhook verification (GET)
 * Facebook sends hub.mode, hub.verify_token, hub.challenge.
 * @route GET /api/lead-sources/facebook/webhook  (unprotected)
 */
const verifyWebhook = asyncHandler(async (req, res) => {
  const mode = req.query["hub.mode"];
  const token = req.query["hub.verify_token"];
  const challenge = req.query["hub.challenge"];

  if (mode === "subscribe" && token === process.env.FACEBOOK_WEBHOOK_VERIFY_TOKEN) {
    console.log("[Facebook Webhook] Verification successful");
    return res.status(200).send(challenge);
  }

  console.warn("[Facebook Webhook] Verification failed — token mismatch");
  res.status(403).json({ message: "Webhook verification failed" });
});

/**
 * Facebook webhook event handler (POST)
 * Validates HMAC-SHA256 signature, then processes leadgen events asynchronously.
 * @route POST /api/lead-sources/facebook/webhook  (unprotected)
 */
const handleWebhook = asyncHandler(async (req, res) => {
  // 1. Validate signature FIRST before doing anything else
  const signature = req.headers["x-hub-signature-256"];
  const rawBody = req.rawBody || JSON.stringify(req.body);

  if (!facebook.validateWebhookSignature(rawBody, signature)) {
    console.warn("[Facebook Webhook] Invalid signature — rejecting request");
    return res.status(401).json({ message: "Invalid webhook signature" });
  }

  // 2. Respond 200 immediately (Facebook expects fast response)
  res.status(200).json({ status: "ok" });

  // 3. Process asynchronously (don't await — response already sent)
  processWebhookAsync(req.body).catch((err) => {
    console.error("[Facebook Webhook] Async processing error:", err.message);
  });
});

/**
 * Process webhook events asynchronously after responding 200.
 * Handles leadgen events — one per lead submission.
 */
async function processWebhookAsync(body) {
  if (body.object !== "page") return;

  for (const entry of body.entry || []) {
    const pageId = entry.id;

    // Handle both "changes" and "messaging" formats
    const changes = entry.changes || [];
    for (const change of changes) {
      if (change.field !== "leadgen") continue;

      const { leadgen_id: leadgenId, form_id: formId, page_id } = change.value || {};
      if (!leadgenId || !formId) continue;

      await processLeadgenEvent({ leadgenId, formId, pageId: page_id || pageId });
    }
  }
}

/**
 * Process a single leadgen event from a webhook.
 * Finds the matching connection + sync config, fetches lead data directly by ID,
 * creates CRM lead. Retries up to 3 times on transient failures.
 */
async function processLeadgenEvent({ leadgenId, formId, pageId }) {
  const MAX_RETRIES = 3;

  for (let attempt = 1; attempt <= MAX_RETRIES; attempt++) {
    try {
      console.log(
        `[Facebook Webhook] Processing lead ${leadgenId} from form ${formId} on page ${pageId} (attempt ${attempt}/${MAX_RETRIES})`
      );

      // Find a connection that has a sync config for this form
      const connection = await LeadSourceConnection.findOne({
        provider: "facebook",
        status: "connected",
        "syncConfigs.externalSourceId": formId,
        "syncConfigs.isActive": true,
      });

      if (!connection) {
        console.log(`[Facebook Webhook] No active sync config found for form ${formId}`);
        return; // Not retryable — no config exists
      }

      const syncConfig = connection.syncConfigs.find(
        (sc) => sc.externalSourceId === formId && sc.isActive
      );
      if (!syncConfig) return;

      // Get page access token
      let credentials;
      try {
        credentials = JSON.parse(require("../utils/encryption").decrypt(connection.credentials));
      } catch {
        console.error(`[Facebook Webhook] Failed to decrypt credentials for connection ${connection._id}`);
        return; // Not retryable — credentials are corrupted
      }

      // Resolve pageAccessToken — try the webhook-provided pageId first,
      // then fall back to syncConfig.fieldMapping.pageId
      let pageAccessToken = credentials.pages?.[pageId];
      if (!pageAccessToken) {
        const configPageId = syncConfig.fieldMapping?.pageId;
        if (configPageId) {
          pageAccessToken = credentials.pages?.[configPageId];
        }
      }

      if (!pageAccessToken) {
        console.error(`[Facebook Webhook] No page token for page ${pageId}`);
        return; // Not retryable — missing credentials
      }

      // Fetch the lead directly by its ID — the correct industry approach.
      // Facebook webhook gives leadgen_id; use GET /{leadgen_id} directly
      // instead of fetching all leads from the form and searching.
      const lead = await facebook.getLeadById(leadgenId, pageAccessToken);

      if (!lead || !lead.id) {
        console.warn(`[Facebook Webhook] Lead ${leadgenId} not found via direct fetch — may have been deleted`);
        return; // Not retryable — lead doesn't exist on Facebook
      }

      // Process the lead using same pipeline as sync service
      const rawContact = facebook.flattenFieldData(lead.field_data || []);
      rawContact._fb_created_time = lead.created_time;
      rawContact._fb_ad_name = lead.ad_name || "";
      rawContact._fb_form_id = formId;

      const mapped = mapFields(rawContact, syncConfig.fieldMapping);
      const transformed = applyTransformations(mapped, syncConfig.fieldMapping?.transformations);

      const result = await createLeadFromSource({
        mappedData: transformed,
        userId: connection.userId,
        agencyId: connection.agencyId,
        categoryId: syncConfig.categoryId,
        source: "facebook",
        connectionId: connection._id,
        syncConfigId: syncConfig._id,
        externalId: lead.id,
        rawData: rawContact,
        skipDuplicates: true,
        autoAddToQueue: syncConfig.autoAddToQueue,
      });

      console.log(`[Facebook Webhook] Lead ${leadgenId}: ${result.status}`);

      // Update connection stats
      if (result.status === "synced") {
        connection.totalLeadsImported += 1;
        connection.lastActivityAt = new Date();
        syncConfig.totalLeadsSynced += 1;
        await connection.save();
      }

      return; // Success — exit retry loop
    } catch (err) {
      console.error(
        `[Facebook Webhook] Error processing lead ${leadgenId} (attempt ${attempt}/${MAX_RETRIES}):`,
        err.message
      );

      // Don't retry on auth/permission errors (fb codes 190, 200)
      if (err.fbCode === 190 || err.fbCode === 200) {
        console.error(`[Facebook Webhook] Non-retryable FB error code ${err.fbCode} — giving up`);
        return;
      }

      if (attempt < MAX_RETRIES) {
        const backoffMs = Math.pow(2, attempt) * 1000; // 2s, 4s
        console.log(`[Facebook Webhook] Retrying in ${backoffMs}ms...`);
        await new Promise((resolve) => setTimeout(resolve, backoffMs));
      } else {
        console.error(`[Facebook Webhook] All ${MAX_RETRIES} attempts failed for lead ${leadgenId}`);
      }
    }
  }
}

module.exports = {
  initiateAuth,
  handleCallback,
  disconnect,
  getStatus,
  fetchPages,
  fetchForms,
  fetchFormFields,
  previewLeads,
  createSyncConfig,
  quickImport,
  updateSyncConfig,
  deleteSyncConfig,
  getSyncConfigs,
  syncNow,
  getSyncLogs,
  verifyWebhook,
  handleWebhook,
};
