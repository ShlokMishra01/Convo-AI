/**
 * Facebook Lead Ads Sync Service
 * Orchestrates pulling leads from Facebook forms into the CRM.
 *
 * Key design decisions:
 * - One sync config = one Facebook form
 * - Cursor-based pagination (100 leads per page)
 * - No time_created filter — ExternalLeadMapping dedup is the safeguard
 * - Saves progress after every page — crash-safe
 * - Token expiry check before every sync run
 * - Page access token read from credentials.pages[pageId]
 */

const LeadSourceConnection = require("../models/leadSourceConnectionModel");
const SyncRunLog = require("../models/syncRunLogModel");
const facebook = require("../providers/facebook");
const { encrypt, decrypt } = require("../utils/encryption");
const {
  mapFields,
  applyTransformations,
  createLeadFromSource,
} = require("./leadIngestionService");

// ─── Helpers ──────────────────────────────────────────────────────────────────

/**
 * Decrypt and parse credentials from a connection.
 */
function decryptCredentials(connection) {
  try {
    return JSON.parse(decrypt(connection.credentials));
  } catch {
    throw new Error(
      "Failed to decrypt Facebook credentials — please reconnect"
    );
  }
}

/**
 * Check token expiry and throw if expired. Log warning if near expiry.
 */
function checkAndHandleTokenExpiry(credentials, connectionId) {
  const { valid, daysRemaining, warning } = facebook.checkTokenExpiry(credentials);

  if (!valid) {
    throw new Error(
      "Facebook access token has expired. Please reconnect from the Lead Sources dashboard."
    );
  }

  if (warning) {
    console.warn(
      `[Facebook Sync] Token expiring in ${daysRemaining} day(s) for connection ${connectionId}. User should reconnect soon.`
    );
  }
}

/**
 * Get page access token for a sync config's page.
 * Throws a clear error if the token is not found (e.g. page was added after connecting).
 */
function getPageAccessToken(credentials, pageId) {
  const pageToken = credentials.pages?.[pageId];
  if (!pageToken) {
    throw new Error(
      `Page access token not found for page ${pageId}. Please reconnect your Facebook account to refresh page tokens.`
    );
  }
  return pageToken;
}

// ─── Progress & Finalization ──────────────────────────────────────────────────

async function saveProgress(connection, syncConfig, stats) {
  syncConfig.syncProgress = {
    status: "running",
    processed: stats.totalProcessed,
    synced: stats.synced,
    failed: stats.failed,
    duplicates: stats.duplicates,
    startedAt: stats.startedAt,
  };
  syncConfig.totalLeadsSynced += stats.pageSynced;
  syncConfig.totalLeadsFailed += stats.pageFailed;
  syncConfig.totalLeadsSkipped += stats.pageDuplicates;

  connection.totalLeadsImported += stats.pageSynced;
  connection.lastActivityAt = new Date();

  // Reset per-page counters after saving
  stats.pageSynced = 0;
  stats.pageFailed = 0;
  stats.pageDuplicates = 0;

  await connection.save();
}

async function finalizeSyncSuccess(connection, syncConfig, stats, syncStartTime) {
  syncConfig.lastSyncAt = syncStartTime;
  syncConfig.lastSyncStatus =
    stats.failed === 0 ? "success" : stats.synced > 0 ? "partial" : "failed";
  syncConfig.syncProgress = {
    status: "completed",
    processed: stats.totalProcessed,
    synced: stats.synced,
    failed: stats.failed,
    duplicates: stats.duplicates,
    startedAt: stats.startedAt,
  };

  if (stats.errors.length > 0) {
    syncConfig.lastError = {
      message: `${stats.errors.length} lead(s) failed to sync`,
      timestamp: new Date(),
      details: { errors: stats.errors.slice(0, 10) },
    };
  } else {
    syncConfig.lastError = undefined;
  }

  connection.lastActivityAt = new Date();
  await connection.save();
}

async function finalizeSyncError(connection, syncConfig, err, stats) {
  syncConfig.lastSyncStatus = "failed";
  syncConfig.syncProgress = {
    status: "failed",
    processed: stats?.totalProcessed || 0,
    synced: stats?.synced || 0,
    failed: stats?.failed || 0,
    duplicates: stats?.duplicates || 0,
    startedAt: stats?.startedAt,
  };
  syncConfig.lastError = {
    message: err.message,
    timestamp: new Date(),
  };

  // If token expired, mark connection as error to surface in UI
  if (err.fbCode === 190 || err.message?.includes("expired")) {
    connection.status = "error";
  }

  await connection.save();
}

// ─── Lead Processing ──────────────────────────────────────────────────────────

