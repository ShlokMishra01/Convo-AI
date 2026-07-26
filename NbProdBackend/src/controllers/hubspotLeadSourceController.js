/**
 * HubSpot Lead Source Controller
 * Handles OAuth, sync config CRUD, manual sync triggers, and sync logs.
 */

const asyncHandler = require("express-async-handler");
const LeadSourceConnection = require("../models/leadSourceConnectionModel");
const ExternalLeadMapping = require("../models/externalLeadMappingModel");
const User = require("../models/userModel");
const Agency = require("../models/agencyModel");
const Category = require("../models/categoryModel");
const hubspot = require("../providers/hubspot");
const { encrypt, decrypt } = require("../utils/encryption");
const { decryptCredentials } = require("../services/hubspotSyncService");

// --- Helper: resolve target user (agency_owner/super_admin pattern) ---

async function resolveTargetUser(reqUser) {
  const { email, agencyId, activeUserId, activeAgencyId, role, isSuperAdmin } = reqUser;

  let targetUser;
  if (activeUserId && (role === "agency_owner" || role === "super_admin")) {
    targetUser = await User.findById(activeUserId);
  } else if (isSuperAdmin && activeAgencyId) {
    targetUser = await User.findOne({ agencyId: activeAgencyId, role: "agency_owner" });
  } else {
    targetUser = await User.findOne({ email });
  }

  const targetAgencyId =
    isSuperAdmin && activeAgencyId
      ? activeAgencyId
      : agencyId || targetUser?.agencyId;

  return { targetUser, targetAgencyId };
}

// --- Helper: get decrypted credentials from a connection ---

async function getCredentials(connection) {
  let credentials = decryptCredentials(connection);
  const { credentials: freshCreds, refreshed } = await hubspot.ensureValidToken(credentials);
  credentials = freshCreds;
  if (refreshed) {
    connection.credentials = encrypt(JSON.stringify(credentials));
    await connection.save();
  }
  return credentials;
}

// ==================== OAuth ====================

/**
 * Initiate HubSpot OAuth
 * @route POST /api/lead-sources/hubspot/authorize
 */
const initiateAuth = asyncHandler(async (req, res) => {
  const { targetUser, targetAgencyId } = await resolveTargetUser(req.body.user);
  if (!targetUser) return res.status(404).json({ message: "User not found" });
  if (!targetAgencyId) return res.status(400).json({ message: "Agency not found" });

  if (!process.env.HUBSPOT_CLIENT_ID || !process.env.HUBSPOT_CLIENT_SECRET) {
    return res.status(500).json({
      message: "HubSpot is not configured. Set HUBSPOT_CLIENT_ID, HUBSPOT_CLIENT_SECRET, and HUBSPOT_REDIRECT_URL.",
    });
  }

  // Capture the frontend origin so callback can redirect back correctly
  const frontendOrigin =
    req.body.frontendOrigin ||
    req.headers.origin ||
    req.headers.referer?.replace(/\/[^/]*$/, "") ||
    process.env.FRONTEND_URL ||
    "http://localhost:3000";

  const authUrl = hubspot.generateAuthUrl(
    targetUser._id.toString(),
    targetAgencyId.toString(),
    frontendOrigin
  );

  res.status(200).json({ authUrl });
});

/**
 * HubSpot OAuth callback — exchange code, store connection
 * @route GET /api/lead-sources/hubspot/callback
 */
const handleCallback = asyncHandler(async (req, res) => {
  const { code, state } = req.query;

  // Default frontend base — will be overridden from state if available
  let frontendBase = process.env.FRONTEND_URL || "http://localhost:3000";

  if (!code) {
    return res.redirect(
      `${frontendBase}/dashboard/lead-sources?hubspot=error&message=missing_code`
    );
  }

  // Decrypt state — AES-encrypted by generateAuthUrl, so frontendOrigin is trusted
  // without any domain allowlist. Works for any agency on any custom domain.
  let userId, agencyId, frontendOrigin;
  try {
    ({ userId, agencyId, frontendOrigin } = JSON.parse(decrypt(state || "")));
  } catch {
    return res.redirect(
      `${frontendBase}/dashboard/lead-sources?hubspot=error&message=invalid_state`
    );
  }

  if (!userId || !agencyId) {
    return res.redirect(
      `${frontendBase}/dashboard/lead-sources?hubspot=error&message=invalid_state`
    );
  }

  // Trust frontendOrigin from the encrypted state — no domain DB lookup needed
  if (frontendOrigin) {
    frontendBase = frontendOrigin;
  }

  try {
    // Exchange code for tokens
    const tokenData = await hubspot.exchangeCode(code);

    const credentials = {
      accessToken: tokenData.access_token,
      refreshToken: tokenData.refresh_token,
      expiresAt: Date.now() + tokenData.expires_in * 1000,
    };

    // Get account info (portal ID)
    let portalId = null;
    try {
      const accountInfo = await hubspot.getAccountInfo(credentials);
      portalId = accountInfo?.hub_id ? String(accountInfo.hub_id) : null;
    } catch (err) {
      console.warn("[HubSpot OAuth] Could not fetch account info:", err.message);
    }

    const encryptedCreds = encrypt(JSON.stringify(credentials));

    // Create or update connection
    const existing = await LeadSourceConnection.findOne({
      userId,
      provider: "hubspot",
    });

    if (existing) {
      existing.credentials = encryptedCreds;
      existing.status = "connected";
      existing.portalId = portalId || existing.portalId;
      existing.connectedAt = new Date();
      existing.agencyId = agencyId;
      // Re-activate sync configs that were deactivated on disconnect
      for (const sc of existing.syncConfigs) {
        sc.isActive = true;
      }
      await existing.save();
    } else {
      await LeadSourceConnection.create({
        userId,
        agencyId,
        provider: "hubspot",
        displayName: portalId ? `HubSpot (${portalId})` : "HubSpot",
        status: "connected",
        credentials: encryptedCreds,
        portalId,
        connectedAt: new Date(),
      });
    }

    return res.redirect(
      `${frontendBase}/dashboard/lead-sources?hubspot=success`
    );
  } catch (err) {
    console.error("[HubSpot OAuth] Callback error:", err.message);
    return res.redirect(
      `${frontendBase}/dashboard/lead-sources?hubspot=error&message=${encodeURIComponent(err.message)}`
    );
  }
});

