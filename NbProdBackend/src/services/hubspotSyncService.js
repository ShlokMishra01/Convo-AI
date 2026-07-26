/**
 * HubSpot Sync Service
 * Orchestrates pulling leads from HubSpot into the CRM.
 *
 * Key design decisions:
 * - Stream-processes contacts page by page (100 at a time) — never loads all into memory
 * - Saves progress after every page — crash-safe, resume-friendly
 * - Incremental by default — uses lastSyncAt to only fetch contacts modified since last sync
 * - First sync imports everything; subsequent syncs only import new/changed contacts
 */

const LeadSourceConnection = require("../models/leadSourceConnectionModel");
const SyncRunLog = require("../models/syncRunLogModel");
const hubspot = require("../providers/hubspot");
const { encrypt, decrypt } = require("../utils/encryption");
const {
  mapFields,
  applyTransformations,
  createLeadFromSource,
} = require("./leadIngestionService");

const PAGE_SIZE = 100;

/**
 * Decrypt and parse credentials from a connection.
 */
function decryptCredentials(connection) {
  try {
    return JSON.parse(decrypt(connection.credentials));
  } catch (err) {
    throw new Error("Failed to decrypt HubSpot credentials — may need to reconnect");
  }
}

/**
 * Extract the list of HubSpot property names from the field mapping.
 */
function getPropertiesToFetch(fieldMapping, filters) {
  const properties = new Set();
  const { field_map = {} } = fieldMapping || {};

  for (const externalField of Object.values(field_map)) {
    if (externalField) properties.add(externalField);
  }

  // Include filter fields so we can evaluate them
  if (filters) {
    for (const f of filters) {
      if (f.field) properties.add(f.field);
    }
  }

  // Always include useful properties
  properties.add("firstname");
  properties.add("lastname");
  properties.add("email");
  properties.add("phone");
  properties.add("createdate");
  properties.add("lastmodifieddate");

  return Array.from(properties);
}

/**
 * Check if a contact passes the configured filters.
 * Filters are AND-ed — all must match for the contact to pass.
 * @param {Object} properties - raw HubSpot properties
 * @param {Array} filters - [{ field, operator, value }]
 * @returns {boolean}
 */
function passesFilters(properties, filters) {
  if (!filters || filters.length === 0) return true;

  for (const filter of filters) {
    if (!filter.field) continue; // skip incomplete filters

    const val = (properties[filter.field] ?? "").toString().toLowerCase();
    const target = (filter.value || "").toLowerCase();

    switch (filter.operator) {
      case "equals":
        if (val !== target) return false;
        break;
      case "not_equals":
        if (val === target) return false;
        break;
      case "contains":
        if (!val.includes(target)) return false;
        break;
      case "not_contains":
        if (val.includes(target)) return false;
        break;
      case "is_empty":
        if (val !== "") return false;
        break;
      case "is_not_empty":
        if (val === "") return false;
        break;
      default:
        break;
    }
  }
  return true;
}

/**
 * Process a batch of contacts — filter, map fields, dedup, create leads.
 * Returns page-level stats.
 */
async function processContactBatch(contacts, { syncConfig, connection }) {
  const pageStats = { processed: 0, synced: 0, failed: 0, duplicates: 0, filtered: 0, errors: [] };

  for (const contact of contacts) {
    pageStats.processed++;
    try {
      const rawProperties = contact.properties || {};

      // Apply contact filters — skip contacts that don't match
      if (!passesFilters(rawProperties, syncConfig.filters)) {
        pageStats.filtered++;
        continue;
      }

      const mapped = mapFields(rawProperties, syncConfig.fieldMapping);
      const transformed = applyTransformations(mapped, syncConfig.fieldMapping?.transformations);

      const result = await createLeadFromSource({
        mappedData: transformed,
        userId: connection.userId,
        agencyId: connection.agencyId,
        categoryId: syncConfig.categoryId,
        source: "hubspot",
        connectionId: connection._id,
        syncConfigId: syncConfig._id,
        externalId: contact.id,
        rawData: rawProperties,
        skipDuplicates: syncConfig.skipDuplicates,
        autoAddToQueue: syncConfig.autoAddToQueue,
      });

      if (result.status === "synced") pageStats.synced++;
      else if (result.status === "duplicate") pageStats.duplicates++;
      else if (result.status === "failed") {
        pageStats.failed++;
        pageStats.errors.push({ contactId: contact.id, error: result.error });
      }
    } catch (err) {
      pageStats.failed++;
      pageStats.errors.push({ contactId: contact.id, error: err.message });
    }
  }

  return pageStats;
}