/**
 * Process a batch of Facebook leads.
 * Flattens field_data, maps to CRM fields, deduplicates, creates lead.
 */
async function processLeadBatch(leads, { syncConfig, connection }) {
  const pageStats = {
    processed: 0,
    synced: 0,
    failed: 0,
    duplicates: 0,
    errors: [],
  };

  for (const lead of leads) {
    pageStats.processed++;

    try {
      // Flatten Facebook's [{name, values}] array to a flat key-value object
      const rawContact = facebook.flattenFieldData(lead.field_data || []);

      // Include created_time for audit trail
      rawContact._fb_created_time = lead.created_time;
      rawContact._fb_ad_name = lead.ad_name || "";
      rawContact._fb_form_id = syncConfig.externalSourceId;

      // Map Facebook field keys to CRM field names using the sync config mapping
      const mapped = mapFields(rawContact, syncConfig.fieldMapping);

      // Apply optional transformations
      const transformed = applyTransformations(
        mapped,
        syncConfig.fieldMapping?.transformations
      );

      const result = await createLeadFromSource({
        mappedData: transformed,
        userId: connection.userId,
        agencyId: connection.agencyId,
        categoryId: syncConfig.categoryId,
        source: "facebook",
        connectionId: connection._id,
        syncConfigId: syncConfig._id,
        externalId: lead.id, // Facebook lead ID — used for deduplication
        rawData: rawContact,
        skipDuplicates: syncConfig.skipDuplicates,
        autoAddToQueue: syncConfig.autoAddToQueue,
      });

      if (result.status === "synced") pageStats.synced++;
      else if (result.status === "duplicate") pageStats.duplicates++;
      else if (result.status === "failed") {
        pageStats.failed++;
        pageStats.errors.push({ leadId: lead.id, error: result.error });
      }
    } catch (err) {
      pageStats.failed++;
      pageStats.errors.push({ leadId: lead.id, error: err.message });
    }
  }

  return pageStats;
}

// ─── Sync Strategy ────────────────────────────────────────────────────────────

/**
 * Sync all leads from a Facebook form (cursor-paginated).
 * Deduplication happens inside createLeadFromSource via ExternalLeadMapping.
 */
async function syncFormLeads(pageAccessToken, syncConfig, connection, stats) {
  const formId = syncConfig.externalSourceId;
  let after = null;
  let pageCount = 0;

  while (true) {
    const page = await facebook.getFormLeads(formId, pageAccessToken, { after });
    const leads = page?.data || [];

    if (leads.length === 0) break;

    console.log(
      `[Facebook Sync] Page ${++pageCount}: ${leads.length} leads from form ${formId}`
    );

    const pageStats = await processLeadBatch(leads, { syncConfig, connection });

    // Accumulate totals
    stats.totalProcessed += pageStats.processed;
    stats.synced += pageStats.synced;
    stats.failed += pageStats.failed;
    stats.duplicates += pageStats.duplicates;
    stats.errors.push(...pageStats.errors);

    // Per-page counters for checkpoint
    stats.pageSynced += pageStats.synced;
    stats.pageFailed += pageStats.failed;
    stats.pageDuplicates += pageStats.duplicates;

    // Save checkpoint after each page
    await saveProgress(connection, syncConfig, stats);

    // Next page cursor
    const nextCursor = page?.paging?.cursors?.after;
    const hasNextPage = !!page?.paging?.next && !!nextCursor;

    if (!hasNextPage) break;
    after = nextCursor;
  }
}

// ─── Main Entry Point ─────────────────────────────────────────────────────────

/**
 * Pull leads from Facebook for a specific sync config.
 *
 * Flow:
 *   1. Validate connection + sync config
 *   2. Check token expiry
 *   3. Get page access token from credentials.pages[pageId]
 *   4. Paginate through form leads, process each batch
 *   5. Save checkpoint after each page (crash-safe)
 *   6. Finalize with stats + SyncRunLog
 */