/**
 * Connect HubSpot with a Private App access token — no OAuth app required.
 * @route POST /api/lead-sources/hubspot/connect-token
 *
 * HubSpot Private Apps issue a permanent Bearer token (`pat-…`) that a person
 * creates inside their own HubSpot account. It authenticates against exactly the
 * same API as the OAuth flow — every request in providers/hubspot.js is just
 * `Authorization: Bearer <accessToken>` — so once stored, sync, preview and
 * push-back all work unchanged.
 *
 * This exists because OAuth needs a developer app registered by the platform
 * (client id + secret + callback), which a customer cannot do for themselves.
 * A private-app token lets a workspace connect its own HubSpot with nothing but
 * a paste, and needs no platform-level configuration at all.
 *
 * Stored with no refreshToken and no expiresAt on purpose: the token does not
 * expire, and ensureValidToken() only attempts a refresh when expiresAt is set,
 * so it correctly leaves this one alone.
 */
const connectWithToken = asyncHandler(async (req, res) => {
  const { targetUser, targetAgencyId } = await resolveTargetUser(req.body.user);
  if (!targetUser) return res.status(404).json({ message: "User not found" });
  if (!targetAgencyId) return res.status(400).json({ message: "Agency not found" });

  const token = (req.body.token || "").trim();
  if (!token) {
    return res.status(400).json({ message: "Paste your HubSpot private app token" });
  }
  // Private app tokens are `pat-` prefixed. Reject an OAuth token or a stray
  // paste early, with a message that points at the right place to look.
  if (!token.startsWith("pat-")) {
    return res.status(400).json({
      message:
        'That does not look like a private app token. It should begin with "pat-" — copy it from HubSpot › Settings › Integrations › Private Apps.',
    });
  }

  const credentials = { accessToken: token };

  // Prove the token works AND capture the portal id, in one call. A bad or
  // under-scoped token fails here rather than silently on the first sync.
  let portalId = null;
  try {
    const accountInfo = await hubspot.getAccountInfo(credentials);
    portalId = accountInfo?.hub_id ? String(accountInfo.hub_id) : null;
  } catch (err) {
    const status = err.response?.status;
    if (status === 401) {
      return res.status(400).json({ message: "HubSpot rejected that token. Check it was copied in full and is still active." });
    }
    return res.status(400).json({
      message: `Could not verify the token with HubSpot${status ? ` (${status})` : ""}. ${err.message}`,
    });
  }

  const encryptedCreds = encrypt(JSON.stringify(credentials));

  const existing = await LeadSourceConnection.findOne({ userId: targetUser._id, provider: "hubspot" });
  if (existing) {
    existing.credentials = encryptedCreds;
    existing.status = "connected";
    existing.portalId = portalId || existing.portalId;
    existing.connectedAt = new Date();
    existing.agencyId = targetAgencyId;
    for (const sc of existing.syncConfigs) sc.isActive = true;
    await existing.save();
  } else {
    await LeadSourceConnection.create({
      userId: targetUser._id,
      agencyId: targetAgencyId,
      provider: "hubspot",
      displayName: portalId ? `HubSpot (${portalId})` : "HubSpot",
      status: "connected",
      credentials: encryptedCreds,
      portalId,
      connectedAt: new Date(),
    });
  }

  return res.status(200).json({
    message: "HubSpot connected",
    portalId,
  });
});

/**
 * Disconnect HubSpot
 * @route POST /api/lead-sources/hubspot/disconnect
 */