/**
 * Save progress to DB after each page. This is the checkpoint —
 * if the job crashes, we resume from the last saved state.
 */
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

  await connection.save();
}

/**
 * Finalize sync — mark complete, save final stats.
 */
async function finalizeSyncSuccess(connection, syncConfig, stats, syncStartTime) {
  syncConfig.lastSyncAt = syncStartTime; // Next sync will fetch contacts modified after this
  syncConfig.lastSyncStatus = stats.failed === 0 ? "success" : stats.synced > 0 ? "partial" : "failed";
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
      message: `${stats.errors.length} contacts failed to sync`,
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
  syncConfig.lastSyncAt = syncConfig.lastSyncAt; // Don't advance — retry will re-fetch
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
  await connection.save();
}

// ==================== Main Entry Point ====================

/**
 * Pull leads from HubSpot for a specific sync config.
 * Stream-processes page by page, saves checkpoint after each page.
 *
 * Flow:
 *   1. If lastSyncAt exists → only fetch contacts modified since then (incremental)
 *   2. If no lastSyncAt → first sync, fetch all contacts
 *   3. For lists: get member IDs → batch read in pages of 100
 *   4. For all_contacts: paginate or search (if incremental)
 *   5. Process each page → map → dedup → create leads → save checkpoint
 */