async function pullLeads(connectionId, syncConfigId) {
  const connection = await LeadSourceConnection.findById(connectionId);
  if (!connection) throw new Error("Connection not found");
  if (connection.status !== "connected")
    throw new Error("Facebook connection is not active");

  const syncConfig = connection.syncConfigs.id(syncConfigId);
  if (!syncConfig) throw new Error("Sync config not found");
  if (!syncConfig.isActive) throw new Error("Sync config is not active");

  // Prevent double-run (allow re-run if stuck > 30 min)
  if (syncConfig.syncProgress?.status === "running") {
    const runningFor =
      Date.now() - new Date(syncConfig.syncProgress.startedAt).getTime();
    if (runningFor < 30 * 60 * 1000) {
      throw new Error("Sync is already in progress");
    }
  }

  // Decrypt and validate token
  const credentials = decryptCredentials(connection);
  checkAndHandleTokenExpiry(credentials, connectionId);

  // Get page access token for this form's page
  let pageId = syncConfig.fieldMapping?.pageId;
  if (!pageId) {
    // Legacy sync config created before pageId was stored in fieldMapping.
    // Auto-detect by iterating through all page tokens and checking which page
    // owns this form. Save the result so future runs skip this lookup.
    console.warn(
      `[Facebook Sync] Config ${syncConfigId} has no pageId — auto-detecting from pages...`
    );
    const formId = syncConfig.externalSourceId;
    const pages = credentials.pages || {};
    for (const [pid, ptoken] of Object.entries(pages)) {
      try {
        const formsResult = await facebook.getPageForms(pid, ptoken);
        const match = (formsResult?.data || []).find((f) => f.id === formId);
        if (match) {
          pageId = pid;
          console.log(`[Facebook Sync] Auto-detected pageId=${pid} for form ${formId}. Saving to config.`);
          // Patch the sync config so we never need to do this lookup again
          syncConfig.fieldMapping = {
            ...(syncConfig.fieldMapping || {}),
            pageId,
          };
          await connection.save();
          break;
        }
      } catch (err) {
        console.warn(`[Facebook Sync] Could not check page ${pid}:`, err.message);
      }
    }

    if (!pageId) {
      throw new Error(
        `Could not auto-detect pageId for form ${syncConfig.externalSourceId}. ` +
        `Please reconnect your Facebook account to refresh page tokens.`
      );
    }
  }
  const pageAccessToken = getPageAccessToken(credentials, pageId);

  const syncStartTime = new Date();
  const isIncremental = !!syncConfig.lastSyncAt;

  const stats = {
    totalProcessed: 0,
    synced: 0,
    failed: 0,
    duplicates: 0,
    errors: [],
    startedAt: syncStartTime,
    pageSynced: 0,
    pageFailed: 0,
    pageDuplicates: 0,
  };

  // Mark as running
  syncConfig.lastSyncStatus = "in_progress";
  syncConfig.syncProgress = {
    status: "running",
    processed: 0,
    synced: 0,
    failed: 0,
    duplicates: 0,
    startedAt: syncStartTime,
  };
  await connection.save();

  // Create run log
  const runLog = await SyncRunLog.create({
    connectionId: connection._id,
    syncConfigId: syncConfig._id,
    userId: connection.userId,
    agencyId: connection.agencyId,
    trigger: syncConfig.syncMode === "polling" ? "polling" : "manual",
    syncType: isIncremental ? "incremental" : "full",
    status: "running",
    startedAt: syncStartTime,
  });

  console.log(
    `[Facebook Sync] Starting ${isIncremental ? "incremental" : "full"} sync for config ${syncConfigId} (run ${runLog._id})`
  );

  try {
    await syncFormLeads(pageAccessToken, syncConfig, connection, stats);
    await finalizeSyncSuccess(connection, syncConfig, stats, syncStartTime);

    const completedAt = new Date();
    await SyncRunLog.findByIdAndUpdate(runLog._id, {
      status: "completed",
      completedAt,
      durationMs: completedAt - syncStartTime,
      totalProcessed: stats.totalProcessed,
      synced: stats.synced,
      duplicates: stats.duplicates,
      filtered: 0,
      failed: stats.failed,
      errors: stats.errors.slice(0, 10),
    });

    console.log(
      `[Facebook Sync] Completed. Processed: ${stats.totalProcessed}, Synced: ${stats.synced}, Duplicates: ${stats.duplicates}, Failed: ${stats.failed}`
    );
  } catch (err) {
    console.error(`[Facebook Sync] Error:`, err.message);
    await finalizeSyncError(connection, syncConfig, err, stats);

    const completedAt = new Date();
    await SyncRunLog.findByIdAndUpdate(runLog._id, {
      status: "failed",
      completedAt,
      durationMs: completedAt - syncStartTime,
      totalProcessed: stats.totalProcessed,
      synced: stats.synced,
      duplicates: stats.duplicates,
      filtered: 0,
      failed: stats.failed,
      errors: stats.errors.slice(0, 10),
      errorMessage: err.message,
    });

    throw err;
  }

  return {
    totalProcessed: stats.totalProcessed,
    synced: stats.synced,
    failed: stats.failed,
    duplicates: stats.duplicates,
    errors: stats.errors,
  };
}

module.exports = {
  pullLeads,
  decryptCredentials,
};