const disconnect = asyncHandler(async (req, res) => {
  const { targetUser } = await resolveTargetUser(req.body.user);
  if (!targetUser) return res.status(404).json({ message: "User not found" });

  const connection = await LeadSourceConnection.findOne({
    userId: targetUser._id,
    provider: "hubspot",
  });

  if (!connection) {
    return res.status(404).json({ message: "HubSpot connection not found" });
  }

  connection.credentials = null;
  connection.status = "disconnected";
  connection.totalLeadsImported = 0;
  connection.lastActivityAt = null;
  // Deactivate all sync configs and reset their stats
  for (const sc of connection.syncConfigs) {
    sc.isActive = false;
    sc.totalLeadsSynced = 0;
    sc.lastSyncAt = null;
    sc.lastSyncStatus = null;
  }
  await connection.save();

  res.status(200).json({ message: "HubSpot disconnected successfully" });
});

// ==================== Status ====================

/**
 * Get HubSpot connection status
 * @route GET /api/lead-sources/hubspot/status
 */
const getStatus = asyncHandler(async (req, res) => {
  const { targetUser } = await resolveTargetUser(req.body.user);
  if (!targetUser) return res.status(404).json({ message: "User not found" });

  const connection = await LeadSourceConnection.findOne({
    userId: targetUser._id,
    provider: "hubspot",
  }).lean();

  if (!connection) {
    return res.status(200).json({ connected: false });
  }

  // Strip sensitive fields
  const { credentials, ...safeConnection } = connection;

  res.status(200).json({
    connected: connection.status === "connected",
    connection: safeConnection,
  });
});

// ==================== HubSpot Data Fetching ====================

/**
 * Fetch HubSpot lists (for sync config step 1)
 * @route GET /api/lead-sources/hubspot/lists
 */
const fetchLists = asyncHandler(async (req, res) => {
  const { targetUser } = await resolveTargetUser(req.body.user);
  if (!targetUser) return res.status(404).json({ message: "User not found" });

  const connection = await LeadSourceConnection.findOne({
    userId: targetUser._id,
    provider: "hubspot",
    status: "connected",
  });
  if (!connection) {
    return res.status(404).json({ message: "HubSpot not connected" });
  }

  const credentials = await getCredentials(connection);
  const listsData = await hubspot.fetchLists(credentials);

  res.status(200).json({ lists: listsData?.lists || [] });
});

/**
 * Fetch HubSpot contact properties (for field mapping UI)
 * If sourceType & sourceId are provided, fetches a sample of contacts
 * and returns only properties that have actual data.
 * @route GET /api/lead-sources/hubspot/properties?sourceType=list&sourceId=123
 */
const fetchProperties = asyncHandler(async (req, res) => {
  const { targetUser } = await resolveTargetUser(req.body.user);
  if (!targetUser) return res.status(404).json({ message: "User not found" });

  const connection = await LeadSourceConnection.findOne({
    userId: targetUser._id,
    provider: "hubspot",
    status: "connected",
  });
  if (!connection) {
    return res.status(404).json({ message: "HubSpot not connected" });
  }

  const credentials = await getCredentials(connection);
  const { sourceType, sourceId } = req.query;

  // Fetch all filtered properties
  const propsData = await hubspot.fetchProperties(credentials);
  const allProperties = propsData?.results || [];

  // If a source is specified, fetch sample contacts to find which properties have data
  if (sourceType && (sourceId || sourceType === "all_contacts")) {
    try {
      let sampleContacts = [];
      const allPropNames = allProperties.map((p) => p.name);

      if (sourceType === "list" && sourceId) {
        // Fetch first 10 members of the list
        const membersData = await hubspot.fetchListMembers(credentials, sourceId);
        const memberIds = (membersData?.results || []).slice(0, 10);
        if (memberIds.length > 0) {
          const batch = await hubspot.batchReadContacts(credentials, memberIds, allPropNames);
          sampleContacts = batch?.results || [];
        }
      } else if (sourceType === "all_contacts") {
        // Fetch first 10 contacts
        const contactsData = await hubspot.getAllContacts(credentials, allPropNames);
        sampleContacts = (contactsData?.results || []).slice(0, 10);
      }

      if (sampleContacts.length > 0) {
        // Collect property names that have non-empty values in the sample
        const propsWithData = new Set();
        for (const contact of sampleContacts) {
          const props = contact.properties || {};
          for (const [key, value] of Object.entries(props)) {
            if (value !== null && value !== undefined && value !== "") {
              propsWithData.add(key);
            }
          }
        }

        // Filter properties to only those with data, and mark them
        const filtered = allProperties.filter((p) => propsWithData.has(p.name));
        return res.status(200).json({
          properties: filtered,
          totalAvailable: allProperties.length,
          sampleSize: sampleContacts.length,
        });
      }
    } catch (err) {
      // If sample fetch fails, fall back to returning all properties
      console.error("Failed to fetch sample contacts:", err.message);
    }
  }

  res.status(200).json({ properties: allProperties });
});