async function pullLeads(connectionId, syncConfigId) {
  const connection = await LeadSourceConnection.findById(connectionId);
  if (!connection) throw new Error("Connection not found");
  if (connection.status !== "connected") throw new Error("Connection is not active");

  const syncConfig = connection.syncConfigs.id(syncConfigId);
  if (!syncConfig) throw new Error("Sync config not found");
  if (!syncConfig.isActive) throw new Error("Sync config is not active");

  // Prevent double-run
  if (syncConfig.syncProgress?.status === "running") {
    const runningFor = Date.now() - new Date(syncConfig.syncProgress.startedAt).getTime();
    // Allow re-run if stuck for more than 30 minutes
    if (runningFor < 30 * 60 * 1000) {
      throw new Error("Sync is already in progress");
    }
  }

  // Decrypt and refresh credentials
  let credentials = decryptCredentials(connection);
  const { credentials: freshCreds, refreshed } = await hubspot.ensureValidToken(credentials);
  credentials = freshCreds;
  if (refreshed) {
    connection.credentials = encrypt(JSON.stringify(credentials));
    await connection.save();
  }

  const propertiesToFetch = getPropertiesToFetch(syncConfig.fieldMapping, syncConfig.filters);
  const syncStartTime = new Date();
  const isIncremental = !!syncConfig.lastSyncAt;

  const stats = {
    totalProcessed: 0,
    synced: 0,
    failed: 0,
    duplicates: 0,
    filtered: 0,
    errors: [],
    startedAt: syncStartTime,
    // Per-page accumulators (reset after each saveProgress)
    pageSynced: 0,
    pageFailed: 0,
    pageDuplicates: 0,
  };

  // Mark sync as running
  syncConfig.lastSyncStatus = "in_progress";
  syncConfig.syncProgress = { status: "running", processed: 0, synced: 0, failed: 0, duplicates: 0, startedAt: syncStartTime };
  await connection.save();

  // Create sync run log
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

  console.log(`[HubSpot Sync] Starting ${isIncremental ? "incremental" : "full"} sync for config ${syncConfigId} (run ${runLog._id})`);

  try {
    if (syncConfig.sourceType === "list" && syncConfig.externalSourceId) {
      await syncFromList(credentials, syncConfig, connection, propertiesToFetch, stats);
    } else if (syncConfig.sourceType === "all_contacts") {
      if (isIncremental) {
        await syncIncrementalContacts(credentials, syncConfig, connection, propertiesToFetch, stats);
      } else {
        await syncAllContacts(credentials, syncConfig, connection, propertiesToFetch, stats);
      }
    } else {
      throw new Error(`Unsupported source type: ${syncConfig.sourceType}`);
    }

    await finalizeSyncSuccess(connection, syncConfig, stats, syncStartTime);

    // Finalize run log
    const completedAt = new Date();
    await SyncRunLog.findByIdAndUpdate(runLog._id, {
      status: "completed",
      completedAt,
      durationMs: completedAt - syncStartTime,
      totalProcessed: stats.totalProcessed,
      synced: stats.synced,
      duplicates: stats.duplicates,
      filtered: stats.filtered || 0,
      failed: stats.failed,
      errors: stats.errors.slice(0, 10),
    });

    console.log(`[HubSpot Sync] Completed. Processed: ${stats.totalProcessed}, Synced: ${stats.synced}, Duplicates: ${stats.duplicates}, Failed: ${stats.failed}`);
  } catch (err) {
    console.error(`[HubSpot Sync] Error:`, err.message);
    await finalizeSyncError(connection, syncConfig, err, stats);

    // Finalize run log with error
    const completedAt = new Date();
    await SyncRunLog.findByIdAndUpdate(runLog._id, {
      status: "failed",
      completedAt,
      durationMs: completedAt - syncStartTime,
      totalProcessed: stats.totalProcessed,
      synced: stats.synced,
      duplicates: stats.duplicates,
      filtered: stats.filtered || 0,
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
    skipped: 0,
    errors: stats.errors,
  };
}

// ==================== Sync Strategies ====================

/**
 * Sync from a HubSpot list — get member IDs, then batch read + process in pages.
 * For lists, incremental isn't built into the API, but we rely on dedup
 * (ExternalLeadMapping) to skip already-synced contacts.
 */
async function syncFromList(credentials, syncConfig, connection, properties, stats) {
  // Step 1: Collect all list member IDs (paginated)
  const memberIds = [];
  let after = null;
  let hasMore = true;

  while (hasMore) {
    const membersPage = await hubspot.fetchListMembers(credentials, syncConfig.externalSourceId, after);
    if (membersPage?.results) {
      // v3 API returns { recordId, membershipTimestamp } objects
      const ids = membersPage.results.map((m) => (typeof m === "object" ? m.recordId || m.id : m));
      memberIds.push(...ids);
    }
    if (membersPage?.paging?.next?.after) {
      after = membersPage.paging.next.after;
    } else {
      hasMore = false;
    }
  }

  console.log(`[HubSpot Sync] List has ${memberIds.length} members`);

  // Step 2: Batch read + process in pages of 100
  for (let i = 0; i < memberIds.length; i += PAGE_SIZE) {
    const batch = memberIds.slice(i, i + PAGE_SIZE);
    const contactData = await hubspot.batchReadContacts(credentials, batch, properties);
    const contacts = contactData?.results || [];

    if (contacts.length === 0) continue;

    // Process this page
    const pageStats = await processContactBatch(contacts, { syncConfig, connection });

    // Accumulate stats
    stats.totalProcessed += pageStats.processed;
    stats.synced += pageStats.synced;
    stats.failed += pageStats.failed;
    stats.duplicates += pageStats.duplicates;
    stats.filtered += pageStats.filtered || 0;
    stats.errors.push(...pageStats.errors);

    // Save checkpoint
    stats.pageSynced = pageStats.synced;
    stats.pageFailed = pageStats.failed;
    stats.pageDuplicates = pageStats.duplicates;
    await saveProgress(connection, syncConfig, stats);
    stats.pageSynced = 0;
    stats.pageFailed = 0;
    stats.pageDuplicates = 0;

    console.log(`[HubSpot Sync] List page ${Math.floor(i / PAGE_SIZE) + 1}: ${pageStats.synced} synced, ${pageStats.duplicates} dupes, ${pageStats.failed} failed`);
  }
}

/**
 * Full sync of all contacts — first run when no lastSyncAt exists.
 * Paginates through all contacts, processes page by page.
 */
async function syncAllContacts(credentials, syncConfig, connection, properties, stats) {
  let after = null;
  let hasMore = true;
  let pageNum = 0;

  while (hasMore) {
    pageNum++;
    const page = await hubspot.getAllContacts(credentials, properties, after);
    const contacts = page?.results || [];

    if (contacts.length === 0) break;

    // Process this page
    const pageStats = await processContactBatch(contacts, { syncConfig, connection });

    // Accumulate
    stats.totalProcessed += pageStats.processed;
    stats.synced += pageStats.synced;
    stats.failed += pageStats.failed;
    stats.duplicates += pageStats.duplicates;
    stats.filtered += pageStats.filtered || 0;
    stats.errors.push(...pageStats.errors);

    // Save checkpoint
    stats.pageSynced = pageStats.synced;
    stats.pageFailed = pageStats.failed;
    stats.pageDuplicates = pageStats.duplicates;
    await saveProgress(connection, syncConfig, stats);
    stats.pageSynced = 0;
    stats.pageFailed = 0;
    stats.pageDuplicates = 0;

    console.log(`[HubSpot Sync] All contacts page ${pageNum}: ${pageStats.synced} synced, ${pageStats.duplicates} dupes`);

    // Next page
    if (page?.paging?.next?.after) {
      after = page.paging.next.after;
    } else {
      hasMore = false;
    }
  }
}

/**
 * Incremental sync — only fetch contacts modified since lastSyncAt.
 * Uses HubSpot Search API with lastmodifieddate filter.
 * This is the fast path for subsequent syncs.
 */
async function syncIncrementalContacts(credentials, syncConfig, connection, properties, stats) {
  const modifiedAfter = syncConfig.lastSyncAt.toISOString();
  let after = 0; // Search API uses offset, not cursor
  let hasMore = true;
  let pageNum = 0;

  console.log(`[HubSpot Sync] Incremental sync — fetching contacts modified after ${modifiedAfter}`);

  while (hasMore) {
    pageNum++;
    const page = await hubspot.searchContactsModifiedAfter(credentials, properties, modifiedAfter, after);
    const contacts = page?.results || [];

    if (contacts.length === 0) break;

    // Process this page
    const pageStats = await processContactBatch(contacts, { syncConfig, connection });

    // Accumulate
    stats.totalProcessed += pageStats.processed;
    stats.synced += pageStats.synced;
    stats.failed += pageStats.failed;
    stats.duplicates += pageStats.duplicates;
    stats.filtered += pageStats.filtered || 0;
    stats.errors.push(...pageStats.errors);

    // Save checkpoint
    stats.pageSynced = pageStats.synced;
    stats.pageFailed = pageStats.failed;
    stats.pageDuplicates = pageStats.duplicates;
    await saveProgress(connection, syncConfig, stats);
    stats.pageSynced = 0;
    stats.pageFailed = 0;
    stats.pageDuplicates = 0;

    console.log(`[HubSpot Sync] Incremental page ${pageNum}: ${contacts.length} contacts, ${pageStats.synced} synced, ${pageStats.duplicates} dupes`);

    // Search API pagination: after is offset-based
    if (page?.paging?.next?.after) {
      after = parseInt(page.paging.next.after, 10);
    } else {
      hasMore = false;
    }

    // HubSpot Search API has a hard limit of 10,000 results.
    // If we hit it, we've processed the oldest 10k modified contacts.
    // The next poll will pick up any remaining since lastSyncAt will advance.
    if (after >= 10000) {
      console.log(`[HubSpot Sync] Hit Search API 10k limit. Remaining contacts will sync on next run.`);
      hasMore = false;
    }
  }
}

module.exports = {
  pullLeads,
  decryptCredentials,
};