// ==================== Sync Config CRUD ====================

/**
 * Create a new sync config
 * @route POST /api/lead-sources/hubspot/sync-configs
 */
const createSyncConfig = asyncHandler(async (req, res) => {
  const { targetUser, targetAgencyId } = await resolveTargetUser(req.body.user);
  if (!targetUser) return res.status(404).json({ message: "User not found" });

  const connection = await LeadSourceConnection.findOne({
    userId: targetUser._id,
    provider: "hubspot",
    status: "connected",
  });
  if (!connection) {
    return res.status(404).json({ message: "HubSpot not connected" });
  }

  const {
    name,
    sourceType,
    externalSourceId,
    externalSourceName,
    categoryId,
    fieldMapping,
    syncMode,
    pollingInterval,
    skipDuplicates,
    autoAddToQueue,
    onlyNewContacts,
    pushBackConfig,
    selectedColumns,
  } = req.body;

  // Validate category belongs to this agency
  const category = await Category.findById(categoryId);
  if (!category) {
    return res.status(400).json({ message: "Voice agent not found" });
  }
  if (category.agencyId.toString() !== targetAgencyId.toString()) {
    return res.status(403).json({ message: "Voice agent does not belong to this agency" });
  }

  connection.syncConfigs.push({
    name: name || `${externalSourceName || "Sync"} → ${category.category || category.name}`,
    sourceType: sourceType || "list",
    externalSourceId,
    externalSourceName,
    categoryId,
    fieldMapping: fieldMapping || {},
    selectedColumns: selectedColumns || [],
    filters: req.body.filters || [],
    syncMode: syncMode || "manual",
    pollingInterval: pollingInterval || 15,
    skipDuplicates: skipDuplicates !== false,
    autoAddToQueue: autoAddToQueue !== false,
    isActive: true,
    pushBackConfig: pushBackConfig || {},
  });

  await connection.save();

  const newConfig = connection.syncConfigs[connection.syncConfigs.length - 1];

  // Schedule polling if enabled
  const { scheduleHubSpotPolling } = require("../services/queueService");
  await scheduleHubSpotPolling(
    connection._id.toString(),
    newConfig._id.toString(),
    newConfig.syncMode,
    newConfig.pollingInterval
  );

  res.status(201).json({ syncConfig: newConfig });
});

/**
 * Update a sync config
 * @route PUT /api/lead-sources/hubspot/sync-configs/:syncConfigId
 */
const updateSyncConfig = asyncHandler(async (req, res) => {
  const { targetUser } = await resolveTargetUser(req.body.user);
  if (!targetUser) return res.status(404).json({ message: "User not found" });

  const connection = await LeadSourceConnection.findOne({
    userId: targetUser._id,
    provider: "hubspot",
    status: "connected",
  });
  if (!connection) {
    return res.status(404).json({ message: "HubSpot not connected" });
  }

  const syncConfig = connection.syncConfigs.id(req.params.syncConfigId);
  if (!syncConfig) {
    return res.status(404).json({ message: "Sync config not found" });
  }

  // Update allowed fields
  const allowedFields = [
    "name",
    "fieldMapping",
    "selectedColumns",
    "filters",
    "syncMode",
    "pollingInterval",
    "skipDuplicates",
    "autoAddToQueue",
    "isActive",
    "pushBackConfig",
  ];

  for (const field of allowedFields) {
    if (req.body[field] !== undefined) {
      syncConfig[field] = req.body[field];
    }
  }

  await connection.save();

  // Update polling schedule — cancel if paused
  const { scheduleHubSpotPolling } = require("../services/queueService");
  await scheduleHubSpotPolling(
    connection._id.toString(),
    syncConfig._id.toString(),
    syncConfig.isActive ? syncConfig.syncMode : "manual",
    syncConfig.pollingInterval
  );

  res.status(200).json({ syncConfig });
});

/*
 * HubSpot's well-known contact properties, keyed by the CRM lead-field name they
 * correspond to. Used to auto-map without asking the user anything — these names
 * are stable across every HubSpot account.
 */
const HUBSPOT_STANDARD_PROPS = {
  firstname: "firstname",
  lastname: "lastname",
  email: "email",
  phone: "phone",
  mobilephone: "mobilephone",
  company: "company",
  city: "city",
  country: "country",
  jobtitle: "jobtitle",
  website: "website",
};

/**
 * One-click import — connect, pick a voice agent, done.
 * @route POST /api/lead-sources/hubspot/quick-import
 *
 * The 4-step wizard (list → agent → map fields → settings) is the power-user
 * path. This is the opposite: the only decision is which voice agent receives
 * the leads. Everything else is a sensible default —
 *
 *   source        all_contacts (no list to choose)
 *   field mapping auto-built from the category's own schema against HubSpot's
 *                 standard property names, with phone guaranteed (an unmapped
 *                 phone fails every lead at ingest, so this refuses rather than
 *                 creating a config that silently imports nothing)
 *   sync          polling every 15 min, so new contacts keep arriving
 *   queue         auto-added, so the voice agent starts calling them
 *
 * After creating the config it kicks off an immediate sync so leads appear
 * without waiting for the first poll. The user can still open the config later
 * and refine any of these.
 */
const quickImport = asyncHandler(async (req, res) => {
  const { targetUser, targetAgencyId } = await resolveTargetUser(req.body.user);
  if (!targetUser) return res.status(404).json({ message: "User not found" });

  const { categoryId } = req.body;
  if (!categoryId) return res.status(400).json({ message: "Choose a voice agent to import into" });

  const connection = await LeadSourceConnection.findOne({
    userId: targetUser._id,
    provider: "hubspot",
    status: "connected",
  });
  if (!connection) return res.status(404).json({ message: "HubSpot is not connected" });

  const category = await Category.findById(categoryId).populate("fieldSchema");
  if (!category) return res.status(400).json({ message: "Voice agent not found" });
  if (category.agencyId.toString() !== targetAgencyId.toString()) {
    return res.status(403).json({ message: "Voice agent does not belong to this workspace" });
  }

  /*
   * Build the field map from the category's OWN fields, so a custom schema still
   * imports its name/email/phone. Falls back to the standard four when a
   * category has no explicit schema (uses the default set).
   */
  const schemaFields = category.fieldSchema?.fieldConfigurations?.length
    ? category.fieldSchema.fieldConfigurations.map((f) => f.fieldName)
    : ["firstName", "lastName", "email", "phone"];

  const field_map = {};
  for (const crmField of schemaFields) {
    const key = crmField.toLowerCase().replace(/[^a-z]/g, "");
    if (HUBSPOT_STANDARD_PROPS[key]) field_map[crmField] = HUBSPOT_STANDARD_PROPS[key];
  }

  // Phone is the one field ingest cannot proceed without. If the schema names it
  // something non-standard we cannot guess it — send the user to the full wizard
  // rather than create a config that would fail every single lead.
  const phoneMapped = Object.values(field_map).some((v) => v === "phone" || v === "mobilephone");
  if (!phoneMapped) {
    return res.status(422).json({
      message:
        "This voice agent has no standard phone field, so it needs the full setup to map the phone column.",
      code: "PHONE_UNMAPPABLE",
    });
  }

  connection.syncConfigs.push({
    name: `HubSpot → ${category.category || category.name}`,
    sourceType: "all_contacts",
    externalSourceName: "All contacts",
    categoryId,
    fieldMapping: { field_map },
    syncMode: "polling",
    pollingInterval: 15,
    skipDuplicates: true,
    autoAddToQueue: true,
    isActive: true,
    pushBackConfig: {},
  });
  await connection.save();
  const newConfig = connection.syncConfigs[connection.syncConfigs.length - 1];

  const { scheduleHubSpotPolling } = require("../services/queueService");
  await scheduleHubSpotPolling(
    connection._id.toString(),
    newConfig._id.toString(),
    "polling",
    15
  );

  // Start now, don't wait for the first poll. Best-effort — a failure here does
  // not undo the config, which will run on schedule regardless.
  try {
    const { agenda } = require("../services/queueService");
    await agenda.now("hubspot-pull-sync", {
      connectionId: connection._id.toString(),
      syncConfigId: newConfig._id.toString(),
    });
  } catch (err) {
    console.warn("[HubSpot quickImport] Could not start immediate sync:", err.message);
  }

  return res.status(201).json({
    message: `Importing your HubSpot contacts into ${category.category || category.name}`,
    syncConfig: newConfig,
    mappedFields: Object.keys(field_map),
  });
});

/**
 * Delete a sync config
 * @route DELETE /api/lead-sources/hubspot/sync-configs/:syncConfigId
 */
const deleteSyncConfig = asyncHandler(async (req, res) => {
  const { targetUser } = await resolveTargetUser(req.body.user);
  if (!targetUser) return res.status(404).json({ message: "User not found" });

  const connection = await LeadSourceConnection.findOne({
    userId: targetUser._id,
    provider: "hubspot",
  });
  if (!connection) {
    return res.status(404).json({ message: "HubSpot not connected" });
  }

  const syncConfig = connection.syncConfigs.id(req.params.syncConfigId);
  if (!syncConfig) {
    return res.status(404).json({ message: "Sync config not found" });
  }

  // Cancel any polling schedule
  const { scheduleHubSpotPolling } = require("../services/queueService");
  await scheduleHubSpotPolling(
    connection._id.toString(),
    syncConfig._id.toString(),
    "manual", // passing manual cancels the poll
    0
  );

  syncConfig.deleteOne();
  await connection.save();

  res.status(200).json({ message: "Sync config deleted" });
});

/**
 * Get all sync configs
 * @route GET /api/lead-sources/hubspot/sync-configs
 */
const getSyncConfigs = asyncHandler(async (req, res) => {
  const { targetUser } = await resolveTargetUser(req.body.user);
  if (!targetUser) return res.status(404).json({ message: "User not found" });

  const connection = await LeadSourceConnection.findOne({
    userId: targetUser._id,
    provider: "hubspot",
  }).lean();

  if (!connection) {
    return res.status(200).json({ syncConfigs: [] });
  }

  res.status(200).json({ syncConfigs: connection.syncConfigs || [] });
});

// ==================== Sync Operations ====================

/**
 * Trigger manual sync
 * @route POST /api/lead-sources/hubspot/sync-configs/:syncConfigId/sync-now
 */
const syncNow = asyncHandler(async (req, res) => {
  const { targetUser } = await resolveTargetUser(req.body.user);
  if (!targetUser) return res.status(404).json({ message: "User not found" });

  const connection = await LeadSourceConnection.findOne({
    userId: targetUser._id,
    provider: "hubspot",
    status: "connected",
  });
  if (!connection) {
    return res.status(404).json({ message: "HubSpot not connected" });
  }

  const syncConfig = connection.syncConfigs.id(req.params.syncConfigId);
  if (!syncConfig) {
    return res.status(404).json({ message: "Sync config not found" });
  }

  // Queue the sync job via Agenda
  const { agenda } = require("../services/queueService");
  await agenda.now("hubspot-pull-sync", {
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
 * @route GET /api/lead-sources/hubspot/sync-configs/:syncConfigId/logs
 */
const getSyncLogs = asyncHandler(async (req, res) => {
  const { targetUser } = await resolveTargetUser(req.body.user);
  if (!targetUser) return res.status(404).json({ message: "User not found" });

  const connection = await LeadSourceConnection.findOne({
    userId: targetUser._id,
    provider: "hubspot",
  });
  if (!connection) {
    return res.status(200).json({ runs: [], contacts: [], total: 0 });
  }

  const SyncRunLog = require("../models/syncRunLogModel");
  const page = parseInt(req.query.page) || 1;
  const limit = parseInt(req.query.limit) || 20;
  const skip = (page - 1) * limit;
  const runId = req.query.runId; // Optional: expand a specific run's contact details

  // Fetch run history
  const runQuery = { syncConfigId: req.params.syncConfigId, connectionId: connection._id };
  const [runs, totalRuns] = await Promise.all([
    SyncRunLog.find(runQuery).sort({ startedAt: -1 }).skip(skip).limit(limit).lean(),
    SyncRunLog.countDocuments(runQuery),
  ]);

  // If a specific run is requested, also return its contact-level logs
  let contacts = [];
  let contactsTotal = 0;
  if (runId) {
    const run = runs.find((r) => r._id.toString() === runId);
    if (run) {
      const contactQuery = {
        connectionId: connection._id,
        syncConfigId: req.params.syncConfigId,
        createdAt: { $gte: run.startedAt, ...(run.completedAt ? { $lte: run.completedAt } : {}) },
      };
      const contactPage = parseInt(req.query.contactPage) || 1;
      const contactLimit = 50;
      const contactSkip = (contactPage - 1) * contactLimit;

      [contacts, contactsTotal] = await Promise.all([
        ExternalLeadMapping.find(contactQuery)
          .sort({ createdAt: -1 })
          .skip(contactSkip)
          .limit(contactLimit)
          .populate("leadId", "firstName lastName phone email leadStage")
          .lean(),
        ExternalLeadMapping.countDocuments(contactQuery),
      ]);
    }
  }

  res.status(200).json({
    runs,
    totalRuns,
    page,
    limit,
    contacts,
    contactsTotal,
  });
});

/**
 * Test push-back (dry-run) for a sync config
 * @route POST /api/lead-sources/hubspot/sync-configs/:syncConfigId/test-push-back
 */
const testPushBack = asyncHandler(async (req, res) => {
  const { targetUser } = await resolveTargetUser(req.body.user);
  if (!targetUser) return res.status(404).json({ message: "User not found" });

  const connection = await LeadSourceConnection.findOne({
    userId: targetUser._id,
    provider: "hubspot",
    status: "connected",
  });
  if (!connection) {
    return res.status(404).json({ message: "HubSpot not connected" });
  }

  const syncConfig = connection.syncConfigs.id(req.params.syncConfigId);
  if (!syncConfig) {
    return res.status(404).json({ message: "Sync config not found" });
  }

  // Return what would be pushed back without actually doing it
  const pushBack = syncConfig.pushBackConfig || {};
  const enabledSections = [];

  if (pushBack.outcomeSync?.enabled) enabledSections.push("outcome_sync");
  if (pushBack.lifecycleSync?.enabled) enabledSections.push("lifecycle_sync");
  if (pushBack.activitySync?.enabled) enabledSections.push("activity_sync");
  if (pushBack.fieldPushMapping?.enabled) enabledSections.push("field_push");
  if (pushBack.dealCreation?.enabled) enabledSections.push("deal_creation");
  if (pushBack.listManagement?.enabled) enabledSections.push("list_management");

  res.status(200).json({
    pushBackEnabled: pushBack.enabled || false,
    enabledSections,
    config: pushBack,
  });
});

/**
 * Debug: dump raw HubSpot API data to files for analysis
 * @route GET /api/lead-sources/hubspot/debug-dump
 */
const debugDump = asyncHandler(async (req, res) => {
  const fs = require("fs");
  const path = require("path");
  const { targetUser } = await resolveTargetUser(req.body.user);
  if (!targetUser) return res.status(404).json({ message: "User not found" });

  const connection = await LeadSourceConnection.findOne({
    userId: targetUser._id,
    provider: "hubspot",
    status: "connected",
  });
  if (!connection) return res.status(404).json({ message: "HubSpot not connected" });

  const credentials = await getCredentials(connection);

  // 1. Fetch ALL properties (raw, unfiltered)
  const allProps = await hubspot.fetchAllProperties(credentials);
  const testingProp = allProps.find((p) => p.name === "testing");

  // 2. Fetch 5 contact IDs
  const contactsData = await hubspot.getAllContacts(credentials, []);
  const contactIds = (contactsData?.results || []).slice(0, 5).map((c) => c.id);

  // 3. Batch read those contacts with ALL properties
  const allPropNames = allProps.map((p) => p.name);
  const batch = await hubspot.batchReadContacts(credentials, contactIds, allPropNames);
  const contacts = batch?.results || [];

  // Check if "testing" exists in contact data
  const testingValues = contacts.map((c) => ({
    id: c.id,
    testing: c.properties?.testing,
    firstname: c.properties?.firstname,
  }));

  const dumpDir = path.resolve(__dirname, "../../");
  const dump = {
    totalProperties: allProps.length,
    testingProperty: testingProp || "NOT FOUND",
    testingPropertyIndex: allProps.findIndex((p) => p.name === "testing"),
    propNamesContainingTest: allProps.filter((p) => p.name.includes("test")).map((p) => ({ name: p.name, label: p.label, hidden: p.hidden, calculated: p.calculated, groupName: p.groupName })),
    totalContactsFetched: contacts.length,
    testingValuesInContacts: testingValues,
    firstContactAllProps: contacts[0] ? Object.keys(contacts[0].properties || {}).sort() : [],
    hasTestingInFirstContact: contacts[0]?.properties?.testing !== undefined,
    // What our filter would do
    filterResult: (() => {
      const internalPrefixes = [
        "hs_analytics_", "hs_email_", "hs_social_", "hs_calculated_",
        "hs_object_", "hs_v2_", "hs_sequences_", "hs_sa_",
        "hs_prospecting_", "hs_membership_", "hs_searchable_",
        "hs_all_", "hs_merged_", "hs_predictive",
      ];
      const p = testingProp;
      if (!p) return "PROP NOT FOUND";
      if (p.hidden) return "FILTERED: hidden";
      if (p.calculated) return "FILTERED: calculated";
      if (internalPrefixes.some((prefix) => p.name.startsWith(prefix))) return "FILTERED: internal prefix";
      return "PASSES FILTER";
    })(),
  };

  fs.writeFileSync(path.join(dumpDir, "hubspot_debug_dump.json"), JSON.stringify(dump, null, 2));
  res.status(200).json(dump);
});

/**
 * Preview contacts from a HubSpot source (list or all contacts).
 * Returns sample contacts with their data + list of columns that have data.
 * @route GET /api/lead-sources/hubspot/preview?sourceType=list&sourceId=123
 */
const previewContacts = asyncHandler(async (req, res) => {
  const { targetUser } = await resolveTargetUser(req.body.user);
  if (!targetUser) return res.status(404).json({ message: "User not found" });

  const connection = await LeadSourceConnection.findOne({
    userId: targetUser._id,
    provider: "hubspot",
    status: "connected",
  });
  if (!connection) {
    return res.status(404).json({ message: "HubSpot not connected" });
  }

  const credentials = await getCredentials(connection);
  const { sourceType, sourceId } = req.query;

  // Fetch ALL property definitions (unfiltered) for labels and metadata
  const allProperties = await hubspot.fetchAllProperties(credentials);
  const propMap = {};
  for (const p of allProperties) {
    propMap[p.name] = {
      label: p.label,
      type: p.type,
      groupName: p.groupName,
      hidden: p.hidden,
      calculated: p.calculated,
    };
  }

  // Fetch contacts — always use POST-based batch read to avoid URL length limits
  let contacts = [];
  const allPropNames = allProperties.map((p) => p.name);

  if (sourceType === "list" && sourceId) {
    console.log(`[HubSpot Preview] Fetching list members for listId: ${sourceId}`);
    const membersData = await hubspot.fetchListMembers(credentials, sourceId);
    console.log(`[HubSpot Preview] Members response keys:`, Object.keys(membersData || {}));
    console.log(`[HubSpot Preview] Members results sample:`, JSON.stringify((membersData?.results || []).slice(0, 3)));
    // v3 API returns { recordId, membershipTimestamp } objects, extract IDs
    const memberIds = (membersData?.results || [])
      .slice(0, 25)
      .map((m) => (typeof m === "object" ? m.recordId || m.id : m));
    if (memberIds.length > 0) {
      const batch = await hubspot.batchReadContacts(credentials, memberIds, allPropNames);
      contacts = batch?.results || [];
    }
  } else {
    // all_contacts — first get IDs (no properties needed), then batch read with all properties
    const contactsData = await hubspot.getAllContacts(credentials, []);
    const contactIds = (contactsData?.results || []).slice(0, 25).map((c) => c.id);
    if (contactIds.length > 0) {
      const batch = await hubspot.batchReadContacts(credentials, contactIds, allPropNames);
      contacts = batch?.results || [];
    }
  }

  // Find columns that have data across all contacts
  const columnsWithData = new Set();
  for (const contact of contacts) {
    const props = contact.properties || {};
    for (const [key, value] of Object.entries(props)) {
      if (value !== null && value !== undefined && value !== "") {
        columnsWithData.add(key);
      }
    }
  }

  // Build columns array — exclude truly internal system fields but keep user-facing ones
  const priorityFields = [
    "firstname", "lastname", "email", "phone", "company",
    "city", "country", "hs_lead_status", "lifecyclestage",
    "jobtitle", "hubspot_owner_id", "createdate",
  ];
  // Internal prefixes that are never useful for field mapping
  const internalPrefixes = [
    "hs_analytics_", "hs_email_", "hs_social_", "hs_calculated_",
    "hs_object_", "hs_v2_", "hs_sequences_", "hs_sa_",
    "hs_prospecting_", "hs_membership_", "hs_searchable_",
    "hs_all_", "hs_merged_", "hs_predictive",
  ];
  const internalExact = new Set([
    "hs_is_contact", "hs_is_unworked", "hs_object_id", "hs_createdate",
    "hs_lastmodifieddate", "hs_updated_by_user_id", "hs_registered_member",
    "num_conversion_events", "num_unique_conversion_events",
    "first_conversion_date", "first_conversion_event_name",
    "recent_conversion_date", "recent_conversion_event_name",
    "num_associated_deals", "hs_buying_role", "hs_content_membership_status",
    "hs_pipeline", "associatedcompanyid",
  ]);

  // Build columns from ALL properties (not just those with data in sample)
  // This ensures custom fields like "testing" show up even if sample contacts don't have values
  const columns = [];
  for (const p of allProperties) {
    const name = p.name;
    // Skip hidden properties
    if (p.hidden) continue;
    // Skip known internal exact names
    if (internalExact.has(name)) continue;
    // Skip internal prefixed properties
    if (internalPrefixes.some((prefix) => name.startsWith(prefix))) continue;
    // Skip calculated properties UNLESS they're in the priority list
    if (p.calculated && !priorityFields.includes(name)) continue;

    columns.push({
      name,
      label: p.label || name,
      type: p.type,
      groupName: p.groupName,
      hasData: columnsWithData.has(name), // indicate if sample has data
    });
  }
  // Sort: priority fields first, then fields with data, then alphabetically
  columns.sort((a, b) => {
    const aIdx = priorityFields.indexOf(a.name);
    const bIdx = priorityFields.indexOf(b.name);
    if (aIdx !== -1 && bIdx !== -1) return aIdx - bIdx;
    if (aIdx !== -1) return -1;
    if (bIdx !== -1) return 1;
    // Fields with data come before those without
    if (a.hasData && !b.hasData) return -1;
    if (!a.hasData && b.hasData) return 1;
    return (a.label || "").localeCompare(b.label || "");
  });

  // Build preview rows — only include columns with data
  const columnNames = columns.map((c) => c.name);
  const rows = contacts.map((contact) => {
    const props = contact.properties || {};
    const row = { id: contact.id };
    for (const col of columnNames) {
      row[col] = props[col] ?? "";
    }
    return row;
  });

  res.status(200).json({ columns, rows, totalContacts: contacts.length });
});

module.exports = {
  initiateAuth,
  connectWithToken,
  handleCallback,
  disconnect,
  getStatus,
  fetchLists,
  fetchProperties,
  previewContacts,
  debugDump,
  createSyncConfig,
  quickImport,
  updateSyncConfig,
  deleteSyncConfig,
  getSyncConfigs,
  syncNow,
  getSyncLogs,
  testPushBack,
};
